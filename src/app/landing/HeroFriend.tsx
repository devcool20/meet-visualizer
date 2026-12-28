import { useEffect, useState } from "react";
import { Elephant } from "../components/Elephant";
import { useMotionPrefs } from "../motion";
import { useSceneActive } from "./useSceneActive";

function Satchel({ front }: { front?: boolean }) {
  return <g className="bag-part" transform="translate(-56 124) rotate(-6 38 40)">
    {front ? <>
      <path fill="#b55736" d="M0 23Q36 33 76 23L74 57Q73 70 61 71H16Q3 71 2 58Z"/>
      <path fill="#e68b4c" d="M2 24Q39 33 74 24L71 52Q70 62 61 64H15Q6 63 5 53Z"/>
      <path d="M6 32Q34 40 69 32L66 49Q40 62 9 49Z" fill="#f6ac64"/>
      <path d="M6 29Q40 39 70 29" fill="none" stroke="#ffd599" strokeWidth="2"/>
      <rect x="31" y="38" width="13" height="19" fill="#98432e" rx="4"/>
      <rect x="33" y="45" width="9" height="7" rx="2" fill="#ffe298"/>
    </> : <>
      <path d="M19 24C16 -3 57 -3 56 24" fill="none" stroke="#ae5238" strokeWidth="7"/>
      <path d="M0 24Q2 12 14 13H61Q76 14 76 24V42H0Z" fill="#864332"/>
      <path d="M3 22Q36 11 73 22" stroke="#ffc67d" strokeWidth="4" fill="none"/>
    </>}
  </g>;
}

function Book() {
  return <>
    <path fill="#ffebbf" d="M53 111Q80 104 108 119Q134 104 163 111V143H53Z"/>
    <path className="turn-leaf" fill="#fff8de" d="M108 122Q128 100 160 110L158 126H108Z"/>
    <path fill="#237868" stroke="#184f51" strokeWidth="3" strokeLinejoin="round"
      d="M49 115L104 123H112L167 115V160L112 170H104L49 160Z"/>
    <path fill="#319486" d="M112 125L165 117V158L112 168Z"/>
    <path fill="#164e4a" d="M103 123H113V170H103Z"/>
    <path stroke="#fadb8a" strokeWidth="3" d="M104 132H112M104 160H112"/>
    <path stroke="#fadb8a" fill="none" strokeWidth="1.6" d="M119 130L157 124V153L119 160Z"/>
    <path fill="#ffe5a0" d="M138 130Q139 140 149 140Q139 142 138 153Q136 143 127 143Q136 140 138 130"/>
    <path fill="#ef8061" d="M76 165L85 166V178L80 174L76 177Z"/>
    <ellipse className="grip" cx="50" cy="144" rx="12" ry="14" fill="#97acf9"/>
    <ellipse className="grip" cx="166" cy="144" rx="12" ry="14" fill="#97acf9"/>
  </>;
}

function Glasses() {
  return <g className="reader-specs" stroke="#302746" fill="none" strokeWidth="4">
    <path d="M56 72L43 65M99 76Q108 69 117 76M160 72L173 65"/>
    {[77,139].map(x=><g key={x}>
      <circle cx={x} cy="78" r="21" fill="#fff" fillOpacity=".1"/>
      <path d={`M${x-14} 74q1-7 9-10`} stroke="#fff" strokeLinecap="round" strokeWidth="3"/>
    </g>)}
  </g>;
}

function Phone() {
  return <g className="phone-tilt">
    <rect x="83" y="99" width="50" height="74" rx="10" fill="#373058" stroke="#d7dafa" strokeWidth="2"/>
    <rect x="87" y="102" width="42" height="66" rx="7" fill="#7869ae"/>
    <rect x="91" y="106" width="18" height="18" rx="5" fill="#b6b0e1"/>
    <circle cx="97" cy="112" r="4" fill="#211936"/>
    <circle cx="103" cy="118" r="4" fill="#211936"/>
    <path d="M108 149Q90 137 102 134Q106 133 108 137Q113 130 118 136Q121 141 108 149" fill="#ffd4db"/>
    <ellipse className="grip" cx="82" cy="148" rx="10" ry="14" fill="#9cb6ff"/>
    <ellipse className="grip phone-tap" cx="134" cy="146" rx="10" ry="14" fill="#9cb6ff"/>
  </g>;
}

