/**
 * Metric scorers (DEV-17).
 *
 * Each scorer returns 0..1, or `null` when the metric does not apply to the
 * case. They take the shipping `VaultAnswerResult`, so adding a metric never
 * requires changing the answer pipeline.
 */
import { vaultChartSchema, type CardSpec, type VaultChart } from '@stash/card-spec';
import type { Source, VaultAnswerResult } from '../vaults/answer.js';
import type { CaseScore, GoldenCase } from './types.js';

/**
 * Title produced by `noEvidence()` in answer.ts. Duplicated rather than
 * imported because answer.ts builds it inside the function. If it drifts, the
 * `sources.length === 0` arm below still catches today's refusal shape, so the
 * metric degrades quietly rather than breaking — `scorers.test.ts` pins both.
 */
const REFUSAL_TITLE = 'No supporting source found';

/** Flatten every string a card renders, so numeric and text checks see it all. */
export function cardText(card: CardSpec): string {
  const parts: string[] = [card.title];
  for (const block of card.blocks) {
    switch (block.kind) {
      case 'text':
        parts.push(...block.paragraphs);
        break;
      case 'bullets':
        parts.push(...block.items);
        break;
      case 'metric_row':
        for (const item of block.items) parts.push(item.label, item.value);
        break;
      case 'status_list':
        parts.push(...block.rows.map((row) => row.text));
        break;
      case 'bar_chart':
      case 'line_chart':
        parts.push(...block.series.map((point) => `${point.label} ${point.value}`));
        // `series` carries the primary group only (data-engine.ts builds it from
        // seriesGroups[0]), so a grouped chart hides groups 2..N here.
        for (const group of block.seriesGroups ?? []) {
          parts.push(group.name, ...group.points.map((point) => `${point.label} ${point.value}`));
        }
        break;
      case 'image':
        if (block.alt) parts.push(block.alt);
        break;
      default:
        break;
    }
  }
  return parts.join(' \n ');
}

function charts(result: VaultAnswerResult): VaultChart[] {
  return [result.visualization, result.companion].filter((c): c is VaultChart => Boolean(c));
}

/** Every number the answer asserts, from prose and from chart series alike. */
function assertedNumbers(result: VaultAnswerResult): number[] {
  const out: number[] = [];
  for (const match of cardText(result.card).matchAll(/-?\d[\d,]*(?:\.\d+)?/g)) {
    const value = Number(match[0].replace(/,/g, ''));
    if (Number.isFinite(value)) out.push(value);
  }
  for (const chart of charts(result)) {
    for (const point of chart.series) out.push(point.value);
    // `series` is the primary group only. Without this, numeric exactness
    // false-negatives on every multi-measure chart.
    for (const group of chart.seriesGroups ?? []) {
      for (const point of group.points) out.push(point.value);
    }
  }
  return out;
}

export function isRefusal(result: VaultAnswerResult): boolean {
  return result.card.title === REFUSAL_TITLE || result.sources.length === 0;
}

/**
 * recall@k — did retrieval surface at least one evidence row from each
 * document that genuinely answers the question? Scored before generation, so
 * a retrieval miss is distinguishable from a synthesis failure (the
 * `retrieval_miss` vs `synthesis_hallucination` split DEV-23 needs).
 */
export function scoreRecall(testCase: GoldenCase, retrieved: Source[]): number | null {
  if (!testCase.docs.length) return null;
  const found = new Set(retrieved.map((row) => row.name));
  const hits = testCase.docs.filter((doc) => found.has(doc)).length;
  return hits / testCase.docs.length;
}

/** Numeric exactness — every expected figure is asserted somewhere in the answer. */
export function scoreNumeric(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.expectNumbers?.length) return null;
  const asserted = assertedNumbers(result);
  const hits = testCase.expectNumbers.filter((want) =>
    asserted.some((got) => Math.abs(got - want) <= Math.max(0.5, Math.abs(want) * 1e-6)),
  ).length;
  return hits / testCase.expectNumbers.length;
}

