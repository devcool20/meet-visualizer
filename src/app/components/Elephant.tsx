import { type ReactNode, useEffect, useId, useState } from "react";
import { useSceneActive } from "../landing/useSceneActive";
import "./elephant.css";

export function Elephant({ mood = "idle", interactive = false, className = "", children, onPress, label }: {
  mood?: string; interactive?: boolean; className?: string;
  children?: ReactNode; onPress?: () => void; label?: string;
}) {
  const id = useId().replace(/:/g, "");
  const { ref, active } = useSceneActive<HTMLSpanElement>();
  const [wave, setWave] = useState(false);
  const paint = (part: string) => "url(#" + id + part + ")";
  useEffect(() => {
    if (!active || !interactive) return;
    const follow = (event: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const clamp = (d: number) => Math.max(-1, Math.min(1,d / 250));
      const x = clamp(event.clientX - r.left - r.width/2);
      const y = clamp(event.clientY - r.top - r.height/2);
      el.style.setProperty("--look", x*3+"px");
      el.style.setProperty("--lift", y*2+"px");
      el.style.setProperty("--lean", x*5+"deg");
    };
    window.addEventListener("pointermove", follow, { passive:true });
    return () => window.removeEventListener("pointermove", follow);
  }, [active, interactive, ref]);
  useEffect(() => {
    if (!wave) return;
    const timer = setTimeout(() => setWave(false), 960);
    return () => clearTimeout(timer);
  }, [wave]);
  const art = <svg viewBox="0 0 216 198" aria-hidden="true" className="ell-art">
    <defs>
      {[
        ["skin","#adc4ff","#849af4","#5263c2"],
        ["belly","#d9e4ff","#b7c8ff","#869ded"],
        ["pink","#ffdbd9","#faaabb","#c56aa0"],
        ["paw","#fff0df","#ffd3cc","#ed99ad"],
      ].map(([name,top,mid,end]) => <radialGradient id={id+name} key={name} cx=".39" cy=".21" r=".84">
        <stop stopColor={top}/><stop offset=".63" stopColor={mid}/><stop offset="1" stopColor={end}/>
      </radialGradient>)}
    </defs>
    <ellipse cx="108" cy="184" rx="74" ry="8" fill="#242458" opacity=".15"/>
    <g className="ell-body">
      <path fill={paint("skin")} d="M51 144Q56 83 108 86Q163 86 165 148Q171 187 107 186Q46 186 51 144"/>
      <ellipse fill={paint("belly")} cx="108" cy="154" rx="37" ry="30"/>
      {[false,true].map(right=><g key={String(right)} transform={right?"translate(216 0) scale(-1 1)":undefined}>
        <g className={right?"ell-wave":"ell-arm"}>
          <path d="M73 111Q58 101 33 127C11 148 39 168 57 147Q82 127 73 111" fill={paint("skin")}/>
          <path d="M32 141q2-7 8-10" fill="none" stroke="#cfddff" strokeWidth="3" strokeLinecap="round"/>
        </g>
        <g transform="rotate(-24 68 163)">
          <ellipse cx="68" cy="163" rx="25" ry="29" fill={paint("skin")}/>
          <ellipse cx="67" cy="164" rx="18" ry="21" fill={paint("belly")}/>
          <ellipse cx="67" cy="170" rx="11" ry="10" fill={paint("paw")}/>
          {[0,1,2].map(i=><ellipse key={i} cx={57+10*i} cy={i===1?151:155} rx="3.7" ry="4.1" fill="#ffd5d9"/>)}
        </g>
      </g>)}
      <g className="ell-head">
        {[false,true].map(right=><g key={String(right)} transform={right?"translate(216 0) scale(-1 1)":undefined}>
          <g className={right?"ell-ear":"ell-ear ell-listener"}>
            <path fill={paint("skin")} d="M71 48C42 4 -2 21 6 72C11 116 51 130 72 92Z"/>
            <path fill={paint("pink")} d="M62 58C43 23 11 30 17 69C23 105 45 111 62 88Z"/>
            <path d="M14 48Q18 31 33 31" fill="none" stroke="#dee7ff" strokeWidth="3" strokeLinecap="round"/>
          </g>
        </g>)}
        <path fill={paint("skin")} d="M48 74C49 37 69 17 102 16Q96 10 88 12Q96 2 110 11Q112 3 124 5L118 16C151 20 169 43 168 77C183 134 124 135 108 135C74 135 34 124 48 74"/>
        <path d="M72 41Q80 32 91 31" stroke="#d5e2ff" strokeWidth="5" fill="none" strokeLinecap="round"/>
        <path d="M77 103Q106 133 136 103" fill="none" stroke="#363057" strokeWidth="3.4" strokeLinecap="round"/>
        {[false,true].map(right=><g key={String(right)}>
          <ellipse cx={right?151:65} cy="94" rx="10" ry="6" fill="#ff9fb0" opacity=".88"/>
          <g className="ell-look"><g className="ell-eye">
            <ellipse cx={right?139:77} cy="76" rx="8.5" ry="12" fill="#141531"/>
            <circle cx={right?137:75} cy="72" r="3.1" fill="white"/>
          </g></g>
          <path d={right?"M132 55q7-6 14 0":"M70 55q7-6 14 0"} stroke="#3e4889" strokeWidth="3.4" strokeLinecap="round" fill="none"/>
        </g>)}
        <g className="ell-trunk">
          <path fill={paint("skin")} d="M92 88C92 74 124 73 124 89C123 103 117 122 131 122C140 122 134 110 146 112C160 114 153 142 130 143Q88 144 92 88"/>
          <path d="M101 92q6-3 13 0m-13 9q6-3 12 0" stroke="#697ed5" strokeWidth="2.8" strokeLinecap="round" fill="none"/>
          <ellipse cx="146" cy="115" rx="6" ry="3" transform="rotate(17 146 115)" fill="#4851ab"/>
        </g>
      </g>
      {mood==="answer" && <g className="ell-snap" stroke="var(--signal-violet)" strokeWidth="4" strokeLinecap="round">
        <path d="M188 108l11 -9m-7 19 15 -2m-18 12 10 6"/>
      </g>}
    </g>
    {children}
  </svg>;
  return <span className={"ell "+className} ref={ref} data-active={active} data-mood={mood} data-wave={wave}>
    {interactive ? <button type="button" onClick={onPress ?? (()=>setWave(true))} aria-label={label ?? "Wave to the Orumi elephant"}>{art}</button> : art}
  </span>;
}
