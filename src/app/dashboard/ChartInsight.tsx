import type { CardSpec, VaultChart } from '@stash/card-spec';
import { chartInsight } from './chartSummary';
import './vaults.css';

export function ChartInsight({ chart, card, compact = false, collapsed = false }: {
  chart: VaultChart; card?: CardSpec; compact?: boolean; collapsed?: boolean;
}) {
  const { measure, headline, detail } = chartInsight(chart);
  const notes = card?.blocks.flatMap(b => b.kind === 'text' ? b.paragraphs : b.kind === 'bullets' ? b.items : []) ?? [];
  const qualification = card && /forecast|budget|target|projected/i.test(card.title) && !notes.some(n => /forecast|budget|target|projected/i.test(n))
    ? card.title : '';
  return <article className={'chart-insight ' + (compact ? 'stage-fact stage-fact-live' : 'vault-answer-card')} data-collapsed={collapsed} aria-label="Chart insight">
    <h3>{measure}{collapsed ? ' · ' + headline : ''}</h3>
    {!collapsed && <>
      <strong>{headline}</strong>
      <p>{detail}</p>
      {(qualification || notes.length > 0) && <div className="chart-context">{[qualification, ...notes].filter(Boolean).join(' ')}</div>}
    </>}
  </article>;
}
