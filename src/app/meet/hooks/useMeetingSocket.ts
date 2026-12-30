import type { MeetingSketch } from '@stash/meeting-spec';
/**
 * The `/ws/meeting` client.
 *
 * Owns the socket, the reconnect policy, and the room's shared state. The
 * media layer is deliberately not involved: this hook produces frames, the
 * mesh consumes them, and neither imports the other.
 *
 * ## Reconnect
 *
 * The signalling socket drops on sleep/wake, on mobile network handover and on
 * any deploy of the engine. A meeting that cannot survive that is not a
 * meeting. On an unexpected close the client reconnects with jittered
 * exponential backoff and re-sends its join frame; because the engine assigns
 * a fresh participant id, the mesh rebuilds its connections from the new
 * `joined` frame. The presenter's camera keeps running the whole time.
 *
 * ## Deliberately no auth
 *
 * The invite code is the capability. A room's media is protected by WebRTC's
 * DTLS-SRTP transport, and a client that has the code already has every
 * participant's stream by construction.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MEETING_LIMITS,
  parseMeetingServerMsg,
  type MeetingClientMsg,
  type MeetingParticipant,
  type MeetingServerMsg,
  type RtcConfig,
  type SignalPayload,
} from '@stash/meeting-spec';
import type { VaultChart } from '@stash/card-spec';
import { meetingWsUrl } from '../lib/meeting-url';

export type SocketStatus = 'idle' | 'connecting' | 'open' | 'waiting' | 'ended' | 'error';

export interface ChatEntry {
  key: string;
  id: string;
  name: string;
  text: string;
  at: number;
}

export interface CaptionEntry {
  key: string;
  id: string;
  name: string;
  text: string;
  final: boolean;
  at: number;
}

export interface ContextEntry {
  key: string;
  id: string;
  name: string;
  text: string;
  at: number;
}

export interface RoomCardEntry {
  key: string;
  id: string;
  name: string;
  /** A `CardSpec`, but re-validated by the consumer before it is rendered. */
  card: unknown;
  topic?: string;
  visualization?: VaultChart;
  companion?: VaultChart;
  at: number;
}

export interface ReactionEntry {
  key: string;
  id: string;
  name: string;
  emoji: string;
  at: number;
}

export interface PendingJoiner {
  id: string;
  name: string;
}

export interface MeetingSocketFailure {
  code: string;
  message: string;
  wasInMeeting?: boolean;
}

/**
 * How a client claims a room.
 *
 * - `create` — an authenticated host explicitly started this meeting; claim it.
 * - `join` / `enter` — join an existing active meeting only. Never auto-creates
 *   a room for an unknown or random code.
 */
export type JoinIntent =
  | { mode: 'create'; name: string; code?: string; lockOnJoin?: boolean }
  | { mode: 'join'; name: string; code: string }
  | { mode: 'enter'; name: string; code: string };

/**
 * The frame to send for an intent.
 *
 * Only an explicit host `create` flow may create a meeting room. Guest links
 * (`join` and `enter`) always send `join` so random or non-existent codes are
 * rejected instead of silently creating unauthorized rooms.
 */
export function nextJoinFrame(
  intent: JoinIntent,
  _failedWith: string | null,
  authToken?: string | null,
): MeetingClientMsg {
  if (intent.mode === 'create') {
    return {
      t: 'create',
      name: intent.name,
      lockOnJoin: intent.lockOnJoin,
      code: intent.code,
      ...(authToken ? { authToken } : {}),
    };
  }
  return { t: 'join', code: intent.code, name: intent.name };
}

export interface UseMeetingSocketOptions {
  intent: JoinIntent;
  /**
   * Gate for the whole socket. The lobby renders with `false` so a visitor can
   * pick devices and a name without appearing in the room's roster; flipping it
   * to `true` is the "Join now" click.
   */
  enabled: boolean;
  /** Supplies a fresh session JWT when creating a room as host. */
  getAuthToken?: () => Promise<string | null>;
  /** Called for every relayed signalling frame. Supplied by the mesh. */
  onSignal?: (from: string, data: SignalPayload) => void;
  maxBackoffMs?: number;
}

