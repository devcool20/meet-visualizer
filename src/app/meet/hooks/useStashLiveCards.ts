import { correctedQuestion } from '../lib/correction';
/** Capture a spoken or typed prompt and relay its validated card to the room. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeVoiceTranscript, chooseVoiceAlternative } from '@stash/meeting-spec';
import { parseCardSpec, type CardSpec, type UserSettings } from '@stash/card-spec';
import { getApiClient, ApiError, type ApiCard, type ClientSessionContextPayload } from '@/lib/api';
import { getAnalyticsDistinctId } from '@/lib/analytics';
import { recordGeneratedCard } from '@/lib/rehearsal';
import { meetingApiBase } from '../lib/meeting-url';
import { clampCardScale, loadPreferredCardScale, savePreferredCardScale, type CardUpdate } from '../lib/card-layout';

import type { RoomCardEntry } from './useMeetingSocket';
import { canStreamSpeech, startDeepgramSpeech } from '../lib/deepgram-speech';

export type CardPhase = 'idle' | 'listening' | 'generating' | 'live' | 'failed' | 'unsupported';

const SPEECH_SILENCE_MS = 500;
const INITIAL_SILENCE_MS = 10_000;
const MIC_RETRY_MS = 2_400;
const RESULT_FLUSH_MS = 700;

/** Hard ceiling on one generation. Beyond this the placeholder goes to error. */
const GENERATE_TIMEOUT_MS = 25_000;

/** Don't show the "generating" placeholder until the wait is actually visible. */
const PLACEHOLDER_DELAY_MS = 250;

/** How long a failure stays in the card slot before clearing itself. */
const ERROR_VISIBLE_MS = 4_500;

const MAX_TOPIC_CHARS = 220;

export interface StashCardState {
  /** The card currently on air. */
  card: CardSpec | null;
  phase: CardPhase;
  /** Interim text while listening. */
  interim: string;
  /** The utterance that produced the live card. */
  lastPrompt: string | null;
  /** Failure detail when `phase === 'failed'`. */
  error: { code: string; message: string } | null;
}

export interface UseStashLiveCardsOptions {
  /** Auth token supplier from `useAuth`. */
  getAccessToken: () => Promise<string | null>;
  /** Mirrored to the room so other participants know a card went up. */
  onBroadcast: (spec: CardSpec, topic?: string, askedAt?: number) => void;
  /** Mirrored to the room when the card comes off air. */
  onCleared: () => void;
  /** Resolves once the compositor can accept a card. */
  settings: Pick<UserSettings, 'reducedMotion' | 'position' | 'autoDismissMs'>;
  userId?: string;
  active: boolean;
  micSpeaking?: boolean;
  speechTrack?: MediaStreamTrack | null;
  preferSpeechTrack?: boolean;
  participantNames?: string[];
  roomCode: string;
  roomCards?: RoomCardEntry[];
  speechTerms?: string[];
  speechToken?: string | null;
  canPresent?: boolean;
  privateScope?: string;
  privateAsk?: (text: string, signal: AbortSignal) => Promise<void>;
  /** Ephemeral meeting context (speaker, roster, recent finalized captions) forwarded for grounded dialogue. */
  sessionContext?: ClientSessionContextPayload;
  /** Injectable for tests. */
  RecognitionCtor?: SpeechRecognitionCtor;
}

export type SpeechRecognitionCtor = {
  new (): SpeechRecognitionLike;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

/** The slice of the Web Speech API this hook uses, declared locally. */
export interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  processLocally?: boolean;
  phrases?: { phrase: string; boost: number }[];
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort?(): void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
}

export interface SpeechRecognitionResultEventLike extends Event {
  results: {
    length: number;
    [index: number]: { isFinal: boolean; length?: number; [alternative: number]: { transcript: string; confidence: number } };
  };
}

