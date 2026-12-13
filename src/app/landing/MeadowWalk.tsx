import { useEffect, useId, useRef } from "react";
import { useSceneActive } from "./useSceneActive";

// The four control points of each half of the meadow's front ridge.
const ridge = [[0,134],[340,221],[464,99],[720,99],[976,99],[1100,213],[1440,119]];
export const grassPath = "M"+ridge[0]+"C"+ridge.slice(1).join(" ")+"V210H0Z";

function point(t: number, axis: number) {
  const i = t < .5 ? 0 : 3;
  const u = t*2-i/3, v = 1-u;
  return v*v*v*ridge[i][axis]+3*v*v*u*ridge[i+1][axis]+
    3*v*u*u*ridge[i+2][axis]+u*u*u*ridge[i+3][axis];
}

function Foot({ far = false }: {far?:boolean}) {
  return <g className="meadow-foot">
    <path d="M-13 -42Q-16 -26 -14 -8Q-14 0 -6 0H11Q19 0 14 -12L12 -43Z" fill={far?"#5865b2":"#8fa6f6"}/>
    <path d="M-4 -1Q-2 -10 3 -2Q6 -12 11 -2" fill="none" stroke={far?"#afa4cf":"#ffdfdf"} strokeWidth="3"/>
  </g>;
}

