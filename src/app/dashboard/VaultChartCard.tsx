import { useId, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { compatibleVaultCharts, type VaultChart } from '@stash/card-spec';

import { chartFormatNames } from './VaultChartSelect';

const colors = ['#73549d', '#5d8272', '#b36c4e', '#537e99', '#975574', '#9b7838'];
const grid = '#e5dbeb';
const ink = '#62536d';
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const plain = (value: number, unit?: string) => (
  unit && /^[$€£₹]$/.test(unit) ? unit + number.format(value) : number.format(value) + (unit === '%' ? '%' : unit ? ' ' + unit : '')
);
const shorten = (label: string, max: number) => label.length > max ? label.slice(0, max - 1) + '…' : label;
const tick = { fill: ink, fontSize: 10 };
type ChartPoint = VaultChart['series'][number];

function ChartTooltip({ active, payload, unit }: { active?: boolean; payload?: readonly { payload?: unknown }[]; unit?: string }) {
  const point = payload?.[0]?.payload as ChartPoint | undefined;
  if (!active || !point || typeof point.value !== 'number') return null;
  return <div className="vault-chart-tooltip"><span>{point.label}</span><strong>{plain(point.value, unit)}</strong></div>;
}

export function VaultChartCard({ chart, title }: { chart: VaultChart; title: string }) {
  const formats = compatibleVaultCharts(chart);
  const [chosen, setChosen] = useState(chart.type);
  const format = formats.includes(chosen) ? chosen : formats[0];
  const id = useId().replace(/:/g, '');
  const radial = format === 'donut' || format === 'pie';
  const horizontal = format === 'horizontal';
  const trend = format === 'line' || format === 'area';
  const total = chart.series.reduce((sum, point) => sum + point.value, 0);
  const height = horizontal ? Math.max(136, chart.series.length * 25 + 28) : 174;
  const values = <ol className="vault-chart-series" aria-label={radial ? 'Breakdown' : 'Chart values'}>
    {chart.series.map((point, index) => <li key={point.label}>
      {radial && <span aria-hidden="true" className="vault-chart-swatch" style={{ background: colors[index] }} />}
      <span>{point.label}</span><strong>{plain(point.value, chart.unit)}</strong>
      {radial && <span className="vault-chart-share">{number.format(point.value / total * 100)}%</span>}
    </li>)}
  </ol>;
  const xAxis = <XAxis dataKey="label" minTickGap={12} tickFormatter={label => shorten(String(label), 12)} tick={tick} tickLine={false} axisLine={{ stroke: grid }} />;
  const yAxis = <YAxis tickFormatter={value => compact.format(value)} tick={tick} tickLine={false} axisLine={false} width={36} tickCount={4} />;
  const tooltip = <Tooltip content={<ChartTooltip unit={chart.unit} />} cursor={{ fill: '#ebe2f2' }} />;

  return <article className="vault-chart-card">
    <header><div><span>{chart.measure}{chart.unit && ' · ' + chart.unit}</span><h3>{title}</h3></div>
      <select aria-label="Change chart format" value={format} onChange={event => setChosen(event.target.value as VaultChart['type'])}>
        {formats.map(type => <option key={type} value={type}>{chartFormatNames[type]}</option>)}
      </select>
    </header>
    {format === 'table' ? values : radial ? <div className="vault-chart-radial">
      <div className="vault-chart-plot vault-chart-wheel" aria-label={chartFormatNames[format] + ' chart'}>
        <ResponsiveContainer width="100%" height={156}>
          <PieChart><Pie data={chart.series} dataKey="value" nameKey="label" outerRadius={69} innerRadius={format === 'donut' ? 46 : 0}
            paddingAngle={chart.series.length > 1 ? 1.5 : 0} stroke="#fffdf8" strokeWidth={1.5} isAnimationActive={false}>
            {chart.series.map((point, index) => <Cell key={point.label} fill={colors[index]} />)}
          </Pie>{tooltip}</PieChart>
        </ResponsiveContainer>
        {format === 'donut' && <span className="vault-donut-total" aria-label={'Total ' + plain(total, chart.unit)}><small>Total</small>{compact.format(total)}{chart.unit === '%' ? '%' : ''}</span>}
      </div>{values}
    </div> : <>
      <div className="vault-chart-plot" aria-label={chartFormatNames[format] + ' chart'}>
        <ResponsiveContainer width="100%" height={height}>
          {format === 'area' ? <AreaChart data={chart.series} margin={{ top: 10, right: 14, bottom: 4, left: 0 }}>
            <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={colors[0]} stopOpacity={0.38} /><stop offset="100%" stopColor={colors[0]} stopOpacity={0.05} /></linearGradient></defs>
            <CartesianGrid stroke={grid} vertical={false} />{xAxis}{yAxis}{tooltip}
            <Area dataKey="value" type="linear" baseValue={0} stroke={colors[0]} strokeWidth={2} fill={'url(#' + id + ')'} isAnimationActive={false} />
          </AreaChart> : trend ? <LineChart data={chart.series} margin={{ top: 10, right: 14, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={grid} vertical={false} />{xAxis}{yAxis}{tooltip}
            <Line dataKey="value" type="linear" stroke={colors[0]} strokeWidth={2.5} dot={{ r: 3, fill: '#fffdf8' }} isAnimationActive={false} />
          </LineChart> : <BarChart data={chart.series} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 10, right: 14, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={grid} vertical={horizontal} horizontal={!horizontal} />
            {horizontal ? <><XAxis type="number" tickFormatter={value => compact.format(value)} tick={tick} tickLine={false} axisLine={false} tickCount={4} />
              <YAxis type="category" dataKey="label" tickFormatter={label => shorten(String(label), 13)} tick={tick} tickLine={false} axisLine={false} width={78} interval={0} /></> : <>{xAxis}{yAxis}</>}
            {tooltip}
            <Bar dataKey="value" maxBarSize={32} radius={horizontal ? [0,4,4,0] : [4,4,0,0]} isAnimationActive={false}>
              {chart.series.map(point => <Cell key={point.label} fill={point.value < 0 ? colors[2] : colors[0]} />)}
            </Bar>
          </BarChart>}
        </ResponsiveContainer>
      </div>
      <details><summary>Chart values</summary>{values}</details>
    </>}
  </article>;
}
