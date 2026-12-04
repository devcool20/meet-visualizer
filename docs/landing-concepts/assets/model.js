// A contour and an extrusion depth are the editable model. Render by orthographic projection.
(() => {
  const stage=document.querySelector('[data-stage]'), canvas=stage.querySelector('canvas'),ctx=canvas.getContext('2d');
  const depth=document.querySelector('input[type=range]'),status=document.querySelector('[data-status]');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const TAU=2*Math.PI;
  const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(TAU*i/n));
  function original(){
    return ring(200,a=>{
      const r=83+15*Math.cos(8*a);
      return [r*Math.cos(a),r*Math.sin(a)];
    });
  }
  let inspecting=false,scrollTurn=0;
  let contour=original(),custom=false,mode='move',angle=-.38,position=[0,0],gesture=null,stroke=[],size=[0,0],queued=false;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function setMode(next){
    mode=next;stage.dataset.drawing=String(mode==='draw');
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  }
  function reset(){
    contour=original();custom=false;angle=-.38;position=[0,0];depth.value=52;stroke=[];gesture=null;setMode('move');render();
  }
  function path(points,close=true){
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(close)ctx.closePath();
  }
  function outline(points,color,width=1,close=true){path(points,close);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
  function fill(points,color){path(points);ctx.fillStyle=color;ctx.fill()}
  function label(text,x,y){ctx.fillStyle='#d4cbdc';ctx.font='10px "Review Sans"';ctx.fillText(text,x,y)}
  function render(){
    const [w,h]=size;if(!w||!h)return;
    ctx.clearRect(0,0,w,h);
    const wide=w>650,k=Math.min(h/210,w/(wide?650:238)),cx=w*(wide?.61:.53)+position[0],cy=h*.59+position[1];
    const yaw=angle+(inspecting||reduce.matches?0:scrollTurn);
    const dz=Number(depth.value), ca=Math.cos(yaw),sa=Math.sin(yaw);
    const rotated=([x,y])=>[x*ca-y*sa,x*sa+y*ca];
    const project=(pt,z)=>{const [x,y]=rotated(pt);return [cx+x*k,cy+(y*.50-z*.76)*k]};
    // Leave the input profile beside the solid on a large drafting table.
    if(wide){
      const ghost=contour.map(([x,y])=>[w*.24+x*k*.51,h*.53+y*k*.51]);
      ctx.setLineDash([4,4]);outline(ghost,'#b4a7cb',1);ctx.setLineDash([]);
      if(!custom)outline(ring(54,a=>[w*.24+22*k*.51*Math.cos(a),h*.53+22*k*.51*Math.sin(a)]),'#aa9abf',.8);
      ctx.setLineDash([2,5]);outline([[w*.31,h*.53],[w*.40,h*.53]],'#b6acc4',1,false);ctx.setLineDash([]);
      label('INPUT  /  CONTOUR',w*.24-50,h*.86);
      label('OUTPUT  /  SOLID',w*.61-43,h*.93);
    }
    const hole=custom?[]:ring(80,a=>[23*Math.cos(a),23*Math.sin(a)]);
    const polygon=(p,z)=>p.map(pt=>project(pt,z));
    const bottom=polygon(contour,0), top=polygon(contour,dz);
    const shadow=bottom.map(([x,y])=>[x+6*k,y+7*k]);
    fill(shadow,'rgba(22,18,32,.27)');
    const faces=[];
    const sides=(points,inside)=>{
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length];
        const ar=rotated(a),br=rotated(b),dx=br[0]-ar[0],dy=br[1]-ar[1];
        const n=Math.hypot(dx,dy)||1;
        const light=clamp(.50+((dy*.74+dx*.55)/n)*(inside?-.45:.45),0,1);
        faces.push({order:(ar[1]+br[1])/2,quad:[project(a,0),project(b,0),project(b,dz),project(a,dz)],color:'hsl(72 39% '+(32+light*33)+'%)'});
      }
    };
    sides(contour,false);if(hole.length)sides(hole,true);
    faces.sort((a,b)=>a.order-b.order);
    for(const face of faces){fill(face.quad,face.color);outline(face.quad,face.color,.7)}
    // Cut the central bore from the top face of the sample part.
    path(top);if(hole.length){const pts=polygon(hole,dz);ctx.moveTo(...pts[0]);pts.slice(1).forEach(p=>ctx.lineTo(...p));ctx.closePath()}
    ctx.fillStyle='#dbed9e';ctx.fill('evenodd');
    outline(top,'#353a36',1.4);
    if(hole.length){
      outline(polygon(hole,dz),'#464c39',1.2);
      for(let i=1;i<9;i++){
        const s=1-i*.019;
        outline(polygon(contour.map(([x,y])=>[x*s,y*s]),dz),'#7d895b',.65);
      }
      outline(polygon(ring(100,a=>[32*Math.cos(a),32*Math.sin(a)]),dz),'#818b5a',.8);
    }
    if(stroke.length>1)outline(stroke,'#ffeac8',2.5,false);
  }
  function resize(){
    const r=stage.getBoundingClientRect();const d=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);ctx.setTransform(d,0,0,d,0,0);
    size=[r.width,r.height];bound();render();
  }
  function bound(){position[0]=clamp(position[0],-size[0]*.33,size[0]*.29);position[1]=clamp(position[1],-size[1]*.18,size[1]*.2)}
  function local(e){const r=stage.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  function drawSoon(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;render()})}}
  function selectDraw(){
    setMode('draw');status.textContent='Trace a single outline on the grid. Release to give it depth.';
  }
  document.querySelector('[data-start]').addEventListener('click',selectDraw);
  document.querySelectorAll('[data-mode]').forEach(el=>el.addEventListener('click',()=>{
    if(el.dataset.mode==='draw')selectDraw();else{setMode('move');status.textContent='Drag to place the model. Arrow keys move it and R rotates it.'}
  }));
  stage.addEventListener('pointerdown',e=>{
    if(gesture||e.button!==0)return;
    stage.focus({preventScroll:true});const pt=local(e);gesture={id:e.pointerId,start:pt,initial:position.slice()};
    stage.setPointerCapture(e.pointerId);if(mode==='draw'){stroke=[pt];render()}
  });
  stage.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const pt=local(e);
    if(mode==='draw'){const prev=stroke.at(-1);if(Math.hypot(prev[0]-pt[0],prev[1]-pt[1])>3&&stroke.length<700)stroke.push(pt)}
    else{position=[gesture.initial[0]+pt[0]-gesture.start[0],gesture.initial[1]+pt[1]-gesture.start[1]];bound()}
    drawSoon();
  });
  function finish(e){
    if(!gesture||gesture.id!==e.pointerId)return;
    gesture=null;
    if(e.type==='pointercancel'){stroke=[];render();return}
    if(mode==='draw'){
      const xs=stroke.map(p=>p[0]),ys=stroke.map(p=>p[1]);const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const area=stroke.reduce((sum,[x,y],i)=>{const n=stroke[(i+1)%stroke.length];return sum+x*n[1]-y*n[0]},0)/2;
      if(stroke.length>=3&&Math.abs(area)>60){
        const scale=167/Math.max(x1-x0,y1-y0);
        contour=stroke.map(([x,y])=>[(x-(x0+x1)/2)*scale,(y-(y0+y1)/2)*scale]);
        if(area<0)contour.reverse();custom=true;angle=0;position=[0,0];setMode('move');
        status.textContent='Your outline is now a solid. Drag to place it, rotate it or change its depth.';
      }else status.textContent='Draw a wider outline that encloses an area.';
    }
    stroke=[];render();
  }
  stage.addEventListener('pointerup',finish);stage.addEventListener('pointercancel',finish);
  function turn(){angle+=Math.PI/8;render();status.textContent='Model rotated. Drag the model to reposition it.'}
  document.querySelector('[data-turn]').addEventListener('click',turn);
  document.querySelector('[data-reset]').addEventListener('click',()=>{reset();status.textContent='Sample model restored.'});
  depth.addEventListener('input',render);
  stage.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='r')turn();
    const delta={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key];
    if(delta){e.preventDefault();position=[position[0]+delta[0],position[1]+delta[1]];bound();render()}
  });
  const bench=stage.closest('.bench');
  function takeControl(){
    if(inspecting)return;
    if(!reduce.matches)angle+=scrollTurn;
    inspecting=true;
  }
  bench.addEventListener('pointerdown',takeControl,{capture:true});
  bench.addEventListener('keydown',takeControl,{capture:true});
  const initialProgress=parseFloat(bench.style.getPropertyValue('--progress'))||0;
  scrollTurn=(initialProgress-1)*.45;
  bench.addEventListener('sceneprogress',e=>{
    if(inspecting)return;
    scrollTurn=(e.detail-1)*.45;drawSoon();
  });
  reduce.addEventListener('change',drawSoon);
  new ResizeObserver(resize).observe(stage);resize();
})();
