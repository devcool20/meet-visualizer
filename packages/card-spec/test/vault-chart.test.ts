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