export interface UseMeetingSocketResult {
  status: SocketStatus;
  selfId: string | null;
  speechToken: string | null;
  vaultSeat: string | null;
  code: string | null;
  roomId: string | null;
  isHost: boolean;
  isCoHost: boolean;
  hostId: string | null;
  /** Everyone except self, in join order. */
  participants: MeetingParticipant[];
  rtc: RtcConfig | null;
  chat: ChatEntry[];
  captions: CaptionEntry[];
  /** Shared room-wide pool of finalized spoken context (silent context lines + finalized captions). */
  contextPool: ContextEntry[];
  /** True when the connected engine advertised support for `t: 'context'` frames. */
  sharedContext: boolean;
  cards: RoomCardEntry[];
  sketches: Record<string, MeetingSketch>;
  reactions: ReactionEntry[];
  pendingJoiners: PendingJoiner[];
  /** Set while this client is parked in the host gate. */
  waitingForHost: boolean;
  /** Set when the server refuses the join or a frame fails. */
  error: MeetingSocketFailure | null;
  /** Set when the host removes this client, or the meeting ends for everyone. */
  endedBy: string | null;
  /** Set when the host asks this client to mute. */
  muteRequestedBy: string | null;
  /** Unread chat count since the last `clearUnread`. */
  unread: number;
  send: (msg: MeetingClientMsg) => boolean;
  clearUnread: () => void;
}

const MAX_BACKOFF_MS = 15_000;
const HEARTBEAT_MS = 15_000;
const AUTH_TOKEN_TIMEOUT_MS = 6_000;
const MAX_CHAT = 200;
const MAX_CAPTIONS = 50;
const MAX_CARDS = 24;
/** A rejection is terminal — retrying a refused join would loop forever. */
const TERMINAL_CODES = new Set(['room_not_found', 'invalid_code', 'room_full', 'room_ended', 'not_host', 'auth_required', 'auth_timeout']);

let keyCounter = 0;
const nextKey = () => `k${++keyCounter}`;