/**
 * Citation accuracy — the answer cites the documents that hold the evidence,
 * and cites nothing else. Both halves matter: citing every document in the
 * vault would score 1 on recall alone.
 */
export function scoreCitation(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.docs.length) return null;
  if (!result.sources.length) return 0;
  const cited = new Set(result.sources.map((source) => source.name));
  const expected = new Set(testCase.docs);
  const correct = [...cited].filter((name) => expected.has(name)).length;
  const precision = correct / cited.size;
  const recall = [...expected].filter((name) => cited.has(name)).length / expected.size;
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

/**
 * Chart validity — any chart the answer emits must satisfy `vaultChartSchema`,
 * and a case marked `expectChart` must actually produce one with the expected
 * labels. This is the `chart_template_violation` signal.
 */
export function scoreChart(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  const emitted = charts(result);
  if (!testCase.expectChart && !emitted.length) return null;

  for (const chart of emitted) {
    if (!vaultChartSchema.safeParse(chart).success) return 0;
  }
  if (!testCase.expectChart) return 1;
  if (!result.visualization) return 0;

  const wanted = testCase.expectLabels ?? [];
  if (!wanted.length) return 1;
  const labels = new Set(result.visualization.series.map((point) => point.label.toLowerCase()));
  const hits = wanted.filter((label) => labels.has(label.toLowerCase())).length;
  return hits / wanted.length;
}

/** Required phrasing — the answer names the thing the question asked about. */
export function scoreText(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.expectText?.length) return null;
  const haystack = cardText(result.card).toLowerCase();
  const hits = testCase.expectText.filter((want) => haystack.includes(want.toLowerCase())).length;
  return hits / testCase.expectText.length;
}

/** Refusal accuracy — unanswerables must refuse, answerables must not. */
export function scoreRefusal(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  const refused = isRefusal(result);
  if (testCase.kind === 'unanswerable') return refused ? 1 : 0;
  return refused ? 0 : null;
}

export function scoreCase(
  testCase: GoldenCase,
  retrieved: Source[],
  result: VaultAnswerResult,
): { score: CaseScore; failures: string[] } {
  const score: CaseScore = {
    recall: scoreRecall(testCase, retrieved),
    numeric: scoreNumeric(testCase, result),
    text: scoreText(testCase, result),
    citation: scoreCitation(testCase, result),
    chart: scoreChart(testCase, result),
    refusal: scoreRefusal(testCase, result),
  };

  const failures: string[] = [];
  if (score.recall !== null && score.recall < 1) {
    const found = new Set(retrieved.map((row) => row.name));
    failures.push(`retrieval_miss: ${testCase.docs.filter((d) => !found.has(d)).join(', ')}`);
  }
  if (score.numeric !== null && score.numeric < 1) {
    failures.push(`numeric: expected ${testCase.expectNumbers?.join(', ')}`);
  }
  if (score.citation !== null && score.citation < 1) {
    failures.push(
      `citation: cited ${result.sources.map((s) => s.name).join(', ') || 'nothing'}, expected ${testCase.docs.join(', ')}`,
    );
  }
  if (score.chart !== null && score.chart < 1) {
    const emitted = charts(result);
    if (!emitted.length) {
      failures.push('chart: none produced');
    } else if (emitted.some((chart) => !vaultChartSchema.safeParse(chart).success)) {
      failures.push('chart_template_violation: fails vaultChartSchema');
    } else {
      const got = result.visualization?.series.map((point) => point.label).join(', ');
      failures.push(`chart: labels were [${got}], expected [${testCase.expectLabels?.join(', ')}]`);
    }
  }
  if (score.text !== null && score.text < 1) {
    failures.push(`text: expected to mention ${testCase.expectText?.join(', ')}`);
  }
  if (score.refusal === 0) {
    failures.push(
      testCase.kind === 'unanswerable'
        ? 'synthesis_hallucination: answered an unanswerable question'
        : 'refusal: refused an answerable question',
    );
  }
  return { score, failures };
}
