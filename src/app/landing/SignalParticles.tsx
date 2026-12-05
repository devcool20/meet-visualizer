import { useEffect, useRef } from "react";
import { useMotionPrefs } from "../motion";
export function SignalParticles({phase}:{phase:string}){
 const ref=useRef<HTMLCanvasElement>(null), {reduced}=useMotionPrefs();
 useEffect(()=>{
  const canvas=ref.current;if(!canvas||reduced||!["generating","answer"].includes(phase))return;
  const ctx=canvas.getContext("2d");if(!ctx)return;
  let frame=0;const start=performance.now();
  let target={x:400,y:92,width:211,height:174};
  const resize=()=>{const r=canvas.getBoundingClientRect();canvas.width=r.width*Math.min(devicePixelRatio,2);canvas.height=r.height*Math.min(devicePixelRatio,2);
   const answer=canvas.parentElement?.querySelector(".compact-answer")?.getBoundingClientRect();
   if(answer&&r.width&&r.height)target={x:(answer.x-r.x)/r.width*640,y:(answer.y-r.y)/r.height*380,width:answer.width/r.width*640,height:answer.height/r.height*380};};
  resize();const observer=new ResizeObserver(resize);observer.observe(canvas);
  function draw(now:number){
   const t=(now-start)/1000;ctx!.setTransform(canvas!.width/640,0,0,canvas!.height/380,0,0);ctx!.clearRect(0,0,640,380);
   for(let i=0;i<2000;i++){
    const col=i%50,row=Math.floor(i/50),seed=(i*73%997)/997;
    const p=phase==="answer"?Math.max(0,Math.min(1,(t-seed*.55)/1.65)):((t*.5+seed)%1),q=1-p;
    const ex=target.x+col*target.width/50,ey=target.y+row*target.height/40;
    const x=q*q*q*249+3*q*q*p*310+3*q*p*p*344+p*p*p*ex;
    const y=q*q*q*(151+(seed-.5)*9)+3*q*q*p*(145+(seed-.5)*50)+3*q*p*p*(ey+(seed-.5)*40)+p*p*p*ey;
    const fade=phase==="answer"?Math.min(1,t*4)*Math.max(0,1-Math.max(0,t-1.9)*3):Math.sin(p*Math.PI)*.42;
    ctx!.globalAlpha=fade*(.25+seed*.55);ctx!.fillStyle=i%11===0?"#c6ae82":i%7===0?"#9cac97":"#9577ad";
    ctx!.fillRect(x,y,1.05+p*1.15,1.05+p*1.15);
   }
   if(phase!=="answer"||t<2.4)frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();ctx.clearRect(0,0,canvas.width,canvas.height);};
 },[phase,reduced]);
 return <canvas ref={ref} className="signal-particles" aria-hidden="true"/>;
}

