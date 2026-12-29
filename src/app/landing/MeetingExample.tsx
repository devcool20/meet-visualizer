import { SpringRail } from '@/app/components/SpringRail';
import { InkHeading } from "./InkHeading";
import { ProductFilm } from "./ProductFilm";
import "../dashboard/vaults.css";
import "../dashboard/vault-answer-feedback.css";
import { Elephant } from "../components/Elephant";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Check, ChevronDown, FileText, Flag, LockKeyhole, RotateCcw, Pause } from "lucide-react";
import { Mic, Video, Sparkles } from "../components/InkIcons";
import { chartInsight } from "../dashboard/chartSummary";
import { buildOpenUIAnswerProgram } from "@/lib/openui/fromCardSpec";
import { OrumiOpenUIRenderer } from "@/lib/openui/OrumiOpenUIRenderer";
import { chooseVaultChart, type CardSpec } from "@stash/card-spec";
import { MovableRoomCard } from "../meet/components/RoomCard";
import type { CardUpdate } from "../meet/lib/card-layout";
import { DemoPortrait } from "./DemoPortrait";
import { useSceneActive } from "./useSceneActive";

const rows = [
  { metric: "Revenue", question: "How much did we sell in Q3?", values: [42, 51, 61] },
  { metric: "Operating loss", question: "What about operating losses?", values: [16, 9, 4] },
];
const report = rows.map(row => {
  const series = row.values.map((value, i) => ({label: ["Jul", "Aug", "Sep"][i], value: value * 1000}));
  return { ...row, total: "$" + series.reduce((sum,point)=>sum+point.value,0).toLocaleString("en-US"),
    chart: chooseVaultChart(series, row.metric, "$", "bar", "bar", false) };
});
const examples = [...rows, {metric:"Geometry",question:"Draw a circle and a rectangle."},
  {metric:"Everyday",question:"What’s a red-eye flight?"}];
const beats = [1850, 380, 540, 2100, 1050, 880, 4400] as const;
const phases = ["Press Shift to ask", "Shift pressed", "Listening…", "Mira is speaking", "Press Shift to send", "Building cards…", "Drag either card"];

const FEEDBACK_REASONS = [
  "Wrong subject",
  "Wrong values",
  "Missed evidence",
  "Unclear card",
] as const;

