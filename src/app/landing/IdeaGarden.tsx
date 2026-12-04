import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { useMotionPrefs } from "../motion";
import { GardenAnimal } from "./GardenAnimals";
import { useSceneActive } from "./useSceneActive";

export default function IdeaGarden({ children, delivered }: { children: ReactNode; delivered: boolean }) {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  const { reduced } = useMotionPrefs();
  const [paused, setPaused] = useState(false),
    [shy, setShy] = useState(false);
  const elephant = useRef<HTMLButtonElement>(null),
    bird = useRef<HTMLDivElement>(null),
    turtle = useRef<HTMLDivElement>(null);
  const elephantPath = useRef<SVGPathElement>(null),
    birdPath = useRef<SVGPathElement>(null);
  const ambient = useRef(0),
    elapsed = useRef(0),
    burst = useRef(0),
    speed = useRef(1),
    hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const awake = active && !paused;
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  function hide() {
    if (reduced || paused) return;
    setShy(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShy(false), 1900);
  }
  useEffect(() => {
    if (!awake) return;
    let frame = 0,
      last = performance.now();
    function place(el: HTMLElement | null, path: SVGPathElement | null, t: number) {
      if (!el || !path || !ref.current) return;
      const forward = t % 2 < 1,
        p = forward ? t % 1 : 1 - (t % 1),
        len = path.getTotalLength();
      const point = path.getPointAtLength(p * len),
        ahead = path.getPointAtLength(Math.min(len, p * len + 1));
      const tilt = Math.max(
        -12,
        Math.min(
          12,
          (Math.atan2(ahead.y - point.y, ((ahead.x - point.x) * ref.current.clientWidth) / 1000) * 180) /
            Math.PI,
        ),
      );
      el.style.transform = `translate(${(point.x / 1000) * ref.current.clientWidth - el.offsetWidth / 2}px,${point.y - el.offsetHeight / 2}px) rotate(${forward ? tilt : -tilt}deg) scaleX(${forward ? 1 : -1})`;
    }
    function tick(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      speed.current += (now < burst.current ? 3.8 - speed.current : 1 - speed.current) * Math.min(1, dt * 4);
      elapsed.current += dt * speed.current;
      ambient.current += dt;
      place(elephant.current, elephantPath.current, elapsed.current / 12);
      place(bird.current, birdPath.current, ambient.current / 6);
      if (turtle.current && ref.current) {
        const t = (ambient.current / 24) % 2,
          forward = t < 1,
          p = forward ? t : 2 - t;
        turtle.current.style.transform = `translateX(${p * (ref.current.clientWidth - turtle.current.offsetWidth)}px) scaleX(${forward ? 1 : -1})`;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [awake, ref]);
  return (
    <div className="idea-garden" ref={ref} data-awake={awake} data-delivered={delivered}>
      <div className="garden-scenery" aria-hidden="true">
        <svg className="garden-landscape" viewBox="0 0 1400 610" preserveAspectRatio="none">
          <path d="M0 470Q180 320 381 476T790 480 1400 402V610H0Z" fill="#e4e8d7" />
          <path d="M0 533Q231 413 469 529T943 517 1400 495V610H0Z" fill="#d6dfd2" />
          <path d="M33 536Q382 452 651 553t700-6" fill="none" stroke="#b3c2ad" />
        </svg>
        <div className="garden-tree" data-shy={shy}>
          <GardenAnimal kind="monkey" />
        </div>
        <div className="garden-ground-friend" ref={turtle}>
          <GardenAnimal kind="tortoise" />
        </div>
        <div className="garden-bird-flight" ref={bird}>
          <GardenAnimal kind="bird" />
        </div>
        <svg className="garden-flight-routes" viewBox="0 0 1000 180" preserveAspectRatio="none">
          <path ref={elephantPath} d="M175 105C245 25 360 35 460 110S550 145 605 85" />
          <path ref={birdPath} className="garden-bird-route" d="M755 22Q815 5 855 25T770 36" />
        </svg>
      </div>
      <button
        className="garden-elephant-flight"
        ref={elephant}
        aria-label="Try to catch the flying elephant"
        onPointerEnter={() => {
          if (awake) burst.current = performance.now() + 1100;
        }}
        onClick={() => {
          if (awake) burst.current = performance.now() + 1600;
        }}
      >
        <GardenAnimal kind="elephant" />
      </button>
      <button
        className="garden-monkey-target"
        aria-label="Find the shy monkey"
        onPointerEnter={hide}
        onClick={hide}
      />
      <div className="garden-window">{children}</div>
      <div className="garden-caption">
        <span>
          {delivered ? "A small delivery. A shared idea." : "Good ideas deserve a little room to fly."}
        </span>
        <button
          type="button"
          onClick={() => setPaused(!paused)}
          disabled={reduced}
          aria-pressed={paused || reduced}
        >
          {paused || reduced ? <Play /> : <Pause />}
          {reduced ? "Motion reduced" : paused ? "Play the garden" : "Pause the garden"}
        </button>
      </div>
    </div>
  );
}
