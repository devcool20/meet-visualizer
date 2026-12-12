import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { PaintRoller, Radio } from "lucide-react";
import { useMotionPrefs } from "../motion";
import { useSceneActive } from "./useSceneActive";

type Point = { x: number; y: number };
const brushRadius = 47;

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
  const tilt = useRef(-9);
  const frame = useRef<number | null>(null);
  const samples = useRef<Point[]>([]);
  const printed = useRef(new Set<number>());
  const [phase, setPhase] = useState<"ready" | "sweep" | "done">("ready");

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
    if (pathData.current.length > 65000) { stopInk(); setPhase("sweep"); return; }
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
    if (Math.abs(dx) > 1) tilt.current = dx < 0 ? 9 : -9;
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      trail.current?.setAttribute("d", pathData.current);
      const latest = previous.current;
      if (!latest) return;
      roller.current?.setAttribute("transform", `translate(${latest.x} ${latest.y}) rotate(${tilt.current})`);
      roller.current?.setAttribute("data-show", "true");
    });
    if (samples.current.length && printed.current.size / samples.current.length >= .88) { stopInk(); setPhase("done"); }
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
        {!reduced && <button type="button" className="print-button" disabled={phase === "sweep"} onClick={() => {
          if (phase === "done") { freshSheet(); setPhase("ready"); }
          else { stopInk(); setPhase("sweep"); }
        }}><PaintRoller size={16} aria-hidden="true" /> {phase === "done" ? "Start over" : phase === "sweep" ? "Painting…" : "Paint the headline"}</button>}
      </div>
      <svg ref={sheet} className="closing-sheet" viewBox="0 0 1000 305" aria-hidden="true" onPointerMove={ink}
        onPointerDown={(event) => { if (event.pointerType !== "mouse") ink(event); }} onPointerUp={event => { if (event.pointerType !== "mouse") stopInk(); }} onPointerLeave={stopInk} onPointerCancel={stopInk}>
        <defs>
          <g id={id+"-tool"} stroke="#382743" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
            <path d="M0 -42v-7h25v50h16" fill="none" stroke="#ffe5b6" strokeWidth="5" />
            <rect x="-14" y="-44" width="29" height="88" rx="10" fill="#e8acbc" />
            <path d="M-9 -34v65m7-67v12m0 4v40m0 6v8" stroke="#ffe0c6" />
            <path d="M9 -34v62" stroke="#b16b96" strokeDasharray="3 6" />
            <path d="M37 -6q-4 5 0 14l28 3q13-1 10-12-2-8-11-8Z" fill="#ffcd7a" />
            <path d="M48 -2v2m14-2v2m-11 3q4 4 8 0" />
          </g>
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
            {(reduced || phase === "done") && <rect width="1000" height="305" fill="white" />}
            {phase === "sweep" && <g fill="white">
              <rect className="print-pass first-pass" x="-1100" width="1100" height="153" />
              <rect className="print-pass last-pass" x="0" y="153" width="1100" height="152" onAnimationEnd={() => setPhase("done")} />
            </g>}
          </mask>
        </defs>
        <g className="print-type" id={`${id}-letters`} ref={headline}>
          <text x="49" y="129" textLength="834" lengthAdjust="spacingAndGlyphs">Bring it into</text>
          <text x="267" y="275" textLength="668" lengthAdjust="spacingAndGlyphs">the room.</text>
        </g>
        <g pointerEvents="none" mask={`url(#${id}-brush)`}>
          <g mask={`url(#${id}-type)`}>
            <rect className="print-color" x="-28" y="-28" width="1056" height="361" fill={`url(#${id}-print)`} />
          </g>
        </g>
        <g ref={roller} className="print-roller"><use href={`#${id}-tool`} /></g>
        {phase === "sweep" && <g pointerEvents="none">
          <g className="print-pass first-pass"><use href={`#${id}-tool`} transform="translate(0 77) scale(1 1.65)" /></g>
          <g className="print-pass last-pass"><use href={`#${id}-tool`} transform="translate(0 228) scale(-1 1.65)" /></g>
        </g>}
        {phase === "done" && <g className="print-flourish" fill="none" stroke="#ffd599" strokeWidth="4" strokeLinecap="round">
          <path d="M903 53q17-1 20-24 2 22 18 24-16 4-18 24-3-21-20-24ZM937 92l13 6m-11-23 19-5" />
          <path d="M168 216q14-1 17-21 3 19 17 21-15 3-17 21-3-18-17-21Zm-2 24-14 13m33-2-2 17" />
        </g>}
      </svg>
      <span className="sr-film-visually-hidden" role="status">{phase === "done" ? "Print complete." : ""}</span>
    </div>
  );
}