export function useMeetingSocket(opts: UseMeetingSocketOptions): UseMeetingSocketResult {
  const [status, setStatus] = useState<SocketStatus>('idle');
  const [vaultSeat, setVaultSeat] = useState<string | null>(null);
  const [speechToken, setSpeechToken] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isCoHost, setIsCoHost] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [hostId, setHostId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<MeetingParticipant[]>([]);
  const [rtc, setRtc] = useState<RtcConfig | null>(null);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [contextPool, setContextPool] = useState<ContextEntry[]>([]);
  const [sharedContext, setSharedContext] = useState(false);
  const [sketches, setSketches] = useState<Record<string, MeetingSketch>>({});
  const admissionRef = useRef<string | null>(null);
  const fallbackRef = useRef(false);
  const hadSessionRef = useRef(false);
  const [cards, setCards] = useState<RoomCardEntry[]>([]);
  const [reactions, setReactions] = useState<ReactionEntry[]>([]);
  const [pendingJoiners, setPendingJoiners] = useState<PendingJoiner[]>([]);
  const [waitingForHost, setWaitingForHost] = useState(false);
  const [error, setError] = useState<MeetingSocketFailure | null>(null);
  const [endedBy, setEndedBy] = useState<string | null>(null);
  const [muteRequestedBy, setMuteRequestedBy] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const authTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disposedRef = useRef(false);
  const seatedRef = useRef(false);
  const terminalRef = useRef(false);
  /** The error that produced the current socket, consumed by `nextJoinFrame`. */
  const lastErrorCodeRef = useRef<string | null>(null);

  // Latest-value refs keep the socket callbacks stable, so a reconnect is never
  // scheduled because a React state value changed identity.
  const intentRef = useRef(opts.intent);
  intentRef.current = opts.intent;
  const enabledRef = useRef(opts.enabled);
  enabledRef.current = opts.enabled;
  const onSignalRef = useRef(opts.onSignal);
  onSignalRef.current = opts.onSignal;
  const getAuthTokenRef = useRef(opts.getAuthToken);
  getAuthTokenRef.current = opts.getAuthToken;
  const maxBackoffRef = useRef(opts.maxBackoffMs ?? MAX_BACKOFF_MS);
  maxBackoffRef.current = opts.maxBackoffMs ?? MAX_BACKOFF_MS;
  const selfIdRef = useRef<string | null>(null);
  selfIdRef.current = selfId;

  const send = useCallback((msg: MeetingClientMsg): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }, []);

  const scheduleReconnectRef = useRef<() => void>(() => {});

  const applyFrame = useCallback((msg: MeetingServerMsg) => {
    switch (msg.t) {
      case 'joined':
      case 'admitted': {
        if (selfIdRef.current !== msg.selfId) { setSketches({}); setCards([]); setContextPool([]); }
        admissionRef.current = msg.code;
        fallbackRef.current = false;
        hadSessionRef.current = true;
        attemptRef.current = 0;
        seatedRef.current = true;
        terminalRef.current = false;
        selfIdRef.current = msg.selfId;
        setSelfId(msg.selfId);
        setSpeechToken(msg.speechToken ?? null);
        setVaultSeat(msg.vaultSeat ?? null);
        setSharedContext(Boolean(msg.sharedContext));
        setCode(msg.code);
        setRoomId(msg.roomId);
        setIsCoHost(false);
        setIsHost(msg.role === 'host');
        setHostId(msg.role === 'host' ? msg.selfId : msg.participants.find(p => p.role === 'host')?.id ?? null);
        setParticipants(msg.participants);
        setRtc(msg.rtc);
        setWaitingForHost(false);
        setError(null);
        setStatus('open');
        return;
      }
      case 'waiting': {
        seatedRef.current = false;
        setHostId(msg.hostId);
        setWaitingForHost(true);
        setStatus('waiting');
        return;
      }
      case 'denied': {
        seatedRef.current = false;
        terminalRef.current = true;
        setError({ code: 'denied', message: 'The host did not let you in.' });
        setStatus('error');
        return;
      }
      case 'peer-joined':
        setPendingJoiners(prev => prev.filter(entry => entry.id !== msg.participant.id));
        setParticipants((prev) => (prev.some((p) => p.id === msg.participant.id) ? prev : [...prev, msg.participant]));
        return;
      case 'sketch':
        setSketches(prev => { const next = { ...prev }; if (msg.sketch) next[msg.id] = msg.sketch; else delete next[msg.id]; return next; });
        return;
      case 'peer-left':
        setSketches(prev => { const next = { ...prev }; delete next[msg.id]; return next; });
        setParticipants((prev) => prev.filter((p) => p.id !== msg.id));
        setCards((prev) => prev.filter((c) => c.id !== msg.id));
        setPendingJoiners((prev) => prev.filter((p) => p.id !== msg.id));
        return;
      case 'state':
        setParticipants((prev) => prev.map((p) => (p.id === msg.id ? { ...p, state: { ...p.state, ...msg.state } } : p)));
        return;
      case 'chat':
        setChat((prev) =>
          [...prev, { key: nextKey(), id: msg.id, name: msg.name, text: msg.text, at: msg.at }].slice(-MAX_CHAT),
        );
        setUnread((n) => n + 1);
        return;
      case 'caption':
        setCaptions((prev) =>
          [...prev, { key: nextKey(), id: msg.id, name: msg.name, text: msg.text, final: msg.final, at: msg.at }].slice(
            -MAX_CAPTIONS,
          ),
        );
        return;
      case 'context':
        setContextPool((prev) => {
          const norm = msg.text.toLowerCase();
          if (prev.some((e) => e.id === msg.id && e.text.toLowerCase() === norm && Math.abs(e.at - msg.at) < 3000)) {
            return prev;
          }
          return [...prev, { key: nextKey(), id: msg.id, name: msg.name, text: msg.text, at: msg.at }].slice(
            -MEETING_LIMITS.contextBuffer,
          );
        });
        return;
      case 'context-history':
        setContextPool((prev) => {
          const seen = new Set<string>();
          const merged: ContextEntry[] = [];
          for (const e of [...prev, ...msg.entries]) {
            const k = `${e.id}|${e.at}|${e.text.toLowerCase()}`;
            if (seen.has(k)) continue;
            seen.add(k);
            merged.push('key' in e && typeof e.key === 'string' ? (e as ContextEntry) : { ...e, key: nextKey() });
          }
          merged.sort((a, b) => a.at - b.at);
          return merged.slice(-MEETING_LIMITS.contextBuffer);
        });
        return;
      case 'card':
        setCards((prev) =>
          [
            ...prev.filter((entry) => entry.id !== msg.id),
            {
              key: nextKey(),
              id: msg.id,
              name: msg.name,
              card: msg.card,
              topic: msg.topic,
              ...(msg.visualization ? { visualization: msg.visualization } : {}),
              ...(msg.companion ? { companion: msg.companion } : {}),
              at: msg.at,
            },
          ].slice(-MAX_CARDS),
        );
        return;
      case 'card-cleared':
        setCards((prev) => prev.filter((c) => c.id !== msg.id));
        return;
      case 'reaction':
        setReactions((prev) =>
          [...prev, { key: nextKey(), id: msg.id, name: msg.name, emoji: msg.emoji, at: msg.at }].slice(-12),
        );
        return;
      case 'admit-request':
        setPendingJoiners((prev) => (prev.some((p) => p.id === msg.request.id) ? prev : [...prev, msg.request]));
        return;
      case 'admit-resolved':
        setPendingJoiners(prev => prev.filter(entry => entry.id !== msg.id));
        return;
      case 'mute-request':
        setMuteRequestedBy(msg.by);
        return;
      case 'co-host':
        if (msg.id === selfIdRef.current) setIsCoHost(msg.enabled);
        else setParticipants(prev => prev.map(p => p.id === msg.id ? { ...p, coHost: msg.enabled } : p));
        return;
      case 'host-migrated':
        if (msg.hostId === selfIdRef.current) setIsCoHost(false);
        setParticipants(prev => prev.map(p => p.id === msg.hostId ? { ...p, role: 'host', coHost: false } : p));
        setHostId(msg.hostId);
        setIsHost(msg.hostId === selfIdRef.current);
        return;
      case 'removed':
      case 'ended':
        seatedRef.current = false;
        terminalRef.current = true;
        setParticipants([]);
        setCards([]);
        setContextPool([]);
        setSharedContext(false);
        setWaitingForHost(false);
        setSketches({});
        setEndedBy(msg.t === 'removed' ? 'removed' : msg.by);
        setStatus('ended');
        wsRef.current?.close();
        return;
      case 'error': {
        if (msg.code === 'room_ended') {
          applyFrame({ t: 'ended', by: 'the host' });
          return;
        }
        const terminal = TERMINAL_CODES.has(msg.code);
        if (!terminal && seatedRef.current) return;
        lastErrorCodeRef.current = msg.code;
        if (terminal) {
          const recoverable = !fallbackRef.current && msg.code === 'room_not_found' &&
            intentRef.current.mode === 'create';
          if (recoverable) {
            fallbackRef.current = true;
            terminalRef.current = false;
            seatedRef.current = false;
            // Reconnect so `nextJoinFrame` sees the failure and retries as a
            // create for the same code.
            try {
              wsRef.current?.close();
            } catch {
              /* already closing */
            }
            scheduleReconnectRef.current();
            return;
          }
          terminalRef.current = true;
          seatedRef.current = false;
          try {
            wsRef.current?.close();
          } catch {
            /* already closing */
          }
        }
        setError({
          code: msg.code,
          message: msg.message,
          ...(hadSessionRef.current ? { wasInMeeting: true } : {}),
        });
        setStatus('error');
        return;
      }
      case 'pong':
        return;
      case 'signal':
        onSignalRef.current?.(msg.from, msg.data);
        return;
      default:
        return;
    }
  }, []);

  const connect = useCallback(() => {
    if (disposedRef.current || terminalRef.current || !enabledRef.current) return;
    setStatus('connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(meetingWsUrl());
    } catch {
      setError({ code: 'internal', message: 'Could not reach the meeting service.' });
      setStatus('error');
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      seatedRef.current = false;
      // Re-seat on every open: after a reconnect the server has no record of
      // this socket, so the join frame is what re-establishes membership.
      const errorRef = lastErrorCodeRef.current;
      lastErrorCodeRef.current = null;
      const resume = admissionRef.current;
      const startHeartbeat = () => {
        if (wsRef.current !== ws || disposedRef.current || ws.readyState !== WebSocket.OPEN) return;
        if (heartbeatRef.current) clearInterval(heartbeatRef.current);
        heartbeatRef.current = setInterval(() => send({ t: 'ping' }), HEARTBEAT_MS);
      };
      if (resume && errorRef !== 'room_not_found') {
        send({ t: 'join', code: resume, name: intentRef.current.name });
        startHeartbeat();
        return;
      }
      if (intentRef.current.mode === 'create' && getAuthTokenRef.current) {
        if (authTimerRef.current) clearTimeout(authTimerRef.current);
        let settled = false;
        authTimerRef.current = setTimeout(() => {
          if (settled || wsRef.current !== ws || disposedRef.current || ws.readyState !== WebSocket.OPEN) return;
          settled = true;
          authTimerRef.current = null;
          terminalRef.current = true;
          seatedRef.current = false;
          try {
            ws.close();
          } catch {
            /* already closing */
          }
          setError({
            code: 'auth_timeout',
            message: 'Could not verify your session in time. Please try again.',
          });
          setStatus('error');
        }, AUTH_TOKEN_TIMEOUT_MS);
        void getAuthTokenRef.current()
          .catch(() => null)
          .then((token) => {
            if (settled) return;
            settled = true;
            if (authTimerRef.current) {
              clearTimeout(authTimerRef.current);
              authTimerRef.current = null;
            }
            if (wsRef.current !== ws || disposedRef.current || ws.readyState !== WebSocket.OPEN) return;
            send(nextJoinFrame(intentRef.current, errorRef, token));
            startHeartbeat();
          });
        return;
      }
      send(nextJoinFrame(intentRef.current, errorRef));
      startHeartbeat();
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (wsRef.current !== ws) return;
      let raw: unknown;
      try {
        raw = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = parseMeetingServerMsg(raw);
      if (!parsed.ok) return;
      applyFrame(parsed.value);
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      if (authTimerRef.current) clearTimeout(authTimerRef.current);
      authTimerRef.current = null;
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
      if (disposedRef.current || terminalRef.current) return;
      scheduleReconnectRef.current();
    };

    ws.onerror = () => {
      /* surfaced by onclose */
    };
  }, [send, applyFrame]);

  const scheduleReconnect = useCallback(() => {
    if (disposedRef.current || terminalRef.current || retryTimerRef.current || !enabledRef.current) return;
    const attempt = Math.min(attemptRef.current++, 10);
    // Full jitter: without it, a server restart brings every client back in
    // the same millisecond and knocks it over again.
    const ceiling = Math.min(maxBackoffRef.current, 500 * 2 ** attempt);
    const delay = Math.round(ceiling * (0.4 + Math.random() * 0.6));
    setStatus('connecting');
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      connect();
    }, delay);
  }, [connect]);

  scheduleReconnectRef.current = scheduleReconnect;

  const enabled = opts.enabled;
  useEffect(() => {
    disposedRef.current = false;
    if (!enabled) {
      // The lobby is showing. Tear any socket down so this client is not in the
      // room before it has pressed the button.
      if (authTimerRef.current) clearTimeout(authTimerRef.current);
      authTimerRef.current = null;
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        ws?.close();
      } catch {
        /* already closing */
      }
      return;
    }
    connect();
    return () => {
      disposedRef.current = true;
      if (authTimerRef.current) clearTimeout(authTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      authTimerRef.current = null;
      retryTimerRef.current = null;
      heartbeatRef.current = null;
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        ws?.close();
      } catch {
        /* already closing */
      }
    };
  }, [connect, enabled]);

  return useMemo(
    () => ({
      status,
      selfId,
      speechToken,
      vaultSeat,
      code,
      roomId,
      isHost, isCoHost,
      hostId,
      participants,
      rtc,
      chat,
      captions,
      contextPool,
      sharedContext,
      cards,
      sketches,
      reactions,
      pendingJoiners,
      waitingForHost,
      error,
      endedBy,
      muteRequestedBy,
      unread,
      send,
      clearUnread: () => setUnread(0),
    }),
    [
      status,
      selfId,
      speechToken,
      vaultSeat,
      code,
      roomId,
      isHost, isCoHost,
      hostId,
      participants,
      rtc,
      chat,
      captions,
      contextPool,
      sharedContext,
      cards,
      sketches,
      reactions,
      pendingJoiners,
      waitingForHost,
      error,
      endedBy,
      muteRequestedBy,
      unread,
      send,
    ],
  );
}

/** Test seam: lets suites reset the module-level key counter deterministically. */
export function __resetMeetingSocketKeys(): void {
  keyCounter = 0;
}
