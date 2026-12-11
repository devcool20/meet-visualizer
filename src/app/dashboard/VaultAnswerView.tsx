import { lazy, Suspense } from 'react';
import { RoomCard } from '@/app/meet/components/RoomCard';
import { CardPreview } from '@/app/components/CardPreview';
import type { VaultAnswer } from '@/lib/vaults';
import './vaults.css';

const VaultChartCard = lazy(() => import('./VaultChartCard').then(module => ({ default: module.VaultChartCard })));

export function VaultAnswerView({ answer }: { answer: VaultAnswer }) {
  const chart = answer.card.blocks.find(block => block.kind === 'bar_chart' || block.kind === 'line_chart');
  const metrics = answer.card.blocks.find(block => block.kind === 'metric_row');
  return <section className="vault-answer" aria-label="Private vault answer">
    {answer.visualization ? <Suspense fallback={<p role="status">Loading chart…</p>}><VaultChartCard key={answer.card.id} chart={answer.visualization} title={answer.card.title} /></Suspense> :
      chart || (metrics?.items.length ?? 0) > 2 ? <CardPreview spec={answer.card} maxWidth={490} /> : <RoomCard card={answer.card} />}
    {chart && !answer.visualization && <details><summary>Chart values</summary><ul>
      {chart.series.map(point => <li key={point.label}>{point.label} · {point.value.toLocaleString()} {chart.unit}</li>)}
    </ul></details>}
    {answer.sources.length > 0 && <details>
      <summary>Sources ({answer.sources.length})</summary>
      <ol>{answer.sources.map((source, index) => <li key={source.name + source.location + index}>
        <strong>{source.name}</strong><span>{source.location}</span><p>{source.excerpt}</p>
      </li>)}</ol>
    </details>}
  </section>;
}
