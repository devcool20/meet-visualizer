import { useLayoutEffect, useRef, useState } from 'react';
import type { VaultChart } from '@stash/card-spec';

const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export function compactChartLabel(label: string) {
  const month = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(?:19|20)\d{2}/i.exec(label);
  if (month) return month[1];
  const quarter = /\bQ[1-4]\b/i.exec(label);
  if (quarter) { const year = /\b(?:19|20)\d{2}\b/.exec(label)?.[0]; return quarter[0].toUpperCase() + (year ? " '" + year.slice(-2) : ''); }
  return label.length > 14 ? label.slice(0, 12) + '…' : label;
}

/** Static SVG: no tooltip, active index, focus target, pointer event or canvas.
 * Labels occupy separate rows from horizontal bars; dense series use columns. */
export function VaultMiniChart({ chart }: { chart: VaultChart }) {
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(200);
  useLayoutEffect(() => {
    const measure = () => { const value = root.current?.clientWidth; if (value) setWidth(Math.max(126, value)); };
    measure();
    const observer = new ResizeObserver(measure);
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const points = chart.series;
  const horizontal = chart.type === 'horizontal' && points.length <= 6;
  const radial = chart.type === 'pie' || chart.type === 'donut';
  const low = Math.min(0, ...points.map(p => p.value));
  const rawHigh = Math.max(0, ...points.map(p => p.value));
  const high = rawHigh === low ? low + 1 : rawHigh;
  const span = high - low || 1;
  const left = 34, right = width - 8, top = 15, bottom = 119;
  const x = (i: number) => left + (i + .5) * (right - left) / points.length;
  const barWidth = Math.min(28, (right - left) / points.length * .68);
  const y = (value: number) => bottom - (value - low) / span * (bottom - top);
  const labels = points.map(p => compactChartLabel(p.label).slice(0, points.length > 4 ? 7 : 12));
  const labelWidth = Math.max(24, ...labels.map(label => label.length * 5.5 + 6));
  const labelIndices: number[] = [];
  points.forEach((_, i) => { if (!labelIndices.length || x(i) - x(labelIndices.at(-1)!) >= labelWidth) labelIndices.push(i); });
  if (labelIndices.at(-1) !== points.length - 1) {
    if (labelIndices.length > 1) labelIndices.pop();
    if (!labelIndices.length || x(points.length - 1) - x(labelIndices.at(-1)!) >= labelWidth) labelIndices.push(points.length - 1);
  }
  const path = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p.value)}`).join(' ');
  const colors = ['#73549d','#5d8272','#b36c4e','#537e99','#975574','#9b7838'];
  const total = points.reduce((sum, p) => sum + p.value, 0);
  let offset = 0;
  return <figure ref={root} className="vault-mini-chart">
    <figcaption>{chart.measure}{chart.unit && ' · ' + chart.unit}</figcaption>
    {chart.type === 'table' ? <dl className="vault-mini-values">{points.map(p => <div key={p.label}><dt>{compactChartLabel(p.label)}</dt><dd>{format.format(p.value)}</dd></div>)}</dl>
      : <svg viewBox={`0 0 ${width} ${horizontal ? points.length * 29 + 5 : radial ? 103 + Math.min(6, points.length) * 17 : 145}`} role="img" aria-label={`${chart.measure}: ${points.map(p => `${p.label} ${p.value} ${chart.unit ?? ''}`).join(', ')}`}>
        {horizontal ? points.map(p => {
          const index = points.indexOf(p); const row = index * 29;
          const zero = 4 + (0 - low) / span * (width - 12);
          const end = 4 + (p.value - low) / span * (width - 12);
          return <g key={p.label}><text x="4" y={row + 11}>{compactChartLabel(p.label).slice(0, Math.max(5, Math.floor(width * .42 / 5.5)))}</text><text x={width - 8} y={row + 11} textAnchor="end">{format.format(p.value)}</text>
            <line x1="4" x2={width - 8} y1={row + 21} y2={row + 21} stroke="#ece3f0" />
            <rect x={Math.min(zero, end)} y={row + 16} width={Math.max(1, Math.abs(end - zero))} height="9" rx="2" fill={p.value < 0 ? colors[2] : colors[0]} />
          </g>;
        }) : radial && total > 0 && points.every(p => p.value >= 0) ? <>
          {points.map((p, i) => { const start = offset; const fraction = p.value / total; offset += fraction;
            const a = start * Math.PI * 2 - Math.PI / 2, b = offset * Math.PI * 2 - Math.PI / 2;
            return fraction >= .99999 ? <circle key={p.label} cx={width / 2} cy="47" r="40" fill={colors[i % colors.length]} /> :
              <path key={p.label} d={`M ${width / 2} 47 L ${width / 2 + 40 * Math.cos(a)} ${47 + 40 * Math.sin(a)} A 40 40 0 ${fraction > .5 ? 1 : 0} 1 ${width / 2 + 40 * Math.cos(b)} ${47 + 40 * Math.sin(b)} Z`} fill={colors[i % colors.length]} />;
          })}
          {chart.type === 'donut' && <circle cx={width / 2} cy="47" r="26" fill="#fffdf8" />}
          {points.slice(0, 6).map((p, i) => <g key={p.label}><circle cx="5" cy={104 + i * 17} r="3" fill={colors[i % colors.length]} /><text x="13" y={107 + i * 17}>{compactChartLabel(p.label).slice(0, 11)}</text><text x={width - 5} y={107 + i * 17} textAnchor="end">{format.format(p.value)}</text></g>)}
        </> : <>
          {[low, low + span / 2, high].map((value, i) => <g key={i}><line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke="#e8deed" strokeDasharray="3 5" /><text x={left - 5} y={y(value) + 3} textAnchor="end">{format.format(value)}</text></g>)}
          {chart.type === 'line' || chart.type === 'area' ? <>
            {chart.type === 'area' && <path d={`${path} L ${x(points.length - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="#73549d20" />}
            <path d={path} fill="none" stroke={colors[0]} strokeWidth="2.5" strokeLinejoin="round" />
            {points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="3" fill="#fffdf8" stroke={colors[0]} strokeWidth="2" />)}
          </> : points.map((p, i) => <rect key={p.label} x={x(i) - barWidth / 2} y={Math.min(y(0), y(p.value))} width={barWidth} height={Math.max(1, Math.abs(y(p.value) - y(0)))} rx="2" fill={p.value < 0 ? colors[2] : colors[0]} />)}
          {points.map((p, i) => labelIndices.includes(i) ? <text key={p.label} x={x(i)} y="137" textAnchor="middle">{labels[i]}</text> : null)}
        </>}
      </svg>}
  </figure>;
}
