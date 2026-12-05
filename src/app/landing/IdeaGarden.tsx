import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { useMotionPrefs } from "../motion";
import { GardenAnimal } from "./GardenAnimals";
import { useSceneActive } from "./useSceneActive";

export default function IdeaGarden({
  children,
  delivered,
}: {
  children: ReactNode;
  delivered: boolean;
}) {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  const { reduced } = useMotionPrefs();
  const [paused, setPaused] = useState(false),
    [shy, setShy] = useState(false);
  const turtle = useRef<HTMLDivElement>(null);
  const ambient = useRef(0),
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
    function tick(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ambient.current += dt;
      if (turtle.current && ref.current) {
        const width = turtle.current.offsetWidth;
        const range = ref.current.clientWidth + width * 2;
        const t = ((ambient.current * 18) % range) / range;
        turtle.current.style.transform = `translateX(${ref.current.clientWidth + width - t * range}px)`;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [awake, ref]);
  return (
    <div
      className="idea-garden"
      ref={ref}
      data-awake={awake}
      data-delivered={delivered}
    >
      <div className="garden-scenery" aria-hidden="true">
        <svg
          className="garden-landscape"
          viewBox="0 0 1400 610"
          preserveAspectRatio="none"
        >
          <path
            d="M0 470Q180 320 381 476T790 480 1400 402V610H0Z"
            fill="#e4e8d7"
          />
          <path
            d="M0 533Q231 413 469 529T943 517 1400 495V610H0Z"
            fill="#d6dfd2"
          />
          <path
            d="M33 536Q382 452 651 553t700-6"
            fill="none"
            stroke="#b3c2ad"
          />
        </svg>
        <div className="garden-tree" data-shy={shy}>
          <GardenAnimal kind="monkey" juggling active={awake} />
        </div>
        <div className="garden-ground-friend" ref={turtle}>
          <GardenAnimal kind="tortoise" active={awake} />
        </div>
      </div>
      <div className="garden-elephant-guest" aria-hidden="true">
        <GardenAnimal kind="elephant" active={awake} />
      </div>
      <button
        className="garden-monkey-target"
        aria-label="Play with the monkey"
        onPointerEnter={hide}
        onClick={hide}
      />
      <div className="garden-window">{children}</div>
      <div className="garden-caption">
        <span>
          {delivered
            ? "A small delivery. A shared idea."
            : "Good ideas deserve a little room to fly."}
        </span>
        <button
          type="button"
          onClick={() => setPaused(!paused)}
          disabled={reduced}
          aria-pressed={paused || reduced}
        >
          {paused || reduced ? <Play /> : <Pause />}
          {reduced
            ? "Motion reduced"
            : paused
              ? "Play the garden"
              : "Pause the garden"}
        </button>
      </div>
    </div>
  );
}
