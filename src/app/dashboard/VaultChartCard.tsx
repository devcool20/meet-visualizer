import { useId } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { type VaultChart } from '@stash/card-spec';

import { chartFormatNames } from './VaultChartSelect';

const colors = [
  'var(--chart-1, #6342c4)',
  'var(--chart-2, #2f856b)',
  'var(--chart-3, #b86c4e)',
  'var(--chart-4, #43769a)',
  'var(--chart-5, #8e5676)',
  '#9b7838',
];
const grid = 'var(--border-strong, #e5dbeb)';
const ink = 'var(--muted-foreground, #62536d)';
const surfaceStroke = 'var(--card, #ffffff)';
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const plain = (value: number, unit?: string) => (
  unit && /^(?:\$|us\$|usd|€|£|₹|¥)$/i.test(unit.trim())
    ? (value < 0 ? '-' : '') + (unit.trim().toUpperCase() === 'USD' ? '$' : unit.trim()) + number.format(Math.abs(value))
    : number.format(value) + (unit === '%' ? '%' : unit ? ' ' + unit : '')
);
const shorten = (label: string, max: number) => label.length > max ? label.slice(0, max - 1) + '…' : label;
const tick = { fill: ink, fontSize: 11, fontFamily: 'var(--font-mono, var(--signal-font))' };
export function VaultChartCard({ chart, title, compact: small = false }: { chart: VaultChart; title?: string; compact?: boolean }) {
  const format = chart.type;
  const id = useId().replace(/:/g, '');
  const radial = format === 'donut' || format === 'pie';
  const groups = chart.seriesGroups && chart.seriesGroups.length > 1 ? chart.seriesGroups : null;
  const groupedData = groups
    ? groups[0].points.map((pt, i) => {
        const row: Record<string, string | number> = { label: pt.label };
        groups.forEach((g, gi) => {
          row[`g${gi}`] = g.points[i]?.value ?? 0;
        });
        return row;
      })
    : null;
  const horizontal = format === 'horizontal';
  const longLabels = chart.series.some((p) => p.label.length > 14);
  const trend = format === 'line' || format === 'area';
  const total = chart.series.reduce((sum, point) => sum + point.value, 0);
  const height = small ? 112 : horizontal ? Math.max(180, chart.series.length * 30 + 36) : 210;
  const values = <ol className="vault-chart-series" aria-label={radial ? 'Breakdown' : 'Chart values'}>
    {chart.series.map((point, index) => <li key={point.label}>
      {radial && <span aria-hidden="true" className="vault-chart-swatch" style={{ background: colors[index % colors.length] }} />}
      <span>{point.label}</span><strong>{plain(point.value, chart.unit)}</strong>
      {radial && <span className="vault-chart-share">{number.format(point.value / total * 100)}%</span>}
    </li>)}
  </ol>;
  const xAxis = <XAxis dataKey="label" minTickGap={12} tickFormatter={label => shorten(String(label), 12)} tick={tick} tickLine={false} axisLine={{ stroke: grid }} />;
  const yAxis = <YAxis tickFormatter={value => compact.format(value)} tick={tick} tickLine={false} axisLine={false} width={36} tickCount={4} />;

  return <figure className="vault-chart-card">
    {title && <h3>{title}</h3>}
    <figcaption>{chart.measure}{chart.unit && ' · ' + chart.unit}</figcaption>
    {groups && !radial && format !== 'table' && (
      <div className="vault-chart-legend" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 11, color: ink, marginBottom: 4 }}>
        {groups.map((g, gi) => (
          <span key={g.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: colors[gi % colors.length] }} />
            {g.name}
          </span>
        ))}
      </div>
    )}
    {format === 'table' ? values : radial ? <div className="vault-chart-radial">
      <div className="vault-chart-plot vault-chart-wheel" aria-label={chartFormatNames[format] + ' chart'}>
        <ResponsiveContainer width="100%" height={small ? 112 : 156}>
          <PieChart accessibilityLayer={false}><Pie data={chart.series} dataKey="value" nameKey="label" outerRadius={small ? 48 : 69} innerRadius={format === 'donut' ? small ? 30 : 46 : 0}
            paddingAngle={chart.series.length > 1 ? 1.5 : 0} stroke={surfaceStroke} strokeWidth={1.5} isAnimationActive={false}>
            {chart.series.map((point, index) => <Cell key={point.label} fill={colors[index % colors.length]} />)}
          </Pie></PieChart>
        </ResponsiveContainer>
        {format === 'donut' && <span className="vault-donut-total" aria-label={'Total ' + plain(total, chart.unit)}><small>Total</small>{compact.format(total)}{chart.unit === '%' ? '%' : ''}</span>}
      </div>{values}
    </div> : <>
      <div className="vault-chart-plot" aria-label={chartFormatNames[format] + ' chart'}>
        <ResponsiveContainer width="100%" height={height}>
          {format === 'area' ? <AreaChart accessibilityLayer={false} data={chart.series} margin={{ top: 10, right: 14, bottom: 4, left: 0 }}>
            <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={colors[0]} stopOpacity={0.38} /><stop offset="100%" stopColor={colors[0]} stopOpacity={0.05} /></linearGradient></defs>
            <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />{xAxis}{yAxis}
            <Area dataKey="value" type="linear" baseValue={0} stroke={colors[0]} strokeWidth={2} fill={'url(#' + id + ')'} isAnimationActive={false} />
          </AreaChart> : trend ? <LineChart accessibilityLayer={false} data={groupedData ?? chart.series} margin={{ top: 10, right: 14, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={grid} strokeDasharray="3 5" vertical={false} />{xAxis}{yAxis}
            {groups ? groups.map((g, gi) => (
              <Line key={g.name} dataKey={`g${gi}`} name={g.name} type="linear" stroke={colors[gi % colors.length]} strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 2, fill: surfaceStroke }} isAnimationActive={false} />
            )) : <Line dataKey="value" type="linear" stroke={colors[0]} strokeWidth={3} dot={{ r: 4, strokeWidth: 2, fill: surfaceStroke }} isAnimationActive={false} />}
          </LineChart> : <BarChart accessibilityLayer={false} data={groupedData ?? chart.series} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 16, right: horizontal ? 48 : 18, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={grid} vertical={horizontal} horizontal={!horizontal} />
            {horizontal ? <><XAxis type="number" tickFormatter={value => compact.format(value)} tick={tick} tickLine={false} axisLine={false} tickCount={4} />
              <YAxis type="category" dataKey="label" tickFormatter={label => shorten(String(label), longLabels ? 22 : 13)} tick={tick} tickLine={false} axisLine={false} width={longLabels ? 118 : 78} interval={0} /></> : <>{xAxis}{yAxis}</>}

            {groups ? groups.map((g, gi) => (
              <Bar key={g.name} dataKey={`g${gi}`} name={g.name} maxBarSize={24} radius={horizontal ? [0,4,4,0] : [4,4,0,0]} fill={colors[gi % colors.length]} isAnimationActive={false} />
            )) : (
              <Bar dataKey="value" maxBarSize={36} radius={horizontal ? [0,4,4,0] : [4,4,0,0]} isAnimationActive={false}>
                {chart.series.length <= 6 && <LabelList dataKey="value" position={horizontal ? "right" : "top"} formatter={(value: number) => compact.format(value)} style={{ fill: ink, fontSize: 10 }} />}
                {chart.series.map(point => <Cell key={point.label} fill={point.value < 0 ? colors[2] : colors[0]} />)}
              </Bar>
            )}
          </BarChart>}
        </ResponsiveContainer>
      </div>
      {!small && values}
    </>}
  </figure>;
}
