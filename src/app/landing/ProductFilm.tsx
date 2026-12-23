import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export function ProductFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let inView = false;
    let tryMobileSound = matchMedia("(max-width: 650px)").matches;
    let active = true;
    const sync = () => {
      if (inView && !document.hidden) {
        if (tryMobileSound) {
          tryMobileSound = false;
          video.muted = false;
          void video.play().then(() => {
            if (active) setMuted(video.muted);
          }).catch(() => {
            if (!active || !video.paused) return;
            video.muted = true;
            setMuted(true);
            if (inView && !document.hidden) void video.play().catch(() => {});
          });
        } else {
          void video.play().catch(() => {});
        }
      } else {
        video.pause();
      }
    };
    const threshold = .100001;
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio > .1;
      sync();
    }, { threshold });
    observer.observe(video);
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      video.pause();
    };
  }, []);

  return (
    <section className="product-film" aria-label="Orumi product video">
      <video ref={videoRef} src="/orumi-product-demo.mp4?v=final-60fps" poster="/orumi-product-demo.webp?v=final-60fps"
        muted={muted} playsInline loop preload="none" width={1920} height={1080} />
      <button type="button" className="product-film-sound" aria-label={muted ? 'Unmute video' : 'Mute video'}
        onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          video.muted = !video.muted;
          setMuted(video.muted);
          void video.play().catch(() => {});

        }}>
        {muted ? <VolumeX size={24} aria-hidden /> : <Volume2 size={24} aria-hidden />}
      </button>
    </section>
  );
}
