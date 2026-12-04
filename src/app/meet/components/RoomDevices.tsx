import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useMeetingContext } from "../MeetingProvider";
export function RoomDevices({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    ctx = useMeetingContext(),
    media = ctx.media;
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="meeting-room room-device-dialog"
      onClose={onClose}
      aria-labelledby="room-device-title"
    >
      <header>
        <span className="flow-eyebrow">Make yourself comfortable</span>
        <button type="button" onClick={onClose} aria-label="Close device settings">
          <X />
        </button>
      </header>
      <h2 id="room-device-title">Your camera & sound.</h2>
      <label>
        Camera
        <select
          value={media.activeCameraId ?? ""}
          onChange={(e) => media.selectCamera(e.target.value)}
          disabled={!media.cameras.length}
        >
          {!media.cameras.length && <option>No camera detected</option>}
          {media.cameras.map((d) => (
            <option value={d.deviceId} key={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Microphone
        <select
          value={media.activeMicId ?? ""}
          onChange={(e) => media.selectMic(e.target.value)}
          disabled={!media.mics.length}
        >
          {!media.mics.length && <option>No microphone detected</option>}
          {media.mics.map((d) => (
            <option value={d.deviceId} key={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label className="room-setting-toggle">
        <span>Camera</span>
        <input type="checkbox" checked={media.camOn} onChange={(e) => ctx.setCamOn(e.target.checked)} />
      </label>
      <label className="room-setting-toggle">
        <span>Microphone</span>
        <input type="checkbox" checked={media.micOn} onChange={(e) => ctx.setMicOn(e.target.checked)} />
      </label>
      <button type="button" className="flow-primary" onClick={onClose}>
        Done
      </button>
    </dialog>
  );
}
