import type { MeetingSketch } from '@stash/meeting-spec';
/**
 * The meeting context — one place where media, signalling, mesh and Orumi
 * cards are wired together.
 *
 * Composition lives here rather than in the room page so the route, the lobby
 * and the in-call surface share one instance and one lifecycle. The important
 * thing this layer adds over wiring the hooks by hand is **outbound track
 * arbitration**: at any moment exactly one of three things is what other
 * participants see from you, and that choice has to be identical for the mesh,
 * the self-view, and the compositing decision — otherwise the presenter sees
 * something nobody else does.
 *
 * The lobby is a socket gate, not a separate screen: `joined` is false until
 * "Join now", so the socket does not exist and this client is not in the
 * roster while devices are being chosen.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DEFAULT_USER_SETTINGS, parseCardSpec, type CardPosition, type CardSpec, type UserSettings } from '@stash/card-spec';
import { analyzeSpeechContext, type MeetingParticipant, type SignalPayload } from '@stash/meeting-spec';
import { useVaultIdentity } from '@/app/auth/useVaultIdentity';
import { glossaryTerms } from '@/lib/vaultGlossary';
import { trackEvent } from '@/lib/analytics';
import { isDemoSession } from '@/lib/auth';
import { useMeetingVault } from './hooks/useMeetingVault';
import { useAuth } from '@/app/auth/AuthContext';
import { getApiClient } from '@/lib/api';
import { vaultRequest } from '@/lib/vaults';
import { useLocalMedia } from './hooks/useLocalMedia';
import { useMeetingSocket, type JoinIntent } from './hooks/useMeetingSocket';
import { useWebRtcMesh, type MeshEvent, type PeerMap } from './hooks/useWebRtcMesh';
import { useScreenShare } from './hooks/useScreenShare';
import { useAudioLevel, useRemoteLevels } from './hooks/useAudioLevel';
import { useStashLiveCards } from './hooks/useStashLiveCards';
import { useCaptionBroadcast, captionsSupported } from './hooks/useCaptionBroadcast';
import { useMeetingClock } from './hooks/useMeetingClock';

export type Panel = 'none' | 'people' | 'chat' | 'cards';

export interface MeetingContextValue {
  /* ---- identity & lifecycle ---- */
  /** False until "Join now"; the socket does not exist before it. */
  layout: "speaker"|"grid";
  setLayout: (layout:"speaker"|"grid")=>void;
  requireApproval: boolean;
  setRequireApproval: (enabled: boolean) => void;
  joined: boolean;
  setJoined: (v: boolean) => void;
  displayName: string;
  setDisplayName: (v: string) => void;
  code: string | null;
  status: ReturnType<typeof useMeetingSocket>['status'];
  selfId: string | null;
  isHost: boolean;
  canPresent: boolean;
  setCoHost: (id: string, enabled: boolean) => void;
  hostId: string | null;
  joinedAt: number;
  elapsedMs: number;
  /** Everyone else in the room, in join order. */
  participants: MeetingParticipant[];
  /** Roster including self, with live self state. */
  roster: MeetingParticipant[];
  waitingForHost: boolean;
  pendingJoiners: { id: string; name: string }[];
  failure: { code: string; message: string } | null;
  endedBy: string | null;
  mutedByHost: boolean;
  clearMuteRequest: () => void;

  /* ---- local media ---- */
  media: ReturnType<typeof useLocalMedia>;
  share: ReturnType<typeof useScreenShare>;
  micLevel: { level: number; speaking: boolean };
  remoteLevels: Record<string, { level: number; speaking: boolean }>;
  peerStreams: PeerMap;
  /** Per-peer streams with any card composited over them, for remote tiles. */
  composites: Record<string, { stream: MediaStream | null; card: CardSpec | null }>;
  selfState: MeetingParticipant['state'];
  setMicOn: (on: boolean) => void;
  setCamOn: (on: boolean) => void;
  toggleShare: () => void;

  /* ---- Orumi ---- */
  stash: ReturnType<typeof useStashLiveCards>;
  vault: ReturnType<typeof useMeetingVault>;
  sessionContext: {
    roomCode?: string;
    mode: 'meeting';
    speakerName: string;
    speakerRole: 'host' | 'guest';
    participants: Array<{ name: string; role: 'host' | 'guest' }>;
    recentCaptions: Array<{ speaker: string; text: string; at: number }>;
    speechBrief?: {
      topics: string[];
      entities: string[];
      metrics: string[];
      decisions: string[];
      openQuestions: string[];
      digest: string;
    };
  };
  sketches: Record<string, MeetingSketch>;
  publishSketch: (sketch: MeetingSketch | null) => boolean;
  /** The stream other participants receive. */
