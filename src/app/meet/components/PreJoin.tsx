import { Choice } from "@/app/components/Choice";
import "./prejoin.css";
import { Link } from "react-router";
import { ThemeToggle } from "../../components/Appearance";
import { Camera, CameraOff, Mic, MicOff } from "@/app/components/InkIcons";
import { ArrowRight, ArrowLeft, Loader2 } from "lucide-react";
import { useMeetingContext } from "../MeetingProvider";
import { MeetingPreview } from "./MeetingPreview";
import { RoomBrand } from "./RoomBrand";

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
  const valid = ctx.displayName.trim().length > 0;
  const joiningNow = ctx.joined;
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
              level={ctx.micLevel.level}
            />
            <span className="preflight-private">
              <span />
              Private preview
            </span>
          </div>
          <div className="preflight-device-buttons">
            <button type="button" aria-pressed={media.camOn} onClick={() => media.setCamOn(!media.camOn)}>
              {media.camOn ? <Camera /> : <CameraOff />}
              {media.camOn ? "Camera on" : "Camera off"}
            </button>
            <button type="button" aria-pressed={media.micOn} onClick={() => media.setMicOn(!media.micOn)}>
              {media.micOn ? <Mic /> : <MicOff />}
              {media.micOn ? "Microphone on" : "Microphone off"}
            </button>
            <div className="preflight-meter" aria-label="Microphone input level">
              <i style={{ width: Math.round(ctx.micLevel.level * 100) + "%" }} />
            </div>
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
          <div className="preflight-room-id">
            <span>{joining ? "Joining a room" : "Your new room"}</span>
            <code>{code}</code>
          </div>
          <h2>Your details</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && !requesting && !joiningNow) ctx.setJoined(true);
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
            <button className="flow-primary" type="submit" disabled={!valid || requesting || joiningNow}>
              {joiningNow || requesting ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              {joiningNow
                ? "Connecting to the room…"
                : requesting
                  ? "Checking your devices…"
                  : joining
                    ? "Join now"
                    : "Start meeting"}
            </button>
            <small className="preflight-ready">
              {ready
                ? "Your device check is complete."
                : requesting
                  ? "Your browser may ask to use the camera and microphone."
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
  return <div className="preflight-vault">
    <label htmlFor="meeting-vault">Meeting vault</label>
    <Choice id="meeting-vault" disabled={disabled || !items.length} value={requested ?? ""}
      onValueChange={next =>setRequested(next || null)}>
      <option value="">No vault</option>
      {items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </Choice>
    <small role="status">{!owner ? "Vaults require a signed-in host account." : status || (requested
      ? "Only you can see answers from this vault."
      : "Public answers are shared with everyone in the room.")}
      {owner && listing && !listing.error && !items.length && <> <Link to="/dashboard" className="underline">Create a vault ↗</Link></>}
    </small>
  </div>;
}
