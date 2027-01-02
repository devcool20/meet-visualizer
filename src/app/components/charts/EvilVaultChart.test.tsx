import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VaultChart } from '@stash/card-spec';
import { EvilVaultChart } from './EvilVaultChart';

vi.stubGlobal('ResizeObserver', class {
  observe() {}
  disconnect() {}
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  act(() => roots.forEach((root) => root.unmount()));
  roots.length = 0;
  document.body.replaceChildren();
});

function renderChart(chart: VaultChart, compact = false) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  roots.push(root);
  act(() => {
    root.render(<EvilVaultChart chart={chart} compact={compact} />);
  });
  return el;
}

const baseCategories = [
  { label: 'Direct', value: 42 },
  { label: 'Partners', value: 28 },
  { label: 'Organic', value: 18 },
  { label: 'Referral', value: 12 },
];

const baseTimeline = [
  { label: '2026 Q1', value: 120 },
  { label: '2026 Q2', value: 165 },
  { label: '2026 Q3', value: 148 },
  { label: '2026 Q4', value: 210 },
];

const baseGroups: NonNullable<VaultChart['seriesGroups']> = [
  {
    name: 'Revenue',
    unit: '$',
    points: baseTimeline,
  },
  {
    name: 'Margin',
    unit: '%',
    points: [
      { label: '2026 Q1', value: 24 },
      { label: '2026 Q2', value: 29 },
      { label: '2026 Q3', value: 26 },
      { label: '2026 Q4', value: 33 },
    ],
  },
];