outbound: MediaStream | null;
  /**
   * What the self tile renders. Deliberately the RAW camera, never the
   * composited stream.
   *
   * These used to be the same object, on the theory that a presenter should see
   * exactly what the room sees. That is right in principle and wrong in
   * practice: it puts the presenter's only view of themselves behind the entire
   * compositing pipeline, so any fault in that pipeline — a card whose raster
   * goes wrong, a tainted canvas, a backdrop that overdraws — takes away the
   * one thing the presenter must never lose. The card is previewed properly in
   * the cards rail, which renders the real `GlassCard` at full size instead of
   * shrinking it into a video frame.
   */
  preview: MediaStream | null;
  compositing: boolean;
  compositorError: string | null;
  /** Non-fatal mesh notice, e.g. a peer that could not be reached. */
  connectionWarning: string | null;
  /** The card's on-air position. Mirrors `UserSettings.position`. */
  cardPosition: CardPosition;
  setCardPosition: (p: CardPosition) => void;
  /** Whether Orumi generates from everything you say. */
  /** The card on air, whichever peer owns it. */
  activeCard: { card: CardSpec; ownerId: string; ownerName: string; isSelf: boolean } | null;
  /** Clears the card off air. Only meaningful for the owner's own card. */
  dismissCard: () => void;

  /* ---- room features ---- */
  panel: Panel;
  setPanel: (p: Panel) => void;
  chat: ReturnType<typeof useMeetingSocket>['chat'];
  captions: ReturnType<typeof useMeetingSocket>['captions'];
  captionsOn: boolean;
  setCaptionsOn: (on: boolean) => void;
  /** Independent toggle for on-device live speech context tracking (works with captions off). */
  contextOn: boolean;
  setContextOn: (on: boolean) => void;
  /** True when this browser can transcribe locally; captions need it. */
  captionsSupported: boolean;
  /** Set when captions were requested but the recogniser failed. */
  captionError: string | null;
  roomCards: ReturnType<typeof useMeetingSocket>['cards'];
  reactions: ReturnType<typeof useMeetingSocket>['reactions'];
  unread: number;
  clearUnread: () => void;

  /* ---- actions ---- */
  sendChat: (text: string) => void;
  sendReaction: (emoji: string) => void;
  sendCaption: (text: string, final: boolean) => void;
  admit: (id: string) => void;
  deny: (id: string) => void;
  removeParticipant: (id: string) => void;
  requestMute: (id: string) => void;
  leave: () => void;
  endMeeting: () => void;
  prepareAndEndMeeting: () => Promise<void>;
  meetingDraftId: string | null;
}

const MEETING_CONTEXT_KEY = Symbol.for('orumi.meeting.context');
const globalCtxStore = globalThis as unknown as Record<symbol, ReturnType<typeof createContext<MeetingContextValue | null>> | undefined>;
const MeetingContext = (globalCtxStore[MEETING_CONTEXT_KEY] ??= createContext<MeetingContextValue | null>(null));

export function useMeetingContext(): MeetingContextValue {
  const ctx = useContext(MeetingContext);
  if (!ctx) throw new Error('useMeetingContext must be used inside <MeetingProvider>');
  return ctx;
}

const NAME_KEY = 'stash_meeting_name';

function loadName(): string {
  try {
    const stored = localStorage.getItem(NAME_KEY)?.trim();
    if (stored && stored !== 'Local Dev') return stored;
  } catch {
    /* private mode */
  }
  return '';
}

function persistName(name: string): void {
  try {
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  } catch {
    /* private mode */
  }
}

