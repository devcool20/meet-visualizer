import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { VaultAnswerView } from './VaultAnswerView';
import type { VaultAnswer } from '@/lib/vaults';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const fixture = vi.hoisted(() => ({ failChart: false }));
vi.mock('./VaultChartCard', () => ({ VaultChartCard: ({ chart }: { chart: { measure: string } }) => {
  if (fixture.failChart) throw new Error('Chart could not load');
  return <figure aria-label="Answer graph">{chart.measure}</figure>;
} }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => { act(() => roots.forEach(root => root.unmount())); roots.length = 0; fixture.failChart = false; vi.restoreAllMocks(); document.body.replaceChildren(); });

function answer(): VaultAnswer {
  return { card: { v: 1, id: 'test', revision: 1, title: 'Q3 performance', blocks: [
    { kind: 'metric_row', items: [{ label: 'Gross profit', value: '$114,238' }] },
    { kind: 'line_chart', unit: '$', series: [{ label: 'Jul 2021', value: 162000 }, { label: 'Aug 2021', value: 162162 }] },
    { kind: 'text', paragraphs: ['Figures from the report’s Forecasted Financials table.'] },
  ] }, sources: [{ name: 'Internal.pdf', location: 'Page 13', excerpt: 'Private source excerpt' }], retrievalMs: 0, answerMs: 0 };
}

it('shows figures, graph and qualification without source disclosures or extra controls', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={answer()} />); });
  const cards = container.querySelectorAll('article');
  expect(cards).toHaveLength(2);
  expect(cards[0].textContent).toContain('$114,238');
  expect(cards[0].textContent).not.toContain('Forecasted Financials');
  expect(cards[1].textContent).toContain('0.1% increase');
  expect(cards[1].textContent).toContain('Forecasted Financials');
  expect(container.querySelector('figure[aria-label="Answer graph"]')?.textContent).toBe('Q3 performance');
  expect(container.textContent).toContain('Forecasted Financials');
  expect(container.textContent).not.toContain('Internal.pdf');
  expect(container.textContent).not.toContain('Private source excerpt');
  expect(container.querySelectorAll('button,select,details')).toHaveLength(0);
});

it('preserves a concise text answer without the public meeting card’s truncation', async () => {
  const response = answer();
  const text = 'The report has incomplete quarterly data. Please select another reporting period or upload the missing months so that the comparison includes all three monthly values.';
  response.card.blocks = [{ kind: 'text', paragraphs: [text] }];
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={response} />); });
  expect(container.textContent).toContain(text);
});

it('keeps figures and the surrounding interface available if the chart fails to load', async () => {
  fixture.failChart = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={answer()} />); });
  expect(container.textContent).toContain('Q3 performance');
  expect(container.textContent).toContain((162000).toLocaleString());
  expect(container.textContent).toContain('Forecasted Financials');
});

it('keeps both signed plots on the first card and explains their contrast on the second', async () => {
  const response = answer();
  const series = [{label:'Health',value:28},{label:'Computing',value:-51}];
  response.card.blocks = [{kind:'bar_chart',series,unit:'%'}];
  response.visualization = {type:'horizontal',measure:'Usage',series,unit:'%',composition:false,chronological:false};
  response.companion = {...response.visualization,measure:'Expertise',series:[{label:'Health',value:39.5},{label:'Computing',value:31.6}]};
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={response} />); });
  const cards = el.querySelectorAll('article');
  expect(cards[0].querySelectorAll('figure')).toHaveLength(2);
  expect(cards[0].textContent).toContain('−51.0%');
  expect(cards[1].textContent).toContain('Computing');
  expect(cards[1].textContent).toContain('31.6% above');
  expect(el.querySelector('img')).toBeNull();
});

it('renders up to 12 horizontal categories cleanly without 1-3 pagination arrows and renders compact bullet insights', async () => {
  const series = Array.from({ length: 10 }, (_, idx) => ({
    label: `Scientific Field Category Number ${idx + 1} with Long Description`,
    value: Number((31.8 - idx * 2.5).toFixed(1)),
  }));
  const response = answer();
  response.card.blocks = [{ kind: 'bar_chart', series, unit: '%' }];
  response.visualization = {
    type: 'horizontal',
    measure: 'Top 10 OpenAlex Fields',
    series,
    unit: '%',
    composition: false,
    chronological: false,
    insight: {
      headline: 'Field 1 leads at 31.8%',
      summary: 'Top three fields hold over half of specialized models.',
      bullets: ['Field 1: 31.8%', 'Field 2: 29.3%'],
      caveat: '2,690 post-2012 models',
    },
  };
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={response} compact />); });
  expect(el.querySelectorAll('.figure-row')).toHaveLength(10);
  expect(el.querySelector('.plot-pager')).toBeNull();
});

it('formats prefix currency units cleanly and omits $0 duplicate values on disjoint balance sheet series', async () => {
  const response = answer();
  const seriesGroups = [
    {
      name: 'Assets',
      unit: '$',
      points: [
        { label: 'Cash', value: 1550 },
        { label: 'Less: Accumulated deprec.', value: -1300 },
        { label: 'Accounts payable', value: 0 },
      ],
    },
    {
      name: "Liabilities and Stockholders' Equity",
      unit: '$',
      points: [
        { label: 'Cash', value: 0 },
        { label: 'Less: Accumulated deprec.', value: 0 },
        { label: 'Accounts payable', value: 640 },
      ],
    },
  ];
  response.card.blocks = [{ kind: 'bar_chart', series: seriesGroups[0].points, seriesGroups, unit: '$' }];
  response.visualization = {
    type: 'horizontal',
    measure: 'Balance Sheet',
    series: seriesGroups[0].points,
    seriesGroups,
    unit: '$',
    composition: false,
    chronological: false,
  };
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  await act(async () => { root.render(<VaultAnswerView answer={response} compact />); });
  const text = el.textContent ?? '';
  expect(text).toContain('$1,550');
  expect(text).toContain('-$1,300');
  expect(text).toContain('$640');
  expect(text).not.toContain('1550$');
  expect(text).not.toContain('0$');
});
