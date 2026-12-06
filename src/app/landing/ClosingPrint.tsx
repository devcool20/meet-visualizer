import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { PaintRoller, Radio } from "lucide-react";
import { useMotionPrefs } from "../motion";
import { useSceneActive } from "./useSceneActive";

type Point = { x: number; y: number };
const brushRadius = 55;

export default function ClosingPrint() {
  const id = useId();
  const { ref, active } = useSceneActive<HTMLDivElement>();
  const { reduced } = useMotionPrefs();
  const sheet = useRef<SVGSVGElement>(null);
  const headline = useRef<SVGGElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const roller = useRef<SVGGElement>(null);
  const pathData = useRef("");
  const previous = useRef<Point | null>(null);
  const frame = useRef<number | null>(null);
  const samples = useRef<Point[]>([]);
  const printed = useRef(new Set<number>());
  const [phase, setPhase] = useState<"ready" | "sweep" | "lift">("ready");

  function freshSheet() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    pathData.current = "";
    samples.current = [];
    printed.current.clear();
    previous.current = null;
    trail.current?.removeAttribute("d");
    roller.current?.removeAttribute("data-show");
  }

  useEffect(() => {
    if (reduced) {
      freshSheet();
      setPhase("ready");
    }
    return freshSheet;
  }, [reduced]);

  function ink(event: PointerEvent<SVGSVGElement>) {
    if (reduced || phase !== "ready" || (event.pointerType === "touch" && !event.buttons)) return;
    const inverse = sheet.current?.getScreenCTM()?.inverse();
    if (!inverse) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    const next = { x: Math.round(x), y: Math.round(y) };
    const last = previous.current;
    const gap = last ? Math.hypot(next.x - last.x, next.y - last.y) : 0;
    if (last && gap < 3) return;
    previous.current = next;
    // Start a new subpath after re-entry so the brush never paints a line across the gap.
    const move = !last || gap > brushRadius * 3;
    pathData.current += move ? `M${next.x} ${next.y}h.1` : `L${next.x} ${next.y}`;
    if (samples.current.length === 0) {
      headline.current?.querySelectorAll("text").forEach((line) => {
        [...(line.textContent ?? "")].forEach((char, index) => {
          if (char === " ") return;
          const box = line.getExtentOfChar(index);
          samples.current.push({ x: box.x + box.width / 2, y: box.y + box.height * .44 }, { x: box.x + box.width / 2, y: box.y + box.height * .72 });
        });
      });
    }
    const from = !move && last ? last : next;
    const dx = next.x - from.x;
    const dy = next.y - from.y;
    const squaredLength = dx * dx + dy * dy;
    samples.current.forEach((sample, index) => {
      const projection = squaredLength ? ((sample.x - from.x) * dx + (sample.y - from.y) * dy) / squaredLength : 0;
      const t = Math.max(0, Math.min(1, projection));
      if (Math.hypot(sample.x - from.x - dx * t, sample.y - from.y - dy * t) < brushRadius) printed.current.add(index);
    });
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      trail.current?.setAttribute("d", pathData.current);
      const latest = previous.current;
      if (!latest) return;
      roller.current?.setAttribute("transform", `translate(${latest.x} ${latest.y}) rotate(-16)`);
      roller.current?.setAttribute("data-show", "true");
    });
    if (samples.current.length && printed.current.size / samples.current.length >= .72) setPhase("lift");
  }

  function stopInk() {
    previous.current = null;
    roller.current?.removeAttribute("data-show");
  }

  return (
    <div className="closing-print" ref={ref} data-active={active} data-phase={phase}>
      <h2 className="sr-film-visually-hidden">Bring it into the room.</h2>
      <div className="closing-print-controls">
        <p className="sr-label"><Radio aria-hidden="true" /> Stash Live meetings</p>
        {!reduced && <button type="button" className="print-button" aria-disabled={phase !== "ready"} onClick={() => {
          if (phase === "ready") { stopInk(); setPhase("sweep"); }
        }}><PaintRoller size={16} aria-hidden="true" /> Paint the headline</button>}
      </div>
      <svg ref={sheet} className="closing-sheet" viewBox="0 0 1000 305" aria-hidden="true" onPointerMove={ink}
        onPointerDown={(event) => { if (event.pointerType !== "mouse") ink(event); }} onPointerUp={stopInk} onPointerLeave={stopInk} onPointerCancel={stopInk}>
        <defs>
          <pattern id={`${id}-print`} width="258" height="152" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
            <rect width="258" height="152" fill="#b69bd1" />
            <path d="M-13 25c43 47 103 20 126-8s66-32 97-8 24 57 63 63m-283-37C37 82 99 60 124 29s61-35 88-12 25 57 59 60m-284-31C42 92 105 74 132 41s56-36 80-14 22 55 58 60M-16 130c47-28 82-16 110-4s63 20 90-4 54-31 91-20m-290 37c45-29 78-16 108-4s63 19 91-5 55-29 89-20" fill="none" stroke="#76568e" strokeWidth="1.6" />
            <path d="m12 95 45-23 38 22-42 22Z" fill="#f3c3a2" stroke="#674f76" strokeWidth="1.5" />
            <path d="m15 95 39 4 3-26m-3 26-1 16m0-16 40-5" fill="none" stroke="#996e7b" strokeWidth="1.15" />
            <path d="M111 110c19-2 13-36 31-49m-20 44c-18-3-26-8-28-19 14-2 26 7 28 19Zm8-20c14 2 28-8 31-19-15-1-26 8-31 19Z" fill="#a9bd89" stroke="#62765a" strokeWidth="1.3" />
            <path d="M183 103c-16-4-18-14-8-18-10-13 3-19 13-13 5-15 21-12 22 1 16-7 25 7 13 15 15 6 11 18-3 19 3 14-10 21-23 9-10 8-21-1-14-13Z" fill="#e9a2ab" stroke="#885d83" strokeWidth="1.5" />
            <path d="M194 94c3-9 17-11 21-3 3 8-4 15-12 14-7-1-11-5-9-11Z" fill="#f7da8a" stroke="#9b745d" />
            <path d="m201 94 1 3m5-5 1 3m2 3-2 2m-54-63 12-10m-7 14 11-9m-13 88 7-6m-4 11 9-7m-144-91 3-10m-9 6 13-3m207 101 7-12m-11 6 15-2" stroke="#6d537e" strokeLinecap="round" />
          </pattern>
          <mask id={`${id}-type`} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="305">
            <use href={`#${id}-letters`} fill="white" />
          </mask>
          <mask id={`${id}-brush`} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="305">
            <path ref={trail} fill="none" stroke="white" strokeWidth={brushRadius * 2} strokeLinecap="round" strokeLinejoin="round" />
            {(reduced || phase === "lift") && <rect width="1000" height="305" fill="white" />}
            {phase === "sweep" && <rect className="print-sweep" width="1100" height="305" fill="white" onAnimationEnd={() => setPhase("lift")} />}
          </mask>
        </defs>
        <g className="print-type" id={`${id}-letters`} ref={headline}>
          <text x="49" y="129" textLength="834" lengthAdjust="spacingAndGlyphs">Bring it into</text>
          <text x="267" y="275" textLength="668" lengthAdjust="spacingAndGlyphs">the room.</text>
        </g>
        <g className="print-lift" mask={`url(#${id}-brush)`} onAnimationEnd={(event) => {
          if (event.currentTarget === event.target && phase === "lift") { freshSheet(); setPhase("ready"); }
        }}>
          <g mask={`url(#${id}-type)`}>
            <rect className="print-color" x="-28" y="-28" width="1056" height="361" fill={`url(#${id}-print)`} />
          </g>
        </g>
        <g ref={roller} className="print-roller">
          <path d="M18 4v17H-4v17" fill="none" stroke="#f4dac0" strokeWidth="3" strokeLinejoin="round" />
          <rect x="-22" y="-7" width="43" height="16" rx="6" fill="#ecc29e" stroke="#503d65" strokeWidth="2" />
          <path d="M-17-2H13M-17 3H15" stroke="#a37783" opacity=".8" strokeLinecap="round" />
          <path d="M-4 38v11" stroke="#f4dac0" strokeWidth="6" strokeLinecap="round" />
        </g>
      </svg>
      <span className="sr-film-visually-hidden" role="status">{phase === "lift" ? "Print complete." : ""}</span>
    </div>
  );
}
