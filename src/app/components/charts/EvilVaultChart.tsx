import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { type VaultChart, type VaultChartType } from '@stash/card-spec';
import { compactChartLabel, formatChartValue } from '@/app/dashboard/VaultMiniChart';
import { chartFormatNames } from '@/app/dashboard/VaultChartSelect';
import './evil-charts.css';

const PALETTE = [
  'var(--chart-1, #6342c4)',
  'var(--chart-2, #2f856b)',
  'var(--chart-3, #b86c4e)',
  'var(--chart-4, #43769a)',
  'var(--chart-5, #8e5676)',
  '#9b7838',
];

const HEX_FALLBACK = ['#6342c4', '#2f856b', '#b86c4e', '#43769a', '#8e5676', '#9b7838'];
const GRID_COLOR = 'var(--border-strong, #e5dbeb)';
const INK_COLOR = 'var(--muted-foreground, #62536d)';
const SURFACE_STROKE = 'var(--card, #ffffff)';
const compactNum = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const exactLabelNum = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const pctNum = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const PROJECTED_RE = /\b(?:fcst|forecast|projected|estimate|est)\b|\d{4}E\b|\(E\)/i;

function resolveUnit(unit: string | undefined, measure: string): string | undefined {
  const trimmed = (unit ?? '').trim();
  if (!trimmed) return undefined;
  if (/^([KMB])$/i.test(trimmed) && new RegExp(`\\$\\s*${trimmed}\\b`, 'i').test(measure)) {
    return '$' + trimmed.toUpperCase();
  }
  return trimmed;
}

function formatDataLabel(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const formatted = abs >= 1000 ? compactNum.format(value) : exactLabelNum.format(value);
  if (!unit) return formatted;
  const scaled = /^([$€£₹])([KMB])$/i.exec(unit);
  if (scaled) return (value < 0 ? '-' : '') + scaled[1] + (abs >= 1000 ? compactNum.format(abs) : exactLabelNum.format(abs)) + scaled[2].toUpperCase();
  if (unit === '%') return `${formatted}%`;
  return formatted;
}

function formatAxisTick(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '';
  const abs = Math.abs(value);
  const num = abs >= 1000 ? compactNum.format(abs) : exactLabelNum.format(abs);
  const sign = value < 0 ? '-' : '';
  if (!unit) return sign + num;
  const scaled = /^([$€£₹])([KMB])$/i.exec(unit);
  if (scaled) return sign + scaled[1] + (value === 0 ? '0' : num + scaled[2].toUpperCase());
  if (/^([$€£₹¥])$/.test(unit)) return sign + unit + num;
  if (unit === '%') return sign + num + '%';
  if (/^[KMB]$/i.test(unit)) return sign + (value === 0 ? '0' : num + unit.toUpperCase());
  return sign + num;
}

const shorten = (label: string, max: number) => {
  if (label.length <= max) return label;
  const marker = label.endsWith('*') ? '*' : '';
  const body = marker ? label.slice(0, -1) : label;
  const keep = Math.max(1, max - (marker ? 2 : 1));
  return body.slice(0, keep) + '…' + marker;
};

const hasForecast = (label: string) => PROJECTED_RE.test(label);

function useContainerWidth(compact: boolean): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(compact ? 276 : 440);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = el.clientWidth;
      if (next > 0) setWidth(Math.max(160, Math.round(next)));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function resolveEffectiveChart(chart: VaultChart): {
  type: VaultChartType;
  series: VaultChart['series'];
  groups: NonNullable<VaultChart['seriesGroups']> | null;
} {
  const cleanSeries = chart.series.filter((p) => Number.isFinite(p.value));
  const groups =
    chart.seriesGroups && chart.seriesGroups.length > 1
      ? chart.seriesGroups.map((g) => ({
          ...g,
          points: g.points.filter((p) => Number.isFinite(p.value)),
        }))
      : null;

  const allNonNegative = cleanSeries.every((p) => p.value >= 0);
  const total = cleanSeries.reduce((sum, p) => sum + p.value, 0);
  let type: VaultChartType = chart.type;

  if (type === 'pie' || type === 'donut') {
    if (!allNonNegative || total <= 0 || cleanSeries.length > 10) type = 'horizontal';
  } else if (type === 'radial') {
    if (!allNonNegative || total <= 0 || cleanSeries.length < 2 || cleanSeries.length > 8) type = 'horizontal';
  } else if (type === 'radar') {
    if (!allNonNegative || total <= 0 || cleanSeries.length < 3 || cleanSeries.length > 10) type = 'horizontal';
  } else if (type === 'composed') {
    if (!groups || groups.length < 2) type = chart.chronological ? 'line' : 'bar';
  } else if (type === 'area' && cleanSeries.length < 2) {
    type = 'bar';
  }

  return { type, series: cleanSeries, groups };
}

