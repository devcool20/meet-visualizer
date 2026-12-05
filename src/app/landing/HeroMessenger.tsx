import { useEffect, useRef, useState } from "react";
import { GardenAnimal } from "./GardenAnimals";
export function HeroMessenger({active}:{active:boolean}){
 const host=useRef<HTMLDivElement>(null),bird=useRef<HTMLDivElement>(null),path=useRef<SVGPathElement>(null);
 const clock=useRef(0),lastDrop=useRef(-20),facing=useRef(1);
 const [letter,setLetter]=useState<{side:string,id:number}|null>(null);
 useEffect(()=>{
  const root=host.current,line=path.current;if(!root||!line)return;
  const resize=()=>{const w=root.clientWidth,h=root.clientHeight,r=root.clientWidth<761?4:24;
   line.setAttribute("d",`M${r*2} 22 H${w-r*2} Q${w-r} 22 ${w-r} 46 V${h-46} Q${w-r} ${h-22} ${w-r*2} ${h-22} H${r*2} Q${r} ${h-22} ${r} ${h-46} V46 Q${r} 22 ${r*2} 22Z`);};
  resize();const observer=new ResizeObserver(resize);observer.observe(root);
  if(!active){observer.disconnect();return;}
  let frame=0,last=performance.now();
  function tick(now:number){
   clock.current+=Math.min(.04,(now-last)/1000);last=now;
   const len=line!.getTotalLength(),distance=(clock.current/38%1)*len;
   const p=line!.getPointAtLength(distance),next=line!.getPointAtLength((distance+1)%len),dx=next.x-p.x;
   if(Math.abs(dx)>.05)facing.current=dx>0?1:-1;
   if(bird.current)bird.current.style.transform=`translate(${p.x-bird.current.offsetWidth/2}px,${p.y-bird.current.offsetHeight/2}px) scaleX(${facing.current})`;
   if((p.x<30||p.x>root!.clientWidth-30)&&Math.abs(p.y-root!.clientHeight*.5)<8&&clock.current-lastDrop.current>9){
    lastDrop.current=clock.current;setLetter({side:p.x<30?"left":"right",id:now});
   }
   frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(frame);observer.disconnect();};
 },[active]);
 return <div className="hero-messenger" ref={host} data-active={active} aria-hidden="true">
  <svg className="messenger-path"><path ref={path}/></svg>
  <div ref={bird} className="messenger-bird"><GardenAnimal kind="bird"/></div>
  {letter&&<svg key={letter.id} className={"messenger-letter "+letter.side} viewBox="0 0 30 24"><path d="M2 3h26v18H2Z" fill="#fffaf0" stroke="#a98fb7"/><path d="m2 3 13 11L28 3M2 21l9-10m17 10-9-10" fill="none" stroke="#b29cc0"/></svg>}
 </div>;
}

