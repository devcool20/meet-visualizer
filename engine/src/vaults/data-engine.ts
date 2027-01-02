import { randomUUID } from 'node:crypto';
import {
  chooseVaultChart,
  parseCardSpec,
  type CardBlock,
  type CardSpec,
  type ChartSeriesGroup,
  type VaultChart,
  type VaultChartInsight,
  type VaultChartPreference,
  type VaultChartType,
} from '@stash/card-spec';
import { parseNumericText, tableUnit, type FigureArtifact, type TableSchema } from './artifacts.js';

export function calculateTablePercentage(
  numerator: { table: TableSchema; key: string; measure: string },
  denominator: { table: TableSchema; key: string; measure: string },
) {
  function index(input: typeof numerator) {
    if (input.key === input.measure || !input.table.headers.includes(input.key) || !input.table.headers.includes(input.measure)) return;
    const indexed = new Map<string, { label: string; value?: number; unit: string }>();
    for (const [rowIndex, row] of input.table.rows.entries()) {
      const label = String(row[input.key] ?? '').trim();
      if (!label || /^(?:grand )?(?:total|subtotal)$/i.test(label)) continue;
      const key = label.toLowerCase().replace(/\s+/g, ' ');
      if (indexed.has(key)) return;
      const parsed = parseNumericText(String(row[input.measure] ?? ''));
      const declared = tableUnit(input.table, row, input.measure, rowIndex)?.trim().toLowerCase();
      const embedded = parsed.unit?.toLowerCase();
      const hasConflict = declared && embedded && declared !== embedded;
      indexed.set(key, { label, value: hasConflict ? undefined : parsed.value, unit: declared ?? embedded ?? '' });
    }
    return indexed;
  }
  if ((numerator.table.qualification ?? '') !== (denominator.table.qualification ?? '')) return;
  const top = index(numerator);
  const bottom = index(denominator);
  if (!top || !bottom) return;
  const points: Array<{ label: string; value: number }> = [];
  let omitted = 0;
  for (const key of new Set([...top.keys(), ...bottom.keys()])) {
    const a = top.get(key);
    const b = bottom.get(key);
    if (a?.value === undefined || b?.value === undefined || b.value === 0 || a.unit !== b.unit || a.unit === '%') {
      omitted++;
      continue;
    }
    const value = a.value / b.value * 100;
    if (Number.isFinite(value)) points.push({ label: a.label, value: Number(value.toFixed(4)) });
    else omitted++;
  }
  if (points.length) return { points, omitted };
}

export const wantsChart = (q: string) =>
  /\b(chart|graph|graphic|graphical|plot|bars?|pie|donut|doughnut|histogram|trend|visual|visuals|visuali[sz]e|visuali[sz]ation)s?\b/i.test(q) &&
  !/\b(original|screenshot|full page)\b/i.test(q);

export interface TableQueryPlan {
  orientation: 'rows' | 'columns';
  /** For rows orientation: column used for X-axis labels. For columns orientation: column containing metric/row names. */
  labelColumn: string;
  /** Numeric columns to plot or aggregate. */
  valueColumns: string[];
  /** Optional row filters (case-insensitive substring match). */
  filters?: Array<{ column: string; match: string }>;
  operation?: 'raw' | 'sum' | 'avg' | 'difference' | 'percent_change';
  sort?: 'none' | 'asc' | 'desc';
  topN?: number;
  chartType?: VaultChartType;
  partsOfWhole?: boolean;
  /** Optional up to 3 summary highlight rows/cells. */
  highlightMetrics?: string[];
}

