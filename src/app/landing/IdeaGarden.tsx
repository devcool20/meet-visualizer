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
    turtle = useRef<HTMLDivElement>(null);
  const elephantPath = useRef<SVGPathElement>(null);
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
    const pathLength = elephantPath.current?.getTotalLength() ?? 0;
    let gardenWidth = 0, elephantWidth = 0, elephantHeight = 0, turtleWidth = 0;
    function measure() {
      gardenWidth = ref.current?.clientWidth ?? 0;
      elephantWidth = elephant.current?.offsetWidth ?? 0;
      elephantHeight = elephant.current?.offsetHeight ?? 0;
      turtleWidth = turtle.current?.offsetWidth ?? 0;
    }
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [ref.current, elephant.current, turtle.current]) {
      if (element) observer.observe(element);
    }
    function place(el: HTMLElement | null, path: SVGPathElement | null, t: number) {
      if (!el || !path || !pathLength) return;
      const p = t % 1, len = pathLength;
      const point = path.getPointAtLength(p * len), ahead = path.getPointAtLength((p * len + 2) % len);
      const dx = (ahead.x-point.x)*gardenWidth/1000, dy = ahead.y-point.y;
      const angle = Math.atan2(dy, Math.max(1,dx));
      el.style.opacity = String(Math.min(1,p*9,(1-p)*9));
      el.style.transform = `translate(${point.x / 1000 * gardenWidth - elephantWidth / 2}px,${point.y - elephantHeight / 2}px) rotate(${Math.max(-9,Math.min(9,angle*180/Math.PI))}deg)`;


    }
    function tick(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      speed.current += (now < burst.current ? 1.25 - speed.current : 1 - speed.current) * Math.min(1, dt * 4);
      elapsed.current += dt * speed.current;
      ambient.current += dt;
      place(elephant.current, elephantPath.current, elapsed.current / 22);
      if (turtle.current && ref.current) {
        const t = (ambient.current / 40) % 1, width = turtleWidth;
        turtle.current.style.transform = `translateX(${-width + t * (gardenWidth + width * 2)}px)`;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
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
          <GardenAnimal kind="monkey" juggling />
        </div>
        <div className="garden-ground-friend" ref={turtle}>
          <GardenAnimal kind="tortoise" />
        </div>
        <svg className="garden-flight-routes" viewBox="0 0 1000 180" preserveAspectRatio="none">
          <path ref={elephantPath} d="M150 110C245 42 450 50 600 100" />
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
        aria-label="Play with the juggling monkey"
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
