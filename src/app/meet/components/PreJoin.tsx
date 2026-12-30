import { isDashboardPreview } from "@/lib/env";
import { Choice } from "@/app/components/Choice";
import "./prejoin.css";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { ThemeToggle } from "../../components/Appearance";
import { Camera, CameraOff, MicOff } from "@/app/components/InkIcons";
import { ArrowRight, ArrowLeft, Loader2 } from "lucide-react";
import { useMeetingContext } from "../MeetingProvider";
import { MeetingPreview } from "./MeetingPreview";
import { RoomBrand } from "./RoomBrand";

function LiveMicIcon({ level }: { level: number }) {
  const clipId = useId();
  // Gentle boost curve so normal speech visibly fills the mic capsule.
  const fill = Math.max(0, Math.min(1, level > 0.015 ? Math.pow(level * 1.85, 0.68) : 0));
  return (
    <svg
      aria-hidden="true"
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="8" y="2" width="8" height="13" rx="4" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="8" y="2" width="8" height="13" fill="currentColor" opacity={0.14} stroke="none" />
        <rect
          className="preflight-mic-fill"
          x="7.5"
          y="2"
          width="9"
          height="13.5"
          stroke="none"
          style={{
            transform: `scaleY(${fill.toFixed(3)})`,
            opacity: fill > 0.02 ? 0.96 : 0,
          }}
        />
      </g>
      <path d="M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0ZM5 10a7 7 0 0 0 14 0M12 18v4m-4 0h8" />
    </svg>
  );
}

