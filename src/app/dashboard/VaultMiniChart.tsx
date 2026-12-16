import { useLayoutEffect, useRef, useState } from 'react';
import type { VaultChart } from '@stash/card-spec';

const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const PREFIX_CURRENCIES = new Set(['$', 'us$', 'usd', '€', '£', '₹', '¥']);

export function formatChartValue(value: number, unit?: string): string {
  const num = Number.isFinite(value)
    ? (Math.abs(value) >= 100 || Number.isInteger(value) ? Math.round(value) : Math.round(value * 10) / 10)
    : 0;
  const trimmed = (unit ?? '').trim();
  const absFormatted = Math.abs(num).toLocaleString('en');
  if (trimmed && PREFIX_CURRENCIES.has(trimmed.toLowerCase())) {
    const symbol = trimmed.toUpperCase() === 'USD' ? '$' : trimmed;
    return `${num < 0 ? '-' : ''}${symbol}${absFormatted}`;
  }
  const signed = `${num < 0 ? '-' : ''}${absFormatted}`;
  if (!trimmed) return signed;
  if (trimmed === '%' || trimmed.length <= 2) return `${signed}${trimmed}`;
  return `${signed} ${trimmed}`;
}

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
  const [page,setPage] = useState(0);
  const pageSize = 15; // Show up to 15 categories directly on meeting cards instead of slicing into "1-3 of 11" pages
  const start = Math.min(page,Math.floor(Math.max(0, points.length-1)/pageSize))*pageSize;
  const visible = points.slice(start,start+pageSize);
  const pager = points.length>pageSize && <div className="plot-pager" onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
    <button type="button" aria-label="Previous categories" disabled={!start} onClick={()=>setPage(start/pageSize-1)}>←</button>
    <span aria-live="polite">{start+1}–{start+visible.length} of {points.length}</span>
    <button type="button" aria-label="Next categories" disabled={start+pageSize>=points.length} onClick={()=>setPage(start/pageSize+1)}>→</button>
  </div>;

  const radial = chart.type === 'pie' || chart.type === 'donut';
  const groups = chart.seriesGroups && chart.seriesGroups.length > 1 ? chart.seriesGroups : null;
  const allValues = groups
    ? groups.flatMap((g) => g.points.map((p) => p.value))
    : points.map((p) => p.value);
  const low = Math.min(0, ...allValues);
  const rawHigh = Math.max(0, ...allValues);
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
  if (radial && total > 0 && points.every(p => p.value >= 0)) {
    let end = 0;
    const segments = points.map(({value},i) => {
      const start = end;
      end += 100 * value / total;
      return colors[i % colors.length] + ' ' + start + '% ' + end + '%';
    });
    return <figure ref={root} className="vault-mini-chart share-plot">
      <figcaption>{chart.measure}</figcaption>
      <div data-donut={chart.type === 'donut'} style={{background:'conic-gradient('+segments.join(',')+')'}}/>
      {visible.map((p,i)=><div className="share-key" style={{animationDelay:i*40+"ms"}} key={p.label}>
        <i style={{background:colors[(start+i)%colors.length]}}/><span title={p.label}>{p.label}</span><b>{formatChartValue(p.value, chart.unit)}</b>
      </div>)}
      {pager}
    </figure>;
  }
  if (chart.type === 'horizontal') {
    const dense = visible.length >= 7;
    const isStacked =
      !!groups &&
      groups.length >= 3 &&
      visible.every((_, ri) => groups.reduce((acc, g) => acc + Math.max(0, g.points[ri + start]?.value ?? 0), 0) <= 105);
    const isDisjoint =
      !!groups &&
      !isStacked &&
      visible.filter((_, ri) => {
        const nz = groups.map((g) => g.points[ri + start]?.value ?? 0).filter((v) => v !== 0).length;
        return nz <= 1;
      }).length >= Math.ceil(visible.length * 0.6);
    const compactGroupTitle = (name: string) => {
      if (name.length <= 26) return name;
      return name.replace(/\band Stockholders' Equity/i, '& Equity').slice(0, 26) + (name.length > 26 ? '…' : '');
    };
    return <figure ref={root} className="vault-mini-chart" data-dense={dense}>
      <figcaption>{chart.measure}{chart.unit && !chart.measure.includes(chart.unit) ? ' · ' + chart.unit : ''}</figcaption>
      {groups && (
        <div className="share-keys" style={{ display: 'flex', flexWrap: 'wrap', gap: '3px 5px', marginBottom: 4, fontSize: 9.5 }}>
          {groups.map((g, gi) => (
            <span
              key={g.name}
              title={g.name}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '1px 6px',
                borderRadius: 999,
                background: 'var(--secondary)',
                color: 'var(--foreground)',
                maxWidth: '100%',
              }}
            >
              <i style={{ width: 6, height: 6, borderRadius: '50%', background: colors[gi % colors.length], display: 'inline-block', flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{compactGroupTitle(g.name)}</span>
            </span>
          ))}
        </div>
      )}
      {groups ? visible.map((p, i) => {
        const ri = start + i;
        const label = chart.chronological ? compactChartLabel(p.label) : p.label;
        const vals = groups.map((g) => g.points[ri]?.value ?? 0);
        if (isStacked) {
          let cursor = 0;
          const rowSum = vals.reduce((s, v) => s + Math.max(0, v), 0) || 100;
          const scaleSpan = Math.max(100, rowSum);
          return (
            <div className="figure-row" style={{ animationDelay: i * 18 + 'ms' }} key={p.label}>
              <span title={label}>{label}</span>
              <b>{formatChartValue(vals[0], groups[0]?.unit ?? chart.unit)}</b>
              <div aria-hidden="true" style={{ display: 'flex', overflow: 'hidden' }}>
                {vals.map((v, gi) => {
                  const pct = (Math.max(0, v) / scaleSpan) * 100;
                  const seg = (
                    <em
                      key={groups[gi].name}
                      style={{
                        left: cursor + '%',
                        width: pct + '%',
                        background: colors[gi % colors.length],
                      }}
                    />
                  );
                  cursor += pct;
                  return seg;
                })}
              </div>
            </div>
          );
        }
        const activePairs = vals.map((v, gi) => ({ v, gi, unit: groups[gi]?.unit ?? chart.unit })).filter((x) => x.v !== 0);
        if (isDisjoint && activePairs.length <= 1) {
          const active = activePairs[0] ?? { v: 0, gi: 0, unit: chart.unit };
          const barColor = active.v < 0 ? colors[2] : colors[active.gi % colors.length];
          return (
            <div className="figure-row" style={{ animationDelay: i * 18 + 'ms' }} key={p.label}>
              <span title={label} style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <i style={{ width: 5, height: 5, borderRadius: '50%', background: barColor, flexShrink: 0, position: 'static' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
              </span>
              <b>{formatChartValue(active.v, active.unit)}</b>
              <div aria-hidden="true">
                {low < 0 && <i style={{ left: (-low / span) * 100 + '%' }} />}
                <em
                  style={{
                    left: ((Math.min(0, active.v) - low) / span) * 100 + '%',
                    width: (Math.abs(active.v) / span) * 100 + '%',
                    background: barColor,
                  }}
                />
              </div>
            </div>
          );
        }
        const pairsToRender = activePairs.length ? activePairs : [{ v: vals[0] ?? 0, gi: 0, unit: chart.unit }];
        return (
          <div className="figure-row" style={{ animationDelay: i * 18 + 'ms' }} key={p.label}>
            <span title={label}>{label}</span>
            <b>{pairsToRender.map((x) => formatChartValue(x.v, x.unit)).join(' · ')}</b>
            <div aria-hidden="true" style={{ height: pairsToRender.length * 4 + (pairsToRender.length - 1) * 2, background: 'transparent', display: 'grid', gap: 2 }}>
              {pairsToRender.map((x) => (
                <div key={groups[x.gi].name} style={{ position: 'relative', height: 4, background: 'var(--secondary)', borderRadius: 2 }}>
                  <em style={{ left: ((Math.min(0, x.v) - low) / span) * 100 + '%', width: (Math.abs(x.v) / span) * 100 + '%', background: colors[x.gi % colors.length] }} />
                </div>
              ))}
            </div>
          </div>
        );
      }) : visible.map((p,i)=><div className="figure-row" style={{animationDelay:i*18+"ms"}} key={p.label}>
        <span title={chart.chronological ? compactChartLabel(p.label) : p.label}>{chart.chronological ? compactChartLabel(p.label) : p.label}</span>
        <b>{formatChartValue(p.value, chart.unit)}</b>
        <div aria-hidden="true"><i style={{left:-low/span*100+'%'}}/><em style={{left:(Math.min(0,p.value)-low)/span*100+'%',width:Math.abs(p.value)/span*100+'%',background:p.value<0?colors[2]:colors[0]}}/></div>
      </div>)}
      {pager}
    </figure>;
  }

  return <figure ref={root} className="vault-mini-chart">
    <figcaption>{chart.measure}{chart.unit && ' · ' + chart.unit}</figcaption>
    {groups && chart.type !== 'table' && (
      <div className="share-keys" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4, fontSize: 10 }}>
        {groups.map((g, gi) => (
          <span key={g.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: colors[gi % colors.length], display: 'inline-block' }} />
            {g.name}
          </span>
        ))}
      </div>
    )}
    {chart.type === 'table' ? <dl className="vault-mini-values">{points.map(p => <div key={p.label}><dt>{compactChartLabel(p.label)}</dt><dd>{format.format(p.value)}</dd></div>)}</dl>
      : <svg viewBox={`0 0 ${width} 145`} role="img" aria-label={`${chart.measure}: ${points.map(p => `${p.label} ${p.value} ${chart.unit ?? ''}`).join(', ')}`}>
          {[low, low + span / 2, high].map((value, i) => <g key={i}><line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke="#e8deed" strokeDasharray="3 5" /><text x={left - 5} y={y(value) + 3} textAnchor="end">{format.format(value)}</text></g>)}
          {chart.type === 'line' || chart.type === 'area' ? <>
            {chart.type === 'area' && !groups && <path d={`${path} L ${x(points.length - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="#73549d20" />}
            {groups ? groups.map((g, gi) => {
              const gPath = g.points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p.value)}`).join(' ');
              const c = colors[gi % colors.length];
              return <g key={g.name}>
                <path d={gPath} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
                {g.points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="2.5" fill="#fffdf8" stroke={c} strokeWidth="1.5" />)}
              </g>;
            }) : <>
              <path d={path} fill="none" stroke={colors[0]} strokeWidth="2.5" strokeLinejoin="round" />
              {points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="3" fill="#fffdf8" stroke={colors[0]} strokeWidth="2" />)}
            </>}
          </> : groups ? points.map((p, i) => {
            const subW = Math.max(2, (barWidth / groups.length) * 0.9);
            const groupStart = x(i) - (subW * groups.length) / 2;
            return groups.map((g, gi) => {
              const v = g.points[i]?.value ?? 0;
              return <rect key={`${p.label}-${g.name}`} x={groupStart + gi * subW} y={Math.min(y(0), y(v))} width={subW} height={Math.max(1, Math.abs(y(v) - y(0)))} rx="1.5" fill={colors[gi % colors.length]} />;
            });
          }) : points.map((p, i) => <rect key={p.label} x={x(i) - barWidth / 2} y={Math.min(y(0), y(p.value))} width={barWidth} height={Math.max(1, Math.abs(y(p.value) - y(0)))} rx="2" fill={p.value < 0 ? colors[2] : colors[0]} />)}
          {points.map((p, i) => labelIndices.includes(i) ? <text key={p.label} x={x(i)} y="137" textAnchor="middle">{labels[i]}</text> : null)}
      </svg>}
  </figure>;
}
