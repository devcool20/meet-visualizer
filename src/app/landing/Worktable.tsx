import { FieldBook } from "@/app/components/PaperScene";
import { useId, useState, type CSSProperties, type DragEvent, type PointerEvent } from "react";
import { FileText } from "@/app/components/InkIcons";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { useSceneActive } from "./useSceneActive";

const questions = [
  { prompt: "How long will the prototype take?", value: "9 days", title: "Prototype build", source: "Fabrication and the fit check fit within the revised nine-day build window.", section: "Section 3" },
  { prompt: "How many teams are in the pilot?", value: "3 teams", title: "Pilot group", source: "Three internal teams will test the prototype in the first pilot.", section: "Section 4" },
];
const sampleCardDragType = "application/x-stash-sample-card";

function Etching({ scene }: { scene: "stage" | "answer" | "shape" }) {
  const id = useId();
  return (
    <svg className={`worktable-etching worktable-etching--${scene}`} viewBox="0 0 460 220" preserveAspectRatio={scene === "stage" ? "xMidYMid slice" : undefined} aria-hidden="true">
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(29)">
          <path d="M1 0v5 M3.8 1v2" stroke="currentColor" strokeWidth=".55" opacity=".42" />
        </pattern>
      </defs>
      {scene === "stage" && <>
        <path d="M0 188c65-13 109-9 168 10 68 22 168 6 292-33v55H0Z" fill="#c9d3bb" />
        <path d="M0 193c63-14 113-8 172 11 77 24 186-6 288-33M0 209c92-15 134 13 206 12" fill="none" stroke="#80917c" strokeWidth="1.2" />
        <path d="M49 186v-70c0-29 22-52 52-52h79c32 0 53 21 53 53v69" fill="#dccde9" stroke="#786688" strokeWidth="1.4" />
        <path d="M60 185v-68c0-23 17-43 43-43h76c26 0 43 17 43 42v69" fill={`url(#${id})`} opacity=".7" />
        <path d="M48 186h190m-195 5h200M66 56c12-13 29-21 45-22m-34 23c6-5 15-10 24-11" fill="none" stroke="#786688" strokeLinecap="round" />
        <path d="M80 186c5-19 19-23 44-29l9-24h32l6 22c27 4 43 13 49 31Z" fill="#705b8b" stroke="#514065" strokeWidth="1.4" />
        <path d="M123 113c-3-24 9-38 30-38 22 0 35 16 30 40l-7 27c-8 14-19 18-27 16-13-3-24-17-26-45Z" fill="#edb690" stroke="#71495c" strokeWidth="1.4" />
        <path d="M122 116c-10-16-4-38 4-44 13-12 40-13 56 4 4 5 4 16 2 27-5-3-8-9-11-15-11 9-27 9-43 6l-3 23Z" fill="#4f384d" stroke="#49344b" />
        <path d="M122 93c3-11 15-19 27-20m-25 25c8-7 17-10 24-10m15-13c7 2 13 8 16 14" fill="none" stroke="#946e80" strokeLinecap="round" />
        <path d="M134 112q3-3 8 0m15 0q4-3 8 0m-14 3-3 11 4 1m-9 9q8 5 16-1m-40 31q10 12 27 20m15 0q12-12 17-22" fill="none" stroke="#62445b" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M263 136q13 8 31 4m-30 7 19 3m111-68v18m-9-9h18m-50 85v12m-6-6h12" fill="none" stroke="#9f89ae" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="295" cy="75" r="24" fill="none" stroke="#a894b7" strokeDasharray="1 4" />
      </>}
      {scene === "answer" && <>
        <path d="M63 191c53-17 222-29 328-7-62 22-269 27-328 7Z" fill="#58755f" opacity=".12" />
        <g className="etching-sheet">
          <path d="m70 69 178-23 27 111-182 29Z" fill="#f9ebd7" stroke="#63745e" strokeWidth="1.6" />
          <path d="m75 77 176-23 24 106-180 28Z" fill={`url(#${id})`} />
          <path d="m83 64 153-39 29 115-156 37Z" fill="#fbf5e6" stroke="#63745e" strokeWidth="1.6" />
          <path d="m110 83 83-21m-80 32 105-27m-103 40 72-18m-65 42 100-24m-96 38 73-19" fill="none" stroke="#819379" strokeWidth="2.4" strokeLinecap="round" />
          <path d="m120 115 102-23 2 11-102 24Z" fill="#e5bb85" opacity=".73" />
        </g>
        <path d="M247 139q34 9 47-11m-11 2 13-3-8 12" fill="none" stroke="#64775e" strokeWidth="1.7" strokeLinecap="round" />
        <g className="etching-proof">
          <path d="m305 61 87 10-8 111-93-8Z" fill="#c3abdc" stroke="#77608b" strokeWidth="1.7" />
          <path d="m295 54 83 11-10 108-85-8Z" fill="#f9f1fa" stroke="#77608b" strokeWidth="1.5" />
          <path d="m306 78 48 5m-49 8 32 3m-38 50 48 5m-49 4 33 3" fill="none" stroke="#9c83b3" strokeWidth="2" strokeLinecap="round" />
          <path d="M316 116q6-10 14-1t15 2q-10 2-18 15-3-9-11-16Z" fill="#9870b5" />
        </g>
      </>}
      {scene === "shape" && <>
        <path d="M49 178c91-18 201-18 367-1-138 22-298 12-367 1Z" fill="#ab674a" opacity=".12" />
        <path d="M71 144 154 74l64 76-109 15Z" fill="none" stroke="#a67564" strokeDasharray="3 6" strokeWidth="2" strokeLinecap="round" />
        <path d="M222 118q25 8 45-8m-11 0 13-2-5 10" stroke="#875d56" strokeWidth="1.7" fill="none" strokeLinecap="round" />
        <g className="etching-solid">
          <path d="m311 58 49-22 55 82-50 35Z" fill="#b68acb" stroke="#866196" strokeWidth="1.7" />
          <path d="m273 149 92 4 50-35-92-3Z" fill="#9269aa" stroke="#76548d" strokeWidth="1.7" />
          <path d="m311 58 54 95-92-4Z" fill="#e7c7ec" stroke="#866196" strokeWidth="1.7" />
          <path d="m317 64 46 80 44-31-48-71Z" fill={`url(#${id})`} opacity=".7" />
          <path d="m289 137 21-58m-12 60 13-30m-5 31 6-12m20-85 15-8m-4 9 16-7" stroke="#9875a9" strokeWidth="1.1" fill="none" strokeLinecap="round" />
        </g>
      </>}
    </svg>
  );
}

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

