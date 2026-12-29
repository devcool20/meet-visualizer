import { useEffect, useRef, useState } from "react";
import { Captions, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useMotionPrefs } from "../motion";
import { InkHeading } from "./InkHeading";

export function ProductFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const captionsRef = useRef<HTMLTrackElement>(null);
  const { reduced } = useMotionPrefs();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [captions, setCaptions] = useState(false);
  const [failed, setFailed] = useState(false);
  const userPausedRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // React does not always mirror `muted` to the DOM attribute before first play;
    // iOS Safari and mobile Chrome require both for muted autoplay.
    video.defaultMuted = true;
    video.muted = muted;

    let inView = false;
    let active = true;

    const tryPlay = () => {
      if (!active || !inView || document.hidden || reduced || userPausedRef.current) return;
      video.defaultMuted = true;
      video.muted = true;
      setMuted(true);
      void video.play().catch(() => {
        if (active) setPlaying(false);
      });
    };

    const sync = () => {
      if (inView && !document.hidden) {
        tryPlay();
      } else {
        video.pause();
      }
    };

    const observer = typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver(
          ([entry]) => {
            inView = entry.isIntersecting && entry.intersectionRatio > 0.1;
            sync();
          },
          { threshold: [0, 0.1, 0.25] },
        );

    observer?.observe(video);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      video.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (failed) {
      setFailed(false);
      video.load();
    }
    if (video.paused) {
      userPausedRef.current = false;
      void video.play().catch(() => setPlaying(false));
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  }

  function toggleMute() {
    const video = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (!video) return;
    // Update imperatively inside the click gesture so iOS Safari allows unmuting.
    video.muted = next;
    video.defaultMuted = next;
    if (!next && video.paused) {
      userPausedRef.current = false;
      void video.play().catch(() => setPlaying(false));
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
          loop
          preload="metadata"
          width={1920}
          height={1080}
          aria-label="Orumi product video"
          onClick={togglePlayback}
          onPlay={() => {
            setPlaying(true);
            setFailed(false);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => {
            setPlaying(false);
            setFailed(true);
          }}
        >
          <track ref={captionsRef} kind="captions" label="English" srcLang="en" src="/orumi-product-demo.en.vtt" />
        </video>
        <div className="product-film-controls" role="group" aria-label="Video controls">
          <button type="button" onClick={togglePlayback}>
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {failed ? "Retry film" : playing ? "Pause film" : "Play film"}
          </button>
          <div>
            <button type="button" aria-label={muted ? "Unmute film" : "Mute film"} onClick={toggleMute}>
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
