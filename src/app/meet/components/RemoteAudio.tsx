import { useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { useMeetingContext } from "../MeetingProvider";

function PeerAudio({ stream, name }: { stream: MediaStream | null; name: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream)
      void el
        .play()
        .then(() => setBlocked(false))
        .catch(() => setBlocked(true));
    return () => {
      el.pause();
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <audio ref={audio} autoPlay aria-label={name + "'s audio"} />
      {blocked && (
        <button
          type="button"
          className="room-enable-audio"
          onClick={() =>
            void audio.current
              ?.play()
              .then(() => setBlocked(false))
              .catch(() => setBlocked(true))
          }
        >
          <Volume2 />
          Enable audio from {name}
        </button>
      )}
    </>
  );
}
export function RemoteAudio() {
  const ctx = useMeetingContext();
  return (
    <div className="room-audio">
      {ctx.participants.map((p) => (
        <PeerAudio key={p.id} stream={ctx.peerStreams[p.id]?.stream ?? null} name={p.name} />
      ))}
    </div>
  );
}
