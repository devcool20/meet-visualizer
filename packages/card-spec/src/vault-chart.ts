import { z } from 'zod';
import { chartSeriesGroupSchema, pointSchema } from './validate.js';

export const vaultChartTypes = ['bar', 'horizontal', 'line', 'area', 'donut', 'pie', 'table'] as const;
export const vaultChartPreferenceSchema = z.enum(['auto', ...vaultChartTypes]);
export type VaultChartPreference = z.infer<typeof vaultChartPreferenceSchema>;
export type VaultChartType = typeof vaultChartTypes[number];

export const vaultChartInsightSchema = z.object({
  headline: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(480),
  bullets: z.array(z.string().trim().min(1).max(8192)).max(4).optional(),
  caveat: z.string().trim().max(220).optional(),
});

export const vaultChartSchema = z.object({
  type: z.enum(vaultChartTypes),
  measure: z.string().min(1).max(120),
  unit: z.string().max(12).optional(),
  series: z.array(pointSchema.extend({ label: z.string().trim().min(1).max(160) })).min(2).max(60),
  seriesGroups: z.array(chartSeriesGroupSchema).min(1).max(6).optional(),
  chronological: z.boolean(),
  composition: z.boolean(),
  insight: vaultChartInsightSchema.optional(),
});
export type VaultChart = z.infer<typeof vaultChartSchema>;

function period(label: string): number | null {
  const date = /\b((?:19|20)\d{2})-(\d{2})(?:-(\d{2}))?\b/.exec(label);
  if (date) return Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3] ?? 1));
  // Support fiscal-year and estimate/actual suffixes like FY2023, FY2027E, 2026A, 2025F, and 2026Q4.
  const year = /(?<![A-Za-z0-9])(?:FY\s*)?((?:19|20)\d{2})(?![0-9])/i.exec(label);
  const quarter = /(?<![A-Za-z0-9])Q([1-4])(?![0-9])/i.exec(label);
  const month = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(label);
  if (!year && !quarter && !month) return null;
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  return Date.UTC(year ? Number(year[1]) : 2000, quarter ? (Number(quarter[1]) - 1) * 3 : month ? months.indexOf(month[1].toLowerCase()) : 0);
}

export function compatibleVaultCharts(chart: Pick<VaultChart, 'chronological' | 'composition' | 'series'>): VaultChartType[] {
  const formats: VaultChartType[] = ['bar', 'horizontal'];
  if (chart.chronological) {
    formats.push('line');
    if (chart.series.length >= 3) formats.push('area');
  }
  if (chart.composition) formats.push('donut', 'pie');
  return [...formats, 'table'];
}

export function chooseVaultChart(
  series: VaultChart['series'],
  measure: string,
  unit: string | undefined,
  preference: VaultChartPreference,
  recommendation: VaultChartType,
  partsOfWhole: boolean,
): VaultChart {
  const periods = series.map(point => period(point.label));
  const chronological = periods.every(value => value !== null) && new Set(periods).size === series.length;
  const total = series.reduce((sum, point) => sum + point.value, 0);
  const composition = !chronological && partsOfWhole && series.length <= 10 && series.every(point => point.value >= 0) &&
    !series.some(point => /^(?:(?:grand|overall)\s+)?total(?:s)?(?:\b|$)/i.test(point.label.trim())) &&
    Number.isFinite(total) && total > 0 && (unit !== '%' || Math.abs(total - 100) < 1.5);
  const ordered = chronological ? series.map((point, index) => ({ point, time: periods[index]! }))
    .sort((a, b) => a.time - b.time).map(({ point }) => point) : series;
  const available = compatibleVaultCharts({ chronological, composition, series });
  const fallback = chronological ? 'line' : composition ? 'donut'
    : series.length > 5 || series.some(point => point.label.length > 12) ? 'horizontal' : 'bar';
  const requested = preference === 'auto' && recommendation === 'bar' && fallback === 'horizontal' ? 'horizontal'
    : preference === 'auto' ? recommendation : preference;
  return { type: available.includes(requested) ? requested : fallback, measure, unit, series: ordered, chronological, composition };
}
