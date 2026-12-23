import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export function ProductFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let inView = false;
    const sync = () => {
      if (inView && !document.hidden) {
        void video.play().catch(() => {});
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
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      video.pause();
    };
  }, []);

  return (
    <section className="product-film" aria-label="Orumi product video">
      <video ref={videoRef} src="/orumi-product-demo.mp4" poster="/orumi-product-demo.webp"
        muted={muted} playsInline loop preload="none" width={1920} height={1080} />
      <button type="button" className="product-film-sound" aria-label={muted ? 'Unmute video' : 'Mute video'}
        onClick={() => {
          if (videoRef.current) videoRef.current.muted = !muted;
          setMuted(!muted);
        }}>
        {muted ? <VolumeX size={24} aria-hidden /> : <Volume2 size={24} aria-hidden />}
      </button>
    </section>
  );
}