function Trumpet() {
  return <g className="brass">
    <g stroke="#aa5823" strokeLinejoin="round">
      <rect x="156" y="112" width="60" height="26" rx="13" fill="none" strokeWidth="10"/>
      <rect x="156" y="112" width="60" height="26" rx="13" fill="none" stroke="#ffc352" strokeWidth="6"/>
      <path d="M145 111H200Q223 111 238 84L245 139Q225 119 200 119H145Z" fill="#ffb739" strokeWidth="2"/>
      <path d="M151 114H202Q220 114 234 100" stroke="#fff2aa" strokeWidth="3" fill="none"/>
      <ellipse cx="242" cy="111" rx="12" ry="29" transform="rotate(-8 242 111)" fill="#bc5720" stroke="#ffdb73" strokeWidth="5"/>
      {[172,184,196].map(x=><g key={x} strokeWidth="1.5" fill="#ffe58a">
        <rect x={x-3} y="102" width="6" height="26" rx="3"/>
        <rect x={x-5} y="100" width="10" height="5" rx="2"/>
      </g>)}
    </g>
    <ellipse className="grip" cx="181" cy="134" rx="16" ry="12" fill="#9ab2ff"/>
    {[0,1,2].map(i=><path className="music-note" key={i} fill="var(--note)" d="M266 94v-20l15-4v7l-11 2v15a7 5 -20 1 1-4-4Z"/>)}
  </g>;
}

const acts = ["hello","read","phone","music"] as const;
const duration = { hello: 3100, read: 6200, phone: 4800, music: 4700 };
type Beat = "take" | "play" | "return";

export function HeroFriend() {
  const {ref,active} = useSceneActive<HTMLDivElement>();
  const {reduced} = useMotionPrefs();
  const [index,setIndex] = useState(0);
  const [beat,setBeat] = useState<Beat>("play");
  const [perchStyle] = useState<React.CSSProperties | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const t0 = (window as { __orumiHeroT0?: number }).__orumiHeroT0;
    if (typeof t0 !== "number") return undefined;
    const elapsed = Math.max(0, (performance.now() - t0) / 1000);
    if (elapsed >= 1.2) return { animation: "none" };
    return { animationDelay: `-${elapsed.toFixed(3)}s` };
  });
  const act = acts[index];
  function advance() {
    setIndex(i=>(i+1)%acts.length);
    setBeat(index===acts.length-1 || reduced ? "play" : "take");
  }
  useEffect(()=>{
    if (!active) return;
    const timer = setTimeout(()=>{
      if (beat==="return" || act==="hello") advance();
      else setBeat(beat==="take" ? "play" : "return");
    },beat==="play" ? duration[act] : 950);
    return ()=>clearTimeout(timer);
  },[active,beat,act]);
  return <div ref={ref} className="hero-friend" style={perchStyle} data-act={act} data-beat={reduced?"play":beat} data-running={active}>
    <Elephant interactive label="Show the elephant’s next trick" onPress={()=>{
      if (reduced || act==="hello") advance();
      else if (beat==="play") setBeat("return");
    }}>
      <Satchel/>
      {act==="hello" ? <g className="hello-bubble">
        <path d="M211 41Q209 11 251 10Q290 10 290 39Q290 69 247 66L218 76L225 62Q211 55 211 41" fill="white"/>
        <text x="250" y="51" textAnchor="middle" fill="#564493" fontSize="33" fontWeight="600" fontFamily="inherit">Hi!</text>
      </g> : <>
        {act==="read" && <Glasses/>}
        <g key={act} className="take-prop">
          {act==="read" ? <Book/> : act==="phone" ? <Phone/> : <Trumpet/>}
        </g>
      </>}
      <Satchel front/>
    </Elephant>
  </div>;
}