export function explicitChartPreference(
  question: string,
  preference: VaultChartPreference,
): VaultChartPreference {
  if (preference !== 'auto') return preference;
  if (/\b(radar|spider|web\s+chart)\b/i.test(question)) return 'radar';
  if (/\b(radial|rings?|progress\s+rings?|gauge)\b/i.test(question)) return 'radial';
  if (/\b(composed|combo|combined|bar\s+(?:and|&|\+)\s+line|dual)\b/i.test(question)) return 'composed';
  if (/\b(donut|doughnut)\b/i.test(question)) return 'donut';
  if (/\bpie\b/i.test(question)) return 'pie';
  if (/\bhorizontal\b/i.test(question)) return 'horizontal';
  if (/\bvertical\s+bars?\b/i.test(question)) return 'bar';
  if (/\barea\b/i.test(question)) return 'area';
  if (/\bline\b/i.test(question)) return 'line';
  if (/\btable\b/i.test(question)) return 'table';
  if (/\bbars?\b/i.test(question)) return 'bar';
  return 'auto';
}

export function inferChartPreferenceFromQuestion(
  question: string,
  preference: VaultChartPreference,
  _points?: Array<{ label: string; value: number }>,
): VaultChartPreference {
  // Generic words like "graph" / "chart" / "plot" must stay 'auto' so pie, donut,
  // line, and area figures keep their natural chart type instead of being forced to bar.
  return explicitChartPreference(question, preference);
}

function formatAmount(value: number, unit?: string): string {
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(abs);
  const sign = value < 0 ? '-' : '';
  if (unit && /^[$€£₹]$/.test(unit)) return `${sign}${unit}${formatted}`;
  const scaled = /^([$€£₹])([KMB])$/i.exec(unit || '');
  if (scaled) return sign + scaled[1] + formatted + scaled[2].toUpperCase();
  if (unit === '%') return `${sign}${formatted}%`;
  return unit ? `${sign}${formatted} ${unit}` : `${sign}${formatted}`;
}

function buildFallbackInsight(
  chart: VaultChart,
  caption?: string,
): VaultChartInsight {
  const sorted = [...chart.series].sort((a, b) => b.value - a.value);
  const high = sorted[0];
  const low = sorted[sorted.length - 1];
  const unit = chart.unit;
  if (chart.seriesGroups?.length === 2) {
    const [g1, g2] = chart.seriesGroups;
    const pairs = g1.points.map((p, idx) => ({
      label: p.label,
      v1: p.value,
      v2: g2.points[idx]?.value ?? p.value,
    }));
    const biggestGap = pairs.reduce((a, b) =>
      Math.abs(a.v1 - a.v2) >= Math.abs(b.v1 - b.v2) ? a : b,
    );
    return {
      headline: `Largest gap: ${biggestGap.label}`,
      summary: `${g1.name} recorded ${formatAmount(biggestGap.v1, g1.unit ?? unit)} while ${g2.name} recorded ${formatAmount(biggestGap.v2, g2.unit ?? unit)}.`,
      ...(caption ? { caveat: caption.slice(0, 200) } : {}),
    };
  }
  if (chart.seriesGroups && chart.seriesGroups.length > 2) {
    const groups = chart.seriesGroups;
    const last = chart.series.at(-1)!;
    const ranked = groups.flatMap(g => {
      const point = g.points.find(p => p.label === last.label);
      return point ? [{name:g.name,value:point.value,unit:g.unit || unit}] : [];
    }).sort((a,b)=>b.value-a.value);
    if (ranked.length >= 2 && new Set(ranked.map(r=>r.unit)).size === 1) {
      const [first, second] = ranked;
      return {headline:first.name + ' leads in ' + last.label,
        summary:formatAmount(first.value,first.unit) + ' compared with ' + formatAmount(second.value,second.unit) + ' for ' + second.name + '.'};
    }
  }
  if (chart.composition) {
    const total = chart.series.reduce((s, p) => s + p.value, 0);
    const share = total > 0 ? Math.round((high.value / total) * 1000) / 10 : high.value;
    const topTwo =
      sorted.length >= 2
        ? `${high.label} and ${sorted[1].label} account for ${formatAmount(high.value + sorted[1].value, unit)} combined.`
        : '';
    return {
      headline: `${high.label} leads (${share}%)`,
      summary: `${high.label} is the largest share at ${formatAmount(high.value, unit)}. ${topTwo}`.trim(),
    };
  }
  if (chart.chronological && chart.series.length >= 2) {
    const first = chart.series[0];
    const last = chart.series[chart.series.length - 1];
    const diff = last.value - first.value;
    const forecast = /\b(?:fcst|forecast|projected|estimate|est)\b|\d{4}E\b|\(E\)/i.test(last.label);
    const dir = forecast ? (diff > 0 ? 'is projected to rise' : diff < 0 ? 'is projected to fall' : 'is projected to stay flat')
      : diff > 0 ? 'increased' : diff < 0 ? 'decreased' : 'remained flat';
    const pct =
      first.value > 0 && unit !== '%'
        ? ` (${Math.round((Math.abs(diff) / Math.abs(first.value)) * 1000) / 10}%)`
        : '';
    return {
      headline: (forecast ? 'Forecast - ' : '') + (diff === 0 ? 'No change' : `${diff >= 0 ? 'Up' : 'Down'} ${formatAmount(Math.abs(diff), unit === '%' ? 'percentage points' : unit)}${pct}`),
      summary: `${chart.measure} ${dir} from ${formatAmount(first.value, unit)} (${first.label}) to ${formatAmount(last.value, unit)} (${last.label}).`,
    };
  }
  const gap = high.value - low.value;
  return {
    headline: `Highest: ${high.label} (${formatAmount(high.value, unit)})`,
    summary: `${high.label} leads ${chart.measure} at ${formatAmount(high.value, unit)}, exceeding ${low.label} (${formatAmount(low.value, unit)}) by ${unit === '%' ? Number(gap.toFixed(4)) + ' percentage points' : formatAmount(gap, unit)}.`,
  };
}

