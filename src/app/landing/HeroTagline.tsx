import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMotionPrefs } from "../motion";
import { createTaglineDissolve, type DissolveHandle } from "./heroTaglineShader";
import { useSceneActive } from "./useSceneActive";

export interface TaglineItem {
  lead: string;
  accent: string;
}

export const HERO_TAGLINES: readonly TaglineItem[] = [
  {
    lead: "Ask about your docs mid-call.",
    accent: "Live charts appear on screen.",
  },
  {
    lead: "Your reports,",
    accent: "answered live on your video call.",
  },
  {
    lead: "Say a question in your call.",
    accent: "Pull cited charts straight from your files.",
  },
];

const HOLD_MS = 1000;
// 20% slower than 1050ms (~1315ms sweep) for a smooth, deliberate peel.
const ERASE_SWEEP_MS = 1315;
const CHAR_MS = 34;
const SPACE_MS = 18;
const PAUSE_PUNCT_MS = 135;
const FEATHER_PX = 7;

const CANVAS_PAD_LEFT = 48;
const CANVAS_PAD_RIGHT = 88;
const CANVAS_PAD_TOP = 64;
const CANVAS_PAD_BOTTOM = 44;

type Phase = "hold" | "erase" | "type";

function totalLength(item: TaglineItem): number {
  return item.lead.length + 1 + item.accent.length;
}

function charDelay(item: TaglineItem, nextIndex: number): number {
  const full = `${item.lead} ${item.accent}`;
  const prev = full[nextIndex - 1] ?? "";
  if (prev === " ") return SPACE_MS;
  if (prev === "." || prev === ",") return PAUSE_PUNCT_MS;
  return CHAR_MS;
}