export interface MeetingProviderProps {
/**
   * How this client claims the room.
   *
   * `enter` is the default and the important one: a link's code may or may not
   * still be live, so join it if it is and start it if it is not. Hardcoding
   * `create` here is what made every shared link silently mint a brand-new
   * meeting under a different code.
   */
  intent: { mode: 'create' | 'enter' | 'join'; code: string; lockOnJoin?: boolean };
  /** True while host auth is still settling; lobby renders while the socket waits. */
  authLoading?: boolean;
  children: ReactNode;
}

export function MeetingProvider({ intent, authLoading = false, children }: MeetingProviderProps) {
  const { getAccessToken, session } = useAuth();

  const [displayName, setDisplayNameState] = useState<string>(() => loadName());
  const [joined, setJoined] = useState(false);
  const [layout,setLayout]=useState<"speaker"|"grid">("speaker");
  const [requireApproval,setRequireApproval]=useState(intent.lockOnJoin ?? false);
  const [joinedAt, setJoinedAt] = useState(0);
  const [panel, setPanel] = useState<Panel>('none');
  const [captionsOn, setCaptionsOnState] = useState(false);
  const [contextOn, setContextOnState] = useState<boolean>(() => {
    try { return localStorage.getItem('orumi.contextOn') === '1'; } catch { return false; }
  });
  const [localContextLog, setLocalContextLog] = useState<Array<{ speaker: string; text: string; at: number }>>([]);
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [mutedByHost, setMutedByHost] = useState(false);
  const [connectionWarning, setConnectionWarning] = useState<string | null>(null);

  const effectiveName = displayName;

  useEffect(() => {
    if (displayName || !session || isDemoSession(session)) return;
    const suggested = session.user.name?.trim() || session.user.email.split('@')[0]?.trim() || '';
    if (suggested) setDisplayNameState(suggested);
  }, [displayName, session]);

  const setDisplayName = useCallback((v: string) => {
    setDisplayNameState(v);
    persistName(v);
  }, []);

const joinIntent = useMemo<JoinIntent>(() => {
    const name = effectiveName || 'Guest';
    if (intent.mode === 'enter') return { mode: 'enter', name, code: intent.code };
    if (intent.mode === 'join') return { mode: 'join', name, code: intent.code };
    return { mode: 'create', name, code: intent.code, lockOnJoin: requireApproval };
  }, [intent, effectiveName, requireApproval]);

  /* ------------------------------------------------------------------ */
  /* Media                                                              */
  /* ------------------------------------------------------------------ */

  // Devices open in the lobby so a presenter can see themselves before
  // committing to the call. Holding a camera open before "Join now" is also
  // what makes the pre-join meter meaningful.
  const media = useLocalMedia();
  const share = useScreenShare();
  const levelSource = useMemo(() => media.micTrack ? new MediaStream([media.micTrack]) : null, [media.micTrack]);
  const micLevel = useAudioLevel(levelSource, { enabled: media.micOn });

  /* ------------------------------------------------------------------ */
  /* Signalling                                                         */
  /* ------------------------------------------------------------------ */

  const broadcastRef = useRef<(spec: CardSpec, topic?: string, askedAt?: number) => void>(() => {});
  const clearRef = useRef<() => void>(() => {});
  // The socket can receive signalling frames before the mesh exists.
  const meshSignalRef = useRef<(from: string, data: SignalPayload) => void>(() => {});

  const socket = useMeetingSocket({
    intent: joinIntent,
    enabled: joined && !authLoading,
    getAuthToken: getAccessToken,
    onSignal: (from, data) => meshSignalRef.current(from, data),
  });

  const canPresent = socket.isHost || socket.isCoHost;
  const vaultSeat = joined && canPresent && socket.status === 'open' ? socket.vaultSeat : null;
  const vaultIdentity = useVaultIdentity(!!vaultSeat || intent.mode === "create");

  const sessionContext = useMemo(() => {
    const speakerName = effectiveName?.trim() || (socket.isHost ? 'Host' : 'Participant');
    const speakerRole: 'host' | 'guest' = socket.isHost ? 'host' : 'guest';
    const participants: Array<{ name: string; role: 'host' | 'guest' }> = [
      { name: speakerName, role: speakerRole },
      ...socket.participants
        .filter((p) => p.name !== speakerName)
        .slice(0, 11)
        .map((p) => ({ name: p.name, role: p.role })),
    ];
    // Only log/consume live speech into sessionContext/speechBrief when Context tracking is explicitly ON.
    // Merges the shared room context pool (silent context lines from all participants + finalized captions),
    // live finalized captions (for older engines), and local on-device utterances with 5s dedupe.
    const finalizedCaptions = contextOn
      ? (() => {
          const candidates = [
            ...socket.contextPool.map((c) => ({ speaker: c.name, text: c.text, at: c.at })),
            ...socket.captions
              .filter((c) => c.final && c.text.trim())
              .map((c) => ({ speaker: c.name, text: c.text, at: c.at })),
            ...localContextLog,
          ].sort((a, b) => a.at - b.at);
          const deduped: Array<{ speaker: string; text: string; at: number }> = [];
          for (const item of candidates) {
            const cleanText = item.text.trim();
            if (!cleanText) continue;
            const norm = cleanText.toLowerCase();
            const isDup = deduped.some(
              (prev) => prev.speaker === item.speaker && prev.text.toLowerCase() === norm && Math.abs(item.at - prev.at) < 5000,
            );
            if (!isDup) deduped.push({ speaker: item.speaker, text: cleanText, at: item.at });
          }
          return deduped.slice(-30);
        })()
      : [];
    const recentCaptions = finalizedCaptions.slice(-10);
    const speechBrief = contextOn
      ? analyzeSpeechContext(
          finalizedCaptions,
          [
            'Orumi',
            speakerName,
            ...participants.map((p) => p.name),
          ],
        )
      : undefined;
    return {
      roomCode: intent.code,
      mode: 'meeting' as const,
      speakerName,
      speakerRole,
      participants,
      recentCaptions,
      ...(speechBrief?.digest ? { speechBrief } : {}),
    };
  }, [intent.code, effectiveName, socket.isHost, socket.participants, socket.contextPool, socket.captions, contextOn, localContextLog]);

  const vault = useMeetingVault(vaultSeat, canPresent || (intent.mode === "create" && !socket.selfId) ? vaultIdentity.owner : undefined, vaultIdentity.token, sessionContext);

  const trackedJoinRef = useRef<string | null>(null);
  useEffect(() => {
    if (!joined || socket.status !== 'open' || !socket.selfId || !socket.code) return;
    const key = `${socket.roomId ?? socket.code}:${socket.selfId}`;
    if (trackedJoinRef.current === key) return;
    trackedJoinRef.current = key;
    trackEvent('room_joined', {
      role: socket.isHost ? 'host' : 'guest',
      room_code: socket.code,
    });
  }, [joined, socket.status, socket.selfId, socket.roomId, socket.code, socket.isHost]);
  // Adaptive Deepgram keyterm refresh mid-call: boost newly spoken client/product entities automatically.
  const speechTerms = useMemo(
    () => Array.from(new Set([
      'Orumi',
      ...(effectiveName?.trim() ? [effectiveName.trim()] : []),
      ...(sessionContext.speechBrief?.entities ?? []),
      ...(sessionContext.speechBrief?.topics ?? []).filter((t) => t.length >= 4),
      ...glossaryTerms(vaultIdentity.owner, vault.selected?.id),
      ...vault.speechTerms,
    ])),
    [effectiveName, sessionContext.speechBrief, vaultIdentity.owner, vault.selected?.id, vault.speechTerms],
  );
  const stash = useStashLiveCards({
    privateAsk: vault.privateAsk,
    speechTerms,
    canPresent,
    privateScope: vault.scope,
    roomCode: intent.code,
    speechToken: socket.status === "open" ? socket.speechToken : null,
    roomCards: socket.cards,
    active: joined && socket.status === 'open',
    micSpeaking: micLevel.speaking,
    speechTrack: media.micOn ? media.micTrack : null,
    preferSpeechTrack: !!media.selectedMicId && media.selectedMicId !== "default",
    participantNames: socket.participants.map(participant => participant.name),
    sessionContext,
    getAccessToken,
    userId: session?.user.id,
    settings,
    onBroadcast: (spec, topic, askedAt) => broadcastRef.current(spec, topic, askedAt),
    onCleared: () => clearRef.current(),
  });

  useEffect(() => {
    broadcastRef.current = (spec, topic, askedAt) => {
      if (!canPresent || spec.visibility === 'private') return;
      socket.send({ t: 'card', card: spec, topic, askedAt });
    };
    clearRef.current = () => {
      if (canPresent) socket.send({ t: 'card-cleared' });
    };
  }, [socket.send, canPresent]);

  // Share Vault charts, tables, and grounded answers with the meeting room (keep private greetings/clarifications local).
  const vaultRoomSentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!socket.selfId || !canPresent) { vaultRoomSentRef.current = null; return; }
    const answer = vault.answer;
    if (answer && answer.card.visibility !== 'private') {
      const signature = JSON.stringify([
        answer.card.id,
        answer.card.revision,
        answer.card.roomPlacement,
        answer.card.roomPresentation,
        answer.card.roomScale,
        answer.card.insightPlacement,
        answer.card.insightPresentation,
        answer.card.insightScale,
        answer.card.insightHidden,
      ]);
      if (vaultRoomSentRef.current !== signature) {
        vaultRoomSentRef.current = signature;
        socket.send({
          t: 'card',
          card: answer.card,
          topic: vault.question ?? answer.card.title,
          askedAt: vault.archiveCards.get(answer.card.id)?.askedAt,
          ...(answer.visualization ? { visualization: answer.visualization } : {}),
          ...(answer.companion ? { companion: answer.companion } : {}),
        });
      }
      return;
    }
    if (!answer && vaultRoomSentRef.current) {
      vaultRoomSentRef.current = null;
      socket.send({ t: 'card-cleared' });
    }
  }, [canPresent, socket.selfId, socket.send, vault.answer, vault.question]);

  /* ------------------------------------------------------------------ */
  /* Orumi -> outbound track arbitration                           */
  /* ------------------------------------------------------------------ */

  const cameraTrack = media.camOn ? media.cameraTrack : null;
  const micTrack = media.micTrack;

  /**
   * What leaves this browser.
   *
   * Always the raw camera. The card travels as data over the signalling
   * socket and is rendered as a movable DOM layer by each receiver, so the
   * presenter's camera and a card can never interfere with each other. Baking
   * the card in was inherited from the extension, where injecting into somebody
   * else's browser was the only option available.
   */
  const outbound = useMemo<MediaStream | null>(() => {
    if (!joined) return null;
    const tracks = [micTrack, cameraTrack].filter((t): t is MediaStreamTrack => !!t && t.readyState !== 'ended');
    return tracks.length > 0 ? new MediaStream(tracks) : null;
  }, [joined, micTrack, cameraTrack]);

  /**
   * The self tile's stream: the camera, straight from the device.
   *
   * Built here rather than in the compositor so it is structurally impossible
   * for a compositing fault to reach the presenter's own view. A new stream
   * object per render is fine — `MeetingTile` reassigns `srcObject` and calls
   * `play()`, and the camera track identity never changes.
   */
  const preview = useMemo<MediaStream | null>(() => {
    const tracks = [micTrack, cameraTrack].filter((t): t is MediaStreamTrack => !!t && t.readyState !== 'ended');
    return tracks.length > 0 ? new MediaStream(tracks) : null;
  }, [micTrack, cameraTrack]);

  /* ------------------------------------------------------------------ */
  /* Mesh                                                               */
  /* ------------------------------------------------------------------ */

  const meshEventRef = useRef<(e: MeshEvent) => void>(() => {});
  useEffect(() => {
    meshEventRef.current = (event: MeshEvent) => {
      if (event.type === 'peer-failed') {
        setConnectionWarning('Someone in this meeting could not be reached.');
        return;
      }
      if (event.type === 'media-error') {
        // A single ICE hiccup is noise; surfacing each one would flash a banner
        // every few seconds on a flaky network.
        setConnectionWarning('A connection is having trouble. Still negotiating.');
        return;
      }
      if (event.type === 'peer-connected') setConnectionWarning(null);
    };
  }, []);

  const sendSignal = useCallback(
    (to: string, data: SignalPayload) => socket.send({ t: 'signal', to, data }),
    [socket.send],
  );

  const mesh = useWebRtcMesh({
    rtc: socket.rtc,
    selfId: socket.selfId,
    participants: socket.participants,
    outbound,
    screenTrack: share.track,
    sendSignal,
    onEvent: (e) => meshEventRef.current(e),
  });

  meshSignalRef.current = mesh.handleSignal;

  /* ------------------------------------------------------------------ */
  /* Presence                                                           */
  /* ------------------------------------------------------------------ */

  const selfState = useMemo<MeetingParticipant['state']>(
    () => ({
      micOn: media.micOn,
      camOn: media.camOn,
      sharing: !!share.track,
      captionsOn,
      handRaised: false,
    }),
    [media.micOn, media.camOn, share.track, captionsOn],
  );

  useEffect(() => {
    if (!joined || socket.status !== 'open') return;
    socket.send({ t: 'state', state: selfState });
  }, [joined, selfState, socket.status, socket.selfId, socket.send]);

  // Mute automatically when the host asks, then stop nagging about it once the
  // host's request clears (they can send another).
  useEffect(() => {
    if (!socket.muteRequestedBy) {
      setMutedByHost(false);
      return;
    }
    setMutedByHost(true);
    if (media.micOn) media.setMicOn(false);
  }, [socket.muteRequestedBy, media.micOn, media]);

  const clock = useMeetingClock(joinedAt);

  // Stamp the start of the call the moment the server says we are in.
  const joinedRef = useRef(joinedAt);
  joinedRef.current = joinedAt;
  useEffect(() => {
    if (joinedRef.current === 0 && socket.status === 'open') setJoinedAt(Date.now());
  }, [socket.status]);

  /* ------------------------------------------------------------------ */
  /* Settings from the account                                          */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const api = getApiClient(getAccessToken);
        const me = await api.getMe();
        if (!cancelled && me.settings) setSettings(me.settings);
      } catch {
        // Defaults are correct and safe; a settings fetch must never block a call.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getAccessToken]);

  /* ------------------------------------------------------------------ */
  /* Levels                                                             */
  /* ------------------------------------------------------------------ */

  const levelStreams = useMemo(() => {
    const map: Record<string, MediaStream | null> = {};
    for (const [id, entry] of Object.entries(mesh.peers)) map[id] = entry?.stream ?? null;
    return map;
  }, [mesh.peers]);

  const remoteLevels = useRemoteLevels(levelStreams);

  /* ------------------------------------------------------------------ */
  /* Receiving-side cards                                               */
  /* ------------------------------------------------------------------ */

  // Cards in this room are movable DOM layers. Retain an empty compatibility
  // field without running a capture canvas for each remote participant.
  const composites = useMemo<MeetingContextValue["composites"]>(() => ({}), []);

  /* ------------------------------------------------------------------ */
  /* Derived room state                                                 */
  /* ------------------------------------------------------------------ */

  const roster = useMemo<MeetingParticipant[]>(() => {
    if (!socket.selfId) return socket.participants;
    const self: MeetingParticipant = {
      id: socket.selfId,
      name: effectiveName || 'You',
      role: socket.isHost ? 'host' : 'guest',
      coHost: socket.isCoHost,
      state: selfState,
      joinedAt: joinedAt || Date.now(),
    };
    return [self, ...socket.participants];
  }, [socket.selfId, socket.isHost, socket.isCoHost, socket.participants, selfState, joinedAt, effectiveName]);

  /**
   * The card the room is looking at.
   *
   * Broadcast metadata is the only way a remote participant can know that the
   * data now burned into their video of somebody else is Orumi output —
   * the pixels alone cannot say so. Their own video is the source of truth;
   * the room's newest validated broadcast is the fallback.
   */
  const activeCard = useMemo(() => {
    if (stash.card) {
      return { card: stash.card, ownerId: socket.selfId ?? 'self', ownerName: effectiveName || 'You', isSelf: true };
    }
    const names = new Map(roster.map((p) => [p.id, p.name]));
    for (let i = socket.cards.length - 1; i >= 0; i--) {
      const entry = socket.cards[i];
      const parsed = parseCardSpec(entry.card);
      if (!parsed.ok) continue;
      return {
        card: parsed.value,
        ownerId: entry.id,
        ownerName: names.get(entry.id) ?? entry.name,
        isSelf: false,
      };
    }
    return null;
  }, [stash.card, socket.cards, socket.selfId, roster, effectiveName]);

  /* ------------------------------------------------------------------ */
  /* Actions                                                            */
  /* ------------------------------------------------------------------ */

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      socket.send({ t: 'chat', text: trimmed });
    },
    [socket.send],
  );

  const sendReaction = useCallback((emoji: string) => socket.send({ t: 'reaction', emoji }), [socket.send]);

  const sendCaption = useCallback(
    (text: string, final: boolean) => socket.send({ t: 'caption', text, final }),
    [socket.send],
  );

  const setCaptionsOn = useCallback((on: boolean) => setCaptionsOnState(on), []);
  const setContextOn = useCallback((on: boolean) => {
    setContextOnState(on);
    try { localStorage.setItem('orumi.contextOn', on ? '1' : '0'); } catch { /* session only */ }
  }, []);

  /**
   * Device-side speech recognition shared cleanly between two independent toggles:
   * - `captionsOn` broadcasts live on-screen captions to the room (and the engine indexes final captions into the room context pool).
   * - `contextOn` contributes finalized speech silently to the room's shared context pool (zero Deepgram credits,
   *   works even while captions are hidden) and merges everyone's pooled speech into queries and the Live Context Board.
   */
  const selfSpeakerLabel = effectiveName?.trim() || (socket.isHost ? 'Host' : 'Participant');
  const sharedContextRef = useRef(socket.sharedContext);
  sharedContextRef.current = socket.sharedContext;
  useCaptionBroadcast({
    enabled: (captionsOn || (contextOn && captionsSupported())) && joined && stash.phase !== 'listening',
    onCaption: (text, final) => {
      if (captionsOn) socket.send({ t: 'caption', text, final });
      if (contextOn && final) {
        const clean = text.trim();
        if (!clean) return;
        setLocalContextLog((prev) => [...prev, { speaker: selfSpeakerLabel, text: clean, at: Date.now() }].slice(-30));
        if (!captionsOn && sharedContextRef.current) {
          socket.send({ t: 'context', text: clean });
        }
      }
    },
    onError: setCaptionError,
  });

  /**
   * Card position.
   *
   * Applied to the compositor immediately — this is a live presentation
   * choice, not a preference — and persisted so the next call starts where this
   * one ended. A failed persist is silent: the card still moves.
   */
  const setCardPosition = useCallback(
    (p: CardPosition) => {
      setSettings((prev) => ({ ...prev, position: p }));
      stash.updateOnAir({position:p,roomPlacement:undefined});
      void (async () => {
        try {
          const api = getApiClient(getAccessToken);
          const me = await api.updateSettings({ position: p });
          if (me.settings) setSettings(prev => ({...me.settings,position:prev.position}));
        } catch {
          /* the local value already took effect */
        }
      })();
    },
    [getAccessToken, stash.updateOnAir],
  );

  const toggleShare = useCallback(() => {
    if (share.track) share.stop();
    else void share.start();
  }, [share]);

  const dismissCard = useCallback(() => {
    stash.dismiss();
  }, [stash]);

  const admit = useCallback((id: string) => socket.send({ t: 'moderate', action: 'admit', id }), [socket.send]);
  const deny = useCallback((id: string) => socket.send({ t: 'moderate', action: 'deny', id }), [socket.send]);
  const removeParticipant = useCallback(
    (id: string) => socket.send({ t: 'moderate', action: 'remove', id }),
    [socket.send],
  );
  const requestMute = useCallback(
    (id: string) => socket.send({ t: 'moderate', action: 'mute-request', id }),
    [socket.send],
  );

  const leave = useCallback(() => {
    media.stop();
    share.stop();
    setCaptionsOn(false);
    stash.stopListening();
    socket.send({ t: 'leave' });
  }, [socket.send, media.stop, share.stop, stash.stopListening]);

  useEffect(() => {
    if (socket.status !== 'ended' && socket.error?.code !== 'denied') return;
    media.stop();
    share.stop();
    setCaptionsOn(false);
    stash.stopListening();
  }, [socket.status, socket.error?.code, media.stop, share.stop, stash.stopListening]);

  const endMeeting = useCallback(() => { socket.send({ t: 'end' }); }, [socket.send]);
  const localCards = useRef(new Map<string, { card: CardSpec; topic?: string; at: number; askedAt?: number }>());
  useEffect(() => { localCards.current.clear(); }, [intent.code]);
  useEffect(() => {
    const card = stash.card;
    if (card && !localCards.current.has(card.id)) {
      localCards.current.set(card.id, { card, topic: stash.cardTopic ?? undefined, at: Date.now(), askedAt: stash.askedAtByCard.get(card) });
    }
  }, [stash.card, stash.cardTopic, stash.askedAtByCard]);
  const [meetingDraftId, setMeetingDraftId] = useState<string | null>(null);
  const prepareAndEndMeeting = useCallback(async () => {
    if (!socket.isHost || !vaultSeat) throw new Error('Only the current host can save a meeting.');
    const cards = [...localCards.current.values(), ...vault.archiveCards.values()];
    const saved = await vaultRequest<{ id: string }>(vaultIdentity.token, '/meeting/archive', {
      method: 'POST', headers: { 'x-stash-vault-seat': vaultSeat }, body: JSON.stringify({ cards, prepare: true }),
    });
    setMeetingDraftId(saved.id);
    endMeeting();
  }, [socket.isHost, endMeeting, vaultSeat, vault.archiveCards, vaultIdentity.token]);

  const value = useMemo<MeetingContextValue>(
    () => ({
      layout,setLayout,requireApproval,setRequireApproval,endMeeting,prepareAndEndMeeting,meetingDraftId,
      joined,
      setJoined,
      displayName: effectiveName,
      setDisplayName,
      code: socket.code,
      status: socket.status,
      selfId: socket.selfId,
      isHost: socket.isHost,
      canPresent,
      setCoHost: (id: string, enabled: boolean) => socket.send({ t: 'moderate', action: enabled ? 'promote' : 'demote', id }),
      hostId: socket.hostId,
      joinedAt,
      elapsedMs: clock,
      participants: socket.participants,
      roster,
      waitingForHost: socket.waitingForHost,
      pendingJoiners: socket.pendingJoiners,
      failure: socket.error,
      endedBy: socket.endedBy,
      mutedByHost,
      clearMuteRequest: () => setMutedByHost(false),

      media,
      share,
      micLevel,
      remoteLevels,
      peerStreams: mesh.peers,
      composites,
      selfState,
      setMicOn: media.setMicOn,
      setCamOn: media.setCamOn,
      toggleShare,

      stash,
      vault,
      sessionContext,
      sketches: socket.sketches,
      publishSketch: sketch => socket.send({ t: 'sketch', sketch }),
      outbound,
      preview,
      compositing: !!stash.card,
      compositorError: null,
      connectionWarning,
      cardPosition: settings.position,
      setCardPosition,
      activeCard,
      dismissCard,

      panel,
      setPanel,
      chat: socket.chat,
      captions: socket.captions,
      captionsOn,
      setCaptionsOn,
      contextOn,
      setContextOn,
      captionsSupported: captionsSupported(),
      captionError,
      roomCards: socket.cards,
      reactions: socket.reactions,
      unread: socket.unread,
      clearUnread: socket.clearUnread,

      sendChat,
      sendReaction,
      sendCaption,
      admit,
      deny,
      removeParticipant,
      requestMute,
      leave,
    }),
    [
      layout,requireApproval,endMeeting,prepareAndEndMeeting,meetingDraftId,
      joined,
      effectiveName,
      setDisplayName,
      socket,
      joinedAt,
      clock,
      roster,
      mutedByHost,
      media,
      share,
      micLevel,
      remoteLevels,
      mesh.peers,
      selfState,
      toggleShare,
      stash,
      vault,
      sessionContext,
      socket.sketches,
      socket.send,
      outbound,
      preview,
      stash.card,
      connectionWarning,
      settings.position,
      setCardPosition,
      activeCard,
      dismissCard,
      panel,
      captionsOn,
      setCaptionsOn,
      contextOn,
      setContextOn,
      captionError,
      sendChat,
      sendReaction,
      sendCaption,
      admit,
      deny,
      removeParticipant,
      requestMute,
      leave,
    ],
  );

  return <MeetingContext.Provider value={value}>{children}</MeetingContext.Provider>;
}