function mapFigureKind(kind: FigureArtifact['kind']): VaultChartType {
  switch (kind) {
    case 'pie':
      return 'pie';
    case 'donut':
      return 'donut';
    case 'line':
      return 'line';
    case 'area':
      return 'area';
    case 'horizontal_bar':
      return 'horizontal';
    case 'table':
      return 'table';
    default:
      return 'bar';
  }
}

function normalizeFigureUnit(u?: string): string | undefined {
  if (!u) return undefined;
  const t = u.trim();
  if (/^(?:percent(?:age)?|pct)$/i.test(t)) return '%';
  if (/^(?:usd|dollars?)$/i.test(t)) return '$';
  return t.slice(0, 12);
}

function normalizeFigureSeries(fig: FigureArtifact) {
  const nonEmpty = fig.series.filter((s) => s.points.length > 0);
  if (nonEmpty.length >= 2 && nonEmpty.every((s) => s.points.length === 1)) {
    if (new Set(nonEmpty.map(s => normalizeFigureUnit(s.unit ?? fig.unit))).size !== 1) return [];
    return [
      {
        name: (fig.title || fig.figureId || 'Values').slice(0, 100),
        unit: normalizeFigureUnit(nonEmpty[0].unit ?? fig.unit),
        points: nonEmpty.map((s) => ({
          label: (s.points[0].label || s.name).trim(),
          value: s.points[0].value,
        })),
      },
    ];
  }
  return nonEmpty
    .filter((s) => s.points.length >= 2)
    .map((s) => ({
      ...s,
      unit: normalizeFigureUnit(s.unit ?? fig.unit),
    }));
}

