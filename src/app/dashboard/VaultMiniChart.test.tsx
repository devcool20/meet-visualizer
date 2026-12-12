import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { VaultMiniChart, compactChartLabel } from './VaultMiniChart';
import type { VaultChart } from '@stash/card-spec';
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('shortens repeated reporting labels and renders static, bounded geometry for negative and zero charts', () => {
  expect(compactChartLabel('2021 · Q3 · Sep 2021')).toBe('Sep');
  for (const values of [[-18805,28132,32408], [0,0,0], [-39276,-17931,-457]]) {
    const chart: VaultChart = { type:'horizontal', measure:'EBIT', unit:'$', chronological:true, composition:false,
      series:values.map((value, i) => ({ label:['2021 · Q3 · Jul 2021','2021 · Q3 · Aug 2021','2021 · Q3 · Sep 2021'][i], value })) };
    const container = document.createElement('div'); const root = createRoot(container);
    act(() => root.render(<VaultMiniChart chart={chart} />));
    expect(container.querySelectorAll('[tabindex],button,title')).toHaveLength(0);
    expect(container.textContent).not.toContain('2021 · Q3');
    for (const rect of container.querySelectorAll('rect')) {
      expect(Number(rect.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))).toBeLessThanOrEqual(200);
    }
    expect(container.innerHTML).not.toContain('NaN');
    act(() => root.unmount());
  }
});

it('keeps all three months and separate bars in a phone-sized card', () => {
  const chart: VaultChart = {type:'bar', measure:'Revenue',unit:'$',chronological:true,composition:false,
    series:['Jul','Aug','Sep'].map((label,i)=>({label,value:[42000,51000,61000][i]}))};
  const width = vi.spyOn(Element.prototype,'clientWidth','get').mockReturnValue(110);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    act(()=>root.render(<VaultMiniChart chart={chart}/>));
    const bars = Array.from(container.querySelectorAll('rect'));
    expect(bars).toHaveLength(3);
    for (const {label} of chart.series) expect(container.textContent).toContain(label);
    for (let i=1; i<bars.length; i++) {
      const prev = bars[i-1];
      expect(Number(prev.getAttribute('x'))+Number(prev.getAttribute('width'))).toBeLessThan(Number(bars[i].getAttribute('x')));
    }
  } finally {
    act(()=>root.unmount());
    width.mockRestore();
  }
});
