import { describe, expect, it } from 'vitest';
import { chooseVaultChart, compatibleVaultCharts } from '../src/vault-chart.js';

describe('vault chart selection', () => {
  it('orders reported periods and offers line and area', () => {
    const chart = chooseVaultChart([
      { label: '2026 Q3', value: 30 }, { label: '2026 Q1', value: 12 }, { label: '2026 Q2', value: 20 },
    ], 'Revenue', '$', 'area', 'line', false);
    expect(chart.type).toBe('area');
    expect(chart.series.map(point => point.value)).toEqual([12, 20, 30]);
    expect(compatibleVaultCharts(chart)).toEqual(['bar', 'horizontal', 'line', 'area', 'table']);
  });

  it('respects a manual pie choice for the parts of one total', () => {
    const chart = chooseVaultChart([{ label: 'Direct', value: 30 }, { label: 'Partners', value: 70 }], 'Share', '%', 'pie', 'donut', true);
    expect(chart.type).toBe('pie');
    expect(chart.composition).toBe(true);
  });

  it('supports radial and radar charts for valid non-negative multi-dimension profiles', () => {
    const profile = [
      { label: 'Speed', value: 88 },
      { label: 'Quality', value: 92 },
      { label: 'Cost', value: 74 },
      { label: 'Safety', value: 95 },
    ];
    const radial = chooseVaultChart(profile, 'Model scores', undefined, 'radial', 'radial', false);
    const radar = chooseVaultChart(profile, 'Model scores', undefined, 'radar', 'radar', false);
    expect(radial.type).toBe('radial');
    expect(radar.type).toBe('radar');
    expect(compatibleVaultCharts(radar)).toContain('radial');
    expect(compatibleVaultCharts(radar)).toContain('radar');
  });

  it('rejects radar and radial for negative values, totals, or chronological series', () => {
    const neg = chooseVaultChart([{ label: 'A', value: -4 }, { label: 'B', value: 12 }, { label: 'C', value: 8 }], 'Score', undefined, 'radar', 'radar', false);
    expect(neg.type).not.toBe('radar');
    expect(compatibleVaultCharts(neg)).not.toContain('radial');

    const totalRow = chooseVaultChart([{ label: 'A', value: 10 }, { label: 'B', value: 20 }, { label: 'Total', value: 30 }], 'Score', undefined, 'radial', 'radial', false);
    expect(totalRow.type).not.toBe('radial');

    const time = chooseVaultChart([{ label: '2025 Q1', value: 10 }, { label: '2025 Q2', value: 20 }, { label: '2025 Q3', value: 30 }], 'Rev', '$', 'radar', 'radar', false);
    expect(time.type).toBe('line');
  });

  it('allows composed chart only when multiple seriesGroups are present', () => {
    const pts = [{ label: '2026 Q1', value: 10 }, { label: '2026 Q2', value: 20 }, { label: '2026 Q3', value: 30 }];
    const single = chooseVaultChart(pts, 'Revenue', '$', 'composed', 'composed', false);
    expect(single.type).toBe('line');
    expect(compatibleVaultCharts(single)).not.toContain('composed');

    const groups = [
      { name: 'Revenue', unit: '$', points: pts },
      { name: 'Target', unit: '$', points: [{ label: '2026 Q1', value: 12 }, { label: '2026 Q2', value: 18 }, { label: '2026 Q3', value: 25 }] },
    ];
    const combo = chooseVaultChart(pts, 'Revenue vs Target', '$', 'composed', 'composed', false, groups);
    expect(combo.type).toBe('composed');
    expect(combo.seriesGroups).toHaveLength(2);
    expect(compatibleVaultCharts(combo)).toContain('composed');
  });

  it('filters non-finite points so charts never receive NaN or Infinity', () => {
    const chart = chooseVaultChart(
      [{ label: 'Alpha', value: 10 }, { label: 'Bad', value: Number.NaN }, { label: 'Beta', value: 20 }],
      'Clean metric',
      '$',
      'bar',
      'bar',
      false,
    );
    expect(chart.series.every(p => Number.isFinite(p.value))).toBe(true);
    expect(chart.series).toHaveLength(2);
  });

  it.each([
    { rows: [{ label: 'A', value: -5 }, { label: 'B', value: 25 }], unit: '$' },
    { rows: [{ label: 'A', value: 25 }, { label: 'B', value: 25 }], unit: '%' },
    { rows: [{ label: 'A', value: 25 }, { label: 'Grand total', value: 25 }], unit: '$' },
    { rows: [{ label: '2025', value: 25 }, { label: '2026', value: 25 }], unit: '$' },
  ])('rejects an incompatible pie: $unit $rows', ({ rows, unit }) => {
    const chart = chooseVaultChart(rows, 'Measure', unit, 'pie', 'pie', true);
    expect(chart.composition).toBe(false);
    expect(compatibleVaultCharts(chart)).not.toContain('pie');
  });
});
