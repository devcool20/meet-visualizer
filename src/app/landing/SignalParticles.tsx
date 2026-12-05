import { useLayoutEffect, useRef } from "react";

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => value * value * (3 - 2 * value);

/** The press and its paper share a clock and CSS-pixel coordinates. */
export function SignalParticles({
  phase,
  active,
}: {
  phase: string;
  active: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const finished = useRef(false);
  useLayoutEffect(() => {
    if (phase !== "answer") finished.current = false;
    const canvas = ref.current;
    const bed = canvas?.parentElement;
    const sheet = bed?.querySelector<HTMLElement>(".receiving-sheet");
    const bell = bed?.querySelector("[data-bell]");
    const ctx = canvas?.getContext("2d");
    if (
      !canvas ||
      !bed ||
      !sheet ||
      !bell ||
      !ctx ||
      phase !== "answer" ||
      finished.current
    )
      return;
    if (!active) {
      finished.current = true;
      return;
    }

    let frame = 0;
    let width = 0,
      height = 0;
    let from = { x: 0, y: 0 },
      paper = { x: 0, y: 0, width: 0, height: 0 };
    let stacked = false;
    function measure() {
      const bounds = bed!.getBoundingClientRect();
      const origin = (
        bed!.querySelector(
          ':is([data-rendered="true"],[data-preview="true"]) [data-bell-three]',
        ) ?? bell!
      ).getBoundingClientRect();
      const target = sheet!.getBoundingClientRect();
      stacked =
        getComputedStyle(sheet!).getPropertyValue("--ink-direction").trim() ===
        "to bottom";
      width = bounds.width;
      height = bounds.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = Math.round(width * ratio);
      canvas!.height = Math.round(height * ratio);
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
      from = {
        x: origin.x + origin.width / 2 - bounds.x,
        y: origin.y + origin.height / 2 - bounds.y,
      };
      paper = {
        x: target.x - bounds.x,
        y: target.y - bounds.y,
        width: target.width,
        height: target.height,
      };
    }

    const observer = new ResizeObserver(measure);
    observer.observe(bed);
    observer.observe(sheet);
    measure();
    const start = performance.now();
    bed.dataset.printing = "true";
    sheet.style.setProperty("--developed", "-32px");
    function draw(now: number) {
      const time = (now - start) / 1000;
      const progress = smooth(clamp((time - 0.39) / 1.12));
      const dimension = stacked ? paper.height : paper.width;
      const edge = -32 + (dimension + 34) * progress;
      sheet!.style.setProperty("--developed", edge + "px");
      ctx!.clearRect(0, 0, width, height);
      const ink =
        clamp(time / 0.12) * (1 - smooth(clamp((time - 1.14) / 0.49)));
      const reach = smooth(clamp(time / 0.46));
      for (let strand = -1; strand <= 1; strand++) {
        // Continuous inlet of ink, broken increasingly finely toward the paper.
        const endX =
          paper.x + (stacked ? paper.width * (0.64 + strand * 0.08) : 4);
        const endY = stacked
          ? paper.y - 2
          : paper.y + paper.height * (0.5 + strand * 0.13);
        const span = endX - from.x;
        const bend = stacked ? 65 : Math.max(16, span * 0.41);
        function point(t: number) {
          const u = 1 - t;
          return {
            x:
              u * u * u * from.x +
              3 * u * u * t * (from.x + bend) +
              3 * u * t * t * (endX - (stacked ? -28 : span * 0.26)) +
              t * t * t * endX,
            y:
              u * u * u * from.y +
              3 * u * u * t * (from.y - 17 + strand * 10) +
              3 * u * t * t * (endY + (stacked ? -5 : 12 - strand * 5)) +
              t * t * t * endY,
          };
        }
        const color = ["#a47e9f", "#826386", "#b59374"][strand + 1];
        ctx!.strokeStyle = color;
        ctx!.fillStyle = color;
        ctx!.lineWidth = 1.15;
        ctx!.globalAlpha = ink * 0.8;
        ctx!.beginPath();
        for (let i = 0; i <= 40; i++) {
          const p = point(Math.min(reach, (i / 40) * 0.39));
          if (i === 0) ctx!.moveTo(p.x, p.y);
          else ctx!.lineTo(p.x, p.y);
        }
        ctx!.stroke();
        for (let i = 0; i < 68; i++) {
          const t = 0.39 + ((i / 68 + time * 0.27) % 1) * 0.61;
          if (t > reach) continue;
          const p = point(t);
          const spread = (t - 0.39) ** 2 * 4;
          ctx!.globalAlpha = ink * (0.36 + 0.46 * Math.sin(t * Math.PI));
          ctx!.fillRect(
            p.x,
            p.y + Math.sin(i * i * 2.13 + strand) * spread,
            1.15,
            1.15,
          );
        }
      }
      if (time < 1.65) frame = requestAnimationFrame(draw);
      else {
        finished.current = true;
        finish();
      }
    }
    function finish() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      delete bed!.dataset.printing;
      sheet!.style.removeProperty("--developed");
      ctx!.clearRect(0, 0, width, height);
    }
    frame = requestAnimationFrame(draw);
    return finish;
  }, [phase, active]);
  return <canvas ref={ref} className="signal-particles" aria-hidden="true" />;
}
