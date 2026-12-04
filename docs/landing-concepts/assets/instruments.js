// Orthographic pen illustrations. Model coordinates are shared by fills and scribed lines.
(() => {
  const TAU = 2 * Math.PI;
  const lerp = (a,b,t) => a + (b-a)*t;
  const numbers = points => points.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ');
  function instrument() {
    const ink='#413169', paper='#f2eefe', mid='#b9a8e5', violet='#806abb', warm='#ffc88a';
    const project = ([x,y,z]) => [271+x*.99-y*.67,341+x*.32+y*.49-z*1.08];
    const poly = (points,fill,stroke=ink,width=1.1) => '<polygon points="'+numbers(points.map(project))+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'" stroke-linejoin="round"/>';
    const line = (points,stroke=ink,width=.75) => '<polyline points="'+numbers(points.map(project))+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'"/>';
    const plate = (cx,cy,w,d,z,h) => {
      const corners=k=>[[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,y])=>[cx+x,cy+y,k]);
      const lo=corners(z),hi=corners(z+h);
      return poly([lo[1],lo[2],hi[2],hi[1]],violet)+poly([lo[2],lo[3],hi[3],hi[2]],mid)+poly(hi,paper);
    };
    // Horn axis rises to the right. Each section is a circular cut normal to that axis.
    const axisAngle=.60, unit=[Math.cos(axisAngle),0,Math.sin(axisAngle)];
    function point(s,r,a) {
      return [-111+unit[0]*s-Math.sin(axisAngle)*r*Math.sin(a),r*Math.cos(a),48+unit[2]*s+Math.cos(axisAngle)*r*Math.sin(a)];
    }
    const ring=(s,r)=>Array.from({length:97},(_,i)=>point(s,r,TAU*i/96));
    const radius=t=>16+74*t**2.85;
    let drawing=plate(-30,1,80,54,-7,8)+plate(-30,1,73,47,1,7);
    for(let j=0;j<30;j++)drawing+=line([[-102+j*4.9,48,2],[-102+j*4.9,48,7]],ink,.65);
    drawing+=plate(-33,0,15,12,8,75)+plate(-33,0,22,16,77,7);
    // Continuous surface strips avoid allocating a separate DOM node per mesh cell.
    const strips=Array.from({length:64},(_,j)=>j).sort((a,b)=>{
      const depth=j=>Math.cos(TAU*(j+.5)/64)*.8+Math.sin(TAU*(j+.5)/64)*.24;
      return depth(a)-depth(b);
    });
    for(const j of strips){
      const edge=k=>Array.from({length:33},(_,i)=>point(215*i/32,radius(i/32),TAU*k/64));
      const light=74+11*Math.sin(TAU*(j+.5)/64-.35);
      const color='hsl(258 41% '+light+'%)';
      drawing+=poly([...edge(j),...edge(j+1).reverse()],color,color,.5);
    }
    for(let i=1;i<42;i++)drawing+=line(ring(215*i/42,radius(i/42)),ink,i%5===0?1.05:.52);
    const back=ring(215,91),front=ring(219,91);
    drawing+=poly(back,paper)+poly(front,'#d4c6f5');
    // Offset the interior throat to show the depth of the cone in a flat engraving.
    for(let i=0;i<=26;i++){
      const t=i/26, r=86*(1-.87*t);
      const pts=ring(219-43*t,r);
      drawing+=poly(pts,'hsl(258 44% '+(82-t*32)+'%)',ink,i%3===0?.95:.44);
    }
    for(let j=0;j<44;j++){
      const a=TAU*j/44;
      drawing+=line(Array.from({length:17},(_,i)=>point(219-43*i/16,86*(1-.87*i/16),a)),ink,.48);
    }
    drawing+=poly(ring(177,11.8),warm)+poly(ring(181,6),ink);
    const marks=[[44,52],[512,52],[44,369],[512,369]].map(([x,y])=>'<path d="M'+(x-4)+' '+y+'h8m-4 -4v8"/>').join('');
    return '<svg viewBox="0 0 555 405" role="img" aria-label="Engraved violet acoustic horn with a flared bell and a bolted plinth"><defs><pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#66558e" opacity=".32"/></pattern></defs><rect x="40" y="46" width="478" height="330" fill="url(#dots)"/><g stroke="#8674a4" fill="none" stroke-width=".8">'+marks+'<path d="M58 281Q201 163 461 152M74 327L456 369" stroke-dasharray="3 5"/></g><g class="horn-body">'+drawing+'</g><g fill="none" stroke="#665184" stroke-width=".8"><path d="M405 116l30 -36h63"/><circle cx="405" cy="116" r="2" fill="#665184"/><path d="M192 264l-38 -34H71"/></g><g fill="#574672" font-family="Review Sans" font-size="8.8" letter-spacing="1"><text x="430" y="72">APERTURE</text><text x="72" y="223">INPUT</text></g></svg>';
  }
  // An accordion fold, drawn as alternate paper faces with engraved rules.
  function folio(progress=1) {
    const colors=['#ffd59a','#eaa56d'];
    let out='';
    for(let i=0;i<10;i++){
      const pitch=14+progress*8, lift=44-progress*11;
      const x=31+i*pitch, y=103-4*i+(i%2?-lift:0);
      const ex=x+pitch,ey=103-4*(i+1)+((i+1)%2?-lift:0);
      const a=[x,y],b=[ex,ey],c=[ex+24,ey+55],d=[x+24,y+55];
      out+='<polygon points="'+numbers([a,b,c,d])+'" fill="'+colors[i%2]+'" stroke="#643d34" stroke-width="1.25"/>';
      for(let j=1;j<11;j++)out+='<path d="M'+lerp(a[0],d[0],j/12)+' '+lerp(a[1],d[1],j/12)+'l'+pitch+' '+(ey-y)+'" stroke="#7f5144" stroke-width=".52"/>';
    }
    return '<svg viewBox="0 0 300 185" role="img" aria-label="Folded accordion paper with fine ruled lines">'+out+'</svg>';
  }
  document.querySelectorAll('[data-horn]').forEach(e=>e.innerHTML=instrument());
  document.querySelectorAll('[data-folio]').forEach(e=>{
    let last=-1;
    function fold(progress){
      const step=Math.round(progress*36);
      if(step===last)return;
      last=step;e.innerHTML=folio(step/36);
    }
    fold(1);e.closest('.book').addEventListener('sceneprogress',event=>fold(event.detail));
  });
})();
