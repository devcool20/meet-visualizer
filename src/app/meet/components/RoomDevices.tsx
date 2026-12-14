import { Choice } from "@/app/components/Choice";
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
        <h2 id="room-device-title">Your camera &amp; sound</h2>
        <button type="button" onClick={onClose} aria-label="Close device settings">
          <X />
        </button>
      </header>

      <label>
        Camera
        <Choice
          value={media.activeCameraId ?? ""}
          onValueChange={next => media.selectCamera(next)}
          disabled={!media.cameras.length}
        >
          {!media.cameras.length && <option>No camera detected</option>}
          {media.cameras.map((d) => (
            <option value={d.deviceId} key={d.deviceId}>
              {d.label}
            </option>
          ))}
        </Choice>
      </label>
      <label>
        Microphone
        <Choice
          value={media.activeMicId ?? ""}
          onValueChange={next => media.selectMic(next)}
          disabled={!media.mics.length}
        >
          {!media.mics.length && <option>No microphone detected</option>}
          {media.mics.map((d) => (
            <option value={d.deviceId} key={d.deviceId}>
              {d.label}
            </option>
          ))}
        </Choice>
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