export function PreJoin({
  code,
  joining,
  onCancel,
}: {
  code: string;
  joining: boolean;
  onCancel: () => void;
}) {
  const ctx = useMeetingContext(),
    media = ctx.media;
  const requesting = media.status === "requesting",
    ready = media.status === "ready" || media.status === "partial";
  const [mediaGraceOver, setMediaGraceOver] = useState(false);
  useEffect(() => {
    if (!requesting) {
      setMediaGraceOver(false);
      return;
    }
    const timer = window.setTimeout(() => setMediaGraceOver(true), 2_500);
    return () => window.clearTimeout(timer);
  }, [requesting]);
  const waitForDevices = requesting && !mediaGraceOver;
  const valid = ctx.displayName.trim().length > 0;
  const joiningNow = ctx.joined;
  const micLevel = media.micOn ? ctx.micLevel.level : 0;
  const speaking = media.micOn && micLevel > 0.05;
  return (
    <div className="preflight-flow">
      <header className="flow-header">
        <RoomBrand /><ThemeToggle/>
        <button onClick={onCancel} type="button">
          <ArrowLeft />
          Back to meetings
        </button>
      </header>
      <main className="preflight-layout">
        <section className="preflight-camera">
          <div className="preflight-heading">
            <h1>{joining ? "Ready to join?" : "Set up your meeting"}</h1>
          </div>
          <div className="preflight-preview">
            <MeetingPreview
              stream={media.stream}
              cameraOn={media.camOn}
              micOn={media.micOn}
              name={ctx.displayName || "You"}
              footer={
                <div className="preflight-overlay-controls" role="group" aria-label="Device controls">
                  <button
                    type="button"
                    className="preflight-circle-btn"
                    data-active={media.micOn}
                    data-speaking={speaking || undefined}
                    aria-pressed={media.micOn}
                    aria-label={media.micOn ? "Mute microphone" : "Unmute microphone"}
                    onClick={() => media.setMicOn(!media.micOn)}
                  >
                    {media.micOn ? <LiveMicIcon level={micLevel} /> : <MicOff size={20} />}
                  </button>
                  <button
                    type="button"
                    className="preflight-circle-btn"
                    data-active={media.camOn}
                    aria-pressed={media.camOn}
                    aria-label={media.camOn ? "Turn camera off" : "Turn camera on"}
                    onClick={() => media.setCamOn(!media.camOn)}
                  >
                    {media.camOn ? <Camera size={20} /> : <CameraOff size={20} />}
                  </button>
                </div>
              }
            />
          </div>
          <div className="preflight-device-selects">
            <label>
              Camera
              <Choice
                aria-label="Camera"
                value={media.activeCameraId ?? ""}
                onValueChange={next => media.selectCamera(next)}
                disabled={!media.cameras.length || joiningNow}
              >
                {!media.cameras.length && <option value="">No camera detected</option>}
                {media.cameras.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </Choice>
            </label>
            <label>
              Microphone
              <Choice
                aria-label="Microphone"
                value={media.activeMicId ?? ""}
                onValueChange={next => media.selectMic(next)}
                disabled={!media.mics.length || joiningNow}
              >
                {!media.mics.length && <option value="">No microphone detected</option>}
                {media.mics.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </Choice>
            </label>
          </div>
          {media.message && (
            <div className="flow-device-message" role="status">
              <p>{media.message}</p>
              <button type="button" onClick={media.retry}>
                Try devices again
              </button>
            </div>
          )}
        </section>
        <section className="preflight-setup">
          <div className="preflight-setup-head">
            <div>
              {joining && <span className="preflight-joining-label">Joining a room</span>}
              <h2>Your details</h2>
            </div>
            <code>{code}</code>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && !waitForDevices && !joiningNow) ctx.setJoined(true);
            }}
          >
            <label htmlFor="meeting-name">Your name</label>
            <input
              id="meeting-name"
              value={ctx.displayName}
              onChange={(e) => ctx.setDisplayName(e.target.value)}
              maxLength={64}
              autoComplete="name"
              placeholder="How others will see you"
              disabled={joiningNow}
            />
            {!joining && <VaultChoice disabled={joiningNow} />}
            <div className="preflight-checks">
              {!joining && <label className="preflight-admission">
                <input type="checkbox" checked={ctx.requireApproval} disabled={joiningNow} onChange={e => ctx.setRequireApproval(e.target.checked)} />
                <span><b>Ask before joining</b><small>You decide who enters this room.</small></span>
              </label>}
            </div>
            {ctx.failure && (
              <div className="flow-error" role="alert">
                {ctx.failure.message}
              </div>
            )}
            <button className="flow-primary" type="submit" disabled={!valid || waitForDevices || joiningNow}>
              {(joiningNow || waitForDevices) && <Loader2 className="animate-spin" />}
              {joiningNow
                ? "Connecting to the room…"
                : waitForDevices
                  ? "Checking your devices…"
                  : joining
                    ? "Join now"
                    : "Start meeting"}
              {!(joiningNow || waitForDevices) && <ArrowRight />}
            </button>
            <small className="preflight-ready">
              {ready
                ? "Your device check is complete."
                : waitForDevices
                  ? "Your browser may ask to use the camera and microphone."
                  : requesting
                    ? "Still checking your camera and microphone. You can join now and enable devices when ready."
                    : "You can join and listen, then enable devices when ready."}
            </small>
          </form>
        </section>
      </main>
    </div>
  );
}

function VaultChoice({disabled}: {disabled:boolean}) {
  const { vault } = useMeetingContext();
  const { owner, listing, requested, setRequested } = vault;
  const items = listing?.items ?? [];
  const status = !listing ? "Loading vaults..." : listing.error || (items.length ? "" : "No vaults in this workspace.");
  const noOwnerMessage = isDashboardPreview()
    ? "Private vaults are unavailable in this preview."
    : "Vaults require a signed-in host account.";
  return <div className="preflight-vault">
    <label htmlFor="meeting-vault">Meeting vault</label>
    <Choice id="meeting-vault" disabled={disabled || !items.length} value={requested ?? ""}
      onValueChange={next =>setRequested(next || null)}>
      <option value="">No vault</option>
      {items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </Choice>
    <small role="status">{!owner ? noOwnerMessage : status || (requested
      ? "Only you can see answers from this vault."
      : "Public answers are shared with everyone in the room.")}
      {owner && listing && !listing.error && !items.length && <> <Link to="/dashboard" className="underline">Create a vault ↗</Link></>}
    </small>
  </div>;
}
