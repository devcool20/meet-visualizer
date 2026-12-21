import { parseCardSpec, vaultChartSchema, type CardSpec, type VaultChart } from '@stash/card-spec';
import type { Source, VaultAnswerResult } from '../vaults/answer.js';
import type { CaseScore, GoldenCase } from './types.js';

/** Copied from noEvidence() in answer.ts, which builds it inline. */
const REFUSAL_TITLE = 'No supporting source found';

export function cardText(card: CardSpec, includeCharts = true): string {
  const parts: string[] = [card.title];
  for (const block of card.blocks) {
    if (!includeCharts && (block.kind === 'bar_chart' || block.kind === 'line_chart')) continue;
    switch (block.kind) {
      case 'text':
        parts.push(...block.paragraphs);
        break;
      case 'bullets':
        parts.push(...block.items);
        break;
      case 'metric_row':
        for (const item of block.items) {
          parts.push(item.label, item.value);
          if (item.delta?.value) parts.push(item.delta.value);
        }
        break;
      case 'status_list':
        parts.push(...block.rows.map((row) => row.text));
        break;
      case 'bar_chart':
      case 'line_chart':
        parts.push(...block.series.map((point) => `${point.label} ${point.value}`));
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

function assertedNumbers(result: VaultAnswerResult): number[] {
  const out: number[] = [];
  const prose = cardText(result.card, false).replace(/\u2212/g, '-');
  // Support accounting parens like ($1,200) or (42.5) and K/M/B magnitudes.
  const tokenRe = /(\()?\s*\+?\s*[$€£₹]?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*([KMB])?(?![A-Za-z])(\s*%?\s*\))?/gi;
  for (const match of prose.matchAll(tokenRe)) {
    const rawNum = match[2];
    const start = match.index ?? 0;
    const numOffset = match[0].indexOf(rawNum);
    const prevChar = numOffset >= 0 ? (prose[start + numOffset - 1] ?? '') : (prose[start - 1] ?? '');
    // "5-10", "2019-2021", and "pricing-2026" are ranges/slugs, not negatives.
    const hyphen = rawNum.startsWith('-') && /[A-Za-z0-9]/.test(prevChar);
    const cleaned = (hyphen ? rawNum.slice(1) : rawNum).replace(/,/g, '');
    let value = Number(cleaned);
    if (!Number.isFinite(value)) continue;
    const suffix = match[3]?.toUpperCase();
    const scale = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
    value *= scale;
    const parensNegative = Boolean(
      match[1] &&
      match[4] &&
      !match[0].includes('%') &&
      !match[0].includes('+') &&
      !/^(?:19|20)\d{2}$/.test(rawNum),
    );
    if (parensNegative && value > 0) value = -value;
    out.push(value);
  }
  // Chart blocks are skipped by the prose scan so labels like "Q1 2026" cannot
  // pose as figures; their values still count, read structurally.
  for (const block of result.card.blocks) {
    if (block.kind !== 'bar_chart' && block.kind !== 'line_chart') continue;
    for (const point of block.series) out.push(point.value);
    for (const group of block.seriesGroups ?? []) for (const point of group.points) out.push(point.value);
  }
  for (const chart of charts(result)) {
    for (const point of chart.series) out.push(point.value);
    // `series` carries seriesGroups[0] only, so groups 2..N live nowhere else.
    for (const group of chart.seriesGroups ?? []) {
      for (const point of group.points) out.push(point.value);
    }
  }
  return out;
}

/**
 * Only the card `noEvidence()` builds counts. A clarification is a follow-up
 * rather than a decline, and an uncited but confident answer is a worse
 * failure than either — neither may score as a clean refusal.
 */
export function isRefusal(result: VaultAnswerResult): boolean {
  return result.card.kindHint !== 'clarify' && result.card.title === REFUSAL_TITLE;
}

/** Scored before generation, so a retrieval miss stays distinguishable from a synthesis failure. */
export function scoreRecall(testCase: GoldenCase, retrieved: Source[]): number | null {
  if (!testCase.docs.length) return null;
  const found = new Set(retrieved.map((row) => row.name));
  return testCase.docs.filter((doc) => found.has(doc)).length / testCase.docs.length;
}

export function scoreNumeric(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.expectNumbers?.length) return null;
  const asserted = assertedNumbers(result);
  const hits = testCase.expectNumbers.filter((want) => {
    const absTol = Math.abs(want) === 0 ? 0.01 : Math.abs(want) < 10 ? 0.05 : 0.5;
    return asserted.some((got) => Math.abs(got - want) <= Math.max(absTol, Math.abs(want) * 1e-6));
  }).length;
  return hits / testCase.expectNumbers.length;
}

/** F1, so citing the whole vault cannot score 1. */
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

export function scoreChart(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  const emitted = charts(result);
  if (testCase.expectChart === false) return emitted.length ? 0 : 1;
  if (!testCase.expectChart && !emitted.length) return null;

  for (const chart of emitted) {
    if (!vaultChartSchema.safeParse(chart).success) return 0;
  }
  if (!testCase.expectChart) return 1;
  if (!result.visualization) return 0;
  if (testCase.expectChartType && result.visualization.type !== testCase.expectChartType) return 0;

  const wanted = testCase.expectLabels ?? [];
  if (!wanted.length) return 1;
  const labels = new Set(
    [
      ...result.visualization.series,
      ...(result.visualization.seriesGroups ?? []).flatMap((group) => group.points),
    ].map((point) => point.label.toLowerCase()),
  );
  return wanted.filter((label) => labels.has(label.toLowerCase())).length / wanted.length;
}

/**
 * `answerFromVault` throws on an invalid card today, so this reads 100% by
 * construction. It is here so that stops being true loudly rather than quietly.
 */
export function scoreCard(result: VaultAnswerResult): number {
  return parseCardSpec(result.card).ok ? 1 : 0;
}

/** Cited location accuracy — the row or page, not just the document. */
export function scoreLocation(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.expectLocations?.length) return null;
  const cited = result.sources.map((source) => source.location.toLowerCase());
  const hits = testCase.expectLocations.filter((want) =>
    cited.some((location) => location.includes(want.toLowerCase())),
  ).length;
  return hits / testCase.expectLocations.length;
}

export function scoreText(testCase: GoldenCase, result: VaultAnswerResult): number | null {
  if (!testCase.expectText?.length) return null;
  const haystack = cardText(result.card).toLowerCase();
  return testCase.expectText.filter((want) => haystack.includes(want.toLowerCase())).length / testCase.expectText.length;
}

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
    location: scoreLocation(testCase, result),
    card: scoreCard(result),
    faithfulness: null,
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
  if (score.location !== null && score.location < 1) {
    failures.push(
      `location: cited ${result.sources.map((s) => s.location).join(', ') || 'nothing'}, expected ${testCase.expectLocations?.join(', ')}`,
    );
  }
  if (score.card === 0) failures.push('card: fails parseCardSpec');
  if (score.chart !== null && score.chart < 1) {
    const emitted = charts(result);
    if (testCase.expectChart === false) {
      failures.push(`chart: ${emitted.length} chart(s) emitted for a case that expects none`);
    } else if (!emitted.length) {
      failures.push('chart: none produced');
    } else if (emitted.some((chart) => !vaultChartSchema.safeParse(chart).success)) {
      failures.push('chart_template_violation: fails vaultChartSchema');
    } else if (testCase.expectChartType && result.visualization?.type !== testCase.expectChartType) {
      failures.push(`chart: type was ${result.visualization?.type}, expected ${testCase.expectChartType}`);
    } else {
      const got = result.visualization?.series.map((point) => point.label).join(', ') ?? 'no primary chart';
      failures.push(`chart: labels were [${got}], expected [${testCase.expectLabels?.join(', ') ?? ''}]`);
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