export function buildChartFromFigure(
  fig: FigureArtifact,
  question: string,
  preference: VaultChartPreference,
  aiInsight?: VaultChartInsight,
  sourceName = 'Document',
): {
  card: CardSpec;
  visualization: VaultChart;
  companion?: VaultChart;
  sources: Array<{ name: string; location: string; excerpt: string }>;
} | null {
  const validSeries = normalizeFigureSeries(fig);
  if (!validSeries.length) return null;

  const primary = validSeries[0];
  // Never silently turn gaps into measured zeroes.
  if (validSeries.some(series => series.points.length !== primary.points.length ||
    primary.points.some(point => !series.points.some(p => p.label.toLowerCase() === point.label.toLowerCase())))) return null;
  const requestedPref = inferChartPreferenceFromQuestion(question, preference, primary.points);
  const unit = normalizeFigureUnit(primary.unit || fig.unit);
  const rawRec = mapFigureKind(fig.kind);
  const recommended = wantsChart(question) && rawRec === 'table'
    ? (primary.points.length > 5 || primary.points.some((p) => p.label.length > 14) ? 'horizontal' : 'bar')
    : rawRec;
  const isPieLike =
    recommended === 'pie' ||
    recommended === 'donut' ||
    requestedPref === 'pie' ||
    requestedPref === 'donut';
  const sum = primary.points.reduce((acc, p) => acc + p.value, 0);
  const partsOfWhole =
    isPieLike &&
    primary.points.every((p) => p.value >= 0) &&
    (unit !== '%' || Math.abs(sum - 100) <= 2.5);

  const candidateGroups: ChartSeriesGroup[] | undefined =
    validSeries.length >= 2
      ? validSeries.slice(0, 6).map((s) => {
          const byLabel = new Map(s.points.map((p) => [p.label.toLowerCase(), p.value]));
          return {
            name: s.name.slice(0, 64),
            ...(s.unit || fig.unit ? { unit: (s.unit || fig.unit)?.slice(0, 12) } : {}),
            points: primary.points.slice(0, 40).map((p) => ({
              label: p.label,
              value: byLabel.get(p.label.toLowerCase())!,
            })),
          };
        })
      : undefined;

  const visualization = chooseVaultChart(
    primary.points.slice(0, 40),
    (fig.title || primary.name).slice(0, 115),
    unit,
    requestedPref,
    recommended,
    partsOfWhole,
    candidateGroups,
  );

  let companion: VaultChart | undefined;
  if (validSeries.length >= 2) {
    const groups: ChartSeriesGroup[] = validSeries.slice(0, 6).map((s) => {
      const byLabel = new Map(s.points.map((p) => [p.label.toLowerCase(), p.value]));
      return {
        name: s.name.slice(0, 64),
        ...(s.unit || fig.unit ? { unit: (s.unit || fig.unit)?.slice(0, 12) } : {}),
        points: visualization.series.map((p) => ({
          label: p.label,
          value: byLabel.get(p.label.toLowerCase())!,
        })),
      };
    });
    visualization.seriesGroups = groups;

    const second = validSeries[1];
    const unitA = primary.unit || fig.unit || '';
    const unitB = second.unit || fig.unit || '';
    // Keep same-unit grouped/stacked comparisons inside ONE unified chart; only split companion when units differ.
    if (new Set(groups.map(g => g.unit)).size > 1 && validSeries.length > 2) return null;
    if (validSeries.length === 2 && unitA !== unitB) {
      delete visualization.seriesGroups;
      visualization.measure = primary.name;
      companion = chooseVaultChart(
        second.points.slice(0, 40),
        second.name.slice(0, 115),
        second.unit || fig.unit,
        requestedPref === 'pie' || requestedPref === 'donut' ? 'horizontal' : requestedPref,
        'horizontal',
        false,
      );
    }
  }

  const insight = aiInsight ?? buildFallbackInsight(visualization, fig.caption);
  visualization.insight = insight;

  const block: CardBlock =
    visualization.type === 'line' || visualization.type === 'area'
      ? {
          kind: 'line_chart',
          series: visualization.series,
          ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
          ...(visualization.type === 'area' ? { area: true } : {}),
          ...(visualization.unit ? { unit: visualization.unit } : {}),
        }
      : {
          kind: 'bar_chart',
          series: visualization.series,
          ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
          ...(visualization.unit ? { unit: visualization.unit } : {}),
        };

  const blocks: CardBlock[] = [block];
  if (insight.summary) {
    blocks.push({ kind: 'text', paragraphs: [insight.summary.slice(0, 460)] });
  }
  if (fig.qualification && !insight.summary.toLowerCase().includes(fig.qualification.toLowerCase())) {
    blocks.push({
      kind: 'status_list',
      rows: [{ text: `${fig.figureId}: ${fig.qualification}`.slice(0, 118), state: 'info' }],
    });
  }

  const title = (fig.title || visualization.measure || fig.figureId).slice(0, 60);
  const parsed = parseCardSpec({
    v: 1,
    id: randomUUID(),
    revision: 1,
    title,
    blocks,
  });
  if (!parsed.ok) return null;

  return {
    card: parsed.value,
    visualization,
    ...(companion ? { companion } : {}),
    sources: [
      {
        name: sourceName,
        location: `Page ${fig.pageNumber} · ${fig.figureId}`,
        excerpt: fig.caption || fig.title,
      },
    ],
  };
}

