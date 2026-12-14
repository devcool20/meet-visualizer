import { InkHeading } from "./InkHeading";
import "../dashboard/vaults.css";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, FileText, Hand, LockKeyhole, RotateCcw } from "lucide-react";
import { Mic, Video, Sparkles } from "../components/InkIcons";
import { ChartInsight } from "../dashboard/ChartInsight";
import { VaultMiniChart } from "../dashboard/VaultMiniChart";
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
const beats = [1000,1400,1900,2000,1200,2800,1500];

export default function MeetingExample() {
  const { ref, active } = useSceneActive<HTMLElement>();
  const move = useSceneActive<HTMLDivElement>();
  const [step, setStep] = useState(-1);
  const [selected, select] = useState(0);
  const [update,setUpdate] = useState<CardUpdate>({});
  const [insight, setInsight] = useState<CardUpdate>({});
  const [dragged,setDragged] = useState(false);
  const example = examples[selected];
  const row = report[selected];
  const listening = step===0 || step===4;
  const playing = step>=0 && step<beats.length;
  function show(index:number) {
    setStep(-1); select(index); setUpdate({}); setInsight({}); setDragged(false);
  }
  useEffect(()=>{
    if(!playing || !active) return;
    const timer = window.setTimeout(()=>{
      if(step===2) {
        setUpdate({roomPlacement:{x:1,y:.3}});
        setInsight({roomPlacement:{x:0,y:.08}});
      }
      if(step===3) select(1);
      if(step===5) {
        setUpdate(prev=>({...prev,roomPresentation:"minimized"}));
        setInsight(prev=>({...prev,roomPresentation:"minimized"}));
      }
      if(step===6) show(0);
      else setStep(step+1);
    },beats[step]);
    return ()=>window.clearTimeout(timer);
  },[active,step,playing]);
  const card:CardSpec = {v:1,id:"sample",revision:selected,title:example.metric,
    roomScale:.85,roomPlacement:{x:0,y:.3},blocks:[{kind:"text",paragraphs:["An overnight flight that arrives the next morning."]}]};
  return <>
    <section className="sky-demo" id="demo" ref={ref} aria-label="Interactive meeting preview">
      <div className="try-hint">{row ? "Drag either card" : "Drag the card"}
        <svg width="61" height="44" viewBox="0 0 61 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 4Q3 30 51 33m-11-9 13 9-13 7"/>
        </svg>
      </div>
      <div className="demo-frame">
        <div className="demo-bar"><span><b/>Quarterly review</span><span>{selected<2?<><LockKeyhole size={13}/>Private vault</>:"Shared card"}</span></div>
        <div className="demo-stage">
          <div className="scene-tile"><DemoPortrait/><span>Mira · You</span></div>
          <div className="scene-tile"><DemoPortrait person={1}/><span>Jamie</span></div>
          <div className="card-seat" data-play={playing} onPointerDown={()=>setStep(-1)}>
            {!listening && <MovableRoomCard card={card} prompt={example.question} editable paired={!!row} override={update}
              onUpdate={patch=>{setStep(-1);setUpdate(prev=>({...prev,...patch}));if(patch.roomPlacement)setDragged(true)}}
              renderContent={selected===3 ? undefined : collapsed=>
                <article className="stage-fact stage-fact-live" data-collapsed={collapsed}>
                  <h3>{example.question}</h3>
                  {!collapsed && (row ? <>
                    <strong>{row.total}</strong>
                    <VaultMiniChart chart={row.chart}/>
                  </> : <svg viewBox="0 0 200 100" fill="#e8dbfa" stroke="#69449d" strokeWidth="3" aria-label="Circle and rectangle"><circle cx="46" cy="50" r="38"/><rect x="100" y="20" width="92" height="60"/></svg>)}
                </article>}/>
            }
            {!listening && row && <MovableRoomCard
              card={{...card,id:"sample-insight",title:row.metric+" insight",roomPlacement:{x:1,y:.08}}}
              editable paired override={insight}
              onUpdate={patch=>{setStep(-1);setInsight(prev=>({...prev,...patch}));if(patch.roomPlacement)setDragged(true)}}
              renderContent={collapsed=><ChartInsight chart={row.chart} compact collapsed={collapsed}/>}
            />}
          </div>
          <div className="demo-dock" aria-hidden="true"><Mic size={17}/><Video size={18}/><span><Sparkles size={16}/>{listening?"Listening…":"Ask"}</span></div>
        </div>
        <div className="demo-bottom">
          <div role="group" aria-label="Example questions">{examples.map(({metric},i)=>
            <button key={metric} type="button" aria-pressed={selected===i} onClick={()=>show(i)}>{metric}</button>)}</div>
          <button type="button" onClick={()=>{show(0);if(active && !playing)setStep(0)}}><RotateCcw size={14}/>{playing?"Stop":active?"Replay":"Reset"}</button>
        </div>
      </div>
      <p className="demo-caption" aria-live="polite">{playing ? (listening?"Listening to “"+example.question+"”":step===6?"Minimized for later.":step===3?"Move either card across the call.":example.question) :
        dragged ? "Place your next answer where you want it." : "Sample meeting · Drag a card or try another question."}</p>
    </section>
    <section id="features" className="sky-story">
      <div><InkHeading>Your reports,<br/>within reach.</InkHeading>
        <p>Add a document to a vault before your call. Choose that vault when you ask a question. Only you see the answer.</p>
        <Link to="/dashboard">Open your vaults <ArrowUpRight size={16}/></Link>
      </div>
      <div className="demo-report">
        <strong><FileText size={21}/>Q3 financial report.pdf</strong>
        <table><thead><tr><th>Sample data</th><th>Jul</th><th>Aug</th><th>Sep</th></tr></thead>
          <tbody>{report.map((r,i)=><tr key={r.metric} data-selected={selected===i}><th>{r.metric}</th>{r.values.map(v=><td key={v}>${v}k</td>)}</tr>)}</tbody>
        </table>
        <p>Ask this report</p>
        {report.map((r,i)=><a key={r.metric} href="#demo" onClick={()=>show(i)}>{r.question}<ArrowUpRight size={14}/></a>)}
      </div>
    </section>
    <section className="sky-story move-story">
      <div><InkHeading>Make room for the conversation.</InkHeading>
        <p>Close one hand over a card, move it, then open your hand to let go. Use two hands to resize. A mouse or touchscreen works too.</p>
        <a href="#demo" onClick={()=>show(0)}>Try moving a card <ArrowUpRight size={16}/></a>
      </div>
      <div className="move-stage" ref={move.ref} data-active={move.active} aria-hidden="true">
        <div><b>Q3 revenue</b><strong>$154,000</strong><i/><i/><i/><Hand size={54}/></div>
      </div>
    </section>
  </>;
}
