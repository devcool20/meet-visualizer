/**
 * Google Meet Add-on — Orumi In-Meeting Application.
 *
 * Runs inside Google Meet's Side Panel (`SIDE_PANEL`) or Main Stage (`MAIN_STAGE`).
 * Also runs seamlessly in standalone mode for local development and direct testing.
 *
 * Features:
 * - Real-time speech recognition & hold-to-talk voice capture
 * - Live CardSpec generation via Orumi Engine WebSocket
 * - Responsive GlassCard rendering with entity portrait images and topic recipes
 * - 1-Click "Promote to Main Stage" via Google Meet Add-ons SDK
 * - Live CoDoing state synchronization between all meeting participants
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { EASE, useReducedMotion } from '@/app/motion';
import { AudioLines, History, Mic, PanelTop, ScanLine } from 'lucide-react';
import './meet-addon.css';
import { CardPreview } from '@/app/components/CardPreview';
import type { CardSpec } from '@stash/card-spec';
import {
  meetAddonManager,
  type EffectiveFrameType,
  type MeetSessionState,
} from '@/lib/meet-addon-sdk';
import { getApiClient } from '@/lib/api';
import { useAuth } from '@/app/auth/AuthContext';
import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';

const QUICK_TOPICS = [
  { label: 'Ranbir Kapoor', prompt: 'Ranbir Kapoor' },
  { label: 'Q2 Revenue', prompt: 'our Q2 revenue is $240K with 40% growth' },
  { label: 'Fable 5', prompt: 'Fable 5 release date and features' },
  { label: 'Postgres vs Dynamo', prompt: 'Postgres vs DynamoDB trade-offs' },
  { label: 'Team Roster', prompt: 'team headcount and active roster' },
  { label: 'iPhone 16', prompt: 'iPhone 16 specifications' },
];

export default function MeetAddonApp() {
  const [searchParams] = useSearchParams();
  const { getAccessToken } = useAuth();

  const [sessionState, setSessionState] = useState<MeetSessionState>({
    isMeetContext: false,
    frameType: (searchParams.get('frame') as EffectiveFrameType) || 'STANDALONE',
  });

  const [engineStatus, setEngineStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [activeCard, setActiveCard] = useState<CardSpec | null>(null);
  const [cardHistory, setCardHistory] = useState<CardSpec[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);

  // 1. Initialize Google Meet Add-on SDK
  useEffect(() => {
    async function initSdk() {
      const state = await meetAddonManager.initialize();
      // If query param explicitly asks for a frame (e.g. testing main stage), honor it
      const frameQuery = searchParams.get('frame') as EffectiveFrameType | null;
      if (frameQuery) {
        state.frameType = frameQuery;
      }
      setSessionState(state);
    }
    void initSdk();

    // Listen for remote state updates broadcast by other participants in the call
    const unsubscribe = meetAddonManager.onRemoteCardUpdate((remoteState) => {
      if (remoteState.activeCard) {
        setActiveCard(remoteState.activeCard);
        setCardHistory((prev) => [remoteState.activeCard!, ...prev.filter((c) => c.id !== remoteState.activeCard!.id)]);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [searchParams]);

  // 2. Connect to Orumi Engine WebSocket
  useEffect(() => {
    const defaultEngineUrl = (import.meta.env.VITE_ENGINE_WS_URL || 'ws://localhost:5000').replace(/^http/, 'ws');
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      setEngineStatus('connecting');
      try {
        socket = new WebSocket(defaultEngineUrl);
        socketRef.current = socket;

        socket.onopen = () => {
          setEngineStatus('connected');
          setErrorMessage(null);
          socket?.send(
            JSON.stringify({
              t: 'hello',
              token: 'meet-addon-session',
              protocolVersion: 1,
            }),
          );
        };

        socket.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.t === 'show' && data.card) {
              setIsGenerating(false);
              setActiveCard(data.card);
              setCardHistory((prev) => [data.card, ...prev.filter((c) => c.id !== data.card.id)]);
              // Broadcast to other participants in Google Meet
              meetAddonManager.broadcastCard(data.card, 'Presenter', data.captureId);
            } else if (data.t === 'generating') {
              setIsGenerating(true);
            } else if (data.t === 'generate_failed') {
              setIsGenerating(false);
              setErrorMessage(data.message || 'Generation failed');
            }
          } catch (e) {
            console.warn('[Orumi Meet Add-on] Error handling message:', e);
          }
        };

        socket.onerror = () => {
          setEngineStatus('error');
        };

        socket.onclose = () => {
          setEngineStatus('error');
          reconnectTimer = setTimeout(connect, 3000);
        };
      } catch (err) {
        setEngineStatus('error');
        reconnectTimer = setTimeout(connect, 4000);
      }
    }

    connect();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, []);

  // 3. Speech Recognition Engine (Web Speech API)
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        const rec = new SpeechRecognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-US';

        rec.onresult = (event: any) => {
          let current = '';
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            current += event.results[i][0].transcript;
          }
          if (current.trim()) {
            setInterimTranscript(current);
          }
        };

        rec.onerror = (e: any) => {
          if (e.error !== 'no-speech') {
            console.warn('[Orumi Meet Add-on] Speech error:', e.error);
          }
        };

        rec.onend = () => {
          if (isListeningRef.current) {
            try {
              rec.start();
            } catch {}
          }
        };

        recognitionRef.current = rec;
      } catch (err) {
        console.warn('[Orumi Meet Add-on] Speech init error:', err);
      }
    }
  }, []);

  const handleGenerate = useCallback(
    async (text: string) => {
      const query = text.trim();
      if (!query) return;

      setIsGenerating(true);
      setErrorMessage(null);
      setInterimTranscript('');

      // Send via WebSocket to engine
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            t: 'generate',
            captureId: `cap_${Date.now()}`,
            text: query,
            ts: Date.now(),
          }),
        );
      } else {
        // Fallback: REST API
        try {
          const api = getApiClient(getAccessToken);
          const result = await api.generateCard(query, 'rehearsal');
          setIsGenerating(false);
          setActiveCard(result.card);
          setCardHistory((prev) => [result.card, ...prev.filter((c) => c.id !== result.card.id)]);
          meetAddonManager.broadcastCard(result.card, 'Presenter');
        } catch (err: any) {
          setIsGenerating(false);
          setErrorMessage(err?.message || 'Failed to generate card');
        }
      }
    },
    [getAccessToken],
  );

  const startListening = useCallback(() => {
    if (isListening) return;
    setIsListening(true);
    isListeningRef.current = true;
    setInterimTranscript('');
    setErrorMessage(null);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch {}
    }
  }, [isListening]);

  const stopListening = useCallback(() => {
    if (!isListeningRef.current) return;
    setIsListening(false);
    isListeningRef.current = false;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    if (interimTranscript.trim()) {
      void handleGenerate(interimTranscript);
    }
  }, [interimTranscript, handleGenerate]);

  // Global Keyboard Shortcuts (Hold Alt+Shift+Space or Hold Spacebar inside input)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        startListening();
      }
    }

    function handleKeyUp(e: KeyboardEvent) {
      if (isListeningRef.current && (e.code === 'Space' || !e.altKey || !e.shiftKey)) {
        stopListening();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [startListening, stopListening]);

  const handlePromoteToMainStage = async () => {
    const success = await meetAddonManager.promoteToMainStage();
    if (!success) {
      // In local dev, switch mode directly
      setSessionState((prev) => ({ ...prev, frameType: 'MAIN_STAGE' }));
    }
  };

  const isMainStage = sessionState.frameType === 'MAIN_STAGE';
  const reduceMotion = useReducedMotion();

  return (
    <div className="meet-addon" data-stage={isMainStage}>
      <header className="meet-addon-header">
        <div className="meet-addon-identity">
          <h1>Orumi</h1>
          <p>{sessionState.isMeetContext ? 'Google Meet' : 'Standalone'}
            {sessionState.isMeetContext && sessionState.meetingCode && <> · <code>{sessionState.meetingCode}</code></>}
          </p>
        </div>
        <div className="meet-addon-header-actions">
          <span className="meet-addon-status" data-connection={engineStatus} role="status">
            <i aria-hidden="true" />
            {engineStatus === 'connected' ? 'Connected' : engineStatus === 'error' ? 'Disconnected' : 'Connecting'}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={isMainStage
              ? () => setSessionState((prev) => ({ ...prev, frameType: 'SIDE_PANEL' }))
              : handlePromoteToMainStage}
          >
            <PanelTop aria-hidden="true" />
            {isMainStage ? 'Side view' : 'Expand to stage'}
          </Button>
        </div>
      </header>

      <main className="meet-addon-workspace">
        <section className="meet-addon-stage" aria-label="Meeting card" aria-busy={isGenerating}>
          <AnimatePresence initial={false} mode="wait">
            {isGenerating ? (
              <motion.div
                key="pending"
                initial={reduceMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.16 }}
                className="meet-addon-stage-message"
                role="status"
              >
                <AudioLines aria-hidden="true" />
                <h2>Preparing your card…</h2>
              </motion.div>
            ) : activeCard ? (
              <motion.div
                key={activeCard.id || activeCard.title}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE }}
                className="meet-addon-result"
              >
                <CardPreview spec={activeCard} maxWidth={isMainStage ? 358 : 280} />
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.14 }}
                className="meet-addon-stage-message"
              >
                <ScanLine aria-hidden="true" />
                <h2>Your answer appears here</h2>
                <p>Speak or type a topic to make a card.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <section className="meet-addon-controls" aria-label="Ask in this meeting">
          {errorMessage && <p className="meet-addon-error" role="alert">{errorMessage}</p>}
          {isListening && (
            <p className="meet-addon-listening" role="status">
              <AudioLines aria-hidden="true" />
              <span>{interimTranscript || 'Listening…'}</span>
            </p>
          )}
          <div className="meet-addon-action-row">
            <button
              type="button"
              className="meet-addon-speak"
              aria-pressed={isListening}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                startListening();
              }}
              onPointerUp={stopListening}
              onPointerCancel={stopListening}
              onLostPointerCapture={stopListening}
              onKeyDown={(event) => {
                if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                  event.preventDefault();
                  startListening();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  stopListening();
                }
              }}
              onBlur={stopListening}
            >
              <Mic aria-hidden="true" />
              <span>{isListening ? 'Release to generate' : 'Hold to speak'}</span>
              <kbd>Alt⇧Space</kbd>
            </button>
            {cardHistory.length > 0 && (
              <Button type="button" variant="outline" onClick={() => setShowHistory(!showHistory)}
                aria-expanded={showHistory} aria-controls={showHistory ? 'meet-addon-history' : undefined}>
                <History aria-hidden="true" />
                Cards ({cardHistory.length})
              </Button>
            )}
          </div>

          <form className="meet-addon-action-row" onSubmit={(event) => {
            event.preventDefault();
            if (manualInput.trim()) {
              void handleGenerate(manualInput);
              setManualInput('');
            }
          }}>
            <Input
              type="text"
              aria-label="Topic to generate a card"
              placeholder="Type a topic"
              value={manualInput}
              onChange={(event) => setManualInput(event.target.value)}
            />
            <Button type="submit" disabled={!manualInput.trim() || isGenerating}>Send</Button>
          </form>

          <div className="meet-addon-topics" aria-label="Example topics" role="group">
            {QUICK_TOPICS.map((topic) => (
              <button key={topic.label} type="button" onClick={() => void handleGenerate(topic.prompt)}>
                {topic.label}
              </button>
            ))}
          </div>
        </section>

        {showHistory && cardHistory.length > 0 && (
          <section className="meet-addon-history" id="meet-addon-history" aria-labelledby="meet-addon-history-label">
            <div className="meet-addon-history-header">
              <h2 id="meet-addon-history-label">Recent cards</h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowHistory(false)}>Close</Button>
            </div>
            <div className="meet-addon-history-grid">
              {cardHistory.map((card) => (
                <button
                  key={card.id || card.title}
                  type="button"
                  onClick={() => {
                    setActiveCard(card);
                    meetAddonManager.broadcastCard(card, 'Presenter');
                  }}
                >
                  <strong>{card.title}</strong>
                  {card.subtitle && <span>{card.subtitle}</span>}
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