export function executeTableQuery(
  table: TableSchema,
  plan: TableQueryPlan,
  question: string,
  preference: VaultChartPreference,
  aiInsight?: VaultChartInsight,
  titleOverride?: string,
  sourceName = 'Document',
): {
  card: CardSpec;
  visualization?: VaultChart;
  sources: Array<{ name: string; location: string; excerpt: string }>;
} | null {
  if (!table.rows.length || !table.headers.length) return null;

  let rows = [...table.rows];
  if (plan.filters?.length) {
    for (const f of plan.filters) {
      const col =
        table.headers.find((h) => h.toLowerCase() === f.column.toLowerCase()) ??
        table.headers.find((h) => h.toLowerCase().includes(f.column.toLowerCase()));
      if (!col || !f.match.trim()) return null;
      const needle = f.match.toLowerCase().trim();
      const filtered = rows.filter((r) =>
        String(r[col] ?? '')
          .toLowerCase()
          .includes(needle),
      );
      if (!filtered.length) return null;
      rows = filtered;
    }
  }

  let seriesGroups: ChartSeriesGroup[] = [];
  let primaryUnit: string | undefined;
  let measureName = titleOverride || table.title;

  if (plan.orientation === 'columns') {
    // Wide table: each row is a metric, X-axis labels come from valueColumns (e.g., Jul 2021, Aug 2021, Sep 2021)
    const cols = plan.valueColumns
      .map((c) => table.headers.find((h) => h.toLowerCase() === c.toLowerCase()))
      .filter((c): c is string => !!c);
    if (!cols.length) return null;

    const labelCol =
      table.headers.find((h) => h.toLowerCase() === plan.labelColumn.toLowerCase()) ??
      table.headers[0];

    for (const row of rows.slice(0, 5)) {
      const pts: Array<{ label: string; value: number }> = [];
      const units = new Set(cols.map(col => tableUnit(table,row,col)).filter(Boolean));
      if (units.size > 1) return null;
      const rowUnit = [...units][0];
      for (const col of cols) {
        const val = row[col];
        if (typeof val === 'number' && Number.isFinite(val)) {
          pts.push({ label: col, value: val });
          if (!primaryUnit && rowUnit) primaryUnit = rowUnit;
        }
      }
      if (pts.length) {
        seriesGroups.push({
          name: String(row[labelCol] ?? table.title).slice(0, 64),
          ...(rowUnit ? { unit: rowUnit } : {}),
          points: pts,
        });
      }
    }
    if (seriesGroups[0]) measureName = seriesGroups[0].name;
  } else {
    // Tall table: X-axis comes from labelColumn, Y-axis comes from valueColumns
    const labelCol =
      table.headers.find((h) => h.toLowerCase() === plan.labelColumn.toLowerCase()) ??
      table.headers[0];
    const cols = plan.valueColumns
      .map((c) => table.headers.find((h) => h.toLowerCase() === c.toLowerCase()))
      .filter((c): c is string => !!c);
    if (!cols.length) return null;

    for (const col of cols.slice(0, 5)) {
      const pts: Array<{ label: string; value: number }> = [];
      for (const row of rows) {
        const lbl = String(row[labelCol] ?? '').trim();
        const val = row[col];
        if (lbl && typeof val === 'number' && Number.isFinite(val)) {
          pts.push({ label: lbl.slice(0, 120), value: val });
        }
      }
      if (pts.length) {
        const units = new Set(rows.map(row => tableUnit(table,row,col)).filter(Boolean));
        if (units.size > 1) return null;
        const unit = [...units][0];
        if (!primaryUnit && unit) primaryUnit = unit;
        seriesGroups.push({
          name: col.slice(0, 64),
          ...(unit ? { unit } : {}),
          points: pts,
        });
      }
    }
  }

  if (!seriesGroups.length || !seriesGroups[0].points.length) return null;
  if (new Set(seriesGroups.map(g => g.unit)).size > 1) return null;

  // Apply operation (sum / avg / difference / percent_change) if explicitly requested
  const op = plan.operation ?? 'raw';
  if (!['raw','sum','avg','difference','percent_change'].includes(op)) return null;
  if (op === 'raw' && seriesGroups.some(g => {
    const labels = new Set(g.points.map(p => p.label));
    return labels.size !== g.points.length || labels.size !== seriesGroups[0].points.length ||
      seriesGroups[0].points.some(p => !labels.has(p.label));
  })) return null;
  if (op !== 'raw') {
    if (seriesGroups.some(g =>
      ((op === 'difference' || op === 'percent_change') && g.points.length < 2) ||
      (op === 'percent_change' && g.points[0].value === 0))) return null;
    const items = seriesGroups.slice(0, 3).map((group) => {
      const vals = group.points.map((p) => p.value);
      let computed = vals[0];
      let suffix = group.unit ?? primaryUnit ?? '';
      if (op === 'sum') computed = vals.reduce((a, b) => a + b, 0);
      else if (op === 'avg') computed = vals.reduce((a, b) => a + b, 0) / vals.length;
      else if (op === 'difference' && vals.length >= 2) computed = vals[vals.length - 1] - vals[0];
      else if (op === 'percent_change' && vals.length >= 2 && vals[0] !== 0) {
        computed = ((vals[vals.length - 1] - vals[0]) / Math.abs(vals[0])) * 100;
        suffix = '%';
      }
      return {
        label: `${op === 'sum' ? 'Total ' : op === 'avg' ? 'Avg ' : op === 'percent_change' ? '% change ' : ''}${group.name}`.slice(0, 48),
        value: formatAmount(computed, suffix).slice(0, 32),
      };
    });
    const parsed = parseCardSpec({
      v: 1,
      id: randomUUID(),
      revision: 1,
      title: (titleOverride || measureName).slice(0, 60),
      blocks: [
        { kind: 'metric_row', items },
        ...(aiInsight?.summary
          ? [{ kind: 'text' as const, paragraphs: [aiInsight.summary.slice(0, 440)] }]
          : []),
        ...(table.qualification
          ? [{ kind: 'text' as const, paragraphs: [`Figures from: ${table.qualification}`.slice(0, 200)] }]
          : []),
      ],
    });
    if (!parsed.ok) return null;
    return {
      card: parsed.value,
      sources: [{ name: sourceName, location: table.location, excerpt: table.title }],
    };
  }

  let primaryPts = [...seriesGroups[0].points];
  if (plan.sort === 'desc') primaryPts.sort((a, b) => b.value - a.value);
  else if (plan.sort === 'asc') primaryPts.sort((a, b) => a.value - b.value);
  if (plan.topN && primaryPts.length > plan.topN) {
    primaryPts = primaryPts.slice(0, plan.topN);
  }

  if (primaryPts.length === 1) {
    const p = primaryPts[0];
    const parsed = parseCardSpec({
      v: 1,
      id: randomUUID(),
      revision: 1,
      title: (titleOverride || measureName).slice(0, 60),
      blocks: [
        {
          kind: 'metric_row',
          items: [{ label: p.label.slice(0, 48), value: formatAmount(p.value, primaryUnit).slice(0, 32) }],
        },
        ...(aiInsight?.summary
          ? [{ kind: 'text' as const, paragraphs: [aiInsight.summary.slice(0, 440)] }]
          : []),
      ],
    });
    if (!parsed.ok) return null;
    return {
      card: parsed.value,
      sources: [{ name: sourceName, location: table.location, excerpt: table.title }],
    };
  }

  const requestedPref = inferChartPreferenceFromQuestion(question, preference, primaryPts);
  const effectiveRec =
    plan.chartType && plan.chartType !== 'table'
      ? plan.chartType
      : 'bar';
  const visualization = chooseVaultChart(
    primaryPts.slice(0, 40),
    measureName.slice(0, 115),
    primaryUnit,
    requestedPref,
    effectiveRec,
    plan.partsOfWhole === true,
    seriesGroups.length > 1 ? seriesGroups : undefined,
  );
  if (plan.sort === 'desc') {
    visualization.series = [...visualization.series].sort((a, b) => b.value - a.value);
  } else if (plan.sort === 'asc') {
    visualization.series = [...visualization.series].sort((a, b) => a.value - b.value);
  }
  if (seriesGroups.length > 1) {
    visualization.seriesGroups = seriesGroups.map(group => ({
      ...group,
      points: visualization.series.map(p => group.points.find(pt => pt.label === p.label)!),
    }));
  }

  const insight = aiInsight ?? buildFallbackInsight(visualization, table.qualification);
  visualization.insight = insight;

  const blocks: CardBlock[] = [];
  if (plan.highlightMetrics?.length) {
    const labelCol =
      table.headers.find((h) => h.toLowerCase() === plan.labelColumn.toLowerCase()) ??
      table.headers[0];
    const metricItems: Array<{ label: string; value: string }> = [];
    for (const hm of plan.highlightMetrics.slice(0, 3)) {
      const row = table.rows.find((r) =>
        String(r[labelCol] ?? '')
          .toLowerCase()
          .includes(hm.toLowerCase()),
      );
      if (!row) continue;
      const lastCol = plan.valueColumns.at(-1);
      const col = lastCol
        ? table.headers.find((h) => h.toLowerCase() === lastCol.toLowerCase())
        : undefined;
      if (col && typeof row[col] === 'number') {
        metricItems.push({
          label: `${String(row[labelCol]).slice(0, 28)} · ${col}`.slice(0, 48),
          value: formatAmount(row[col] as number, tableUnit(table,row,col) ?? primaryUnit).slice(0, 32),
        });
      }
    }
    if (metricItems.length) blocks.push({ kind: 'metric_row', items: metricItems });
  }

  blocks.push(
    visualization.type === 'line' || visualization.type === 'area'
      ? {
          kind: 'line_chart',
          series: visualization.series,
          ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
          ...(visualization.type === 'area' ? { area: true } : {}),
          ...(visualization.unit ? { unit: visualization.unit } : {}),
        }
      : {
          kind: 'bar_chart',
          series: visualization.series,
          ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
          ...(visualization.unit ? { unit: visualization.unit } : {}),
        },
  );

  if (insight.summary) {
    blocks.push({ kind: 'text', paragraphs: [insight.summary.slice(0, 460)] });
  }
  if (table.qualification) {
    blocks.push({
      kind: 'text',
      paragraphs: [`Figures from: ${table.qualification}`.slice(0, 220)],
    });
  }

  const parsed = parseCardSpec({
    v: 1,
    id: randomUUID(),
    revision: 1,
    title: (titleOverride || visualization.measure).slice(0, 60),
    blocks,
  });
  if (!parsed.ok) return null;

  return {
    card: parsed.value,
    visualization,
    sources: [{ name: sourceName, location: table.location, excerpt: table.title }],
  };
}