/** Returns a raw <defs> element directly so Recharts includes gradients, patterns & glow filters. */
function evilSvgDefs(id: string) {
  return (
    <defs key={`${id}-defs`}>
      {PALETTE.map((color, i) => (
        <linearGradient key={`gv-${i}`} id={`${id}-gv-${i}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.96} />
          <stop offset="100%" stopColor={color} stopOpacity={0.58} />
        </linearGradient>
      ))}
      {PALETTE.map((color, i) => (
        <linearGradient key={`gh-${i}`} id={`${id}-gh-${i}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={color} stopOpacity={0.62} />
          <stop offset="100%" stopColor={color} stopOpacity={0.98} />
        </linearGradient>
      ))}
      {PALETTE.map((color, i) => (
        <linearGradient key={`ar-${i}`} id={`${id}-ar-${i}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.42} />
          <stop offset="65%" stopColor={color} stopOpacity={0.14} />
          <stop offset="100%" stopColor={color} stopOpacity={0.02} />
        </linearGradient>
      ))}
      {PALETTE.map((color, i) => (
        <pattern
          key={`ht-${i}`}
          id={`${id}-ht-${i}`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="6" height="6" fill={color} fillOpacity={0.16} />
          <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="1.8" strokeOpacity={0.62} />
        </pattern>
      ))}
      <pattern id={`${id}-dots`} width="7" height="7" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" fill={PALETTE[0]} fillOpacity={0.28} />
      </pattern>
      {HEX_FALLBACK.map((hex, i) => (
        <filter key={`gl-${i}`} id={`${id}-gl-${i}`} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.6" floodColor={hex} floodOpacity={0.48} />
        </filter>
      ))}
    </defs>
  );
}

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

function EvilTooltip({
  active,
  payload,
  label,
  unit,
  unitByKey,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  unit?: string;
  unitByKey?: Record<string, string | undefined>;
}) {
  if (!active || !payload?.length) return null;
  const heading = label || String(payload[0]?.payload?.label ?? payload[0]?.name ?? '');
  return (
    <div className="evil-chart-tooltip">
      {heading && <div className="evil-chart-tooltip-title">{heading}</div>}
      {payload.map((item, idx) => {
        const val = typeof item.value === 'number' ? item.value : Number(item.value);
        const itemUnit = (item.dataKey && unitByKey?.[item.dataKey]) || unit;
        return (
          <div className="evil-chart-tooltip-row" key={`${item.dataKey ?? idx}`}>
            <span>
              <i
                className="evil-chart-swatch"
                data-shape="dot"
                style={{ background: item.color || PALETTE[idx % PALETTE.length] }}
              />
              {item.name && item.name !== 'value' ? item.name : heading}
            </span>
            <strong>{Number.isFinite(val) ? formatChartValue(val, itemUnit) : '—'}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function EvilVaultChart({
  chart,
  title,
  compact = false,
  showValues = true,
  hideCaption = false,
}: {
  chart: VaultChart;
  title?: string;
  compact?: boolean;
  showValues?: boolean;
  hideCaption?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const [frameRef, width] = useContainerWidth(compact);
  const [page, setPage] = useState(0);

  const { type, series, groups } = useMemo(() => resolveEffectiveChart(chart), [chart]);
  const displayUnit = useMemo(() => resolveUnit(chart.unit, chart.measure), [chart.unit, chart.measure]);

  const tickStyle = {
    fill: INK_COLOR,
    fontSize: compact ? 9.5 : 10.5,
    fontFamily: 'var(--font-mono, var(--signal-font))',
  };

  if (series.length === 0) {
    return (
      <figure className="evil-chart-card" data-compact={compact} data-chart-type={type}>
        {title && <h3>{title}</h3>}
        <figcaption className="evil-chart-caption">{chart.measure}</figcaption>
        <div className="evil-chart-empty">No valid numeric data points to display.</div>
      </figure>
    );
  }

  if (series.length === 1) {
    const only = series[0];
    return (
      <figure className="evil-chart-card" data-compact={compact} data-chart-type="metric">
        {title && <h3>{title}</h3>}
        <figcaption className="evil-chart-caption">{chart.measure}</figcaption>
        <ol className="evil-chart-series">
          <li>
            <span className="evil-chart-series-label">{only.label}</span>
            <strong>{formatChartValue(only.value, chart.unit)}</strong>
          </li>
        </ol>
      </figure>
    );
  }

  const pageSize = 15;
  const start = Math.min(page, Math.floor(Math.max(0, series.length - 1) / pageSize)) * pageSize;
  const visible = compact && type === 'horizontal' ? series.slice(start, start + pageSize) : series;
  const total = series.reduce((sum, p) => sum + p.value, 0);
  const maxAbs = Math.max(0, ...series.map((p) => Math.abs(p.value)));
  const minVal = Math.min(0, ...series.map((p) => p.value));
  const maxVal = Math.max(0, ...series.map((p) => p.value));
  const hasNeg = minVal < 0;
  const distinctCompact =
    new Set(series.map((p) => compactChartLabel(p.label))).size === series.length;
  const axisLabel = (raw: string) =>
    chart.chronological && distinctCompact ? compactChartLabel(raw) : raw;

  const peakIndex = series.reduce(
    (best, p, i) => (p.value > series[best].value ? i : best),
    0,
  );

  // Build row-aligned data for multi-series charts without inventing missing points.
  const chartData = series.map((pt, i) => {
    const row: Record<string, string | number> = {
      label: pt.label,
      shortLabel: shorten(axisLabel(pt.label) + (hasForecast(pt.label) ? '*' : ''), compact ? 10 : 13),
      value: pt.value,
    };
    if (groups) {
      groups.forEach((g, gi) => {
        const match = g.points.find((gp) => gp.label === pt.label) ?? g.points[i];
        row[`g${gi}`] = match?.value ?? 0;
      });
    }
    return row;
  });

  const unitByKey: Record<string, string | undefined> = {};
  if (groups) groups.forEach((g, gi) => (unitByKey[`g${gi}`] = g.unit || chart.unit));
  const dualUnit =
    groups &&
    groups.length >= 2 &&
    !!groups[0].unit &&
    !!groups[1].unit &&
    groups[0].unit !== groups[1].unit;

  const sampleTickMax = Math.max(
    formatAxisTick(0, displayUnit).length,
    ...series.map((p) => formatAxisTick(p.value, displayUnit).length),
    ...(groups ? groups.flatMap((g) => g.points.map((p) => formatAxisTick(p.value, resolveUnit(g.unit || chart.unit, chart.measure)).length)) : []),
  );
  const yWidth = Math.min(compact ? 50 : 62, Math.max(30, sampleTickMax * 6.5 + 8));

  const xLabelCount = series.length;
  const maxXChars =
    xLabelCount <= 4
      ? Math.max(7, Math.min(compact ? 11 : 16, Math.floor((width - yWidth - 8) / Math.max(1, xLabelCount) / 5.4)))
      : xLabelCount <= 6
        ? Math.max(6, Math.min(compact ? 10 : 14, Math.floor((width - yWidth - 8) / Math.max(1, xLabelCount) / 5.6)))
        : Math.max(5, Math.min(compact ? 10 : 14, Math.floor((width - yWidth - 12) / Math.max(1, xLabelCount) / 6.0)));
  const xInterval =
    xLabelCount <= 6 ? 0 : xLabelCount <= (compact ? 7 : 10) ? 0 : Math.ceil(xLabelCount / (compact ? 5 : 8)) - 1;

  const barHeight = compact ? 132 : 216;
  const lineHeight = compact ? 132 : 212;
  const polarSize = compact ? Math.min(width, 224) : Math.min(width, 240);
  const radialSize = compact ? Math.min(width, 198) : Math.min(width, 214);
  const horizontalHeight = Math.max(180, Math.min(460, series.length * 32 + 34));

  const renderPager =
    compact && type === 'horizontal' && series.length > pageSize ? (
      <div
        className="evil-chart-pager"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Previous categories"
          disabled={!start}
          onClick={() => setPage(start / pageSize - 1)}
        >
          ←
        </button>
        <span aria-live="polite">
          {start + 1}–{start + visible.length} of {series.length}
        </span>
        <button
          type="button"
          aria-label="Next categories"
          disabled={start + pageSize >= series.length}
          onClick={() => setPage(start / pageSize + 1)}
        >
          →
        </button>
      </div>
    ) : null;

  const renderLegend =
    groups && type !== 'table' ? (
      <div className="evil-chart-legend">
        {groups.map((g, gi) => (
          <span className="evil-chart-legend-item" key={g.name}>
            <i
              className="evil-chart-swatch"
              data-shape={type === 'line' || (type === 'composed' && gi > 0) ? 'line' : 'square'}
              style={{ background: PALETTE[gi % PALETTE.length] }}
            />
            {g.name}
          </span>
        ))}
      </div>
    ) : null;

  const renderBreakdown = (radialStyle: boolean) => (
    <ol className="evil-chart-series" aria-label={radialStyle ? 'Breakdown' : 'Chart values'}>
      {series.map((point, index) => (
        <li key={point.label} data-swatch={radialStyle || undefined}>
          {radialStyle && (
            <span
              aria-hidden="true"
              className="evil-chart-swatch"
              data-shape="dot"
              style={{ background: PALETTE[index % PALETTE.length] }}
            />
          )}
          <span className="evil-chart-series-label">{point.label}</span>
          <strong>{formatChartValue(point.value, chart.unit)}</strong>
          {radialStyle && (
            <span className="evil-chart-share">
              {total > 0 ? `${pctNum.format((point.value / total) * 100)}%` : '—'}
            </span>
          )}
        </li>
      ))}
    </ol>
  );

  // Disjoint multi-series horizontal balance-sheet rows (suppresses fake $0 duplicates).
  const isSparseDisjoint =
    !!groups &&
    series.every(
      (pt) =>
        groups.filter((g) => g.points.some((p) => p.label === pt.label && p.value !== 0)).length === 1,
    );

  const renderHorizontalCompact = () => {
    const allVals = groups
      ? groups.flatMap((g) => g.points.map((p) => p.value))
      : series.map((p) => p.value);
    const low = Math.min(0, ...allVals);
    const high = Math.max(0, ...allVals);
    const span = high - low || 1;
    const zeroPct = (-low / span) * 100;

    return (
      <div className="evil-horiz-list" data-dense={visible.length >= 7}>
        {visible.map((pt, idx) => {
          const disjointGroup = isSparseDisjoint
            ? groups!.find((g) => g.points.some((p) => p.label === pt.label && p.value !== 0))
            : undefined;
          const displayVal = disjointGroup
            ? disjointGroup.points.find((p) => p.label === pt.label)!.value
            : pt.value;
          const displayUnit = disjointGroup?.unit || chart.unit;
          const colorIdx = displayVal < 0 ? 2 : disjointGroup ? groups!.indexOf(disjointGroup) : 0;
          const bg =
            displayVal < 0
              ? `linear-gradient(90deg, ${PALETTE[2]}, color-mix(in srgb, ${PALETTE[2]} 72%, transparent))`
              : `linear-gradient(90deg, color-mix(in srgb, ${PALETTE[colorIdx % PALETTE.length]} 66%, transparent), ${PALETTE[colorIdx % PALETTE.length]})`;
          return (
            <div
              className="figure-row"
              style={{ animationDelay: `${Math.min(idx, 10) * 20}ms` }}
              key={pt.label}
            >
              <span title={pt.label}>{hasForecast(pt.label) ? pt.label : axisLabel(pt.label)}</span>
              <b>{formatChartValue(displayVal, displayUnit)}</b>
              <div aria-hidden="true">
                {low < 0 && <i style={{ left: `${zeroPct}%` }} />}
                <em
                  style={{
                    left: `${(Math.min(0, displayVal) - low) / span * 100}%`,
                    width: `${Math.max(1.5, (Math.abs(displayVal) / span) * 100)}%`,
                    background: bg,
                  }}
                />
              </div>
            </div>
          );
        })}
        {renderPager}
      </div>
    );
  };

  const renderTable = () => (
    <div className="evil-chart-table-wrap">
      <table className="evil-chart-table">
        <thead>
          <tr>
            <th>{chart.chronological ? 'Period' : 'Item'}</th>
            {groups ? (
              groups.map((g) => (
                <th key={g.name} className="num">
                  {g.name}
                </th>
              ))
            ) : (
              <th className="num">{chart.measure}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {series.map((pt, i) => (
            <tr key={pt.label}>
              <td>{pt.label}</td>
              {groups ? (
                groups.map((g) => {
                  const val = g.points.find((p) => p.label === pt.label)?.value ?? g.points[i]?.value;
                  return (
                    <td key={g.name} className="num">
                      {val !== undefined ? formatChartValue(val, g.unit || chart.unit) : '—'}
                    </td>
                  );
                })
              ) : (
                <td className="num">{formatChartValue(pt.value, chart.unit)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderRecharts = () => {
    const xAxisNode = (
      <XAxis
        dataKey="label"
        interval={xInterval}
        minTickGap={compact ? 4 : 10}
        padding={{ left: 6, right: 6 }}
        tickFormatter={(v) => shorten(axisLabel(String(v)) + (hasForecast(String(v)) ? '*' : ''), maxXChars)}
        tick={tickStyle}
        tickLine={false}
        axisLine={{ stroke: GRID_COLOR }}
      />
    );
    const yAxisNode = (
      <YAxis
        tickFormatter={(v) => formatAxisTick(Number(v), displayUnit)}
        tick={tickStyle}
        tickLine={false}
        axisLine={false}
        width={yWidth}
        tickCount={4}
        domain={hasNeg ? ['auto', 'auto'] : [0, 'auto']}
      />
    );

    if (type === 'pie' || type === 'donut') {
      const isDonut = type === 'donut';
      const outerR = Math.max(42, Math.min(compact ? 70 : 78, polarSize / 2 - 14));
      const innerR = isDonut ? Math.round(outerR * 0.64) : 0;
      return (
        <div className={compact ? '' : 'evil-chart-radial-layout'}>
          <div className="evil-chart-center" style={{ height: polarSize }}>
            <PieChart width={polarSize} height={polarSize} accessibilityLayer={false}>
              {evilSvgDefs(uid)}
              <Pie
                data={series}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                outerRadius={outerR}
                innerRadius={innerR}
                paddingAngle={series.length > 1 ? 2.5 : 0}
                cornerRadius={isDonut ? 5 : 3}
                stroke={SURFACE_STROKE}
                strokeWidth={1.5}
                isAnimationActive={false}
              >
                {series.map((pt, i) => (
                  <Cell
                    key={pt.label}
                    fill={`url(#${uid}-gv-${i % PALETTE.length})`}
                    filter={i === peakIndex ? `url(#${uid}-gl-${i % HEX_FALLBACK.length})` : undefined}
                  />
                ))}
              </Pie>
              {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} />} />}
            </PieChart>
            {isDonut && (
              <span className="evil-chart-center-readout" aria-label={`Total ${formatChartValue(total, chart.unit)}`}>
                <small>Total</small>
                <strong>
                  {compactNum.format(total)}
                  {chart.unit === '%' ? '%' : ''}
                </strong>
              </span>
            )}
          </div>
          {renderBreakdown(true)}
        </div>
      );
    }

    if (type === 'radial') {
      const maxRadial = maxAbs || 1;
      const radialData = series.map((pt, i) => ({
        name: pt.label,
        label: pt.label,
        value: pt.value,
        fill: `url(#${uid}-gh-${i % PALETTE.length})`,
        pct: Math.round((pt.value / maxRadial) * 100),
      }));
      const topItem = series[peakIndex];
      return (
        <div className={compact ? '' : 'evil-chart-radial-layout'}>
          <div className="evil-chart-center" style={{ height: radialSize }}>
            <RadialBarChart
              width={radialSize}
              height={radialSize}
              cx="50%"
              cy="50%"
              innerRadius="28%"
              outerRadius="92%"
              barSize={Math.max(7, Math.min(13, Math.floor(68 / series.length)))}
              data={radialData}
              startAngle={90}
              endAngle={-270}
              accessibilityLayer={false}
            >
              {evilSvgDefs(uid)}
              <RadialBar
                dataKey="value"
                cornerRadius={6}
                background={{ fill: 'var(--secondary, #edeef2)' }}
                isAnimationActive={false}
              />
              {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} />} />}
            </RadialBarChart>
            <span className="evil-chart-center-readout">
              <small>{shorten(topItem.label, 10)}</small>
              <strong>{formatChartValue(topItem.value, chart.unit)}</strong>
            </span>
          </div>
          {renderBreakdown(true)}
        </div>
      );
    }

    if (type === 'radar') {
      const radarSize = Math.max(176, Math.min(width, compact ? 228 : 268));
      return (
        <>
          <div className="evil-chart-center" style={{ height: radarSize }}>
            <RadarChart
              width={radarSize}
              height={radarSize}
              cx="50%"
              cy="50%"
              outerRadius={compact ? '64%' : '70%'}
              data={chartData}
              accessibilityLayer={false}
            >
              {evilSvgDefs(uid)}
              <PolarGrid stroke={GRID_COLOR} strokeDasharray="3 3" />
              <PolarAngleAxis
                dataKey="label"
                tickFormatter={(v) => shorten(String(v), compact ? 9 : 13)}
                tick={tickStyle}
              />
              <PolarRadiusAxis
                angle={30}
                tickCount={4}
                tick={false}
                axisLine={false}
                domain={[0, 'auto']}
              />
              {groups ? (
                groups.map((g, gi) => (
                  <Radar
                    key={g.name}
                    name={g.name}
                    dataKey={`g${gi}`}
                    stroke={PALETTE[gi % PALETTE.length]}
                    strokeWidth={2}
                    fill={gi === 0 ? `url(#${uid}-ht-${gi % PALETTE.length})` : `url(#${uid}-ar-${gi % PALETTE.length})`}
                    fillOpacity={gi === 0 ? 0.85 : 0.65}
                    filter={gi === 0 ? `url(#${uid}-gl-0)` : undefined}
                    dot={{ r: compact ? 2.5 : 3, fill: SURFACE_STROKE, stroke: PALETTE[gi % PALETTE.length], strokeWidth: 1.75 }}
                    isAnimationActive={false}
                  />
                ))
              ) : (
                <Radar
                  name={chart.measure}
                  dataKey="value"
                  stroke={PALETTE[0]}
                  strokeWidth={2.2}
                  fill={`url(#${uid}-ht-0)`}
                  fillOpacity={0.95}
                  filter={`url(#${uid}-gl-0)`}
                  dot={{ r: compact ? 2.8 : 3.5, fill: SURFACE_STROKE, stroke: PALETTE[0], strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )}
              {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
            </RadarChart>
          </div>
          {!compact && renderBreakdown(false)}
        </>
      );
    }

    if (type === 'composed' && groups && groups.length >= 2) {
      return (
        <>
          <ComposedChart
            width={width}
            height={lineHeight}
            data={chartData}
            margin={{ top: 12, right: dualUnit ? 4 : 10, bottom: 2, left: 0 }}
            accessibilityLayer={false}
          >
            {evilSvgDefs(uid)}
            <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 5" vertical={false} />
            {xAxisNode}
            <YAxis
              yAxisId="left"
              tickFormatter={(v) => compactNum.format(Number(v))}
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              width={yWidth}
              tickCount={4}
            />
            {dualUnit && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v) => compactNum.format(Number(v)) + (groups[1].unit === '%' ? '%' : '')}
                tick={tickStyle}
                tickLine={false}
                axisLine={false}
                width={38}
                tickCount={4}
              />
            )}
            <Bar
              yAxisId="left"
              dataKey="g0"
              name={groups[0].name}
              maxBarSize={compact ? 22 : 34}
              radius={[5, 5, 1, 1]}
              fill={`url(#${uid}-gv-0)`}
              isAnimationActive={false}
            />
            {groups.slice(1).map((g, offset) => {
              const gi = offset + 1;
              return (
                <Line
                  key={g.name}
                  yAxisId={dualUnit && gi === 1 ? 'right' : 'left'}
                  type="monotone"
                  dataKey={`g${gi}`}
                  name={g.name}
                  stroke={PALETTE[gi % PALETTE.length]}
                  strokeWidth={2.4}
                  filter={`url(#${uid}-gl-${gi % HEX_FALLBACK.length})`}
                  dot={{ r: compact ? 2.5 : 3.5, fill: SURFACE_STROKE, stroke: PALETTE[gi % PALETTE.length], strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              );
            })}
            {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
          </ComposedChart>
          {!compact && renderBreakdown(false)}
        </>
      );
    }

    if (type === 'area') {
      return (
        <>
          <AreaChart
            width={width}
            height={lineHeight}
            data={chartData}
            margin={{ top: 10, right: 10, bottom: 2, left: 0 }}
            accessibilityLayer={false}
          >
            {evilSvgDefs(uid)}
            <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 5" vertical={false} />
            {xAxisNode}
            {yAxisNode}
            {!groups && (
              <Area
                dataKey="value"
                type="monotone"
                baseValue={0}
                stroke="none"
                fill={`url(#${uid}-dots)`}
                isAnimationActive={false}
              />
            )}
            {groups ? (
              groups.map((g, gi) => (
                <Area
                  key={g.name}
                  dataKey={`g${gi}`}
                  name={g.name}
                  type="monotone"
                  stroke={PALETTE[gi % PALETTE.length]}
                  strokeWidth={2.2}
                  fill={`url(#${uid}-ar-${gi % PALETTE.length})`}
                  filter={gi === 0 ? `url(#${uid}-gl-0)` : undefined}
                  dot={{ r: compact ? 2.4 : 3.2, fill: SURFACE_STROKE, stroke: PALETTE[gi % PALETTE.length], strokeWidth: 1.8 }}
                  isAnimationActive={false}
                />
              ))
            ) : (
              <Area
                dataKey="value"
                type="monotone"
                baseValue={0}
                stroke={PALETTE[0]}
                strokeWidth={2.4}
                fill={`url(#${uid}-ar-0)`}
                filter={`url(#${uid}-gl-0)`}
                dot={{ r: compact ? 2.6 : 3.5, fill: SURFACE_STROKE, stroke: PALETTE[0], strokeWidth: 2 }}
                isAnimationActive={false}
              />
            )}
            {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
          </AreaChart>
          {!compact && renderBreakdown(false)}
        </>
      );
    }

    if (type === 'line') {
      return (
        <>
          <LineChart
            width={width}
            height={lineHeight}
            data={chartData}
            margin={{ top: 10, right: 10, bottom: 2, left: 0 }}
            accessibilityLayer={false}
          >
            {evilSvgDefs(uid)}
            <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 5" vertical={false} />
            {xAxisNode}
            {yAxisNode}
            {hasNeg && <ReferenceLine y={0} stroke={INK_COLOR} strokeOpacity={0.45} />}
            {groups ? (
              groups.map((g, gi) => (
                <Line
                  key={g.name}
                  dataKey={`g${gi}`}
                  name={g.name}
                  type="monotone"
                  stroke={PALETTE[gi % PALETTE.length]}
                  strokeWidth={2.4}
                  filter={gi === 0 ? `url(#${uid}-gl-0)` : undefined}
                  dot={{ r: compact ? 2.6 : 3.5, fill: SURFACE_STROKE, stroke: PALETTE[gi % PALETTE.length], strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              ))
            ) : (
              <Line
                dataKey="value"
                type="monotone"
                stroke={PALETTE[0]}
                strokeWidth={2.6}
                filter={`url(#${uid}-gl-0)`}
                dot={{ r: compact ? 2.8 : 3.8, fill: SURFACE_STROKE, stroke: PALETTE[0], strokeWidth: 2 }}
                activeDot={{ r: 5.5 }}
                isAnimationActive={false}
              />
            )}
            {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
          </LineChart>
          {!compact && renderBreakdown(false)}
        </>
      );
    }

    if (type === 'horizontal') {
      const longLabels = series.some((p) => p.label.length > 14);
      const labelAxisWidth = Math.min(Math.round(width * 0.42), longLabels ? 132 : 88);
      const labelChars = Math.max(8, Math.floor((labelAxisWidth - 8) / 6.2));
      return (
        <>
          <BarChart
            width={width}
            height={horizontalHeight}
            data={chartData}
            layout="vertical"
            margin={{ top: 6, right: 48, bottom: 2, left: 0 }}
            accessibilityLayer={false}
          >
            {evilSvgDefs(uid)}
            <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 5" horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(v) => compactNum.format(Number(v))}
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              tickCount={4}
            />
            <YAxis
              type="category"
              dataKey="label"
              tickFormatter={(v) => shorten(String(v), labelChars)}
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              width={labelAxisWidth}
              interval={0}
            />
            {hasNeg && <ReferenceLine x={0} stroke={INK_COLOR} strokeOpacity={0.5} />}
            {groups ? (
              groups.map((g, gi) => (
                <Bar
                  key={g.name}
                  dataKey={`g${gi}`}
                  name={g.name}
                  maxBarSize={20}
                  radius={[0, 5, 5, 0]}
                  fill={gi === 1 ? `url(#${uid}-ht-1)` : `url(#${uid}-gh-${gi % PALETTE.length})`}
                  isAnimationActive={false}
                />
              ))
            ) : (
              <Bar dataKey="value" maxBarSize={24} radius={[0, 6, 6, 0]} isAnimationActive={false}>
                {series.length <= 10 && (
                  <LabelList
                    dataKey="value"
                    position="right"
                    formatter={(v: number) => formatDataLabel(v, undefined)}
                    style={{ fill: INK_COLOR, fontSize: 10, fontFamily: 'var(--font-mono, var(--signal-font))', fontWeight: 600 }}
                  />
                )}
                {series.map((pt, i) => (
                  <Cell
                    key={pt.label}
                    fill={pt.value < 0 ? `url(#${uid}-ht-2)` : `url(#${uid}-gh-0)`}
                    fillOpacity={i === peakIndex && maxVal > 0 ? 1 : 0.86}
                  />
                ))}
              </Bar>
            )}
            {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
          </BarChart>
          {renderBreakdown(false)}
        </>
      );
    }

    // Default: EvilCharts vertical rounded gradient + peak glow bar chart
    return (
      <>
        <BarChart
          width={width}
          height={barHeight}
          data={chartData}
          margin={{ top: 14, right: 8, bottom: 2, left: 0 }}
          accessibilityLayer={false}
        >
          {evilSvgDefs(uid)}
          <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 5" vertical={false} />
          {xAxisNode}
          {yAxisNode}
          {hasNeg && <ReferenceLine y={0} stroke={INK_COLOR} strokeOpacity={0.5} />}
          {groups ? (
            groups.map((g, gi) => (
              <Bar
                key={g.name}
                dataKey={`g${gi}`}
                name={g.name}
                maxBarSize={compact ? 18 : 26}
                radius={[5, 5, 1, 1]}
                fill={gi === 1 ? `url(#${uid}-ht-1)` : `url(#${uid}-gv-${gi % PALETTE.length})`}
                isAnimationActive={false}
              />
            ))
          ) : (
            <Bar dataKey="value" maxBarSize={compact ? 28 : 38} radius={[6, 6, 1, 1]} isAnimationActive={false}>
              {series.length <= 6 && (
                <LabelList
                  dataKey="value"
                  position="top"
                  formatter={(v: number) => formatDataLabel(v, undefined)}
                  style={{ fill: INK_COLOR, fontSize: compact ? 9.5 : 10, fontFamily: 'var(--font-mono, var(--signal-font))', fontWeight: 600 }}
                />
              )}
              {series.map((pt, i) => (
                <Cell
                  key={pt.label}
                  fill={pt.value < 0 ? `url(#${uid}-ht-2)` : `url(#${uid}-gv-0)`}
                  fillOpacity={i === peakIndex && maxVal > 0 ? 1 : 0.86}
                />
              ))}
            </Bar>
          )}
          {!compact && <Tooltip content={<EvilTooltip unit={chart.unit} unitByKey={unitByKey} />} />}
        </BarChart>
        {!compact && renderBreakdown(false)}
      </>
    );
  };

  return (
    <figure className="evil-chart-card vault-chart-card" data-compact={compact} data-chart-type={type}>
      {title && <h3>{title}</h3>}
      {!hideCaption && (
        <div className="evil-chart-head">
          <figcaption className="evil-chart-caption">
            {chart.measure}
            {displayUnit && !chart.measure.toUpperCase().includes(displayUnit.toUpperCase()) ? ` · ${displayUnit}` : ''}
          </figcaption>
          {!compact && <span className="evil-chart-badge">{chartFormatNames[type]}</span>}
        </div>
      )}
      {renderLegend}
      <div
        ref={frameRef}
        className="evil-chart-frame vault-chart-plot"
        aria-label={`${chartFormatNames[type]} chart`}
      >
        {type === 'table'
          ? renderTable()
          : compact && type === 'horizontal'
            ? renderHorizontalCompact()
            : renderRecharts()}
      </div>
      {type !== 'table' && series.some((p) => hasForecast(p.label)) && (
        <div className="evil-chart-forecast">* Forecast or estimate</div>
      )}
      {compact &&
        showValues &&
        type !== 'table' &&
        type !== 'pie' &&
        type !== 'donut' &&
        type !== 'radial' && (
          <details
            className="evil-chart-values chart-values"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <summary>Exact values</summary>
            {(groups ?? [{ name: chart.measure, points: series, unit: displayUnit }]).map((group) => (
              <div key={group.name}>
                {groups && <strong>{group.name}</strong>}
                <dl>
                  {group.points.map((pt) => (
                    <div key={pt.label}>
                      <dt>{pt.label}</dt>
                      <dd>{formatChartValue(pt.value, resolveUnit(group.unit || displayUnit, chart.measure))}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </details>
        )}
    </figure>
  );
}
