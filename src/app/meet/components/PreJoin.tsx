import { Camera, CameraOff, Check, Hand, Mic, MicOff, ArrowRight, ArrowLeft, Loader2 } from "lucide-react";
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
        <RoomBrand />
        <button onClick={onCancel} type="button">
          <ArrowLeft />
          Back to meetings
        </button>
      </header>
      <main className="preflight-layout">
        <section className="preflight-camera">
          <div className="preflight-heading">
            <span className="flow-eyebrow">Your space before the room</span>
            <h1>
              Look good.
              <br />
              Sound like yourself.
            </h1>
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
              Only you can see this preview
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
            <VideoLabel /> <span>{joining ? "Joining a room" : "Your new room"}</span>
            <code>{code}</code>
          </div>
          <h2>Ready when you are.</h2>
          <p>Choose how you appear and what you bring into the conversation.</p>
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
            <div className="preflight-device-selects">
              <label>
                Camera
                <select
                  aria-label="Camera"
                  value={media.activeCameraId ?? ""}
                  onChange={(e) => media.selectCamera(e.target.value)}
                  disabled={!media.cameras.length || joiningNow}
                >
                  {!media.cameras.length && <option value="">No camera detected</option>}
                  {media.cameras.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Microphone
                <select
                  aria-label="Microphone"
                  value={media.activeMicId ?? ""}
                  onChange={(e) => media.selectMic(e.target.value)}
                  disabled={!media.mics.length || joiningNow}
                >
                  {!media.mics.length && <option value="">No microphone detected</option>}
                  {media.mics.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="preflight-hands">
              <span className="preflight-hand-icon">
                <Hand />
              </span>
              <span>
                <b>Finger controls</b>
                <small>
                  Pinch to move a card. Pinch with both hands to resize it. Starts when a card is on stage.
                </small>
              </span>
              <input
                type="checkbox"
                checked={ctx.handControlEnabled}
                disabled={!media.camOn || joiningNow}
                onChange={(e) => ctx.setHandControlEnabled(e.target.checked)}
              />
            </label>
            <div className="preflight-checks">
              {!joining && <label className="preflight-admission">
                <input type="checkbox" checked={ctx.requireApproval} disabled={joiningNow} onChange={e => ctx.setRequireApproval(e.target.checked)} />
                <span><b>Ask before joining</b><small>You decide who enters this room.</small></span>
              </label>}
              <span>
                <Check />
                Your preview stays private until you join.
              </span>
              <span>
                <Check />
                Bring useful material into the conversation.
              </span>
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
function VideoLabel() {
  return (
    <span className="preflight-room-symbol" aria-hidden="true">
      ↗
    </span>
  );
}
