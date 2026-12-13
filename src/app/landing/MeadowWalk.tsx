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
    const trunk = walker.querySelector(".walk-trunk path");
    const tip = walker.querySelector(".walk-trunk ellipse");
    const feet = walker.querySelectorAll<SVGGElement>(".meadow-foot");
    let width = track.clientWidth, height = track.clientHeight, size = walker.offsetWidth;
    const resize = new ResizeObserver(()=>{
      width = track.clientWidth; height = track.clientHeight; size = walker.offsetWidth;
    });
    resize.observe(track);
    resize.observe(walker);
    let { t, direction, pause, stride } = progress.current;
    let last = performance.now(), frame = 0;
    let previousYaw = NaN, previousBody = NaN;
    const offsets = [.5,.75,0,.25];
    const tick = (now: number) => {
      const dt = Math.min(.05,(now-last)/1000);
      last = now;
      if (stop.current && !pause) {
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
      // Turn the gaze first, then bring the shoulders and feet around.
      // Each part keeps its own volume, even face-on at yaw zero.
      const turn = pause ? Math.max(0, 1 - pause/1.35) : 0;
      const yaw = direction*Math.cos(Math.PI*Math.min(1,turn*1.18));
      const body = direction*Math.cos(Math.PI*turn);
      if (yaw !== previousYaw || body !== previousBody) {
        walker.style.setProperty("--yaw",String(yaw));
        walker.style.setProperty("--side",String(Math.abs(yaw)));
        walker.style.setProperty("--body",String(body));
        // Let the tip drop through centre as the curl changes direction.
        const x = 100 + 26*yaw;
        const y = 110 - 11*yaw*yaw;
        trunk?.setAttribute("d", `M100 77 C100 111 ${x} 117 ${x} ${y}`);
        tip?.setAttribute("cx", String(x));
        tip?.setAttribute("cy", String(y));
        previousYaw = yaw;
        previousBody = body;
      }
      if (walker.dataset.rest !== String(pause>0)) walker.dataset.rest = String(pause>0);
      // Feet move backwards during contact at the same speed as the ground.
      stride += Math.abs(x-before*width/1440)*200/(size*46*Math.cos(slope));
      feet.forEach((foot,i)=>{
        const phase = (stride+offsets[i])%1;
        const dx = phase<.5 ? 11.5-phase*46 : (phase-.75)*46;
        const lift = phase<.5 ? 0 : 9*Math.sin((phase-.5)*2*Math.PI);
        const pivot = Math.sin(Math.PI*Math.max(0,Math.min(1,turn*1.6-i*.19)));
        const shift = (i%2 ? 30 : -30) + (i<2 ? 10 : -10)*body - 9*body;
        foot.style.transform = `translate(${shift+(pause ? 0 : direction*dx)}px,${pause ? -10*pivot : -lift}px)`;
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
        onClick={e=>{if(e.currentTarget.parentElement?.dataset.rest!=="true") stop.current=true}}>
        <svg viewBox="0 0 200 146" aria-hidden="true">
          <defs>
            <radialGradient id={id+"blue"} cx=".4" cy=".19" r=".87">
              <stop stopColor="#bbceff"/><stop offset=".65" stopColor="#96aafa"/><stop offset="1" stopColor="#677bda"/>
            </radialGradient>
            <linearGradient id={id+"trunk"} gradientUnits="userSpaceOnUse" x1="100" y1="70" x2="100" y2="120">
              <stop stopColor="#b1c6ff"/>
              <stop offset="1" stopColor="#697bd6"/>
            </linearGradient>
            <radialGradient id={id+"pink"} cx=".48" cy=".4" r=".7">
              <stop stopColor="#ffe4d8"/><stop offset=".8" stopColor="#f49bad"/>
            </radialGradient>
          </defs>
          <ellipse cx="93" cy="143" rx="70" ry="6" fill="#162f55" opacity=".19"/>
          <g className="tail-base">
            <g className="wander-tail">
              <path d="M0 0q-18 3 -20 30" stroke="#6476c5" strokeWidth="5" fill="none"/>
              <path d="M-20 24q9 7-8 15q-2-13 8-15" fill="#46559e"/>
            </g>
          </g>
          <g transform="translate(100 142)"><Foot far/></g>
          <g transform="translate(100 142)"><Foot far/></g>
          <g transform="translate(100 142)"><Foot/></g>
          <g transform="translate(100 142)"><Foot/></g>
          <g className="wander-back">
            <ellipse className="walk-torso" cx="100" cy="89" rx="64" ry="42" fill={blue}/>
            <g className="wander-head">
              {[-1,1].map(side=><g key={side} className={side===1?"right-ear":"left-ear"}>
                <g className="wander-ear">
                  <ellipse rx="27" ry="35" fill={blue}/>
                  <ellipse rx="19" ry="27" fill={"url(#"+id+"pink)"}/>
                  <path d="M-18 -19q4-9 15-11" stroke="#eaf1ff" strokeWidth="3" strokeLinecap="round" fill="none"/>
                </g>
              </g>)}
              <path d="M54 65Q54 22 95 18L86 12Q97 8 103 15Q105 8 115 9L111 18Q146 23 146 65C152 121 48 121 54 65" fill={blue}/>
              <path d="M72 35q6-6 14-7" stroke="#e7edff" strokeWidth="4" strokeLinecap="round" fill="none"/>
              {[-1,1].map(side=><g key={side} className={side===1?"right-feature":"left-feature"}>
                <path d="M-6 -16q6-5 12 0" fill="none" stroke="#454777" strokeWidth="2.6" strokeLinecap="round"/>
                <ellipse cx={side*8} cy="15" rx="8" ry="5" fill="#ffa3b7"/>
                <g className="wander-eye">
                  <ellipse rx="7" ry="10" fill="#17183d"/>
                  <circle cx="-2" cy="-4" r="2.8" fill="white"/>
                  <circle cx="3" cy="4" r="1.3" fill="#99baff"/>
                </g>
              </g>)}
              <g className="walk-muzzle">
                <path d="M79 83Q100 101 121 83" fill="none" stroke="#383357" strokeWidth="3" strokeLinecap="round"/>
                <g className="walk-trunk">
                  <path d="M100 77 C100 111 126 117 126 99" stroke={"url(#"+id+"trunk)"} strokeWidth="20" strokeLinecap="round" fill="none"/>
                  <ellipse cx="126" cy="99" rx="5" ry="2.8" fill="#4759ad"/>
                  <path d="M96 79q5-3 10 0m-9 8q5-3 10 0" stroke="#6278cf" strokeWidth="2" strokeLinecap="round" fill="none"/>
                </g>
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
