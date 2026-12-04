import { useId } from "react";
import type { CardSpec } from "@stash/card-spec";
import { RoomCard } from "../meet/components/RoomCard";
import "../meet/meeting-room.css";
import "./illustration-studio.css";

export function InstrumentScene({ phase, card }: { phase: string; card: CardSpec | null }) {
  const id = useId().replace(/:/g, "");
  return <div className="instrument-scene" data-state={phase} aria-label="A listening horn gathering a thought and composing an answer">
    <svg className="instrument-drawing" viewBox="0 0 640 380" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id+"metal"} x1="80" y1="240" x2="370" y2="95" gradientUnits="userSpaceOnUse"><stop stopColor="#ad97bf"/><stop offset=".45" stopColor="#f0e6f5"/><stop offset="1" stopColor="#bba3cd"/></linearGradient>
        <radialGradient id={id+"bell"}><stop stopColor="#695178"/><stop offset=".6" stopColor="#bca1d1"/><stop offset="1" stopColor="#e2d1ed"/></radialGradient>
        <pattern id={id+"grain"} width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5 5 0" stroke="#6c507b" strokeWidth=".45" opacity=".32"/></pattern>
      </defs>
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
      <g className="instrument-output-lines" stroke="#9b7bad" strokeWidth="1.2">
        {[-2,-1,0,1,2].map((n,i)=><path key={n} style={{animationDelay:.6+i*.14+"s"}} d={`M337 ${153+n*12} C400 ${140+n*24} 396 ${182+n*30} 503 ${180+n*24}`}/>)}
      </g>
      <text x="103" y="269" className="instrument-note">a thought enters</text>
      <text x="389" y="313" className="instrument-note">something useful emerges</text>
    </svg>
    {card && <div className="instrument-answer">
      <div className="answer-mosaic" aria-hidden="true">{Array.from({length:63},(_,i)=><i key={i} style={{"--tile-delay":(i%9*.035+Math.floor(i/9)*.045)+"s","--tile-x":(-180-i%7*13)+"px","--tile-y":(80-Math.floor(i/9)*24)+"px"} as React.CSSProperties}/>)}</div>
      <div className="editorial-answer"><span className="answer-edition">A thought, brought into focus <i>↗</i></span><RoomCard card={card}/><span className="answer-colophon">Made from your question · Stash Live</span></div>
    </div>}
  </div>;
}

