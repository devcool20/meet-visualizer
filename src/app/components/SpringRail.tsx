import { useLayoutEffect, useRef } from 'react';
import './spring-rail.css';

// D3Motion Pro: the leading edge catches the pointer before the trailing edge.
export function SpringRail() {
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const rail = marker.current!;
    const group = rail.parentElement!;
    let frame = 0, last = 0, top = -1;
    const edges = [0, 0], speed = [0, 0], goal = [0, 0];
    let lead = 0;
    function advance(time: number) {
      const dt = Math.min(0.032, (time - last) / 1000);
      last = time;
      const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
      let moving = false;
      for (let i = 0; i < 2; i++) {
        const k = lead === i ? 620 : 190, d = lead === i ? 36 : 19;
        for (let j = 0; j < steps; j++) {
          speed[i] += ((goal[i] - edges[i]) * k - d * speed[i]) * h;
          edges[i] += speed[i] * h;
        }
        if (Math.abs(goal[i] - edges[i]) < .15 && Math.abs(speed[i]) < 2) {
          edges[i] = goal[i];
          speed[i] = 0;
        } else moving = true;
      }
      rail.style.transform = 'translate3d(' + edges[0] + 'px,' + top + 'px,0)';
      rail.style.width = Math.max(0, edges[1] - edges[0]) + 'px';
      frame = moving ? requestAnimationFrame(advance) : 0;
    }
    function select(target?: EventTarget | null) {
      const item = (target instanceof Element && target.closest<HTMLElement>('a,button')) ||
        group.querySelector<HTMLElement>('a:focus-visible,button:focus-visible,[aria-current]:not([aria-current=false]),[aria-pressed=true]');
      if (!item) { rail.style.opacity = '0'; top = -1; return; }
      goal[0] = item.offsetLeft;
      goal[1] = goal[0] + item.offsetWidth;
      lead = goal[0] > edges[0] ? 1 : 0;
      if (top !== item.offsetTop || document.documentElement.dataset.motion === 'reduced' ||
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        edges[0] = goal[0];
        edges[1] = goal[1];
        speed.fill(0);
      }
      top = item.offsetTop;
      rail.style.height = item.offsetHeight + 'px';
      rail.style.opacity = '1';
      if (!frame) {
        last = performance.now();
        advance(last);
      }
    }
    const over = (event: Event) => select(event.target);
    const reset = () => select();
    const observer = new MutationObserver(reset);
    observer.observe(group, { subtree: true, attributeFilter: ['aria-current','aria-pressed'] });
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(reset) : null;
    size?.observe(group);
    group.addEventListener('pointerover', over);
    group.addEventListener('focusin', over);
    group.addEventListener('pointerleave', reset);
    group.addEventListener('focusout', reset);
    reset();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      size?.disconnect();
      group.removeEventListener('pointerover', over);
      group.removeEventListener('focusin', over);
      group.removeEventListener('pointerleave', reset);
      group.removeEventListener('focusout', reset);
    };
  }, []);
  return <span aria-hidden="true" className="spring-rail" ref={marker}/>;
}