describe('EvilVaultChart', () => {
  it.each([
    {
      name: 'bar',
      chart: { type: 'bar', measure: 'Channel volume', unit: 'deals', series: baseCategories, chronological: false, composition: false } as VaultChart,
    },
    {
      name: 'horizontal',
      chart: { type: 'horizontal', measure: 'Channel volume', unit: 'deals', series: baseCategories, chronological: false, composition: false } as VaultChart,
    },
    {
      name: 'line',
      chart: { type: 'line', measure: 'Quarterly revenue', unit: '$', series: baseTimeline, chronological: true, composition: false } as VaultChart,
    },
    {
      name: 'area',
      chart: { type: 'area', measure: 'Cumulative revenue', unit: '$', series: baseTimeline, chronological: true, composition: false } as VaultChart,
    },
    {
      name: 'pie',
      chart: { type: 'pie', measure: 'Revenue share', unit: '%', series: baseCategories, chronological: false, composition: true } as VaultChart,
    },
    {
      name: 'donut',
      chart: { type: 'donut', measure: 'Revenue share', unit: '%', series: baseCategories, chronological: false, composition: true } as VaultChart,
    },
    {
      name: 'radar',
      chart: { type: 'radar', measure: 'Capability profile', series: baseCategories, chronological: false, composition: false } as VaultChart,
    },
    {
      name: 'radial',
      chart: { type: 'radial', measure: 'Tier attainment', unit: '%', series: baseCategories, chronological: false, composition: false } as VaultChart,
    },
    {
      name: 'composed',
      chart: { type: 'composed', measure: 'Revenue vs Margin', unit: '$', series: baseTimeline, seriesGroups: baseGroups, chronological: true, composition: false } as VaultChart,
    },
    {
      name: 'table',
      chart: { type: 'table', measure: 'Revenue breakdown', unit: '$', series: baseTimeline, chronological: true, composition: false } as VaultChart,
    },
  ])('renders $name cleanly in both full and compact meeting modes with zero NaN coordinates', ({ name, chart }) => {
    for (const compact of [false, true]) {
      const el = renderChart(chart, compact);
      const fig = el.querySelector('figure');
      expect(fig).toBeTruthy();
      expect(fig?.getAttribute('data-chart-type')).toBe(name);
      expect(el.innerHTML).not.toContain('NaN');
      expect(el.innerHTML).not.toContain('Infinity');
      if (name === 'table') {
        expect(el.querySelector('table')).toBeTruthy();
      } else if (!(compact && name === 'horizontal')) {
        expect(el.querySelector('svg')).toBeTruthy();
      } else {
        expect(el.querySelectorAll('.figure-row')).toHaveLength(baseCategories.length);
      }
      if (!compact) {
        expect(el.querySelector('.evil-chart-badge')).toBeTruthy();
      }
    }
  });

  it('includes EvilCharts gradients, hatched patterns, and glow filters with unique IDs per card', () => {
    const first = renderChart({
      type: 'radar',
      measure: 'Profile A',
      series: baseCategories,
      chronological: false,
      composition: false,
    });
    const second = renderChart({
      type: 'area',
      measure: 'Trend B',
      series: baseTimeline,
      chronological: true,
      composition: false,
    });
    expect(first.querySelector('pattern[id*="-ht-"]')).toBeTruthy();
    expect(first.querySelector('filter[id*="-gl-"]')).toBeTruthy();
    expect(second.querySelector('linearGradient[id*="-ar-"]')).toBeTruthy();
    expect(second.querySelector('pattern[id*="-dots"]')).toBeTruthy();
    const id1 = first.querySelector('linearGradient')?.getAttribute('id') ?? '';
    const id2 = second.querySelector('linearGradient')?.getAttribute('id') ?? '';
    expect(id1).not.toBe(id2);
  });

  it('falls back safely when negative values are passed to pie, donut, radial, or radar', () => {
    const badData = [
      { label: 'North', value: -18 },
      { label: 'South', value: 42 },
      { label: 'West', value: 15 },
    ];
    for (const badType of ['pie', 'donut', 'radial', 'radar'] as const) {
      const el = renderChart({
        type: badType,
        measure: 'Profit',
        unit: '$',
        series: badData,
        chronological: false,
        composition: false,
      }, true);
      expect(el.querySelector('figure')?.getAttribute('data-chart-type')).toBe('horizontal');
      expect(el.textContent).toContain('-$18');
      expect(el.innerHTML).not.toContain('NaN');
    }
  });

  it('falls back safely when composed has only a single series', () => {
    const el = renderChart({
      type: 'composed',
      measure: 'Revenue',
      unit: '$',
      series: baseTimeline,
      chronological: true,
      composition: false,
    });
    expect(el.querySelector('figure')?.getAttribute('data-chart-type')).toBe('line');
  });

  it('filters non-finite values and handles 0/1 valid points gracefully', () => {
    const empty = renderChart({
      type: 'bar',
      measure: 'Broken data',
      series: [
        { label: 'A', value: Number.NaN },
        { label: 'B', value: Number.POSITIVE_INFINITY },
      ],
      chronological: false,
      composition: false,
    });
    expect(empty.textContent).toContain('No valid numeric data');

    const single = renderChart({
      type: 'line',
      measure: 'Single point',
      unit: '$',
      series: [
        { label: 'Only', value: 99 },
        { label: 'Invalid', value: Number.NaN },
      ],
      chronological: true,
      composition: false,
    });
    expect(single.textContent).toContain('$99');
    expect(single.querySelector('figure')?.getAttribute('data-chart-type')).toBe('metric');
  });

  it('renders dense 12-item horizontal meeting chart without pagination arrows', () => {
    const dense = Array.from({ length: 12 }, (_, i) => ({
      label: `Category ${i + 1} with longer descriptor`,
      value: 100 - i * 6,
    }));
    const el = renderChart({
      type: 'horizontal',
      measure: 'Top 12 items',
      unit: '%',
      series: dense,
      chronological: false,
      composition: false,
    }, true);
    expect(el.querySelectorAll('.figure-row')).toHaveLength(12);
    expect(el.querySelector('.evil-chart-pager')).toBeNull();
  });

  it('renders dual-unit composed chart with legend showing both Revenue and Margin', () => {
    const el = renderChart({
      type: 'composed',
      measure: 'Revenue vs Margin',
      unit: '$',
      series: baseTimeline,
      seriesGroups: baseGroups,
      chronological: true,
      composition: false,
    });
    expect(el.textContent).toContain('Revenue');
    expect(el.textContent).toContain('Margin');
    expect(el.querySelectorAll('.recharts-yAxis')).toHaveLength(2);
  });

  it('preserves exact decimals, currency-scale Y-axis ticks, forecast markers, and hides duplicate captions', () => {
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    roots.push(root);
    act(() => {
      root.render(
        <EvilVaultChart
          compact
          hideCaption
          chart={{
            type: 'bar',
            measure: 'Figure 1: Quarterly Revenue Performance (FY2026, $M)',
            unit: 'M',
            chronological: true,
            composition: false,
            series: [
              { label: 'Q1 2026 (Actual)', value: 2.45 },
              { label: 'Q2 2026 (Actual)', value: 3.2 },
              { label: 'Q3 2026 (Forecast)', value: 4.1 },
              { label: 'Q4 2026 (Forecast)', value: 5.35 },
            ],
          }}
        />,
      );
    });
    expect(el.querySelector('figcaption')).toBeNull();
    expect(el.textContent).toContain('2.45');
    expect(el.textContent).toContain('5.35');
    expect(el.textContent).not.toContain('2.5');
    expect(el.textContent).not.toContain('5.4');
    expect(el.textContent).toContain('$2M');
    expect(el.textContent).toContain("Q3 '26*");
    expect(el.textContent).toContain("Q4 '26*");
    expect(el.textContent).toContain('$2.45M');
    expect(el.textContent).toContain('$5.35M');
  });
});