export function HeroTagline() {
  const scene = useSceneActive<HTMLParagraphElement>();
  const { reduced } = useMotionPrefs();

  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("hold");
  const [typed, setTyped] = useState(() => totalLength(HERO_TAGLINES[0]));

  const stageRef = useRef<HTMLSpanElement>(null);
  const leadRef = useRef<HTMLSpanElement>(null);
  const accentRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dissolveRef = useRef<DissolveHandle | null>(null);
  const rafRef = useRef<number>(0);

  const item = HERO_TAGLINES[index];
  const fullLen = totalLength(item);

  const leadShown = item.lead.slice(0, Math.min(item.lead.length, typed));
  const leadRest = item.lead.slice(leadShown.length);
  const accentTypedCount = Math.max(0, typed - item.lead.length - 1);
  const accentShown = item.accent.slice(0, accentTypedCount);
  const accentRest = item.accent.slice(accentShown.length);
  const spaceTyped = typed > item.lead.length;
  const caretInLead = typed <= item.lead.length;

  const clearMask = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.maskImage = "";
    stage.style.webkitMaskImage = "";
    stage.style.visibility = "";
  };

  const disposeCanvas = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (dissolveRef.current) {
      dissolveRef.current.dispose();
      dissolveRef.current = null;
    }
  };

  // Clear mask atomically BEFORE browser paint only after React commits the new phase.
  useLayoutEffect(() => {
    if (phase !== "erase") clearMask();
  }, [phase, index]);

  // Reduced motion: always show the first line cleanly and statically.
  useEffect(() => {
    if (!reduced) return;
    disposeCanvas();
    clearMask();
    setIndex(0);
    setTyped(totalLength(HERO_TAGLINES[0]));
    setPhase("hold");
  }, [reduced]);

  // Pause and restore readable line if scrolled offscreen or tab hidden.
  useEffect(() => {
    if (scene.active || reduced) return;
    disposeCanvas();
    if (phase === "erase") {
      setTyped(fullLen);
      setPhase("hold");
    }
  }, [scene.active, reduced, phase, fullLen]);

  // Reset active dissolve cleanly on theme switch or resize so colors/coords stay exact.
  useEffect(() => {
    if (reduced) return;
    const onInvalidate = () => {
      if (!dissolveRef.current) return;
      disposeCanvas();
      setTyped(fullLen);
      setPhase("hold");
    };
    const themeObs = new MutationObserver(onInvalidate);
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    window.addEventListener("resize", onInvalidate, { passive: true });
    return () => {
      themeObs.disconnect();
      window.removeEventListener("resize", onInvalidate);
    };
  }, [reduced, fullLen]);

  // Cleanup on unmount.
  useEffect(() => () => {
    disposeCanvas();
    clearMask();
  }, []);

  // State machine: hold (1000ms) -> right-to-left shader erase -> typewriter -> hold.
  useEffect(() => {
    if (!scene.active || reduced) return;

    if (phase === "hold") {
      const timer = window.setTimeout(() => {
        setPhase("erase");
      }, HOLD_MS);
      return () => window.clearTimeout(timer);
    }

    if (phase === "type") {
      if (typed >= fullLen) {
        setPhase("hold");
        return;
      }
      const timer = window.setTimeout(() => {
        setTyped((c) => Math.min(fullLen, c + 1));
      }, charDelay(item, typed));
      return () => window.clearTimeout(timer);
    }

    // phase === "erase"
    const stage = stageRef.current;
    const lead = leadRef.current;
    const accent = accentRef.current;
    const canvas = canvasRef.current;
    if (!stage || !lead || !accent || !canvas) {
      setIndex((i) => (i + 1) % HERO_TAGLINES.length);
      setTyped(0);
      setPhase("type");
      return;
    }

    const isDark = document.documentElement.classList.contains("dark");
    const handle = createTaglineDissolve(canvas, {
      canvasPadLeft: CANVAS_PAD_LEFT,
      canvasPadTop: CANVAS_PAD_TOP,
      canvasPadRight: CANVAS_PAD_RIGHT,
      canvasPadBottom: CANVAS_PAD_BOTTOM,
      leadEl: lead,
      accentEl: accent,
      stageEl: stage,
      sweepMs: ERASE_SWEEP_MS,
      isDark,
    });

    if (!handle) {
      setIndex((i) => (i + 1) % HERO_TAGLINES.length);
      setTyped(0);
      setPhase("type");
      return;
    }

    dissolveRef.current = handle;
    const start = performance.now();
    const minX = handle.minX;
    const maxX = handle.maxX;

    const applyMask = (elapsed: number) => {
      const sweepP = Math.min(1, elapsed / ERASE_SWEEP_MS);
      const frontX = maxX + 4 - sweepP * (maxX - minX + FEATHER_PX * 2 + 14);
      const leftStop = Math.round(frontX - FEATHER_PX);
      const rightStop = Math.round(frontX + FEATHER_PX);
      const mask = `linear-gradient(to right, #000 ${leftStop}px, transparent ${rightStop}px)`;
      stage.style.maskImage = mask;
      stage.style.webkitMaskImage = mask;
    };

    applyMask(0);

    const frame = (now: number) => {
      const elapsed = Math.max(0, now - start);
      handle.render(elapsed);
      applyMask(elapsed);

      if (elapsed >= handle.totalMs) {
        // Keep the old line hidden until useLayoutEffect runs after React commits typed=0.
        stage.style.visibility = "hidden";
        stage.style.maskImage = "linear-gradient(to right, transparent 0%, transparent 100%)";
        stage.style.webkitMaskImage = "linear-gradient(to right, transparent 0%, transparent 100%)";
        disposeCanvas();
        setIndex((i) => (i + 1) % HERO_TAGLINES.length);
        setTyped(0);
        setPhase("type");
        return;
      }
      rafRef.current = requestAnimationFrame(frame);
    };

    rafRef.current = requestAnimationFrame(frame);
    return disposeCanvas;
  }, [scene.active, reduced, phase, typed, item, fullLen]);

  return (
    <p ref={scene.ref} className="hero-tagline">
      <span className="sr-only">
        {item.lead} {item.accent}
      </span>
      <span className="hero-tagline-sizer" aria-hidden="true">
        {HERO_TAGLINES.map((entry, idx) => (
          <span key={idx}>
            <span>{entry.lead}</span> <span>{entry.accent}</span>
          </span>
        ))}
      </span>
      <span className="hero-tagline-layer" aria-hidden="true">
        <span className="hero-tagline-box">
          <span
            ref={stageRef}
            className="hero-tagline-stage"
            data-phase={phase}
          >
            <span ref={leadRef} className="hero-tagline-lead">
              {leadShown}
              {!reduced && phase !== "erase" && caretInLead && (
                <span className="hero-tagline-caret" data-phase={phase} />
              )}
              {leadRest && <span className="hero-tagline-ghost">{leadRest}</span>}
            </span>{" "}
            <span ref={accentRef} className="hero-tagline-accent">
              {!spaceTyped && leadRest ? "" : accentShown}
              {!reduced && phase !== "erase" && !caretInLead && (
                <span className="hero-tagline-caret" data-phase={phase} />
              )}
              {accentRest && (
                <span className="hero-tagline-ghost">{accentRest}</span>
              )}
            </span>
          </span>
          <canvas
            ref={canvasRef}
            className="hero-tagline-canvas"
            style={{
              left: -CANVAS_PAD_LEFT,
              top: -CANVAS_PAD_TOP,
              width: `calc(100% + ${CANVAS_PAD_LEFT + CANVAS_PAD_RIGHT}px)`,
              height: `calc(100% + ${CANVAS_PAD_TOP + CANVAS_PAD_BOTTOM}px)`,
            }}
          />
        </span>
      </span>
    </p>
  );
}
