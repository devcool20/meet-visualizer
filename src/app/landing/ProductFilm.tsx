import { useEffect, useRef, useState } from "react";
import { Captions, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { InkHeading } from "./InkHeading";

export function ProductFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const captionsRef = useRef<HTMLTrackElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [captions, setCaptions] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const observer = typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) video.pause();
        });
    const pauseWhenHidden = () => {
      if (document.hidden) video.pause();
    };
    observer?.observe(video);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      video.pause();
    };
  }, []);

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => setPlaying(false));
    } else {
      video.pause();
    }
  }

  function toggleCaptions() {
    const track = captionsRef.current?.track;
    if (!track) return;
    const next = track.mode !== "showing";
    track.mode = next ? "showing" : "hidden";
    setCaptions(next);
  }

  return (
    <section className="product-film" aria-labelledby="product-film-title">
      <div className="product-film-copy">
        <InkHeading id="product-film-title">See it in a call.</InkHeading>
        <p>Follow a question from the conversation to the report, then try it in the sample meeting below.</p>
      </div>
      <div className="product-film-player">
        <video
          ref={videoRef}
          src="/orumi-product-demo.mp4?v=final-60fps"
          poster="/orumi-product-demo.webp?v=final-60fps"
          muted={muted}
          playsInline
          preload="none"
          width={1920}
          height={1080}
          aria-label="Orumi product video"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        >
          <track ref={captionsRef} kind="captions" label="English" srcLang="en" src="/orumi-product-demo.en.vtt" />
        </video>
        <div className="product-film-controls" role="group" aria-label="Video controls">
          <button type="button" onClick={togglePlayback}>
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {playing ? "Pause film" : "Play film"}
          </button>
          <div>
            <button type="button" aria-label={muted ? "Unmute film" : "Mute film"} onClick={() => setMuted(!muted)}>
              {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
            </button>
            <button type="button" aria-label="English captions" aria-pressed={captions} onClick={toggleCaptions}>
              <Captions aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