export function MeadowWalk() {
  const {ref,active} = useSceneActive<HTMLDivElement>();
  const id = useId().replace(/:/g,"");
  const stop = useRef(false);
  const progress = useRef({ t: .5, direction: 1, pause: 0, stride: 0 });

  useEffect(()=>{
    const track = ref.current;
    const walker = track?.querySelector<HTMLElement>(".wanderer");
    if (!track || !walker || !active) return;
    const feet = walker.querySelectorAll<SVGGElement>(".meadow-foot");
    let width = track.clientWidth, height = track.clientHeight, size = walker.offsetWidth;
    const resize = new ResizeObserver(()=>{
      width = track.clientWidth; height = track.clientHeight; size = walker.offsetWidth;
    });
    resize.observe(track);
    resize.observe(walker);
    let { t, direction, pause, stride } = progress.current;
    let last = performance.now(), frame = 0;
    const offsets = [.5,.75,0,.25];
    const tick = (now: number) => {
      const dt = Math.min(.05,(now-last)/1000);
      last = now;
      if (stop.current) {
        pause = 2.8;
        stop.current = false;
      }
      const before = point(t,0);
      if (pause > 0) {
        pause = Math.max(0,pause-dt);
        if (!pause) direction *= -1;
      } else {
        const next = t + direction*dt * (size/width) * .46;
        const edge = Math.max(.14, size*.7/width);
        t = Math.max(edge, Math.min(1-edge,next));
        if (next!==t) pause = 3.1;
      }
      const x = point(t,0)*width/1440, y = point(t,1)*height/210;
      const slope = Math.atan2((point(t+.001,1)-point(t-.001,1))*height/210,
        (point(t+.001,0)-point(t-.001,0))*width/1440);
      walker.style.transform = `translate3d(${x}px,${y}px,0) rotate(${slope}rad)`;
      if (walker.style.getPropertyValue("--facing") !== String(direction)) {
        walker.style.setProperty("--facing",String(direction));
      }
      if (walker.dataset.rest !== String(pause>0)) walker.dataset.rest = String(pause>0);
      // Feet move backwards during contact at the same speed as the ground.
      stride += Math.abs(x-before*width/1440)*200/(size*46*Math.cos(slope));
      feet.forEach((foot,i)=>{
        const phase = (stride+offsets[i])%1;
        const dx = phase<.5 ? 11.5-phase*46 : (phase-.75)*46;
        const lift = phase<.5 ? 0 : 9*Math.sin((phase-.5)*2*Math.PI);
        foot.style.transform = pause ? "none" : `translate(${dx}px,${-lift}px)`;
      });
      walker.style.setProperty("--bob",pause ? "0px" : (Math.cos(stride*4*Math.PI)*1.8)+"px");
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return ()=>{
      progress.current = { t, direction, pause, stride };
      resize.disconnect();
      cancelAnimationFrame(frame);
      walker.removeAttribute("style");
      walker.removeAttribute("data-rest");
      feet.forEach(foot=>foot.removeAttribute("style"));
    };
  },[active,ref]);

  const blue = "url(#"+id+"blue)";
  return <div ref={ref} className="meadow-track" data-running={active}>
    <div className="wanderer">
      <button type="button" aria-label="Ask the elephant to stop and turn around" disabled={!active}
        onClick={()=>{stop.current=true}}>
        <svg viewBox="0 0 200 146" aria-hidden="true">
          <defs>
            <radialGradient id={id+"blue"} cx=".4" cy=".19" r=".87">
              <stop stopColor="#bbceff"/><stop offset=".65" stopColor="#96aafa"/><stop offset="1" stopColor="#677bda"/>
            </radialGradient>
            <radialGradient id={id+"pink"} cx=".48" cy=".4" r=".7">
              <stop stopColor="#ffe4d8"/><stop offset=".8" stopColor="#f49bad"/>
            </radialGradient>
          </defs>
          <ellipse cx="93" cy="143" rx="70" ry="6" fill="#162f55" opacity=".19"/>
          <g className="wander-tail">
            <path d="M46 73Q19 70 16 102" stroke="#6476c5" strokeWidth="5" fill="none"/>
            <path d="M16 96q9 7-8 15q-2-13 8-15" fill="#46559e"/>
          </g>
          <g transform="translate(68 142)"><Foot far/></g>
          <g transform="translate(133 142)"><Foot far/></g>
          <g transform="translate(46 142)"><Foot/></g>
          <g transform="translate(111 142)"><Foot/></g>
          <g className="wander-back">
            <path d="M26 100C18 36 99 33 134 63Q164 100 126 121Q85 139 42 116Q27 114 26 100" fill={blue}/>
            <path d="M45 68q10-10 24-10" stroke="#e3edff" strokeWidth="4" strokeLinecap="round" fill="none"/>
            <g className="wander-head">
              <path d="M147 29Q180 4 181 50Q179 66 160 74" fill="#657bda"/>
              <path d="M91 63Q92 22 125 20L115 13Q128 7 136 17L145 9L143 21Q176 24 174 66Q181 109 128 103Q89 100 91 63" fill={blue}/>
              <path d="M153 79C153 137 202 122 197 91Q196 79 185 86Q180 99 175 93Q171 88 174 65" fill={blue}/>
              <ellipse cx="191" cy="88" rx="6" ry="3" fill="#5261ae"/>
              <path d="M158 96l7-4m-2 10 7-4" stroke="#677bc9" strokeWidth="2" strokeLinecap="round"/>
              <path d="M132 81q8 11 18 3" stroke="#373160" strokeWidth="3" fill="none" strokeLinecap="round"/>
              <ellipse cx="131" cy="73" rx="9" ry="5" fill="#ffa5b7"/>
              <path d="M143 47q6-6 13-1" fill="none" stroke="#3f4778" strokeWidth="3" strokeLinecap="round"/>
              <g className="wander-eye"><ellipse cx="151" cy="61" rx="6" ry="9" fill="#181838"/><circle cx="153" cy="58" r="2.5" fill="white"/></g>
              <g className="wander-ear">
                <path d="M116 51C110 16 59 14 65 60Q72 111 109 88Q123 79 116 51" fill={blue}/>
                <path d="M110 54C104 27 70 24 74 59C81 95 110 95 110 54" fill={"url(#"+id+"pink)"}/>
                <path d="M69 46q3-15 16-17" stroke="#eaf1ff" strokeWidth="3" strokeLinecap="round" fill="none"/>
              </g>
            </g>
          </g>
          <g className="wander-thought" fill="#fff">
            <circle cx="146" cy="3" r="3"/><circle cx="155" cy="-8" r="5"/>
            <path d="M144 -19C116 -22 126 -52 140 -51C144 -72 174 -67 177 -54C204 -55 200 -20 183 -20Z"/>
            <path d="M161 -26C129 -47 155 -55 161 -43C170 -57 192 -44 161 -26" fill="#f27c99"/>
          </g>
        </svg>
      </button>
    </div>
  </div>;
}
