import { useState } from "react";
import { Link } from "react-router";
import { ArrowDown } from "lucide-react";
import { Mic, Video } from "../components/InkIcons";
import { VaultMiniChart } from "../dashboard/VaultMiniChart";
import { chooseVaultChart } from "@stash/card-spec";
import { DemoPortrait } from "./DemoPortrait";
import Worktable from "./Worktable";

const rows = [
  { metric: "Revenue", question: "How much did we sell in Q3?", values: [42, 51, 61] },
  { metric: "Expenses", question: "What did we spend in Q3?", values: [36, 40, 43] },
];
rows.push({ metric: "Profit", question: "How much profit did we make?",
  values: rows[0].values.map((value, i) => value - rows[1].values[i]) });
const report = rows.map(row => {
  const series = row.values.map((value, i) => ({label: ["Jul", "Aug", "Sep"][i], value: value * 1000}));
  return { ...row, total: "$" + series.reduce((sum,point)=>sum+point.value,0).toLocaleString("en-US"),
    chart: chooseVaultChart(series, row.metric, "$", "bar", "bar", false) };
});

export default function MeetingExample() {
  const [selected, select] = useState(0);
  const [right, setRight] = useState(false);
  const row = report[selected];
  return <>
    <section id="about" className="first-call" aria-labelledby="call-title">
      <div className="call-pitch">
        <h1 id="call-title">See the answer.<br/><em>Stay in the call.</em></h1>
        <p>Ask about a report during a Stash Live meeting. See a chart beside you without sharing your screen.</p>
        <div className="pitch-links">
          <Link className="sr-primary" to="/meet"><Video size={18}/> Open meeting room</Link>
          <a href="#features">See the report <ArrowDown size={16}/></a>
        </div>
      </div>
      <div id="demo" className="sample-room">
        <div className="sample-head"><span><i/> Quarterly review</span>Meeting preview</div>
        <div className="sample-feed" data-right={right}>
          <DemoPortrait/>
          <span className="sample-speaker"><Mic size={15}/> Mira Shah</span>
          <div className="sample-result" onPointerDown={event=>{
            if (event.button===0) event.currentTarget.setPointerCapture(event.pointerId);
          }} onPointerMove={event=>{
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const box = event.currentTarget.parentElement!.getBoundingClientRect();
            setRight(event.clientX > box.left + box.width/2);
          }}>
            <div aria-live="polite" key={row.metric}>
              <span>Q3 {row.metric.toLowerCase()}</span>
              <strong>{row.total}</strong>
              <VaultMiniChart chart={row.chart}/>
            </div>
          </div>
        </div>
        <div className="sample-question" aria-live="polite"><Mic size={18}/><q>{row.question}</q></div>
        <div className="sample-choices" role="group" aria-label="Try another question">
          {report.map(({metric},i)=><button type="button" key={metric} aria-pressed={i===selected} onClick={()=>select(i)}>{metric}</button>)}
          <button className="swap-side" type="button" aria-label="Switch chart side" title="Switch chart side" onClick={()=>setRight(!right)}>
            <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 6h15l-4-4m5 12H3l4 4"/></svg>
          </button>
        </div>
      </div>
    </section>
    <Worktable rows={report} selected={selected} select={select}/>
  </>;
}
