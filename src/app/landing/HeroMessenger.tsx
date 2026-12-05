import { SceneIllustration } from "./SceneIllustration";
import { useEffect, useRef } from "react";

function Envelope() {
  return (
    <g stroke="#68546a" strokeWidth="1.3" strokeLinejoin="round">
      <path d="M-7 0H7V10H-7Z" fill="#fff4ce" />
      <path d="m-7 0 7 5 7-5" fill="none" />
      <circle cy="5" r="1.25" fill="#bd7965" stroke="none" />
    </g>
  );
}

const birdWidth = 64,
  birdHeight = 44,
  beakX = 25,
  beakY = -3;

export function HeroMessenger({ active }: { active: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const courier = useRef<SVGSVGElement>(null);
  const sculpture = useRef<HTMLDivElement>(null);
  const letter = useRef<SVGSVGElement>(null);
  const distance = useRef<number | null>(null);
  const outward = useRef(true);
  const delivery = useRef<{ x: number; y: number; age: number } | null>(null);

  useEffect(() => {
    const root = host.current,
      bird = courier.current,
      envelope = letter.current;
    if (!active || !root || !bird || !envelope) return;
    const anchor = sculpture.current?.querySelector<HTMLElement>(
      ".scene-illustration",
    );
    const carried = bird.querySelector(".carried-mail");
    let width = root.clientWidth,
      height = root.clientHeight;
    const observer = new ResizeObserver(() => {
      const next = root.clientWidth;
      if (distance.current !== null)
        distance.current *= (next + 2 * birdWidth) / (width + 2 * birdWidth);
      width = next;
      height = root.clientHeight;
    });
    observer.observe(root);
    let last = performance.now(),
      frame = 0;
    function fly(now: number) {
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      const length = width + 2 * birdWidth;
      let travelled =
        (distance.current ?? length * 0.16) +
        dt * Math.min(109, Math.max(64, width * 0.075));
      if (travelled >= length) {
        travelled -= length;
        outward.current = !outward.current;
        delivery.current = null;
      }
      distance.current = travelled;
      const direction = outward.current ? 1 : -1;
      const progress = travelled / length;
      const x = outward.current
        ? travelled - birdWidth
        : width + birdWidth - travelled;
      const lane = outward.current ? 28 : height - 28;
      const y = lane + 7 * Math.sin(progress * 2 * Math.PI);
      const pitch = Math.atan2(
        14 * Math.PI * Math.cos(progress * 2 * Math.PI),
        length,
      );
      bird!.style.transform = `translate(${x - birdWidth / 2}px,${y - birdHeight / 2}px) scaleX(${direction}) rotate(${pitch}rad)`;
      if (sculpture.current)
        sculpture.current.style.transform = bird!.style.transform;
      const localX = Number.parseFloat(
        anchor?.style.getPropertyValue("--beak-x") ?? "",
      );
      const localY = Number.parseFloat(
        anchor?.style.getPropertyValue("--beak-y") ?? "",
      );
      const bx = Number.isFinite(localX) ? localX - birdWidth / 2 : beakX;
      const by = Number.isFinite(localY) ? localY - birdHeight / 2 : beakY;
      carried?.setAttribute(
        "transform",
        `translate(${bx + birdWidth / 2} ${by + birdHeight / 2}) rotate(-8)`,
      );
      const gripX =
        x + direction * (bx * Math.cos(pitch) - by * Math.sin(pitch));
      const gripY = y + bx * Math.sin(pitch) + by * Math.cos(pitch);
      if (
        !delivery.current &&
        (outward.current ? gripX >= width - 19 : gripX <= 19)
      ) {
        delivery.current = { x: gripX, y: gripY, age: 0 };
      }
      bird!.dataset.carrying = String(!delivery.current);
      const drop = delivery.current;
      if (drop) {
        drop.age += dt;
        const fall = Math.min(1, drop.age / 1.1);
        envelope!.style.transform = `translate(${drop.x - 8 + direction * 3 * Math.sin(fall * Math.PI)}px,${drop.y + fall * fall * 22}px) rotate(${direction * fall * 15}deg)`;
        envelope!.style.opacity = String(Math.min(1, (1 - fall) * 4));
      } else envelope!.style.opacity = "0";
      frame = requestAnimationFrame(fly);
    }
    frame = requestAnimationFrame(fly);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [active]);

  return (
    <div
      ref={host}
      className="hero-messenger"
      data-active={active}
      aria-hidden="true"
    >
      <svg
        ref={courier}
        className="courier-bird"
        viewBox="0 0 64 44"
        fill="none"
      >
        <g
          className="courier-flat"
          stroke="#675365"
          strokeWidth="1.2"
          strokeLinejoin="round"
        >
          <path
            className="courier-far-wing"
            d="M30 23Q25 12 31 3q2-3 3 3l4 14"
            fill="#c0abc9"
          />
          <path
            d="m16 24-13 5 9-9-11-2 17 1c8-4 14-1 20 0q6-8 13-4 4 2 3 7-3 3-7 3-9 10-20 7-7-1-12-8Z"
            fill="#f3d3a7"
          />
          <path d="M17 24q11 10 24 3" stroke="#bc977c" strokeWidth=".8" />
          <path d="m53 17 6 2-6 2" fill="#a97a57" />
          <circle cx="49.5" cy="17.8" r="1.15" fill="#493b49" stroke="none" />
          <g className="courier-near-wing">
            <path
              d="M31 25Q15 23 9 5q0-2 2 0l8 7-3-9q0-2 2 0l8 9-1-8q0-2 2 1 8 12 8 17Z"
              fill="#d8c6e1"
            />
            <path
              d="M14 10q4 10 15 13m-8-14 10 13"
              stroke="#a68dae"
              strokeWidth=".8"
            />
          </g>
        </g>
        <g className="carried-mail" transform="translate(57 19) rotate(-8)">
          <Envelope />
        </g>
      </svg>
      <div className="courier-sculpture" ref={sculpture}>
        <SceneIllustration subject="courier" active={active} />
      </div>
      <svg ref={letter} className="dropped-mail" viewBox="-8 0 16 12">
        <Envelope />
      </svg>
    </div>
  );
}
