import { EndMeetingDialog } from './components/EndMeetingDialog';
import { ThemeToggle } from "../components/Appearance";
/**
 * `/meet/:code` — the lobby and the call, on one route.
 *
 * Same URL for both, like Google Meet. A link recipient lands here, sees their
 * own camera, picks a name, and presses Join; the host sees the same screen
 * after creating the room. Nothing about the URL changes when the call starts,
 * which means a link stays valid across a refresh and a rejoin — and if a
 * participant reconnects mid-call, they land back in the same room rather than
 * a stale one.
 *
 * ## Where the Orumi work actually lands
 *
 * Native camera and screen tracks travel separately from the shared HTML card
 * layer. Each attendee receives the same validated card layout and can read
 * it at their own viewport size without reducing the camera's frame rate.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { readSignedInHint, useAuth } from '@/app/auth/AuthContext';
import { isDemoSession } from '@/lib/auth';
import { isAccountAuthEnabled } from '@/lib/env';
import { AnimatePresence, motion } from 'motion/react';
import { Users, Settings2, UserPlus } from "@/app/components/InkIcons";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Copy, Loader2, SlidersHorizontal, X } from "lucide-react";
import { Button } from '@/app/components/ui/button';
import { cn } from '@/app/components/ui/utils';
import { EASE, useReducedMotion } from '@/app/motion';
import { normalizeCode } from '@stash/meeting-spec';
import { MeetingProvider, useMeetingContext } from './MeetingProvider';
import { MeetFrame, MeetScrim } from './components/MeetFrame';
import './live-stage.css';
import { PreJoin } from './components/PreJoin';
import { RoomBrand } from './components/RoomBrand';
import { RoomDevices } from './components/RoomDevices';
import { MeetingNotice } from './components/MeetingNotice';
import { RemoteAudio } from './components/RemoteAudio';
import { MeetingPrivateAnswer, MeetingVaultSelector } from './components/MeetingVault';
import { ContextBoardPill } from './components/ContextBoardPill';
import { NativeCardLayer } from './components/NativeCardLayer';
import { MeetingStage } from './components/MeetingStage';
import { MeetingControls } from './components/MeetingControls';
import { PeoplePanel } from './components/PeoplePanel';
import { ChatPanel } from './components/ChatPanel';
import { CardsRail } from './components/CardsRail';
import { CaptionsOverlay, CaptionTranscript, ReactionsLayer } from './components/CaptionsOverlay';
import { InviteDialog } from './components/InviteDialog';
import { formatElapsed } from './hooks/useMeetingClock';
import { MeetingUnavailableError, diagnoseMeetingOutage, engineReachable, probeRoom } from './lib/meeting-url';

const AUTH_LOAD_TIMEOUT_MS = 6_000;

export default function MeetRoomPage() {
  const params = useParams<{ code?: string }>();
  const [search] = useSearchParams();
  const { status, session } = useAuth();
  const code = useMemo(() => normalizeCode(params.code ?? ''), [params.code]);
  const creating = search.get('host') === '1';
  const accountsEnabled = isAccountAuthEnabled();
  const [signedInHint] = useState(() => readSignedInHint());
  const [authTimedOut, setAuthTimedOut] = useState(false);

  const authLoading = creating && accountsEnabled && status === 'loading';

  useEffect(() => {
    if (!authLoading) {
      setAuthTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setAuthTimedOut(true), AUTH_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [authLoading]);

  if (!code) {
    return (
      <MeetFrame>
        <InvalidCode />
      </MeetFrame>
    );
  }

  if (creating && accountsEnabled) {
    if (status === 'loading' && !signedInHint) {
      if (authTimedOut) {
        return (
          <MeetFrame>
            <MeetScrim />
            <MeetingNotice title="Taking longer than expected">
              <p>We could not finish checking your session. Reload to retry, or sign in directly.</p>
              <div className="flex items-center gap-2">
                <Button type="button" onClick={() => window.location.reload()} className="rounded-full">
                  Reload
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => window.location.assign('/login')}
                  className="rounded-full"
                >
                  Sign in
                </Button>
              </div>
            </MeetingNotice>
          </MeetFrame>
        );
      }
      return (
        <MeetFrame>
          <MeetScrim />
          <div className="route-loading" role="status" aria-label="Opening meeting room">
            <span className="route-loading-label">
              <Loader2 className="size-3.5 animate-spin text-[var(--signal-violet)]" aria-hidden="true" />
              Opening meeting room
            </span>
          </div>
        </MeetFrame>
      );
    }
    if (status === 'signed-out' || (status === 'signed-in' && (!session || isDemoSession(session)))) {
      return <Navigate to="/login" state={{ from: `/meet/${code}?host=1` }} replace />;
    }
  }

  return (
    // `?host=1` is the authenticated host flow that creates/claims the room.
    // Every other URL strictly joins an existing active meeting — never creates one.
    <MeetingProvider key={code} intent={{ mode: creating ? 'create' : 'join', code }} authLoading={authLoading}>
      <MeetingLifecycle creating={creating} code={code} authLoading={authLoading} />
    </MeetingProvider>
  );
}

function MeetingLifecycle({ creating, code, authLoading }: { creating: boolean; code: string; authLoading: boolean }) {
  const ctx = useMeetingContext();
  const navigate = useNavigate();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [drawingDock, setDrawingDock] = useState<HTMLDivElement | null>(null);
  const [missingRoom, setMissingRoom] = useState<{ code: string; message: string } | null>(null);
  const outage = useJoinStall(ctx.joined, ctx.status, ctx.selfId, authLoading);

  useEffect(() => {
    void engineReachable();
    if (creating) return;
    let cancelled = false;
    setMissingRoom(null);
    void probeRoom(code)
      .then((room) => {
        if (cancelled) return;
        if (!room.exists) {
          setMissingRoom({ code: 'room_not_found', message: 'No active meeting found with that code.' });
        } else if (room.ended) {
          setMissingRoom({ code: 'room_ended', message: 'That meeting has ended.' });
        } else if (room.active === false) {
          setMissingRoom({ code: 'room_not_found', message: 'This meeting has not started yet. Ask the host to start it.' });
        }
      })
      .catch(() => {
        // Network/outage errors are handled when the user connects so transient blips don't fake a 404.
      });
    return () => { cancelled = true; };
  }, [code, creating]);

  /**
   * The address bar is the canonical link to this meeting.
   *
   * A room can end up on a different code than the one in the URL — an engine
   * restart between reserving a code and claiming it, or a host reloading a link
   * whose room has since closed. When that happens the invite button hands out
   * a code the address bar does not show, and pasting the address bar into a
   * second window lands somewhere else entirely. Replacing the URL makes the two
   * agree, so the link in the browser is always the link you share.
   */
  useEffect(() => {
    if (!ctx.code || ctx.code === code) return;
    // Only the host flow may rewrite the URL. A guest whose room differs from
    // the link means the client ended up somewhere else, and quietly
    // rewriting the address bar to match would hide that instead of showing it.
    if (!creating) return;
    navigate(`/meet/${ctx.code}?host=1`, { replace: true });
  }, [ctx.code, code, creating, navigate]);

  // Leaving is a hard stop: this client must stop sending media and stop
  // holding the camera indicator before it navigates anywhere else.
  const onLeave = useCallback(() => {
    if (ctx.isHost) { setEnding(true); return; }
    navigate('/meet/ended', { replace: true, state: { code: ctx.code, elapsed: ctx.elapsedMs } });
    ctx.leave();
  }, [ctx, navigate]);

  if (outage && !ctx.selfId) {
    return <JoinFailure failure={{ code: outage.outage, message: outage.message }} code={code} outage={outage} />;
  }

  if (ctx.status === 'ended') {
    return <Navigate to="/meet/ended" replace state={{ ended: true, elapsed: ctx.elapsedMs, draft: ctx.meetingDraftId }} />;
  }

  if (ctx.failure) {
    return <JoinFailure failure={ctx.failure} code={code} />;
  }

  if (!creating && !ctx.selfId && missingRoom) {
    return <JoinFailure failure={missingRoom} code={code} />;
  }

  if (ctx.waitingForHost) {
    return <WaitingRoom name={ctx.displayName || 'You'} />;
  }

  if (!ctx.joined || (!ctx.selfId && ctx.status !== 'open')) {
    return (
      <MeetFrame className="meeting-entry">
        <PreJoin code={code} joining={!creating} onCancel={() => navigate('/meet')} />
      </MeetFrame>
    );
  }

  return (
    <MeetFrame className={"live-stage-room" + (ctx.panel !== "none" ? " room-panel-open" : "")}>
      <MeetingTopBar onOpenInvite={() => setInviteOpen(true)} />
      <MeetingWarnings />
      <RemoteAudio/>
      <div className="call-canvas">
        <MeetingStage />
        <NativeCardLayer drawingDock={drawingDock} />
        <ReactionsLayer />
        <CaptionsOverlay />
      </div>
      {/* Leaving from the bar must tear the camera down, not just navigate. */}
      {ending && <EndMeetingDialog onClose={() => setEnding(false)} />}
      <MeetingControls onOpenInvite={() => setInviteOpen(true)} onLeave={onLeave} drawingDockRef={setDrawingDock} />
      <MeetingPrivateAnswer />
      <ContextBoardPill />
      <SidePanel />
      <AnimatePresence>{inviteOpen ? <InviteDialog onClose={() => setInviteOpen(false)} /> : null}</AnimatePresence>
    </MeetFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Chrome                                                              */
/* ------------------------------------------------------------------ */

function MeetingTopBar({ onOpenInvite }: { onOpenInvite: () => void }) {
  const ctx=useMeetingContext();
  const [devices,setDevices]=useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const copyCode = () => {
    if (!ctx.code) return;
    void navigator.clipboard?.writeText(ctx.code).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    }).catch(() => {});
  };
  useEffect(() => {
    function dismiss(event: PointerEvent | KeyboardEvent) {
      const panel = tools.current?.querySelector<HTMLDetailsElement>("details[open]");
      if (!panel) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        panel.querySelector("summary")?.focus();
      } else if (event.target instanceof Node && panel.contains(event.target)) return;
      panel.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  return <><header className="live-room-header">
    <div className="call-identity"><RoomBrand/>
    <span className="live-connection" role="status" aria-label={ctx.status==="open"?"Connected":"Reconnecting"}><i/></span>
    {ctx.compositing && <span className="live-on-air" role="status">On air</span>}
    <time className="call-clock" aria-label="Elapsed time">{formatElapsed(ctx.elapsedMs)}</time>
    </div>
    <div className="call-tools" ref={tools}>
    <ThemeToggle/>
    <button type="button" className="live-invite" onClick={onOpenInvite} aria-label="Invite people"><UserPlus size={19}/><span>Invite</span></button>
    <MeetingVaultSelector />
    <details name="call-popover" className="live-room-options">
      <summary aria-label="Room options" title="Room options"><Settings2 size={17}/></summary>
      <div className="live-room-menu">
        <div className="live-room-meta">
          <div className="live-room-meta-row">
            <span>Meeting room</span>
            <time aria-label="Meeting duration">{formatElapsed(ctx.elapsedMs)}</time>
          </div>
          <div className="live-room-meta-row">
            <span>Room code</span>
            <button type="button" className="live-room-code-btn" onClick={copyCode} aria-label={copiedCode ? "Room code copied" : "Copy room code"}>
              <span>{ctx.code}</span>
              {copiedCode ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        </div>
        <div className="live-room-identity-row">
          <span className="live-room-identity-name">{ctx.displayName} <small>(you)</small></span>
          {ctx.isHost && <span className="live-room-role-badge">Host</span>}
        </div>
        <div className="live-layout-switch" role="group" aria-label="Meeting layout">
          <button type="button" aria-pressed={ctx.layout==="speaker"} onClick={()=>ctx.setLayout("speaker")}>Speaker</button>
          <button type="button" aria-pressed={ctx.layout==="grid"} onClick={()=>ctx.setLayout("grid")}>Grid</button>
        </div>
        <div className="live-room-divider" />
        <button type="button" className="live-room-device-row" onClick={event=>{
          event.currentTarget.closest("details")?.removeAttribute("open");
          setDevices(true);
        }}>
          <SlidersHorizontal size={14} />
          <span>Device settings</span>
          <ChevronRight size={14} className="live-room-device-chevron" />
        </button>
      </div>
    </details>
    </div>
  </header>{devices&&<RoomDevices onClose={()=>setDevices(false)}/>}</>;
}

/**
 * Transient, non-blocking problems.
 *
 * Meeting UIs fail in ways that must not steal focus mid-sentence: a peer
 * behind a strict NAT, a card that came back malformed, a compositor that fell
 * back to passthrough. Each is reported here in one line, and each disappears
 * on its own rather than demanding acknowledgement.
 */
function MeetingWarnings() {
  const ctx = useMeetingContext();
  const warnings: { key: string; text: string }[] = [];

  if (ctx.mutedByHost) {
    warnings.push({ key: 'muted', text: 'The host muted you. Unmute when you are ready.' });
  }
  if (ctx.captionError) {
    warnings.push({ key: 'captions', text: ctx.captionError });
  }
  if (ctx.connectionWarning) {
    warnings.push({ key: 'conn', text: ctx.connectionWarning });
  }
  if (ctx.compositorError) {
    warnings.push({
      key: 'comp',
      text: `Cards are unavailable (${ctx.compositorError}). Your camera is being sent unchanged.`,
    });
  }
  if (ctx.media.status === 'denied') {
    warnings.push({ key: 'media', text: ctx.media.message ?? 'Camera and microphone are blocked.' });
  }

  if (warnings.length === 0) return null;

  return (
    <div role="status" className="flex shrink-0 flex-col gap-px border-b border-border">
      <AnimatePresence initial={false}>
        {warnings.map((w) => (
          <motion.div
            key={w.key}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="overflow-hidden"
          >
            <p className="flex items-center gap-2 bg-warning/10 px-4 py-1.5 text-[0.75rem] text-warning">
              <AlertTriangle className="size-3.5 shrink-0" />
              {w.text}
            </p>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function SidePanel() {
  const ctx = useMeetingContext();
  const open = ctx.panel !== 'none';
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.button
            type="button"
            aria-label="Close panel"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.14 }}
            onClick={() => ctx.setPanel('none')}
            className="absolute inset-0 z-10 cursor-default bg-background/40 lg:hidden"
          />
          <motion.aside
            initial={reduceMotion ? false : { x: 12, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduceMotion ? undefined : { x: 6, opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE }}
            aria-label={panelLabel(ctx.panel)}
            data-panel={ctx.panel}
            className="room-side-panel absolute inset-y-0 right-0 z-20 flex shrink-0 flex-col overflow-hidden"
          >
            <div className="room-side-panel-inner flex max-h-full min-h-0 w-full flex-col">
              <div className="room-side-panel-header flex shrink-0 items-center justify-between">
                <h2>{panelLabel(ctx.panel)}</h2>
                <button
                  type="button"
                  onClick={() => ctx.setPanel('none')}
                  aria-label="Close panel"
                  className="room-side-panel-close"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {ctx.panel === 'people' ? <PeoplePanel /> : null}
              {ctx.panel === 'chat' ? <ChatPanel /> : null}
              {ctx.panel === 'cards' ? <CardsRail /> : null}
              {ctx.captionsOn && ctx.panel === 'people' ? <CaptionTranscript /> : null}
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}

function panelLabel(panel: string): string {
  if (panel === 'people') return 'People';
  if (panel === 'chat') return 'Chat';
  return 'Orumi cards';
}

/* ------------------------------------------------------------------ */
/* Terminal states                                                      */
/* ------------------------------------------------------------------ */

/**
 * Detects a join that will never complete.
 *
 * The signalling socket failing produces no error a caller can catch: against
 * an engine without the meeting routes it simply never opens, and against a
 * cold Render instance it can take a while. Either way the symptom a user sees
 * is "Join now" doing nothing, which is the worst possible failure mode — it
 * looks like a bug in the button.
 *
 * So after a grace period, probe the engine directly and report what is
 * actually wrong rather than spinning.
 */
const JOIN_GRACE_MS = 12_000;

function useJoinStall(
  joined: boolean,
  status: string,
  selfId: string | null,
  authLoading: boolean,
): MeetingUnavailableError | null {
  const [outage, setOutage] = useState<MeetingUnavailableError | null>(null);

  useEffect(() => {
    if (outage) return;
    if (!joined) return;
    if (status === 'open' || status === 'waiting' || status === 'ended' || status === 'error' || selfId) {
      // Seated. The grace period is over and it worked.
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (authLoading) {
        if (!cancelled) {
          setOutage(new MeetingUnavailableError(
            'unreachable',
            'Could not verify your session in time.',
            'Authentication took too long to respond. Try reloading the page or signing in again.',
          ));
        }
        return;
      }
      void diagnoseMeetingOutage().then((diagnosis) => {
        if (!cancelled) setOutage(diagnosis);
      });
    }, JOIN_GRACE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [joined, status, selfId, outage, authLoading]);

  // A successful seat clears any earlier diagnosis.
  useEffect(() => {
    if (selfId) setOutage(null);
  }, [selfId]);

  return outage;
}

function WaitingRoom({ name }: { name: string }) {
  return (
    <MeetingNotice eyebrow="At the door" title="Waiting to be let in" icon={<Loader2 className="animate-spin" />}>
          <p>
            {name} asked to join this meeting. The host has to admit you — they will see a notification.
          </p>
        <LinkHome />
    </MeetingNotice>
  );
}

function JoinFailure({
  failure,
  code,
  outage,
}: {
  failure: { code: string; message: string; wasInMeeting?: boolean };
  code: string;
  /** Present when we diagnosed the failure ourselves and know the remedy. */
  outage?: MeetingUnavailableError;
}) {
  const navigate = useNavigate();

  const isDenied = failure.code === 'denied';
  const isAuthRequired = failure.code === 'auth_required';
  const isAuthTimeout = failure.code === 'auth_timeout';
  const isOutage = !!outage;
  const wasDropped = !!failure.wasInMeeting && !isDenied && !isAuthRequired && !isAuthTimeout;

  const title = isDenied
    ? 'You were not let in'
    : isAuthRequired
      ? 'Sign in required'
      : isAuthTimeout
        ? 'Could not verify your session'
        : isOutage
          ? 'Could not start the meeting'
          : wasDropped
            ? 'Meeting ended unexpectedly'
            : 'Could not join this meeting';

  const detail = wasDropped
    ? failure.code === 'room_not_found'
      ? 'The meeting ended because the connection to the server was lost and this room is no longer active.'
      : `The meeting ended because of a problem: ${failure.message || 'connection lost.'}`
    : failure.message;

  return (
    <MeetingNotice title={title}>
          <p>{detail}</p>
          {outage ? (
            <p className="mx-auto max-w-[52ch] rounded-lg border border-border bg-card/60 px-4 py-3 text-[0.8125rem] leading-relaxed text-foreground">
              {outage.remedy}
            </p>
          ) : null}
          <p className="telemetry text-[0.75rem] text-muted-foreground">
            {wasDropped ? `Error: ${failure.code} · ${code}` : code}
          </p>
        <div className="flex items-center gap-2">
          {isAuthRequired ? (
            <Button type="button" onClick={() => navigate('/login', { state: { from: `/meet/${code}?host=1` } })} className="rounded-full">
              Sign in
            </Button>
          ) : null}
          {(isOutage || isAuthTimeout) ? (
            <Button type="button" onClick={() => window.location.reload()} className="rounded-full">
              Try again
            </Button>
          ) : null}
          <Button type="button" variant="secondary" onClick={() => navigate('/meet')} className="rounded-full">
            <Users className="size-4" />
            {wasDropped ? 'Start a new meeting' : 'Enter another code'}
          </Button>
          {!isAuthRequired ? (
            <Button type="button" onClick={() => navigate('/')} className="rounded-full">
              Back to site
            </Button>
          ) : null}
        </div>
    </MeetingNotice>
  );
}

function InvalidCode() {
  return (
    <MeetingNotice eyebrow="Check your invitation" title="That is not a meeting code" icon={<AlertTriangle />}>
          <p>
            Codes look like <span className="telemetry text-foreground">abc-efgj-pqrt</span> — three groups of
            letters. Check the link you were sent.
          </p>
        <LinkHome />
    </MeetingNotice>
  );
}

function LinkHome() {
  return (
    <Button type="button" variant="secondary" onClick={() => window.location.assign('/meet')} className={cn('rounded-full')}>
      <ChevronDown className="size-4 rotate-90" />
      Go to the join screen
    </Button>
  );
}