export interface UseStashLiveCardsResult extends StashCardState {
  askedAtByCard: WeakMap<CardSpec, number>;
  voiceDraft: string | null;
  clearVoiceDraft: () => void;
  supported: boolean;
  cardTopic?: string;
  captureReady: boolean;
  speechProvider: 'deepgram' | 'browser';
  /** Begin listening. Safe to call when already listening. */
  startListening: () => void;
  toggleListening: () => void;
  stopListening: (submit?: boolean) => void;
  /** Generate from an explicit utterance (typed topic, library phrase, tests). */
  generateFrom: (text: string, opts?: { topicLabel?: string }) => Promise<CardSpec | null>;
  /** Put an existing card on air. */
  show: (spec: CardSpec, topic?: string) => void;
  /** Take the card off air. */
  dismiss: () => void;
  updateOnAir: (patch: CardUpdate) => void;
  /** Library cards, for the picker's quick list. */
  library: ApiCard[];
  savedCards: CardSpec[];
  libraryError: string | null;
  refreshLibrary: () => Promise<void>;
  language: string;
  setLanguage: (language: string) => void;
  speechNames: string;
  setSpeechNames: (value: string) => void;
}

function defaultRecognition(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : undefined;
}

/** Plain-language copy for the engine's generation failure codes. */
export function describeFailure(code: string): string {
  switch (code) {
    case 'no_provider':
      return 'No AI provider is configured. Add a key in Settings to generate cards live.';
    case 'rate_limited':
      return 'You are generating cards faster than the limit allows. Give it a moment.';
    case 'empty':
      return 'I could not find anything worth putting on screen for that.';
    case 'timeout':
      return 'The card engine took too long to answer.';
    case 'invalid_output':
      return 'The card engine returned something I could not read.';
    default:
      return 'Card generation failed. Try rephrasing, or pick a card from your library.';
  }
}

export async function generateGuestCard(
  text: string,
  signal: AbortSignal,
  history: string[],
  sessionContext?: ClientSessionContextPayload,
): Promise<{ card: unknown; provider?: string }> {
  const distinctId = getAnalyticsDistinctId();
  const response = await fetch(meetingApiBase() + "/api/demo/generate-card", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(distinctId ? { "X-PostHog-Distinct-Id": distinctId } : {}),
    },
    body: JSON.stringify({ transcript: text, history, sessionContext }),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, response.status === 429 ? "rate_limited" : "internal", result.message);
  return result;
}

