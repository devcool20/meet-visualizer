import { type CSSProperties, type PointerEvent } from "react";
import { FileText } from "../components/InkIcons";
import { ArrowUpRight } from "lucide-react";
import { GardenAnimal } from "./GardenAnimals";
import { useSceneActive } from "./useSceneActive";

const stems = [
  { x: 4, size: 108, lean: -22, color: "#c17e88" }, { x: 13, size: 76, lean: 2, color: "#a683bc" },
  { x: 22, size: 114, lean: 13, color: "#d39a66" }, { x: 35, size: 71, lean: -17, color: "#ad8bc6" },
  { x: 47, size: 100, lean: 14, color: "#c97f8f" }, { x: 57, size: 67, lean: 17, color: "#9ea96f" },
  { x: 68, size: 105, lean: -16, color: "#a684c0" }, { x: 78, size: 85, lean: 18, color: "#dbab71" },
  { x: 88, size: 119, lean: 8, color: "#c98394" }, { x: 96, size: 77, lean: 19, color: "#9da870" },
];

function PrintedBorder() {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  function bend(event: PointerEvent<HTMLDivElement>) {
    if (!active || event.pointerType === "touch") return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - left) / width * 100;
    Array.from(event.currentTarget.children).forEach((flower, index) => {
      if (!(flower instanceof SVGElement)) return;
      const distance = x - stems[index].x;
      flower.style.setProperty("--bend", `${Math.sign(distance) * Math.max(0, 15 - Math.abs(distance)) * .85}deg`);
    });
  }
  return (
    <div ref={ref} aria-hidden="true" className="printed-border" data-active={active} onPointerMove={bend}
      onPointerLeave={(event) => Array.from(event.currentTarget.children).forEach((flower) => {
        if (flower instanceof SVGElement) flower.style.removeProperty("--bend");
      })}>
      {stems.map(({ x, size, color, lean }, index) => (
        <svg key={x} className="printed-stem" style={{ "--x": `${x}%`, "--size": `${size}px`, "--lean": `${lean}deg`, "--petal": color, "--beat": `${-1.34 * index}s` } as CSSProperties} viewBox="0 0 90 128">
          <path d="M47 127c2-34-6-63-1-90m2 80c-3-20-10-29-24-36m24 26c4-16 10-23 23-31" fill="none" stroke="#718060" strokeWidth="2" strokeLinecap="round" />
          <path d="M38 96C26 95 17 94 12 77c12-2 24 5 26 19Zm17 4c2-14 9-23 23-25-2 14-11 22-23 25Z" fill="#a9b285" stroke="#7b896a" strokeWidth="1.2" />
          <path d="m19 82 15 11m28 2 12-14" stroke="#708161" strokeWidth=".85" strokeLinecap="round" />
          {index % 3 === 1 ? <>
            <path className="printed-petals" d="M47 54C28 51 18 39 23 23c11 2 15 8 16 14-2-13 1-21 8-26 6 4 10 12 10 22 2-7 8-13 15-13 3 15-8 30-25 34Z" stroke="#815f75" strokeWidth="1.1" />
            <path d="M47 52c7-11 7-20 0-32m-2 32c-7-5-14-11-17-22m20 23c10-4 16-12 20-21" fill="none" stroke="#946d77" strokeWidth="1.1" strokeLinecap="round" />
          </> : <>
            <g className="printed-petals" stroke="#815f75" strokeWidth="1.1" strokeLinejoin="round">
              {[0, 60, 120, 180, 240, 300].map((angle) => <g key={angle} transform={`rotate(${angle} 46 39)`}>
                <path d={index % 3 === 2 ? "M45 38C33 31 37 18 48 6c8 14 12 26 0 33Z" : "M43 38C32 33 31 14 40 10c10-3 16 10 12 21l-5 8Z"} />
                <path d="M44 31q-2-7-1-12m4 10 2-7" fill="none" strokeWidth=".85" strokeLinecap="round" opacity=".65" />
              </g>)}
            </g>
            <path d="M40 40c0-7 10-10 14-4 5 9-4 15-11 11-2-1-3-4-3-7Z" fill="#e7c68f" stroke="#9e7756" />
            <path d="m44 38 2 2m4-3 1 2m-6 5 3-2" stroke="#946d51" strokeLinecap="round" />
          </>}
        </svg>
      ))}
    </div>
  );
}

type Row = { metric: string; values: number[]; total: string; question: string };
export default function Worktable({rows, selected, select}: {
  rows: Row[]; selected: number; select: (index:number)=>void;
}) {
  const { ref, active } = useSceneActive<HTMLDivElement>();
  function follow(event: PointerEvent<HTMLDivElement>) {
    if (!active || event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--look", ((event.clientX-box.left)/box.width-.5)*42+"px");
  }
  return <section className="landing-worktable" id="features" aria-labelledby="worktable-title">
    <div className="sr-wrap">
      <div className="open-ledger" id="sample-worktable" ref={ref} onPointerMove={follow} onPointerLeave={e=>e.currentTarget.style.removeProperty("--look")}>
        <div>
          <h2 id="worktable-title">Where did {rows[selected].total} come from?</h2>
          <p>Orumi adds up July, August and September from this sample report. Pick another row to update the chart.</p>
          <a className="sr-text-link" href="#demo">View the updated chart <ArrowUpRight/></a>
        </div>
        <div className="report-page">
          <GardenAnimal kind="elephant"/>
          <h3><FileText/> Q3 financial report</h3>
          <div className="ledger-head"><span>In thousands</span><span>Jul</span><span>Aug</span><span>Sep</span></div>
          {rows.map(({metric,values},i)=><button type="button" key={metric} aria-pressed={i===selected} onClick={()=>select(i)}>
            <strong>{metric}</strong>{values.map((v,j)=><span key={j}>${v}</span>)}
          </button>)}
          <div className="ledger-total" aria-live="polite">Q3 {rows[selected].metric.toLowerCase()} <strong>{rows[selected].total}</strong></div>
        </div>
      </div>
      <PrintedBorder/>
    </div>
  </section>;
}
