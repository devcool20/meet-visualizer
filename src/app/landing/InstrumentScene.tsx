import { useId } from "react";
import type { CardSpec } from "@stash/card-spec";
import { SignalParticles } from "./SignalParticles";
import "./illustration-studio.css";

export function InstrumentScene({ phase, card }: { phase: string; card: CardSpec | null }) {
  const id = useId().replace(/:/g, "");
  const image = card?.blocks.find(b=>b.kind === "image");
  const metricBlock = card?.blocks.find(b=>b.kind === "metric_row");
  const metric = metricBlock?.kind === "metric_row" ? metricBlock.items[0] : null;
  const paragraph = card?.blocks.flatMap(b=>b.kind === "text" ? b.paragraphs : []).find(Boolean) ?? card?.subtitle ?? "";
  const sentence = paragraph.split(/(?<=[.!?])\s/)[0];
  const summary = sentence.length > 136 ? sentence.slice(0,133).replace(/\s+\S*$/, "") + "…" : sentence;
  const source = card?.blocks.flatMap(b=>b.kind === "status_list" ? b.rows.map(r=>r.text) : []).find(t=>/^source:/i.test(t));
  return <div className="instrument-scene" data-state={phase} aria-label="A listening horn gathering a thought and composing an answer">
    <svg className="instrument-drawing" viewBox="0 0 640 380" fill="none" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id+"metal"} x1="80" y1="240" x2="370" y2="95" gradientUnits="userSpaceOnUse"><stop stopColor="#ad97bf"/><stop offset=".45" stopColor="#f0e6f5"/><stop offset="1" stopColor="#bba3cd"/></linearGradient>
        <radialGradient id={id+"bell"}><stop stopColor="#695178"/><stop offset=".6" stopColor="#bca1d1"/><stop offset="1" stopColor="#e2d1ed"/></radialGradient>
        <pattern id={id+"grain"} width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5 5 0" stroke="#6c507b" strokeWidth=".45" opacity=".32"/></pattern>
      </defs>
      <g transform="translate(0 35) scale(.75)">
      <ellipse cx="250" cy="328" rx="172" ry="14" fill="#715180" opacity=".07"/>
      <g className="instrument-input-lines" stroke="#9470ac" strokeWidth="1.3">
        {[-2,-1,0,1,2].map((n,i)=><path key={n} style={{animationDelay:i*.16+"s"}} d={`M15 ${135+n*38} C50 ${120+n*38} 60 ${213+n*12} 128 215`}/>)}
      </g>
      <g stroke="#735982" strokeWidth="1.3" strokeLinejoin="round">
        <path d="m196 282-36 37 153 0-44-37z" fill="#e6d9ee"/>
        <path d="m160 319 0 8h153v-8M182 311h108" />
        <path d="M225 272v-57h21v57l19 16h-59z" fill="#c7b3d5"/>
        <path d="M115 199C172 199 208 174 257 119l62-54 37 176-71-20c-76-8-101 20-169 13z" fill={`url(#${id}metal)`}/>
        <path d="M121 205c74 2 100-48 151-83M127 225c66-3 97-25 154-23" opacity=".55"/>
        <path d="M140 204c47-5 92-55 117-85l62-54 37 176-71-20c-62-7-95 13-145 13z" fill={`url(#${id}grain)`} stroke="none"/>
        <ellipse cx="120" cy="216" rx="10" ry="18" fill="#c5aed6"/>
        <ellipse cx="120" cy="216" rx="5" ry="12" fill="#725781"/>
        <ellipse cx="326" cy="153" rx="65" ry="102" transform="rotate(-19 326 153)" fill="#d7c4e6"/>
        <ellipse cx="326" cy="153" rx="56" ry="92" transform="rotate(-19 326 153)" fill={`url(#${id}bell)`}/>
        <ellipse cx="316" cy="161" rx="13" ry="28" transform="rotate(-19 316 161)" fill="#5e426f"/>
        {Array.from({length:13},(_,i)=><path key={i} d={`M317 161Q${320+i*3} ${83+i*9} ${304+i*4} ${65+i*14}`} opacity=".3" strokeWidth=".6"/>)}
        <path d="M305 66c-58 25-47 165 29 181" stroke="#fffafc" strokeWidth="3" opacity=".7"/>
        <circle cx="232" cy="264" r="4" fill="#f0c990"/>
      </g>
      </g>
    </svg>
    <SignalParticles phase={phase}/>
    {card && <article className={"instrument-answer compact-answer"+(image ? " has-image" : "")} aria-label="Generated answer">
      <span className="compact-answer-label">An idea, in view</span>
      <div className="compact-answer-body"><div><h3 title={card.title}>{card.title}</h3>{metric ? <strong className="compact-answer-metric">{metric.value}<small>{metric.label}</small></strong> : <p>{summary}</p>}</div>
      {image?.kind === "image" && <img src={image.url} alt={image.alt ?? card.title} onError={e=>{e.currentTarget.style.display="none";}}/>}</div>
      {source && <footer>{source.replace(/^source:\s*/i, "")}</footer>}
    </article>}
  </div>;
}