export default function Worktable() {
  const { ref: circuitRef, active: circuitActive } = useSceneActive<HTMLDivElement>();
  const { ref: printsRef, active: printsActive } = useSceneActive<HTMLDivElement>();
  const sourceId = useId();
  const [selected, select] = useState<number | null>(null);
  const [source, showSource] = useState(false);
  const [shared, share] = useState(false);
  const [dragging, drag] = useState(false);
  const answer = selected === null ? null : questions[selected];

  function choose(index: number) {
    if (index === selected) return;
    select(index);
    showSource(false);
    share(false);
  }

  function drop(event: DragEvent<HTMLElement>) {
    if (!answer || event.dataTransfer.getData(sampleCardDragType) !== answer.title) return;
    event.preventDefault();
    share(true);
    drag(false);
  }

  return (
    <section className="landing-worktable" id="features" aria-labelledby="worktable-title">
      <div className="sr-wrap">
        <div className="worktable-heading">
          <h2 id="worktable-title">From voice to<br /> shared fact.</h2>
          <p>Pick a question from the Atlas design review. Open the build brief, then put the answer beside the speaker.</p>
        </div>
        <div ref={circuitRef} className="worktable-circuit" id="sample-worktable" data-active={circuitActive}>
          <svg className="worktable-wires" viewBox="0 0 1200 340" preserveAspectRatio="none" aria-hidden="true">
            <path d="M220 110H292Q309 110 309 133V174Q309 195 335 195H527Q545 195 545 177V106Q545 88 578 88H684" />
            {answer && <path className="wire-signal" key={selected} pathLength="1" d="M220 110H292Q309 110 309 133V174Q309 195 335 195H527" />}
            {shared && <path className="wire-signal" pathLength="1" d="M509 195H527Q545 195 545 177V106Q545 88 578 88H684" />}
          </svg>
          <div className="worktable-transcript">
            <div className="worktable-cap"><span className="worktable-status-dot" /> Transcript</div>
            <p className="worktable-speaker"><span aria-hidden="true">MS</span> Mira Shah</p>
            {questions.map((question, index) => <button type="button" key={question.prompt} aria-pressed={selected === index} onClick={() => choose(index)}>{question.prompt}<ArrowDownRight size={16} aria-hidden="true" /></button>)}
          </div>
          <div className="worktable-proof">
            <div className="worktable-cap"><FileText size={15} aria-hidden="true" /> Answer card</div>
            <span className="sr-film-visually-hidden" role="status">{answer ? `${answer.title}. ${answer.value}.` : ""}</span>
            {answer ? <div key={selected} className="worktable-answer" draggable={!shared} onDragStart={(event) => {
              event.dataTransfer.setData(sampleCardDragType, answer.title);
              event.dataTransfer.effectAllowed = "copy";
              drag(true);
            }} onDragEnd={() => drag(false)}>
              <h3>{answer.title}</h3><strong>{answer.value}</strong>
              <button type="button" className="worktable-source" aria-expanded={source} aria-controls={sourceId} onClick={() => showSource(!source)}>
                Build brief <ArrowUpRight size={14} aria-hidden="true" />
              </button>
              <blockquote hidden={!source} id={sourceId}><span>{answer.section}</span>{answer.source}</blockquote>
            </div> : <p className="worktable-empty"><FieldBook /> Pick a question to reveal its answer.</p>}
          </div>
          <section className="worktable-stage" aria-label="Sample meeting stage" data-dragging={dragging} onDragOver={(event) => {
            if (event.dataTransfer.types.includes(sampleCardDragType)) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }
          }} onDrop={drop}>
            <div className="worktable-cap">Atlas design review <span>Meeting stage</span></div>
            <div className="worktable-stage-art">
              <Etching scene="stage" />
              <span className="worktable-name">Mira Shah</span>
              {answer && shared && <article className="worktable-shared" key={selected}><h3>{answer.title}</h3><strong>{answer.value}</strong><span>Build brief</span></article>}
            </div>
            <div className="worktable-stage-base">
              <button type="button" onClick={() => share(!shared)} disabled={!answer}>
                {shared ? <><Check size={15} aria-hidden="true" /> Take card off stage</> : <>Share in the room <ArrowRight size={15} aria-hidden="true" /></>}
              </button>
              <p role="status">{shared && answer ? `${answer.value} on stage.` : ""}</p>
            </div>
          </section>
        </div>
        <div ref={printsRef} className="worktable-prints" data-active={printsActive}>
          <a href="#sample-worktable" className="worktable-print worktable-print--answer">
            <div><h3>Find the answer.</h3><p>Keep the passage close to the fact.</p></div><ArrowUpRight aria-hidden="true" /><Etching scene="answer" />
          </a>
          <a href="#sketchpad" className="worktable-print worktable-print--shape">
            <div><h3>Show the idea.</h3><p>Turn a sketch into something you can rotate.</p></div><ArrowUpRight aria-hidden="true" /><Etching scene="shape" />
          </a>
        </div>
        <PrintedBorder />
      </div>
    </section>
  );
}