/**
 * Fallback chart synthesizer when narrative passages list quantitative breakdowns inline
 * (e.g. "Computer Science (31.8%), Medicine (13.3%), Engineering (7.7%)...").
 * Prevents falling back to a full-page image when category percentages exist in prose.
 */
export function buildChartFromProseText(
  text: string,
  question: string,
  preference: VaultChartPreference,
  titleHint: string,
  sourceName: string,
  location: string,
  aiInsight?: VaultChartInsight,
): {
  card: CardSpec;
  visualization: VaultChart;
  sources: Array<{ name: string; location: string; excerpt: string }>;
} | null {
  // Legacy visual indexes store one bullet per category. Isolate the list from axes and tables.
  const lists = text.match(/(?:^[ \t]*[-*•][ \t]+[^\n]+(?:\n|$)){2,}/gm) ?? [];
  if (lists.length > 1) return null;
  const list = lists[0]?.trim().split('\n');
  const pairRe =
    /(?:^|[•;\n,]|\band\b|\binclude\b|\bare\b)\s*([A-Z][A-Za-z0-9,&'/\-\s]{2,70}?)\s*(?:\(|:\s*)\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|\$|€|£)?(?![\w]|\.\d)\s*\)?/g;
  const points: Array<{ label: string; value: number }> = [];
  const seen = new Set<string>();
  let detectedUnit: string | undefined;

  if (list) {
    for (const line of list) {
      const match = /^\s*[-*•]\s+(.+?)\s*:\s*([$€£]?)([+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|[a-zA-Z]{1,6})?\.?\s*$/.exec(line);
      if (!match) return null;
      const label = match[1].trim();
      const unit = match[2] + (match[4] ?? '');
      const value = Number(match[3].replaceAll(',', '').replace('−', '-'));
      if (!Number.isFinite(value) || seen.has(label.toLowerCase()) || (detectedUnit !== undefined && unit !== detectedUnit)) return null;
      seen.add(label.toLowerCase());
      detectedUnit = unit;
      points.push({ label, value });
    }
  } else for (const m of text.matchAll(pairRe)) {
    const label = m[1]
      .replace(/^(?:and|or|with|for|the|in|by|include|including)\s+/i, '')
      .trim()
      .slice(0, 120);
    const val = Number(m[2].replaceAll(',', ''));
    if (!label || !Number.isFinite(val)) continue;
    if (/^(?:19|20)\d{2}$/.test(String(val)) && !m[3]) continue; // skip bare citation years like "(2025)"
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (detectedUnit !== undefined && detectedUnit !== (m[3] || '')) return null;
    detectedUnit = m[3] || '';
    points.push({ label, value: val });
  }

  if (points.length < 2 || points.length > 40 || (!list && !detectedUnit)) return null;
  if (points.some(p => /^(?:[\d.,-]+|[A-Z]*\d+[A-Z]+\d+)$/i.test(p.label))) return null;

  const syntheticFigure: FigureArtifact = {
    figureId: 'Data Breakdown',
    title: titleHint.slice(0, 115) || 'Extracted Breakdown',
    caption: text.slice(0, 320),
    kind: points.length > 5 || points.some((p) => p.label.length > 14) ? 'horizontal_bar' : 'bar',
    bbox: [0, 0, 1000, 1000],
    ...(detectedUnit ? { unit: detectedUnit } : {}),
    confidence: 'high',
    series: [{ name: titleHint || 'Share', ...(detectedUnit ? { unit: detectedUnit } : {}), points }],
    pageNumber: 1,
    pageKey: '',
  };

  const built = buildChartFromFigure(syntheticFigure, question, preference, aiInsight, sourceName);
  if (!built) return null;
  return {
    card: built.card,
    visualization: built.visualization,
    sources: [{ name: sourceName, location, excerpt: text.slice(0, 400) }],
  };
}
