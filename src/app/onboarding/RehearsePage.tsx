import { Mic as PracticeMic } from "@/app/components/InkIcons";
/**
 * `/rehearse` — step 4 of 5 (plan §5.6).
 *
 * Full real-data pipeline: live camera preview, hold-to-talk speech recognition,
 * AI card generation grounded via Google Drive / Wikipedia, and pixel-perfect
 * over-the-shoulder presentation preview.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { parseCardSpec, type CardSpec } from "@stash/card-spec";
import { isAccountAuthEnabled, isGuestVaultEnabled } from "@/lib/env";
import { useVaultIdentity } from "../auth/useVaultIdentity";
import { vaultRequest, askVault, type Vault, type VaultAnswer } from "@/lib/vaults";
import { VaultAnswerView } from "../dashboard/VaultAnswerView";
import { CardLayer } from "../meet/components/CardLayer";
import { generateGuestCard } from "../meet/hooks/useStashLiveCards";
import { Button } from '@/app/components/ui/button';
import { useAuth } from '@/app/auth/AuthContext';
import { getDashboardApiClient, type ApiCard } from '@/lib/api';
import { hasChromeRuntime, probeExtensionPresence } from '@/lib/extension';
import { saveSetupStep, markRehearsed } from '@/lib/setup';
import { recordGeneratedCard } from '@/lib/rehearsal';
import { useHoldToTalk } from '@/app/hooks/useHoldToTalk';
import { Loader2 } from 'lucide-react';
import { OnboardingShell } from './OnboardingShell';
import { StepHeader } from './StepHeader';

type CameraState =
  | { phase: 'idle' }
  | { phase: 'requesting' }
  | { phase: 'granted' }
  | { phase: 'denied' }
  | { phase: 'not-readable' };

export default function RehearsePage() {
  const { getAccessToken } = useAuth();
  const navigate = useNavigate();
  const [camera, setCamera] = useState<CameraState>({ phase: 'idle' });
  const [cards, setCards] = useState<ApiCard[]>([]);
  const [extensionPresent, setExtensionPresent] = useState<boolean | null>(null);
  const [generatedCard, setGeneratedCard] = useState<{ spec: CardSpec; question?: string; vault?: VaultAnswer } | null>(null);
  const identity = useVaultIdentity(isGuestVaultEnabled() || isAccountAuthEnabled());
  const [vaults,setVaults] = useState<Vault[]>([]);
  const [vaultId,setVaultId] = useState("");
  const [sourceError,setSourceError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(()=>{
    if (!identity.owner) return;
    const request = new AbortController();
    vaultRequest<Vault[]>(identity.token,"",{signal:request.signal}).then(setVaults)
      .catch(()=>{if(!request.signal.aborted)setSourceError("Could not load vaults.")});
    return ()=>request.abort();
  },[identity.owner,identity.token]);
  useEffect(()=>()=>activeRequest.current?.abort(),[]);
  const [anyCardShown, setAnyCardShown] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [positionPreference, setPositionPreference] = useState<'auto' | 'right' | 'left'>('auto');
  const [effectiveSide, setEffectiveSide] = useState<'right' | 'left'>('right');
  const [isExpandedStage, setIsExpandedStage] = useState(true);

  useEffect(() => {
    setGeneratedCard(prev => prev ? {...prev,spec:{...prev.spec,roomPlacement:undefined}} : null);
    if (positionPreference === 'left') setEffectiveSide('left');
    else if (positionPreference === 'right') setEffectiveSide('right');
    else setEffectiveSide('right');
  }, [positionPreference]);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const h2t = useHoldToTalk();

  // Auto-request camera on mount and probe extension presence
  useEffect(() => {
    const api = getDashboardApiClient(getAccessToken);
    api.listCards({ status: 'approved' }).then(setCards).catch(() => setCards([]));
    if (hasChromeRuntime()) {
      probeExtensionPresence().then(setExtensionPresent);
    } else {
      setExtensionPresent(false);
    }

    void requestCameraAndMic();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAccessToken]);

  // When transcript becomes available and state is transcribing, generate.
  useEffect(() => {
    if (h2t.state.phase === 'transcribing' && h2t.transcript) {
      void generateFromTranscript(h2t.transcript);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h2t.state.phase, h2t.transcript]);

  const generateFromTranscript = useCallback(
    async (transcript: string) => {
      h2t.startGenerating();
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      const {signal} = controller;
      try {
        if (vaultId) {
          const answer = await askVault(identity.token,vaultId,transcript,{signal});
          if (signal.aborted) return;
          setGeneratedCard({spec:answer.card,question:transcript,vault:answer});
        } else {
          const result = isAccountAuthEnabled()
            ? await getDashboardApiClient(getAccessToken).generateCard(transcript,"rehearsal",signal)
            : await generateGuestCard(transcript,signal,[]);
          if (signal.aborted) return;
          const parsed = parseCardSpec(result.card);
          if (!parsed.ok) throw new Error("Invalid rehearsal card");
          setGeneratedCard({spec:parsed.value,question:transcript});
          recordGeneratedCard({title:parsed.value.title,spec:parsed.value,provider:result.provider??"Stash Live"});
        }
        setAnyCardShown(true);
        h2t.markShown();
      } catch (err: unknown) {
        if (signal.aborted) return;
        const code = (err as { code?: string })?.code ?? 'internal';
        h2t.markFailed(code);
      }
    },
    [getAccessToken, h2t, vaultId, identity.token],
  );

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  async function requestCameraAndMic(deviceId?: string) {
    setCamera({ phase: 'requesting' });
    try {
      // Stop any existing tracks before starting a new stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }

      const videoConstraints: MediaTrackConstraints = deviceId
        ? { deviceId: { exact: deviceId } }
        : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: true,
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : true,
            audio: true,
          });
        } catch {
          // If combined video+audio fails, request video-only so presenter is visible
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : true,
          });
        }
      }

      streamRef.current = stream;

      // Enumerate devices to populate camera selection dropdown
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const vDevices = devices.filter((d) => d.kind === 'videoinput');
        setVideoDevices(vDevices);
        const currentTrack = stream.getVideoTracks()[0];
        if (currentTrack) {
          const currentSettings = currentTrack.getSettings();
          if (currentSettings.deviceId) {
            setSelectedDeviceId(currentSettings.deviceId);
          }
        }
      } catch {
        // Enumerate optional
      }

      if (videoRef.current) {
        const el = videoRef.current;
        el.muted = true;
        el.defaultMuted = true;
        el.playsInline = true;
        el.srcObject = stream;
        try {
          await el.play();
        } catch {
          // Ignore
        }
      }

      // Initialize audio level meter if audio tracks exist
      try {
        if (stream.getAudioTracks().length > 0) {
          const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioContextClass) {
            const audioCtx = new AudioContextClass();
            audioCtxRef.current = audioCtx;
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              analyser.getByteFrequencyData(dataArray);
              let sum = 0;
              for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
              }
              const avg = sum / dataArray.length / 255;
              setAudioLevel(avg);
              animFrameRef.current = requestAnimationFrame(tick);
            };
            tick();
          }
        }
      } catch {
        // Audio metering optional
      }

      setCamera({ phase: 'granted' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotReadableError') {
        setCamera({ phase: 'not-readable' });
      } else {
        setCamera({ phase: 'denied' });
      }
    }
  }

  // Ensure the video element gets the stream when it mounts or phase updates
  useEffect(() => {
    if (camera.phase === 'granted' && videoRef.current && streamRef.current) {
      const el = videoRef.current;
      el.muted = true;
      el.defaultMuted = true;
      el.playsInline = true;
      if (el.srcObject !== streamRef.current) {
        el.srcObject = streamRef.current;
      }
      el.play().catch(() => {});
    }
  }, [camera.phase]);

  function simulateTrigger(card: ApiCard) {
    setGeneratedCard({ spec: card.spec });
    setAnyCardShown(true);
  }

  function handleContinue() {
    markRehearsed();
    saveSetupStep('meet');
    navigate('/setup/meet');
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = textInput.trim();
    if (!q) return;
    void generateFromTranscript(q);
    setTextInput('');
  }

  return (
    <OnboardingShell step={4} totalSteps={5} maxWidth={isExpandedStage ? 'max-w-7xl' : 'max-w-5xl'}>
      <StepHeader
        className="mb-6"
        step="Private rehearsal"
        title="Rehearsal studio"
        description="Turn on your camera, hold the key and ask a question. Your card appears beside you in the preview."
      />

      {/* Status strip */}
      <div className="telemetry mb-4 flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${extensionPresent ? 'bg-success' : 'bg-muted-subtle'}`} />
          Extension: {extensionPresent === null ? 'checking…' : extensionPresent ? 'paired' : 'virtual cam mode'}
        </span>
        <span>·</span>
        <span className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${camera.phase === 'granted' ? 'bg-success animate-pulse' : 'bg-warning'}`} />
          Camera &amp; Mic: {camera.phase === 'granted' ? 'active' : 'connecting…'}
        </span>
      </div>

      <div className="rehearsal-grid">
      {/* Presentation Stage Widescreen Container (Expanded Meeting View) */}
      <div className="flex flex-col items-center gap-3 mb-6 w-full">
        {/* Placement & Mode toolbar */}
        <div className="practice-setup flex flex-wrap items-center justify-between w-full gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-foreground">Position</span>
              <div className="inline-flex rounded-lg bg-accent p-0.5 border border-border-strong">
                {(['auto', 'right', 'left'] as const).map((pos) => (
                  <button
                    key={pos}
                    onClick={() => setPositionPreference(pos)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-all ${
                      positionPreference === pos
                        ? 'bg-foreground text-background shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {pos === 'auto' ? 'Auto' : pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera Switcher Dropdown */}
            {videoDevices.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-foreground">Camera</span>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => {
                    const devId = e.target.value;
                    setSelectedDeviceId(devId);
                    void requestCameraAndMic(devId);
                  }}
                  className="px-2 py-1 rounded-lg bg-accent border border-border-strong text-foreground text-xs font-sans max-w-[170px] truncate outline-none hover:bg-accent transition-colors"
                >
                  {videoDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            onClick={() => setIsExpandedStage((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent hover:bg-accent text-foreground border border-border-strong transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {isExpandedStage ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9L4 4m0 0l5 0M4 4l0 5m11-5l5 0m0 0l-5 5m5-5l0 5M9 15l-5 5m0 0l5 0m-5 0l0-5m16 5l-5-5m5 5l0-5m0 5l-5 0" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0-4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              )}
            </svg>
            {isExpandedStage ? 'Compact view' : 'Maximize meeting stage'}
          </button>
        </div>

        {/* Video Canvas Stage. `min-h` overrides the 16:9 ratio on narrow screens:
              at 390px the ratio alone yields a ~192px-tall stage, which cannot
              hold even one card legibly. */}
        <div
          data-practice-stage
          className="relative w-full transition-all duration-300 aspect-[4/3] sm:aspect-video sm:min-h-[28rem] rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center border border-border bg-background-sunken"
        >
          <video data-camera="self"
            ref={(el) => {
              videoRef.current = el;
              if (el && streamRef.current && el.srcObject !== streamRef.current) {
                el.srcObject = streamRef.current;
                el.play().catch(() => {});
              }
            }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              el.play().catch(() => {});
            }}
            muted
            playsInline
            autoPlay
            className="size-full -scale-x-100 object-cover"
          />
          {camera.phase !== 'granted' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground bg-background-sunken/90 z-10">
              <span className="text-sm">
                {camera.phase === 'requesting' && 'Connecting to your camera & microphone…'}
                {camera.phase === 'idle' && 'Click below to start your camera stream'}
                {camera.phase === 'denied' && 'Camera/microphone access was denied in browser permissions.'}
                {camera.phase === 'not-readable' &&
                  'Camera in use by another application. Close it and click retry.'}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => void requestCameraAndMic()} className="bg-accent text-foreground border-border-strong hover:bg-accent">
                  {camera.phase === 'requesting' ? 'Retrying…' : 'Start / Retry Camera'}
                </Button>
              </div>
            </div>
          )}

          {/* Live Audio Visualizer Overlay (bottom left of video) */}
          {camera.phase === 'granted' && (
            <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 px-3 py-1 rounded-full bg-black/60 backdrop-blur text-[11px] text-white border border-border font-mono">
              <span className="w-2 h-2 rounded-full bg-success" />
              <span>LIVE</span>
              <div className="flex items-center gap-0.5 ml-1">
                {[0.3, 0.6, 0.9].map((thresh, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      audioLevel > thresh * 0.4 ? 'bg-success' : 'bg-foreground/20'
                    }`}
                    style={{
                      height: `${Math.max(4, Math.min(14, audioLevel * 25 + (idx + 1) * 3))}px`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {generatedCard && <CardLayer
            cards={[{
              card:{...generatedCard.spec,position:effectiveSide},ownerId:"rehearsal",ownerName:"You",isSelf:true,
              prompt:generatedCard.question,
              renderContent:generatedCard.vault ? collapsed =>
                <VaultAnswerView answer={generatedCard.vault!} question={generatedCard.question} compact collapsed={collapsed}/> : undefined
            }]}
            camera={streamRef.current} handsEnabled={camera.phase==="granted"}
            onDismiss={()=>setGeneratedCard(null)}
            onUpdate={patch=>setGeneratedCard(prev=>prev?{...prev,spec:{...prev.spec,...patch}}:null)}
            seatId={null} drawingDock={null} publishSketch={()=>false}
          />}

          {/* HUD State Indicator */}
          {h2t.state.phase === 'generating' && (
            <div className="absolute right-4 top-4 z-20 flex items-center gap-2 rounded-xl border border-border bg-black/70 px-3 py-2 text-xs text-white backdrop-blur">
              <Loader2 className="size-3 animate-spin text-warning" strokeWidth={2.4} aria-hidden />
              <span>Preparing your card…</span>
            </div>
          )}

          {/* Preview Tag */}
          <div className="absolute bottom-3 right-3 z-10 text-[11px] px-2.5 py-1 rounded bg-black/60 backdrop-blur text-muted-foreground border border-border">
            {positionPreference === 'auto' ? `Auto-placed (${effectiveSide})` : `${positionPreference} shoulder`} · 16:9
          </div>
        </div>
      </div>

      <aside className="rehearsal-inputs">
      <label className="practice-source">Answer source
        <select value={vaultId} disabled={["listening","transcribing","generating"].includes(h2t.state.phase)}
          onChange={e=>{setGeneratedCard(null);setTextInput("");setVaultId(e.target.value)}}>
          <option value="">Public knowledge</option>
          {vaults.map(v=><option key={v.id} value={v.id}>{v.name} · Private</option>)}
        </select>
      </label>
      {sourceError && <p role="status">{sourceError}</p>}
      {/* Speech & Manual Interaction Controls */}
      <div className="flex flex-col items-center gap-4 mb-6">
        {/* Hold to talk button */}
        <div className="flex flex-col items-center gap-2">
          <Button
            size="lg"
            type="button"
            aria-pressed={h2t.state.phase === 'listening'}
            onPointerDown={() => h2t.startListening()}
            onPointerUp={() => h2t.stopListening()}
            onPointerLeave={() => h2t.stopListening()}
            className={`h-auto rounded-2xl px-10 py-4 text-sm font-medium text-white shadow-brand transition-transform active:scale-95 ${
              h2t.state.phase === 'listening' ? 'bg-[#316a58]' : 'bg-brand'
            }`}
          >
            <PracticeMic size={19} />
            {h2t.state.phase === 'listening' ? 'Listening to your voice…' : 'Hold to talk'}
          </Button>
          <span className="text-xs text-muted-foreground">
            or hold{" "}
            <kbd className="telemetry rounded bg-accent px-1.5 py-0.5 text-[0.625rem] text-foreground">
              Alt+Shift+Space
            </kbd>
            {" "}
            <span className="text-muted-subtle">(Alt+Space and Ctrl+Space also work)</span>
          </span>
        </div>

        {/* Live transcript readout */}
        {h2t.transcript && (
          <p className="text-sm font-medium text-foreground bg-accent px-4 py-1.5 rounded-full border border-border-strong">
            &ldquo;{h2t.transcript}&rdquo;
          </p>
        )}

        {/* Direct Text Search / Prompt Input */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2 w-full max-w-md mt-2">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Type your question, ARR metrics…"
            aria-label="Topic for your rehearsal card"
            className="min-w-0 flex-1 rounded-full px-4 py-2 text-sm bg-input-background border border-border-strong focus:outline-none focus-visible:outline-2 focus-visible:outline-brand text-foreground"
          />
          <Button type="submit" size="sm" variant="secondary" className="rounded-full px-4">
            Generate
          </Button>
        </form>

        {/* Error Feedback */}
        {h2t.state.phase === 'failed' && (
          <div className="text-center space-y-1">
            <p className="text-sm text-destructive">
              {h2t.state.error === 'no_provider'
                ? 'No AI provider configured. Add an API key in Settings.'
                : `Generation error: ${h2t.state.error}`}
            </p>
          </div>
        )}
      </div>

      {/* Suggested Topic Chips */}
      <div className="space-y-2 mb-8">
        <p className="text-xs text-center font-medium text-muted-foreground uppercase tracking-wider">
          Suggested Topics
        </p>
        <div className="flex flex-wrap gap-2 justify-center max-w-xl mx-auto">
          {(vaultId ? ["Summarize this report","Show Q3 revenue"] : [
            'Visualize a hexagon',
            'What is a solar eclipse?',
            'How does a heat pump work?',
          ]).map((topic) => (
            <button
              key={topic}
              className="text-xs px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent text-foreground border border-border-strong transition-colors font-medium"
              onClick={() => generateFromTranscript(topic)}
            >
              &ldquo;{topic}&rdquo;
            </button>
          ))}
          {!vaultId && cards.length > 0 &&
            cards.flatMap((c) => c.phrases.slice(0, 1)).slice(0, 2).map((phrase, i) => (
              <button
                key={phrase}
                className="text-xs px-3.5 py-1.5 rounded-full bg-foreground hover:bg-accent text-background transition-colors font-medium"
                onClick={() => simulateTrigger(cards[i])}
              >
                &ldquo;{phrase}&rdquo;
              </button>
            ))}
        </div>
      </div>

      </aside>
      </div>
      {/* Next Step CTA */}
      <div className="flex justify-center pb-6">
        <Button size="lg" disabled={!anyCardShown} onClick={handleContinue} className="px-8">
          {anyCardShown ? 'Continue to Google Meet' : 'Generate a card to continue'}
        </Button>
      </div>
    </OnboardingShell>
  );
}
