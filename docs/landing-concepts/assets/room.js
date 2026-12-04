(() => {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const sample=document.querySelector('[data-sample]');
  if(sample){
    const moments=[
      ['How long will the next prototype take?','Build window','9 days','Five days shorter than the original estimate.','Build brief · §3','“Allow nine days for fabrication, down from fourteen in the first plan.”'],
      ['How many teams are in the pilot?','Pilot cohort','6 teams','Four design partners and two internal teams.','Pilot roster · §1','“The first cohort includes four partner teams and two teams from Atlas.”'],
      ['When do we review the fit?','Review date','18 June','A fit check follows the first fabrication run.','Review agenda · §2','“Meet on 18 June to review fit, then record adjustments before the next run.”']
    ];
    const get=attr=>sample.querySelector('[data-'+attr+']');
    const source=get('source'),excerpt=get('excerpt');
    const share=get('share'),visibility=get('visibility');
    function publish(pinned){
      share.setAttribute('aria-pressed',String(pinned));
      share.textContent=pinned?'Take off stage ↓':'Pin to sample room ↑';
      visibility.textContent=pinned?'Pinned in sample room':'Presenter preview';
      sample.dataset.pinned=String(pinned);
    }
    share.addEventListener('click',()=>publish(share.getAttribute('aria-pressed')!=='true'));
    function display(i){
      publish(false);
      const [question,format,value,detail,ref,passage]=moments[i];
      get('question').textContent='“'+question+'”';
      for(const [key,text] of Object.entries({format,value,detail,excerpt:passage}))get(key).textContent=text;
      source.textContent=ref+' ↗';source.setAttribute('aria-expanded','false');excerpt.hidden=true;
      sample.querySelectorAll('[data-moment]').forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
      if(!reduced.matches)sample.querySelector('.answer').animate([{opacity:.6,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'});
    }
    sample.querySelectorAll('[data-moment]').forEach(el=>el.addEventListener('click',()=>display(Number(el.dataset.moment))));
    source.addEventListener('click',()=>{excerpt.hidden=!excerpt.hidden;source.setAttribute('aria-expanded',String(!excerpt.hidden))});
    display(0);
  }
  const footnote=document.querySelector('[data-footnote]');
  if(footnote)footnote.addEventListener('click',()=>{
    const target=document.querySelector('[data-note]');target.hidden=!target.hidden;
    footnote.setAttribute('aria-expanded',String(!target.hidden));footnote.innerHTML=target.hidden?'Read source note <span>↗</span>':'Close source note <span>↑</span>';
  });
  const wave=document.querySelector('.waveband');
  if(wave){
    let path='';
    for(let x=0;x<=1040;x+=3){
      const energy=(.30+.70*Math.abs(Math.sin(x*.018)*Math.cos(x*.039)))*(.23+.77*Math.abs(Math.sin(x*.23)));
      path+='M'+x+' '+(14-energy*14).toFixed(1)+'v'+(energy*28).toFixed(1);
    }
    wave.innerHTML='<svg viewBox="0 0 1040 28" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+'" fill="none" stroke="#796095" stroke-width="1.1"/><path class="wave-cursor" d="M0 0v28" stroke="#382651" stroke-width="3"/></svg>';
  }
  const scenes=[...document.querySelectorAll('.sample,.book,.bench')];
  const hero=document.querySelector('.signal-hero');
  let queued=false;
  function frame(){
    queued=false;document.body.classList.toggle('scrolled',scrollY>4);
    if(reduced.matches)return;
    if(hero)hero.style.setProperty('--scroll',Math.min(1,scrollY/hero.offsetHeight).toFixed(3));
    if(wave)wave.querySelector('.wave-cursor').setAttribute('transform','translate('+Math.min(1040,scrollY*1.7)+',0)');
    for(const scene of scenes){
      const progress=Math.max(0,Math.min(1,(innerHeight-scene.getBoundingClientRect().top)/(innerHeight*.75)));
      scene.style.setProperty('--progress',progress.toFixed(3));
      scene.dispatchEvent(new CustomEvent('sceneprogress',{detail:progress}));
    }
  }
  function queue(){if(!queued){queued=true;requestAnimationFrame(frame)}}
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue);reduced.addEventListener('change',queue);frame();
})();
