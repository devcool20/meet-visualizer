import { measureName, percent } from './FigurePlots';
import type { CardSpec, VaultChart } from '@stash/card-spec';
import { chartInsight } from './chartSummary';
import './vaults.css';

function relative(value: number) {
  if (!value) return 'at baseline';
  return percent(Math.abs(value)).replace('+','') + (value < 0 ? ' below baseline' : ' above baseline');
}

export function ChartInsight({ chart, companion, card, compact = false, collapsed = false }: {
  chart: VaultChart; companion?: VaultChart; card?: CardSpec; compact?: boolean; collapsed?: boolean;
}) {
  const { measure, headline, detail } = chartInsight(chart);
  const notes = card?.blocks.flatMap(b => b.kind === 'text' ? b.paragraphs : b.kind === 'bullets' ? b.items : []) ?? [];
  if (companion) {
    const first = measureName(chart), second = measureName(companion);
    const pairs = chart.series.map((p,i) => ({...p, other:companion.series[i].value}));
    const contrast = pairs.reduce((a,b) => Math.abs(a.value-a.other) >= Math.abs(b.value-b.other) ? a : b);
    const peak = companion.series.reduce((a,b) => a.value >= b.value ? a : b);
    const positive = companion.series.filter(p => p.value > 0).length;
    return <article className={'chart-insight ' + (compact ? 'stage-fact stage-fact-live' : 'vault-answer-card')} data-collapsed={collapsed} aria-label="Chart insight">
      <h3>Largest contrast</h3>
      <div className="card-collapse-body" aria-hidden={collapsed}><div>
        <strong>{contrast.label}</strong>
        <p>{first} was {relative(contrast.value)}, while {second.toLowerCase()} was {relative(contrast.other)}.</p>
        <p>{second} was above baseline in {positive === pairs.length ? 'all ' + positive : positive + ' of ' + pairs.length} categories. {peak.label} ranked highest ({percent(peak.value)}).</p>
        <div className="chart-context">{notes.join(' ')}</div>
      </div></div>
    </article>;
  }
  if (chart.insight && !companion) {
    const hasBullets = !!chart.insight.bullets?.length;
    const summaryText = chart.insight.summary?.trim();
    return <article className={'chart-insight ' + (compact ? 'stage-fact stage-fact-live' : 'vault-answer-card')} data-collapsed={collapsed} aria-label="Chart insight">
      {(!compact || collapsed) && <h3>{chart.measure}{collapsed ? ' · ' + chart.insight.headline : ''}</h3>}
      <div className="card-collapse-body" aria-hidden={collapsed}><div>
        <strong>{chart.insight.headline}</strong>
        {hasBullets && (
          <ul className="vault-points">
            {chart.insight.bullets!.map((b, i) => <li key={i}>{b}</li>)}
          </ul>
        )}
        {summaryText && summaryText !== chart.insight.headline && !chart.insight.bullets?.includes(summaryText) && <p>{summaryText}</p>}
        {chart.insight.caveat && (
          <div className="chart-context">{chart.insight.caveat}</div>
        )}
      </div></div>
    </article>;
  }
  if (notes.length === 2 && /(Figure \d+| · Chart$)/i.test(notes[1])) {
    const lead = chart.series.reduce((a,b) => a.value >= b.value ? a : b);
    return <article className={'chart-insight ' + (compact ? 'stage-fact stage-fact-live' : 'vault-answer-card')} data-collapsed={collapsed} aria-label="Chart insight">
      <h3>{chart.composition ? 'Largest share' : 'Highest value'}</h3>
      <div className="card-collapse-body" aria-hidden={collapsed}><div><strong>{chart.composition ? lead.label : lead.value + (chart.unit || "")}</strong><p>{notes[0]}</p><div className="chart-context">{notes[1]}</div></div></div>
    </article>;
  }
  const qualification = card && /forecast|budget|target|projected/i.test(card.title) && !notes.some(n => /forecast|budget|target|projected/i.test(n))
    ? card.title : '';
  return <article className={'chart-insight ' + (compact ? 'stage-fact stage-fact-live' : 'vault-answer-card')} data-collapsed={collapsed} aria-label="Chart insight">
    <h3>{measure}{collapsed ? ' · ' + headline : ''}</h3>
    <div className="card-collapse-body" aria-hidden={collapsed}><div>
      <strong>{headline}</strong>
      <p>{detail}</p>
      {(qualification || notes.length > 0) && <div className="chart-context">{[qualification, ...notes].filter(Boolean).join(' ')}</div>}
    </div></div>
  </article>;
}
