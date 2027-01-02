import { FigurePlots } from './FigurePlots';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { chartFor } from './chartSummary';
import { ChartInsight } from './ChartInsight';
import type { AccessToken, VaultAnswer } from '@/lib/vaults';
import { VaultAnswerFeedback } from './VaultAnswerFeedback';
import './vaults.css';
import { EvilVaultChart } from '@/app/components/charts/EvilVaultChart';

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
  const viewport = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const [scroll, setScroll] = useState({ overflow: false, end: false });
  const scrollable = compact && !visualization && !collapsed;
  useEffect(() => {
    const node = viewport.current;
    if (!scrollable || !node) return;
    const measure = () => {
      const distance = node.scrollHeight - node.clientHeight;
      setScroll({ overflow: distance > 2, end: distance - node.scrollTop <= 2 });
    };
    node.scrollTop = 0;
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(node);
    if (article.current) observer?.observe(article.current);
    node.addEventListener('scroll', measure, { passive: true });
    return () => { observer?.disconnect(); node.removeEventListener('scroll', measure); };
  }, [scrollable, answer.card.id]);
  const metrics = answer.card.blocks.flatMap(block => block.kind === 'metric_row' ? block.items : []);
  return <section className={"vault-answer" + (compact ? " vault-answer-compact" : "")} data-engine-ms={answer.answerMs} data-narrative={!visualization} tabIndex={compact && !visualization && !collapsed ? 0 : undefined} data-paired={!!visualization && !compact} data-collapsed={collapsed} aria-label="Private vault answer">
    <div ref={viewport} className={scrollable ? 'vault-answer-scroll' : 'vault-answer-unclipped'}>
    <article ref={article} className="vault-answer-card">
      <h3>{visualization?.measure || answer.card.title || question}</h3>
      <div className="card-collapse-body" aria-hidden={collapsed}><div>
      {!visualization && answer.card.blocks.map((block, index) => block.kind === 'image' ? (
        <a key={index} className="vault-original" href={block.pageUrl || block.url} target="_blank" rel="noopener noreferrer"
          onPointerDown={event => event.stopPropagation()}>
          <img className="vault-answer-image" src={block.url} alt={block.alt ?? answer.card.title} draggable={false} />
          <span>Open original {answer.sources[0]?.location.split(' · ')[0]} ↗</span>
        </a>
      ) : null)}
      {!!metrics.length && <dl className="vault-answer-metrics">{metrics.map((item, index) => <div key={index}>
        <dt>{item.label}</dt><dd>{item.value}</dd>
      </div>)}</dl>}
      {visualization && answer.companion && <FigurePlots first={visualization} second={answer.companion} />}
      {visualization && !answer.companion && compact && <ChartBoundary key={answer.card.id} fallback={<dl className="vault-answer-metrics">
        {visualization.series.map(point => <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {visualization.unit}</dd></div>)}
      </dl>}><EvilVaultChart chart={visualization} compact hideCaption /></ChartBoundary>}
      {visualization && !answer.companion && !compact && <><div className="vault-chart-narrow"><ChartBoundary key={answer.card.id + '-narrow'} fallback={<dl className="vault-answer-metrics">
        {visualization.series.map(point => <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {visualization.unit}</dd></div>)}
      </dl>}><EvilVaultChart chart={visualization} compact hideCaption showValues={false} /></ChartBoundary></div><div className="vault-chart-wide"><ChartBoundary key={answer.card.id} fallback={<dl className="vault-answer-metrics">
        {visualization.series.map(point => <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {visualization.unit}</dd></div>)}
      </dl>}><Suspense fallback={<p className="vault-chart-loading" role="status">Loading chart…</p>}>
        <VaultChartCard key={answer.card.id} chart={visualization} compact={compact} />
      </Suspense></ChartBoundary></div></>}
      {!visualization && answer.card.blocks.map((block, index) => block.kind === 'text'
        ? block.paragraphs.map((text, paragraph) => <p className="vault-answer-note" key={index + ':' + paragraph}>{text}</p>)
        : block.kind === 'bullets' ? <AnswerPoints key={index} items={block.items} />
          : block.kind === 'status_list' ? <ol key={index} className="vault-answer-flow" data-ordered={block.ordered !== false}>{block.rows.map((row, i) =>
            <li key={i}>{block.ordered !== false && <span>{i + 1}</span>}{row.text}</li>)}</ol> : null)}
      {!visualization && chart && <dl className="vault-answer-metrics">{chart.series.map(point =>
        <div key={point.label}><dt>{point.label}</dt><dd>{point.value.toLocaleString()} {chart.unit}</dd></div>)}</dl>}
      {feedbackToken && <VaultAnswerFeedback key={answer.card.id} cardId={answer.card.id} token={feedbackToken} question={question} card={answer.card} />}
      </div></div>
    </article>
    </div>
    {scrollable && scroll.overflow && <button type="button" className="vault-answer-more"
      onPointerDown={event => event.stopPropagation()} onClick={() => {
        const node = viewport.current;
        node?.scrollTo({ top: scroll.end ? 0 : node.scrollTop + node.clientHeight * .82 });
      }}>{scroll.end ? 'Back to top ↑' : 'More below ↓'}</button>}
    {visualization && !compact && !collapsed && <ChartInsight companion={answer.companion} chart={visualization} card={answer.card} />}
  </section>;
}
