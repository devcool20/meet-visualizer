import { useLayoutEffect, useRef, useState } from 'react';
import type { VaultChart } from '@stash/card-spec';

const format = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const PREFIX_CURRENCIES = new Set(['$', 'us$', 'usd', '€', '£', '₹', '¥']);

export function formatChartValue(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '\u2014';
  const num = value;
  const trimmed = (unit ?? '').trim();
  const scaled = /^([$€£₹])([KMB])$/i.exec(trimmed);
  if (scaled) return (value < 0 ? '-' : '') + scaled[1] + Math.abs(value).toLocaleString('en') + scaled[2].toUpperCase();
  const absFormatted = Math.abs(num).toLocaleString('en', { maximumSignificantDigits: 9 });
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
  return label;
}

/** Static SVG: no tooltip, active index, focus target, pointer event or canvas.
 * Labels occupy separate rows from horizontal bars; dense series use columns. */
export function VaultMiniChart({ chart, showValues=true }: { chart: VaultChart; showValues?:boolean }) {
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
  const distinct = new Set(points.map(p => compactChartLabel(p.label))).size === points.length;
  const displayLabel = (label: string) => chart.chronological && distinct ? compactChartLabel(label) : label;
  const projected = (label:string) => /\b(?:fcst|forecast|projected|estimate|est)\b|\d{4}E\b|\(E\)/i.test(label);
  const labels = points.map(p => displayLabel(p.label)+(projected(p.label) ? '*' : ''));
  const labelWidth = Math.max(24, ...labels.map(label => label.length * 5.5 + 6));
  const labelIndices: number[] = [];
  points.forEach((_, i) => { if (!labelIndices.length || x(i) - x(labelIndices.at(-1)!) >= labelWidth) labelIndices.push(i); });
  if (labelIndices.at(-1) !== points.length - 1) {
    if (labelIndices.length > 1) labelIndices.pop();
    if (!labelIndices.length || x(points.length - 1) - x(labelIndices.at(-1)!) >= labelWidth) labelIndices.push(points.length - 1);
  }
  const path = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p.value)}`).join(' ');
  const colors = ['var(--chart-1, #6342c4)','var(--chart-2, #2f856b)','var(--chart-3, #b86c4e)','var(--chart-4, #43769a)','var(--chart-5, #8e5676)','#9b7838'];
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
  if (groups && (chart.type === 'horizontal' || chart.type === 'bar')) {
    const sparse = points.every(point => groups.filter(group =>
      group.points.some(p => p.label === point.label && p.value !== 0)).length === 1);
    if (sparse && chart.type === 'horizontal') return <figure ref={root} className="vault-mini-chart"><figcaption>{chart.measure}</figcaption>
      {visible.map(point => {
        const group = groups.find(g => g.points.some(p => p.label === point.label && p.value !== 0))!;
        const value = group.points.find(p => p.label === point.label)!.value;
        return <div className="figure-row" key={point.label}><span>{point.label}</span>
          <b>{formatChartValue(value,group.unit || chart.unit)}</b>
          <div aria-label={group.name}><em style={{left:(Math.min(0,value)-low)/span*100+'%',width:Math.abs(value)/span*100+'%'}}/></div>
        </div>;
      })}{pager}</figure>;
    const valueLength = Math.max(1,...groups.flatMap(group =>
      group.points.map(point => formatChartValue(point.value,group.unit || chart.unit).length)));
    const labelLength = Math.max(1,...points.flatMap(point => point.label.split(/\s+/).map(word => word.length)));
    const columnWidth = Math.max(64, Math.max(valueLength,labelLength) * 7.5 + 10);
    const count = Math.min(4, Math.max(1, Math.floor(width / columnWidth)));
    const offset = Math.min(page, Math.ceil(points.length / count)-1) * count;
    const columns = points.slice(offset,offset+count);
    return <figure ref={root} className="vault-mini-chart series-grid">
      <figcaption>{chart.measure}</figcaption>
      <div className="series-grid-body" style={{gridTemplateColumns:'repeat('+columns.length+',minmax(0,1fr))'}}>
        {columns.map(p=><div className="column-cluster" key={p.label} aria-hidden="true">
          <span style={{bottom:(-low/span*100)+'%'}}/>
          {groups.map((g,i)=>{
            const v=g.points.find(point=>point.label===p.label)?.value;
            return <div key={g.name}>{v!==undefined && <i style={{
              bottom:(Math.min(v,0)-low)/span*100+'%',height:Math.abs(v)/span*100+'%',
              background:colors[i%colors.length]
            }}/>}</div>;
          })}
        </div>)}
        {columns.map(p=><b key={p.label}>{p.label}</b>)}
        {groups.map((group,i)=><section key={group.name}>
          <h4><i style={{background:colors[i%colors.length]}}/>{group.name}</h4>
          {columns.map(p=>{
            const value=group.points.find(v=>v.label===p.label)?.value;
            return <div key={p.label} aria-label={group.name+' '+p.label}>
              {value===undefined ? '—' : formatChartValue(value,group.unit || chart.unit)}
            </div>;
          })}
        </section>)}
      </div>
      {points.length>count && <div className="plot-pager" onPointerDown={e=>e.stopPropagation()}>
        <button aria-label="Previous categories" disabled={!offset} onClick={()=>setPage(offset/count-1)}>←</button>
        <span>{offset+1}–{offset+columns.length} of {points.length}</span>
        <button aria-label="Next categories" disabled={offset+count>=points.length} onClick={()=>setPage(offset/count+1)}>→</button>
      </div>}
    </figure>;
  }
  if (chart.type === 'horizontal') {
    const dense = visible.length >= 7;
    return <figure ref={root} className="vault-mini-chart" data-dense={dense}>
      <figcaption>{chart.measure}{chart.unit && !chart.measure.includes(chart.unit) ? ' · ' + chart.unit : ''}</figcaption>
      {visible.map((p,i)=><div className="figure-row" style={{animationDelay:i*18+"ms"}} key={p.label}>
        <span title={p.label}>{projected(p.label)?p.label:displayLabel(p.label)}</span>
        <b>{formatChartValue(p.value, chart.unit)}</b>
        <div aria-hidden="true"><i style={{left:-low/span*100+'%'}}/><em style={{left:(Math.min(0,p.value)-low)/span*100+'%',width:Math.abs(p.value)/span*100+'%',background:p.value<0?colors[2]:colors[0]}}/></div>
      </div>)}
      {pager}
    </figure>;
  }

  return <figure ref={root} className="vault-mini-chart">
    <figcaption>{chart.measure}{chart.unit && ' · ' + chart.unit}</figcaption>
    {groups && chart.type !== 'table' && (
      <div className="share-keys" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4, fontSize: 13 }}>
        {groups.map((g, gi) => (
          <span key={g.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: colors[gi % colors.length], display: 'inline-block' }} />
            {g.name}
          </span>
        ))}
      </div>
    )}
    {chart.type === 'table' ? <dl className="vault-mini-values">{points.map(p => <div key={p.label}><dt>{p.label}</dt><dd>{formatChartValue(p.value, chart.unit)}</dd></div>)}</dl>
      : <svg viewBox={`0 0 ${width} 145`} role="img" aria-label={`${chart.measure}: ${points.map(p => `${p.label} ${p.value} ${chart.unit ?? ''}`).join(', ')}`}>
          {[low, low + span / 2, high].map((value, i) => <g key={i}><line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke="#e8deed" strokeDasharray="3 5" /><text x={left - 5} y={y(value) + 3} textAnchor="end">{format.format(value)}</text></g>)}
          {chart.type === 'line' || chart.type === 'area' ? <>
            {chart.type === 'area' && !groups && <path d={`${path} L ${x(points.length - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill="#73549d20" />}
            {groups ? groups.map((g, gi) => {
              const gPath = g.points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p.value)}`).join(' ');
              const c = colors[gi % colors.length];
              return <g key={g.name}>
                <path d={gPath} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
                {g.points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="2.5" fill="var(--card, #ffffff)" stroke={c} strokeWidth="1.5" />)}
              </g>;
            }) : <>
              <path d={path} fill="none" stroke={colors[0]} strokeWidth="2.5" strokeLinejoin="round" />
              {points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="3" fill="var(--card, #ffffff)" stroke={colors[0]} strokeWidth="2" />)}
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
    {chart.type!=='table' && points.some(p=>projected(p.label)) && <div style={{fontSize:13}}>* Forecast or estimate</div>}
    {showValues && chart.type!=='table' && <details className="chart-values" onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
      <summary>Exact values</summary>
      {(groups ?? [{name:chart.measure,points,unit:chart.unit}]).map(group=><div key={group.name}>
        {groups && <strong>{group.name}</strong>}
        <dl>{group.points.map(p=><div key={p.label}><dt>{p.label}</dt><dd>{formatChartValue(p.value,group.unit||chart.unit)}</dd></div>)}</dl>
      </div>)}
    </details>}
  </figure>;
}
