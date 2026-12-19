import { FigurePlots } from './FigurePlots';
import { Component, lazy, Suspense, type ReactNode } from 'react';
import { chartFor } from './chartSummary';
import { ChartInsight } from './ChartInsight';
import type { AccessToken, VaultAnswer } from '@/lib/vaults';
import { VaultAnswerFeedback } from './VaultAnswerFeedback';
import './vaults.css';
import { VaultMiniChart } from './VaultMiniChart';

const VaultChartCard = lazy(() => import('./VaultChartCard').then(module => ({ default: module.VaultChartCard })));

class ChartBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function AnswerPoints({ items }: { items: string[] }) {
  return <ul className="vault-points">{items.map((item, index) => {
    const match = /^([^:\n]{1,64}):\s+(.+)$/s.exec(item);
    return <li key={index}>
      {match ? <><strong>{match[1]}</strong>{match[2]}</> : item}
    </li>;
  })}</ul>;
}

export function VaultAnswerView({ answer, question, compact = false, collapsed = false, feedbackToken }: { answer: VaultAnswer; question?: string; compact?: boolean; collapsed?: boolean; feedbackToken?: AccessToken }) {
  const chart = answer.card.blocks.find(block => block.kind === 'bar_chart' || block.kind === 'line_chart');
  const visualization = chartFor(answer.card, answer.visualization);
  const metrics = answer.card.blocks.flatMap(block => block.kind === 'metric_row' ? block.items : []);
  return <section className={"vault-answer" + (compact ? " vault-answer-compact" : "")} data-narrative={!visualization} tabIndex={compact && !visualization && !collapsed ? 0 : undefined} data-paired={!!visualization && !compact} data-collapsed={collapsed} aria-label="Private vault answer">
    <article className="vault-answer-card">
      <h3>{visualization?.measure || question || answer.card.title}</h3>
      {!visualization && answer.card.blocks.map((block, index) => !collapsed && block.kind === 'image' ? (
        <a key={index} className="vault-original" href={block.pageUrl || block.url} target="_blank" rel="noopener noreferrer"
          onPointerDown={event => event.stopPropagation()}>
          <img className="vault-answer-image" src={block.url} alt={block.alt ?? answer.card.title} draggable={false} />
          <span>Open original {answer.sources[0]?.location.split(' · ')[0]} ↗</span>
        </a>
      ) : null)}
      {!collapsed && !!metrics.length && <dl className="vault-answer-metrics">{metrics.map((item, index) => <div key={index}>
        <dt>{item.label}</dt><dd>{item.value}</dd>
      </div>)}</dl>}
      {!collapsed && visualization && answer.companion && <FigurePlots first={visualization} second={answer.companion} />}
      {!collapsed && visualization && !answer.companion && compact && <VaultMiniChart chart={visualization} />}
      {!collapsed && visualization && !answer.companion && !compact && <><div className="vault-chart-narrow"><VaultMiniChart showValues={false} chart={visualization} /></div><div className="vault-chart-wide"><ChartBoundary key={answer.card.id} fallback={<dl className="vault-answer-metrics">
        {visualization.series.map(point => <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {visualization.unit}</dd></div>)}
      </dl>}><Suspense fallback={<p className="vault-chart-loading" role="status">Loading chart…</p>}>
        <VaultChartCard key={answer.card.id} chart={visualization} compact={compact} />
      </Suspense></ChartBoundary></div></>}
      {!collapsed && !visualization && answer.card.blocks.map((block, index) => block.kind === 'text'
        ? block.paragraphs.map((text, paragraph) => <p className="vault-answer-note" key={index + ':' + paragraph}>{text}</p>)
        : block.kind === 'bullets' ? <AnswerPoints key={index} items={block.items} /> : null)}
      {!collapsed && !visualization && chart && <dl className="vault-answer-metrics">{chart.series.map(point =>
        <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {chart.unit}</dd></div>)}</dl>}
      {!collapsed && feedbackToken && <VaultAnswerFeedback key={answer.card.id} cardId={answer.card.id} token={feedbackToken} />}
    </article>
    {visualization && !compact && !collapsed && <ChartInsight companion={answer.companion} chart={visualization} card={answer.card} />}
  </section>;
}