function DemoCardFooter() {
  const [sent, setSent] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!sent) return;
    const t = window.setTimeout(() => setSent(null), 2200);
    return () => window.clearTimeout(t);
  }, [sent]);

  if (sent) {
    return (
      <div className="demo-card-footer">
        <span className="demo-feedback-sent" role="status">
          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
          Feedback noted ({sent.toLowerCase()}).
        </span>
      </div>
    );
  }

  return (
    <div className="demo-card-footer">
      <details
        ref={detailsRef}
        className="vault-answer-feedback demo-card-details"
        onPointerDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
      >
        <summary>
          <ChevronDown size={12} strokeWidth={2} className="demo-card-caret" aria-hidden="true" />
          <Flag size={11} strokeWidth={2} aria-hidden="true" />
          <span>Report an issue</span>
        </summary>
        <div>
          {FEEDBACK_REASONS.map(reason => (
            <button
              key={reason}
              type="button"
              onClick={() => {
                if (detailsRef.current) detailsRef.current.open = false;
                setSent(reason);
              }}
            >
              {reason}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}

export default function MeetingExample() {
  const { ref, active, visible } = useSceneActive<HTMLElement>();
  const [step, setStep] = useState(0);
  const [paused, pause] = useState(false);
  const [inView, setInView] = useState(false);
  const [words, setWords] = useState(0);
  const shift = useRef(false);
  const [selected, select] = useState(0);
  const [update,setUpdate] = useState<CardUpdate>({});
  const [insight, setInsight] = useState<CardUpdate>({});
  const [dragged,setDragged] = useState(false);
  const example = examples[selected];
  const row = report[selected];
  const listening = step>=2 && step<=4;
  const playing = step>=0 && !paused && active;
  const revealed = step<0 || step===6 || (visible && !active);
  const spoken = example.question.split(" ");
  const status = paused ? "Paused" : revealed ? (row ? "Cards ready" : "Card ready") : phases[step];
  function show(index:number, start = 1) {
    setStep(active ? start : -1); select(index); setUpdate({}); setInsight({}); setDragged(false);
    setWords(0); pause(false);
  }
  function advance() {
    if (!active) { show(selected,-1); return; }
    if (listening) { pause(false); setStep(5); }
    else if (step!==5) show(selected);
  }
  useEffect(()=>{
    if(!ref.current || typeof IntersectionObserver==="undefined") return;
    const observer=new IntersectionObserver(([entry])=>setInView(entry.intersectionRatio>=.45),{threshold:.45});
    observer.observe(ref.current.querySelector(".demo-stage")!);
    return ()=>observer.disconnect();
  },[ref]);
  useEffect(()=>{
    if (!inView || !active) { shift.current=false; return; }
    const down=(e:KeyboardEvent)=>{
      if(e.repeat) return;
      shift.current=e.key==="Shift" && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]");
    };
    const up=(e:KeyboardEvent)=>{
      if(shift.current && e.key==="Shift") advance();
      shift.current=false;
    };
    window.addEventListener("keydown",down);
    window.addEventListener("keyup",up);
    return ()=>{window.removeEventListener("keydown",down);window.removeEventListener("keyup",up)};
  });
  useEffect(()=>{
    if(!playing || !inView) return;
    const timer = window.setTimeout(()=>{
      if(step===6) {
        if(selected===0) show(1,0);
        else setStep(-1);
      } else setStep(step+1);
    },beats[step]);
    return ()=>window.clearTimeout(timer);
  },[playing,inView,step,selected]);
  useEffect(()=>{
    if(step!==3 || !playing || !inView) return;
    const count=example.question.split(" ").length;
    const timer=window.setInterval(()=>setWords(n=>Math.min(n+1,count)),1450/count);
    return ()=>window.clearInterval(timer);
  },[step,playing,inView,example.question]);
  const card:CardSpec = {
    v:1,id:"sample",revision:selected,title:example.metric,
    roomScale:row ? .88 : .76,
    roomPlacement:{x:0,y:.03},
    blocks:[{kind:"text",paragraphs:["An overnight flight that arrives the next morning."]}],
  };
  return <>
    <div className="landing-product-proof">
      <ProductFilm/>
      <section className="sky-demo" id="demo" ref={ref} aria-labelledby="meeting-example-title">
        <div className="demo-intro">
          <h2 id="meeting-example-title">Try a sample meeting</h2>
          <p>Press Shift or tap Ask to play Mira’s question. Your microphone stays off.</p>
        </div>
        <div className="demo-frame">
          <div className="demo-bar"><div className="demo-status" aria-live="polite" data-key={step===1 || step===5}>{!revealed && (step<=1 || step===4 || step===5) && <kbd>⇧</kbd>}{status}</div><span><b/>Quarterly review</span><span>{selected<2?<><LockKeyhole size={13}/>Private vault</>:"Shared card"}</span></div>
          <div className="demo-stage" data-results={revealed} data-speaking={step===3 && playing && inView}>
            <div className="scene-tile"><DemoPortrait/><span>Mira · You</span></div>
            <div className="scene-tile"><DemoPortrait person={1}/><span>Jamie</span></div>
            {listening && step>=3 && <div className="mira-speech" aria-label={example.question}>
              {spoken.slice(0,step===4 ? spoken.length : words).map((word,i)=><span key={i}>{word} </span>)}
            </div>}
            <div className="card-seat" data-play={playing} onPointerDown={()=>{setStep(-1);pause(false)}}>
              {revealed && <MovableRoomCard card={card} prompt={example.question} editable paired={!!row} override={update}
                onUpdate={patch=>{setStep(-1);pause(false);setUpdate(prev=>({...prev,...patch}));if(patch.roomPlacement)setDragged(true)}}
                renderContent={collapsed=>{
                  const mainProgram = buildOpenUIAnswerProgram({
                    mode: "compact",
                    card: {
                      ...card,
                      title: selected === 3 ? "Red-eye flight" : example.question,
                      blocks: row
                        ? [{ kind: "metric_row", items: [{ label: row.metric, value: row.total, emphasis: true }] }]
                        : selected === 2
                          ? []
                          : [{ kind: "text", paragraphs: ["An overnight flight that departs late at night and arrives early the next morning."] }],
                    },
                    visualization: !collapsed && row ? row.chart : undefined,
                    geometryPreset: !collapsed && selected === 2 ? "circle-rect" : undefined,
                  });
                  return (
                    <div className="stage-fact stage-fact-live meeting-exact-card meeting-openui-card" data-collapsed={collapsed}>
                      <OrumiOpenUIRenderer
                        key={`${selected}:${collapsed}`}
                        program={mainProgram}
                        compact
                        collapsed={collapsed}
                        streamIn={!collapsed && revealed}
                        feedbackNode={!collapsed ? <DemoCardFooter /> : undefined}
                      />
                    </div>
                  );
                }}/>
              }
              {revealed && row && <MovableRoomCard
                card={{...card,id:"sample-insight",title:row.metric+" insight",roomScale:.76,roomPlacement:{x:1,y:.03}}}
                editable paired override={insight}
                onUpdate={patch=>{setStep(-1);pause(false);setInsight(prev=>({...prev,...patch}));if(patch.roomPlacement)setDragged(true)}}
                renderContent={collapsed=>{
                  const summary = chartInsight(row.chart);
                  const insightProgram = buildOpenUIAnswerProgram({
                    mode: "compact",
                    card: { ...card, title: summary.measure },
                    insightOnly: collapsed
                      ? undefined
                      : { headline: summary.headline, summary: summary.detail },
                  });
                  return (
                    <div className="stage-fact stage-fact-live meeting-exact-card meeting-openui-card" data-collapsed={collapsed}>
                      <OrumiOpenUIRenderer
                        key={`${selected}:insight:${collapsed}`}
                        program={insightProgram}
                        compact
                        collapsed={collapsed}
                        streamIn={!collapsed && revealed}
                        feedbackNode={!collapsed ? <DemoCardFooter /> : undefined}
                      />
                    </div>
                  );
                }}
              />}
            </div>
            <div className="demo-dock">
              <div className="demo-friend" data-private={!!row}><Elephant mood={listening?"listening":step===5?"generating":"idle"}/></div>
              <Mic size={17}/><Video size={18}/>
              <button type="button" onClick={advance} disabled={step===5} aria-pressed={listening}>
                <Sparkles size={16}/>{listening?"Listening…":step===5?"Building…":row?"Ask vault":"Ask"}
              </button>
            </div>
          </div>
          <div className="demo-bottom">
            <div role="group" aria-label="Example questions"><SpringRail/>{examples.map(({metric},i)=>
              <button key={metric} type="button" aria-pressed={selected===i} onClick={()=>show(i)}>{metric}</button>)}</div>
            <button type="button" onClick={()=>{if(playing) pause(true);else if(paused) pause(false);else show(0,0)}}>
              {playing?<Pause size={14}/>:<RotateCcw size={14}/>}{playing?"Pause":paused?"Resume":active?"Replay":"Reset"}</button>
          </div>
        </div>
        <p className="demo-caption">{dragged ? "Place your next answer where you want it." :
          revealed ? "Drag an answer card to move it." : "Choose a sample question or follow Mira’s example."}</p>
      </section>
    </div>
    <section id="features" className="sky-story">
      <div><InkHeading>Your reports,<br/><span className="story-accent">within reach.</span></InkHeading>
        <p>Mira uses this sample report in the quarterly review. Add your own documents to a vault, then choose it as host or co-host to share answers from your files.</p>
        <Link to="/dashboard">Open your vaults <ArrowUpRight size={16}/></Link>
      </div>
      <div className="demo-report">
        <strong><FileText size={21}/>Q3 financial report.pdf</strong>
        <table><thead><tr><th scope="col">Sample data</th><th scope="col">Jul</th><th scope="col">Aug</th><th scope="col">Sep</th></tr></thead>
          <tbody>{report.map((r,i)=><tr key={r.metric} data-selected={selected===i}><th scope="row">{r.metric}</th>{r.values.map(v=><td key={v}>${v}k</td>)}</tr>)}</tbody>
        </table>
        <p>Ask this report</p>
        {report.map((r,i)=><a key={r.metric} href="#demo" onClick={()=>show(i,-1)}>{r.question}<ArrowUpRight size={14}/></a>)}
      </div>
    </section>
  </>;
}