export function useStashLiveCards(opts: UseStashLiveCardsOptions): UseStashLiveCardsResult {
  const RecognitionCtor = useMemo(
    () => opts.RecognitionCtor ?? defaultRecognition(),
    [opts.RecognitionCtor],
  );

  const [card, setCard] = useState<CardSpec | null>(null);
  const askedAtByCard = useRef(new WeakMap<CardSpec, number>());
  const memory = useRef(new Map<string, string>());
  const [savedCards, setSavedCards] = useState<CardSpec[]>([]);
  const remember = useCallback((card: CardSpec, topic = card.title) => {
    if (card.blocks.some(block => block.kind === 'status_list' && block.rows.some(row => row.text === 'Clarification needed'))) return;
    const details = card.blocks.flatMap(block => {
      if (block.kind === 'text') return block.paragraphs;
      if (block.kind === 'bullets') return block.items;
      if (block.kind === 'status_list') return block.rows.map(row => row.text);
      if (block.kind === 'bar_chart' || block.kind === 'line_chart') {
        return block.series.slice(0, 5).map(point => point.label + ': ' + point.value + (block.unit ?? ''));
      }
      if (block.kind === 'metric_row') return block.items.map(item => item.label + ': ' + item.value);
      return [];
    }).join(' ').slice(0, 150);
    const summary = [topic.slice(0, 100), card.title, card.subtitle, details].filter(Boolean).join(' | ').slice(0, 320);
    if (memory.current.get(card.id) === summary) return;
    setSavedCards(previous => [card, ...previous.filter(saved => saved.id !== card.id)].slice(0, 50));
    memory.current.set(card.id, summary);
    if (memory.current.size > 12) {
      const oldest = memory.current.keys().next().value;
      if (oldest !== undefined) memory.current.delete(oldest);
    }
  }, []);
  useEffect(() => {
    memory.current.clear();
    setSavedCards([]);
    return () => { memory.current.clear(); };
  }, [opts.roomCode]);
  useEffect(() => {
    for (const entry of opts.roomCards ?? []) {
      const parsed = parseCardSpec(entry.card);
      if (parsed.ok) remember(parsed.value, entry.topic);
    }
  }, [opts.roomCards, opts.roomCode, remember]);
  const lastPlacement = useRef<CardSpec["roomPlacement"]>(undefined);
  useEffect(()=>{ lastPlacement.current = undefined; }, [opts.roomCode]);
  const onAir = useRef<{ card: CardSpec; topic: string } | null>(null);
  const [phase, setPhase] = useState<CardPhase>('idle');
  const [captureReady, setCaptureReady] = useState(false);
  const [speechProvider, setSpeechProvider] = useState<'deepgram' | 'browser'>('browser');
  const [interim, setInterim] = useState('');
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [language, setLanguage] = useState("en-IN");
  const installedSpeechLanguage = useRef<string | null>(null);
  useEffect(() => {
    installedSpeechLanguage.current = null;
    if (!RecognitionCtor?.available) return;
    let active = true;
    void Promise.resolve().then(() => RecognitionCtor.available?.({ langs: [language], processLocally: true }))
      .then(status => { if (active && status === 'available') installedSpeechLanguage.current = language; })
      .catch(() => { /* Older browsers have no local recognizer. */ });
    return () => { active = false; };
  }, [RecognitionCtor, language]);
  const preferSpeechTrack = useRef(opts.preferSpeechTrack);
  preferSpeechTrack.current = opts.preferSpeechTrack;
  const sessionContextRef = useRef(opts.sessionContext);
  sessionContextRef.current = opts.sessionContext;
  const [voiceDraft, setVoiceDraft] = useState<string | null>(null);
  const speechTerms = useRef(opts.speechTerms ?? []);
  speechTerms.current = opts.speechTerms ?? [];
  const [speechNames, setSpeechNamesState] = useState(() => {
    try { return localStorage.getItem('stash:voice-names') ?? ''; } catch { return ''; }
  });
  const setSpeechNames = useCallback((value: string) => {
    setSpeechNamesState(value);
    try { localStorage.setItem('stash:voice-names', value); } catch { /* session only */ }
  }, []);
  const publishedVoiceCard = useRef<string | null>(null);
  const reviewVoice = useRef(false);
  const recentVoice = useRef<{ text:string; at:number } | null>(null);

  const [library, setLibrary] = useState<ApiCard[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  const presenter = useRef(opts.canPresent);
  presenter.current = opts.canPresent;
  const privateScope = useRef(opts.privateScope);
  privateScope.current = opts.privateScope;
  const stopCapture = useRef<((submit: boolean) => void) | null>(null);
  const micSpeaking = useRef(false);
  micSpeaking.current = !!opts.micSpeaking;
  const speechTrack = useRef(opts.speechTrack);
  speechTrack.current = opts.speechTrack;
  const participantNames = useRef(opts.participantNames);
  participantNames.current = opts.participantNames;
  const captureRef = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const placeholderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsRef = useRef(opts.settings);
  settingsRef.current = opts.settings;
  const callbacksRef = useRef({ onBroadcast: opts.onBroadcast, onCleared: opts.onCleared });
  callbacksRef.current = { onBroadcast: opts.onBroadcast, onCleared: opts.onCleared };
  const userIdRef = useRef(opts.userId);
  userIdRef.current = opts.userId;

  const clearTimers = useCallback(() => {
    for (const t of [placeholderTimerRef, timeoutRef]) {
      if (t.current) clearTimeout(t.current);
      t.current = null;
    }
  }, []);

  /* ------------------------------------------------------------------ */
  /* Generation                                                         */
  /* ------------------------------------------------------------------ */

  const generateFrom = useCallback(
    async (rawText: string, options: { topicLabel?: string; voice?: boolean } = {}): Promise<CardSpec | null> => {
      stopCapture.current?.(false);
      const text = (options.voice ? normalizeVoiceTranscript(rawText, speechTerms.current) : rawText.trim()).slice(0, MAX_TOPIC_CHARS);
      if (text.length < 2) {
        setPhase('failed');
        setError({ code: 'empty', message: 'Say or type a little more for me to work with.' });
        return null;
      }

      recentVoice.current = options.voice ? { text, at:performance.now() } : null;
      if (options.voice && reviewVoice.current) {
        reviewVoice.current = false;
        setVoiceDraft(text); setPhase('idle'); setInterim(''); return null;
      }
      setVoiceDraft(null);
      const scope = privateScope.current;
      const privateAtRequest = presenter.current === false;
      const previous = onAir.current;
      const history = Array.from(memory.current.values()).reverse();
      const corrected = opts.privateAsk ? null : correctedQuestion(text, previous ? [previous.topic, ...history] : history);
      const answersClarification = previous?.card.blocks.some(block =>
        block.kind === 'status_list' && block.rows.some(row => row.text === 'Clarification needed'),
      ) && text.length <= 65 && !/\?|^(?:what|where|which|how|who|why|when|show|compare)\b/i.test(text);
      const requestText = corrected ?? (answersClarification && previous
        ? `Question: ${previous.topic.slice(0, 125)}\nClarification: ${text}`
        : text);

      // A newer request supersedes an older one. Without this, two speakers
      // produce two cards and the slower one wins.
      const askedAt = Date.now();
      const capture = ++captureRef.current;
      inFlight.current?.abort();
      const request = new AbortController();
      inFlight.current = request;
      publishedVoiceCard.current = null;
      clearTimers();

      setPhase('generating');
      setError(null);
      setLastPrompt(text);

      placeholderTimerRef.current = setTimeout(() => {
        placeholderTimerRef.current = null;
        // Only surface the placeholder if we are still waiting on this capture.
        if (captureRef.current === capture) setPhase('generating');
      }, PLACEHOLDER_DELAY_MS);

      const requestStart = performance.now();
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        if (captureRef.current !== capture) return;
        if (opts.privateAsk) performance.measure('orumi.vault.timeout', {start:requestStart});
        captureRef.current++;
        request.abort();
        setPhase('failed');
        setError({ code: 'timeout', message: 'That took too long to put together. Try again.' });
      }, opts.privateAsk ? 30000 : GENERATE_TIMEOUT_MS);

      try {
        if (opts.privateAsk) {
          await opts.privateAsk(text, request.signal);
          if (captureRef.current === capture && scope === privateScope.current) {
            clearTimers();
            setPhase('idle');
            setInterim('');
            setLastPrompt(null);
          }
          return null;
        }
        const api = getApiClient(opts.getAccessToken);
        const token = await opts.getAccessToken();
        if (captureRef.current !== capture || scope !== privateScope.current) return null;
        const context = history;
        const result = token
          ? await api.generateCard(requestText, 'meeting', request.signal, context, sessionContextRef.current)
          : await generateGuestCard(requestText, request.signal, context, sessionContextRef.current);
        if (captureRef.current !== capture || scope !== privateScope.current) return null; // superseded

        clearTimers();

        // The engine's response is untrusted until `parseCardSpec` says so.
        const parsed = parseCardSpec(result.card);
        if (!parsed.ok) {
          setPhase('failed');
          setError({ code: 'invalid_output', message: 'That card came back malformed.' });
          return null;
        }

        const defaultPrivatePlacement =
          parsed.value.kindHint === 'conversation' || parsed.value.kindHint === 'clarify'
            ? { x: 0.5, y: 0.04 }
            : parsed.value.roomPlacement;
        const placed = {
          ...parsed.value,
          ...(privateAtRequest || presenter.current === false ? { visibility: 'private' as const } : {}),
          roomPlacement: lastPlacement.current ?? defaultPrivatePlacement ?? parsed.value.roomPlacement,
          roomScale: loadPreferredCardScale(),
          position: parsed.value.position ?? settingsRef.current.position,
        };
        onAir.current = { card: placed, topic: options.topicLabel ?? corrected ?? text };
        if (parsed.value.visibility !== 'private') {
          remember(placed, options.topicLabel ?? corrected ?? text);
        }
        publishedVoiceCard.current = options.voice ? placed.id : null;
        askedAtByCard.current.set(placed, askedAt);
        setCard(placed);
        setPhase('live');
        setInterim('');
        if (placed.visibility !== 'private') {
          callbacksRef.current.onBroadcast(placed, options.topicLabel ?? text, askedAt);
        }
        try {
          recordGeneratedCard(
            { title: placed.title, spec: placed, provider: result.provider ?? 'engine' },
            userIdRef.current,
          );
        } catch {
          /* the rehearsal log is a convenience, never a blocker */
        }
        return placed;
      } catch (err) {
        if (captureRef.current !== capture) return null;
        clearTimers();
        // `ApiError` carries the engine's own failure code (`no_provider`,
        // `rate_limited`, `empty`, …). Anything else is a transport problem,
        // and the two need different copy.
        if (err instanceof ApiError) {
          setPhase('failed');
          setError({ code: err.code, message: err.message || describeFailure(err.code) });
          return null;
        }
        setPhase('failed');
        setError({
          code: 'internal',
          message: err instanceof Error ? err.message : 'Could not reach the card engine.',
        });
        return null;
      } finally {
        if (inFlight.current === request) inFlight.current = null;
      }
    },
    [clearTimers, opts.getAccessToken, opts.privateAsk, remember],
  );

  /* ------------------------------------------------------------------ */
  /* Direct control                                                     */
  /* ------------------------------------------------------------------ */

  const show = useCallback((spec: CardSpec, topic?: string) => {
    // A card coming out of the library is authored by us, not the engine, but
    // the compositor still deserves a validated spec.
    const parsed = parseCardSpec(spec);
    if (!parsed.ok) {
      setPhase('failed');
      setError({ code: 'invalid_output', message: 'That card could not be shown.' });
      return;
    }
    setError(null);
    publishedVoiceCard.current = null;
    const placed = { ...parsed.value, ...(presenter.current === false ? { visibility: 'private' as const } : {}), roomPlacement:lastPlacement.current ?? parsed.value.roomPlacement, roomScale: loadPreferredCardScale() };
    onAir.current = { card: placed, topic: topic ?? placed.title };
    remember(placed, topic);
    stopCapture.current?.(false);
    captureRef.current++;
    inFlight.current?.abort();
    clearTimers();
    setCard(placed);
    setPhase('live');
    setLastPrompt(topic ?? placed.title);
    if (placed.visibility !== 'private') callbacksRef.current.onBroadcast(placed, topic ?? placed.title);
  }, [remember, clearTimers]);

  const updateOnAir = useCallback((patch: CardUpdate) => {
    if ("roomPlacement" in patch) lastPlacement.current = patch.roomPlacement;
    if ("roomScale" in patch && typeof patch.roomScale === 'number') savePreferredCardScale(clampCardScale(patch.roomScale));
    const current = onAir.current;
    if (!current) return;
    const next = { ...current.card, ...patch, revision: current.card.revision + 1 };
    onAir.current = { card: next, topic: current.topic };
    setCard(next);
    if (presenter.current !== false && next.visibility !== 'private') callbacksRef.current.onBroadcast(next, current.topic);
  }, []);

  const dismiss = useCallback(() => {
    stopCapture.current?.(false);
    captureRef.current++;
    inFlight.current?.abort();
    clearTimers();
    onAir.current = null;
    setCard(null);
    setPhase('idle');
    setError(null);
    setInterim('');
    setLastPrompt(null);
    callbacksRef.current.onCleared();
  }, [clearTimers]);

  /* ------------------------------------------------------------------ */
  /* Speech                                                             */
  /* ------------------------------------------------------------------ */

  const stopListening = useCallback((submit = false) => {
    stopCapture.current?.(submit);
  }, []);

  const startListening = useCallback(function startListening(browserOnly = false) {
    if (stopCapture.current) return;
    if (!browserOnly) {
      reviewVoice.current = false;
      recentVoice.current = null;
    }
    setVoiceDraft(null);
    const token = opts.speechToken;
    if (!browserOnly && token && canStreamSpeech()) {
      setError(null);
      setInterim('');
      setSpeechProvider('deepgram');
      setCaptureReady(false);
      setPhase('listening');
      let released = false;
      let stream: MediaStream | undefined;
      let stopStream: ((submit: boolean) => void) | undefined;
      const release = () => {
        released = true;
        stream?.getTracks().forEach(track => track.stop());
      };
      const stopPrivateCapture = (submit: boolean) => {
        if (stopStream && submit) {
          stopStream(true);
          release();
          return;
        }
        stopStream?.(false);
        release();
        stopCapture.current = null;
        setInterim('');
        setPhase(current => current === 'listening' ? 'idle' : current);
      };
      stopCapture.current = stopPrivateCapture;
      void (async () => {
        try {
          // This stream belongs only to Ask and is never added to the meeting.
          stream = await navigator.mediaDevices.getUserMedia({audio: true});
          if (released) { release(); return; }
          const track = stream.getAudioTracks()[0];
          if (!track) throw new Error('No microphone track');
          const combinedTerms = [...new Set([
            ...speechNames.split(/[,\n]/),
            ...(sessionContextRef.current?.speakerName ? [sessionContextRef.current.speakerName] : []),
            ...(participantNames.current ?? []),
            ...speechTerms.current,
          ].map(name => name.trim()).filter(Boolean))].slice(0, 80).map(name => name.slice(0, 48));
          const stop = startDeepgramSpeech({
            token, track, language: language === 'hi-IN' ? 'hi' : language,
            terms: combinedTerms,
            onReady: () => setCaptureReady(true),
            onTranscript: text => setInterim(normalizeVoiceTranscript(text, combinedTerms)),
            onComplete: (text) => {
              release();
              stopCapture.current = null;
              const normalized = normalizeVoiceTranscript(text, combinedTerms);
              if (normalized.length >= 2) void generateFrom(normalized, { voice: true });
              else {
                setPhase('failed');
                setError({ code: 'no-speech', message: 'No words came through. Try again or type your prompt.' });
              }
            },
            onError: (started) => {
              release();
              stopCapture.current = null;
              if (!started && RecognitionCtor) startListening(true);
              else {
                setPhase('failed');
                setError({ code: 'network', message: 'Deepgram disconnected. Try again or type your prompt.' });
              }
            },
          });
          stopStream = stop;
        } catch {
          release();
          if (stopCapture.current !== stopPrivateCapture) return;
          stopCapture.current = null;
          if (RecognitionCtor) startListening(true);
          else {
            setPhase('failed');
            setError({ code: 'audio-capture', message: 'Allow microphone access for Ask, or type your prompt.' });
          }
        }
      })();
      return;
    }
    if (!RecognitionCtor) {
      setPhase('unsupported');
      return;
    }
    setSpeechProvider('browser');
    setInterim('');
    setError(null);
    setCaptureReady(false);
    setPhase('listening');

    let rec: SpeechRecognitionLike | null = null;
    let restart: ReturnType<typeof setTimeout> | undefined;
    let flush: ReturnType<typeof setTimeout> | undefined;
    let stopping = false;
    let deadline = performance.now() + INITIAL_SILENCE_MS;
    let spoken = false;
    let micActivity = false;
    let triedOtherInput = false;
    let useTrack = !!(preferSpeechTrack.current && speechTrack.current?.enabled);
    let useLocal = installedSpeechLanguage.current === language;
    let startedAt = performance.now();
    let phrasesSupported = true;
    let speechEventsSeen = false;
    let inSpeech = false;
    // Committed segments survive when the browser recycles its recognition
    // connection. Each new connection starts its result list from scratch.
    let committed: { text: string; final: boolean }[] = [];
    let current: typeof committed = [];
    const textOf = () => [...committed, ...current].map(part => part.text).join(' ').trim();
    const fail = (code: string, message: string) => {
      cleanup();
      setPhase('failed');
      setError({ code, message });
    };
    const closeRecognizer = () => {
      if (!rec) return;
      const closing = rec;
      rec = null;
      closing.onend = closing.onresult = closing.onerror = null;
      try { if (closing.abort) closing.abort(); else closing.stop(); } catch { /* already ended */ }
    };
    const cleanup = () => {
      stopCapture.current = null;
      clearInterval(watch);
      clearTimeout(restart);
      clearTimeout(flush);
      closeRecognizer();
    };
    const retryInput = () => {
      if (triedOtherInput || (!useTrack && !speechTrack.current?.enabled)) return false;
      triedOtherInput = true;
      useTrack = !useTrack;
      setInterim('');
      reopen();
      return true;
    };
    const reopen = () => {
      closeRecognizer();
      clearTimeout(restart);
      setCaptureReady(false);
      spoken = false;
      micActivity = false;
      speechEventsSeen = false;
      inSpeech = false;
      startedAt = performance.now();
      deadline = startedAt + INITIAL_SILENCE_MS;
      restart = setTimeout(open, 80);
    };
    const complete = () => {
      const text = textOf();
      cleanup();
      if (text.length >= 2) {
        void generateFrom(text, { voice: true });
      } else {
        setPhase('failed');
        setError({
          code: 'no-speech',
          message: spoken || micActivity
            ? 'The microphone picked up sound, but no words came through. Try again or type the prompt.'
            : 'No microphone signal. Check the input in Room options.',
        });
      }
    };
    const markSpeech = () => {
      spoken = true;
      deadline = performance.now() + SPEECH_SILENCE_MS;
    };
    const stop = (submit: boolean) => {
      if (!submit) {
        cleanup();
        setInterim('');
        setPhase(p => p === 'listening' ? 'idle' : p);
        return;
      }
      if (stopping) return;
      stopping = true;
      clearTimeout(restart);
      if (current.length > 0 && current.every(part => part.final)) {
        complete();
        return;
      }
      if (rec) {
        // Ask the recognizer to finalize its last partial before submitting.
        flush = setTimeout(complete, RESULT_FLUSH_MS);
        try { rec.stop(); } catch { complete(); }
      } else complete();
    };
    const open = () => {
      try {
        const next = new RecognitionCtor();
        rec = next;
        next.continuous = true;
        next.interimResults = true;
        next.lang = language;
        if (useLocal) next.processLocally = true;
        next.maxAlternatives = 5;
        const names = [...new Set([
          ...speechNames.split(/[,\n]/),
          ...(participantNames.current ?? []),
          ...speechTerms.current,
        ].map(name => name.trim()).filter(Boolean))].slice(0, 30);
        const Phrase = (window as unknown as {
          SpeechRecognitionPhrase?: new (text: string, boost: number) => { phrase: string; boost: number };
        }).SpeechRecognitionPhrase;
        if (useLocal && phrasesSupported && Phrase && 'phrases' in next && names.length) {
          try { next.phrases = names.map(name => new Phrase(name, 5)); } catch { /* use alternatives */ }
        }
        const known = new Map(names.map(name => [name.toLocaleLowerCase(language), name]));
        next.onstart = () => { if (rec === next) setCaptureReady(true); };
        next.onspeechstart = () => {
          speechEventsSeen = true;
          inSpeech = true;
          markSpeech();
        };
        next.onspeechend = () => {
          speechEventsSeen = true;
          inSpeech = false;
          markSpeech();
        };
        next.onresult = (event) => {
          if (rec !== next) return;
          current = Array.from(event.results, result => {
            const alternatives = Array.from({ length: result.length ?? 1 }, (_, i) => result[i]?.transcript?.trim() ?? '');
            const primary = chooseVoiceAlternative(alternatives, speechTerms.current);
            // Prefer a known spelling if the recognizer heard it as an alternative
            // to a short phrase. Leave full questions and unrelated names alone.
            const match = primary.split(/\s+/).length <= 2
              ? alternatives.map(value => known.get(value.replace(/[.!?,]+$/, '').toLocaleLowerCase(language))).find(Boolean)
              : undefined;
            return { text: match ?? primary, final: result.isFinal };
          }).filter(part => part.text);
          if (current.length) markSpeech();
          setInterim(textOf());
        };
        next.onerror = ({ error }) => {
          if (rec !== next || error === 'aborted') return;
          if (error === 'no-speech') {
            if (!stopping && !textOf()) retryInput();
            return;
          }
          if (!stopping && !textOf() && useLocal && (error === 'language-not-supported' || error === 'network')) {
            useLocal = false;
            reopen();
            return;
          }
          if (!stopping && !textOf() && error === 'audio-capture' && retryInput()) return;
          if (error === 'phrases-not-supported' && phrasesSupported) {
            phrasesSupported = false;
            return; // The normal end handler reconnects without phrase bias.
          }
          fail(error, error === 'not-allowed'
            ? 'Allow microphone access to ask with voice.'
            : 'Speech recognition disconnected. Try again or type the prompt.');
        };
        next.onend = () => {
          if (rec !== next) return;
          rec = null;
          inSpeech = false;
          if (stopping) {
            complete();
            return;
          }
          if (spoken && !textOf() && retryInput()) return;
          committed = [...committed, ...current];
          current = [];
          restart = setTimeout(open, 100);
        };
        const track = speechTrack.current;
        if (useTrack && track?.enabled && track.readyState === 'live') next.start(track);
        else next.start();
      } catch {
        if (!retryInput()) fail('speech', 'Could not start listening. Try again or type the prompt.');
      }
    };
    const watch = setInterval(() => {
      if (stopping) return;
      micActivity ||= micSpeaking.current;
      const now = performance.now();
      // The room meter can confirm signal, but it cannot tell whether the
      // recognizer has decoded speech. Do not end capture on a meter dip.
      if (inSpeech || (textOf() && !speechEventsSeen && micSpeaking.current)) markSpeech();
      if (!spoken && micActivity && now - startedAt >= MIC_RETRY_MS && retryInput()) return;
      if (now >= deadline) {
        if (spoken) stop(true);
        else if (!retryInput()) complete();
      }
    }, 50);
    stopCapture.current = stop;
    open();
  }, [RecognitionCtor, generateFrom, language, speechNames, opts.speechToken]);

  useEffect(() => {
    if (!opts.active) stopCapture.current?.(false);
    return () => {
      if (opts.speechToken) stopCapture.current?.(false);
    };
  }, [opts.active, opts.speechToken]);

  useEffect(() => {
    return () => {
      captureRef.current++;
      inFlight.current?.abort();
      clearTimers();
      stopCapture.current?.(false);
      setPhase(current => current === 'generating' || current === 'listening' ? 'idle' : current);
      setInterim('');
      setLastPrompt(null);
    };
  }, [opts.privateScope, clearTimers]);
  useEffect(() => { reviewVoice.current = false; recentVoice.current = null; setVoiceDraft(null); }, [opts.privateScope]);

  const toggleListening = useCallback(() => {
    if (phase === 'listening') stopListening(true);
    else if (phase !== 'generating') startListening();
  }, [phase, startListening, stopListening]);

  const canStartShortcut = useRef(false);
  canStartShortcut.current = phase !== 'generating';
  useEffect(() => {
    if (!opts.active) return;
    let shift: string | null = null;
    let review = false;
    let startedHere = false;
    function down(event: KeyboardEvent) {
      if (event.repeat) return;
      if (event.key === 'Control' && shift) { review = true; return; }
      if (event.key !== 'Shift' || shift || event.altKey || event.metaKey) return;
      if (event.target instanceof HTMLElement &&
          event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]')) return;
      shift = event.code;
      review = event.ctrlKey;
      startedHere = !review && !stopCapture.current && canStartShortcut.current;
      if (startedHere) startListening();
    }
    function up(event: KeyboardEvent) {
      if (shift === null || event.code !== shift) return;
      shift = null;
      startedHere = false;
      if (review && stopCapture.current) reviewVoice.current = true;
      if (stopCapture.current) stopListening(true);
      else if (review && recentVoice.current && performance.now() - recentVoice.current.at < 15000) {
        setVoiceDraft(recentVoice.current.text);
      }
    }
    function reset() {
      shift = null;
      if (startedHere) stopListening(false);
      startedHere = false;
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
      reset();
    };
  }, [opts.active, startListening, stopListening]);

  /* ------------------------------------------------------------------ */
  /* Library                                                            */
  /* ------------------------------------------------------------------ */

  const refreshLibrary = useCallback(async () => {
    try {
      const api = getApiClient(opts.getAccessToken);
      const cards = await api.listCards({ status: 'approved' });
      setLibrary(cards);
      setLibraryError(null);
    } catch (err) {
      // A library failure must never block live generation — the room is still
      // fully usable with speech.
      setLibrary([]);
      setLibraryError(err instanceof Error ? err.message : 'Could not load your card library.');
    }
  }, [opts.getAccessToken]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  /**
   * A failed generation leaves an error placeholder in the card slot. It has to
   * leave on its own: a card-shaped "Card failed" that a presenter does not
   * know how to remove is worse than no card at all.
   */
  useEffect(() => {
    if (phase !== 'failed') return;
    const timer = setTimeout(() => {
      setPhase('idle');
      setError(null);
    }, ERROR_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    return () => {
      captureRef.current++;
      inFlight.current?.abort();
      clearTimers();
      stopCapture.current?.(false);
    };
  }, [clearTimers]);

  return {
    askedAtByCard: askedAtByCard.current,
    voiceDraft,
    clearVoiceDraft: () => setVoiceDraft(null),
    card,
    cardTopic: onAir.current?.topic,
    captureReady,
    speechProvider,
    phase,
    interim,
    lastPrompt,
    error,
    supported: !!RecognitionCtor || (!!opts.speechToken && canStreamSpeech()),
    startListening,
    toggleListening,
    stopListening,
    generateFrom,
    show,
    dismiss,
    updateOnAir,
    library,
    savedCards,
    libraryError,
    refreshLibrary,
    language,
    setLanguage,
    speechNames,
    setSpeechNames,
  };
}
