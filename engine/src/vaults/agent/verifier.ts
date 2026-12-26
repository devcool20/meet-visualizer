import { vaultChartSchema, type VaultChart } from '@stash/card-spec';
import type { Source } from '../answer.js';
import { approx } from '../intelligence.js';
import { searchTerms } from '../search.js';

export interface ComputationReceipt {
  id: string;
  op: string;
  tableId: string;
  tableTitle: string;
  location: string;
  documentName: string;
  numbers: number[];
  summary: string;
  chart?: VaultChart;
  sourceIds: number[];
  omitted?: number;
  basis?: string;
}

export interface AgentDraft {
  answerKind: 'metric' | 'comparison' | 'chart' | 'flow' | 'narrative' | 'cropped_figure' | 'clarify' | 'refuse';
  title: string;
  summary: string;
  bullets: string[];
  sourceIds: Array<number | string>;
  computationIds: string[];
  chart?: VaultChart;
  image?: { figureId: string; caption?: string };
  flowSteps?: string[];
  insight?: { headline: string; summary: string; bullets?: string[]; caveat?: string };
  conflictNote?: string;
  refusalReason?: string;
}

/**
 * Detect when two cited sources (different files or dates) disagree on values for the
 * same query context so the presenter can render a clear side-by-side resolution callout.
 */
export function detectCrossDocConflicts(citedSources: Source[]): string[] {
  if (citedSources.length < 2) return [];
  const byFile = new Map<string, Source[]>();
  for (const src of citedSources) {
    const key = src.name.toLowerCase();
    byFile.set(key, [...(byFile.get(key) ?? []), src]);
  }
  if (byFile.size < 2) return [];

  const ranked = [...byFile.values()]
    .map((group) => group[0])
    .sort((a, b) =>
      (b.source_priority ?? 0) - (a.source_priority ?? 0) ||
      String(b.effective_date ?? '').localeCompare(String(a.effective_date ?? '')),
    );
  const notes: string[] = [];
  const winner = ranked[0];
  const winnerNums = new Set(extractNumbersNormalized(winner.content).filter((n) => Math.abs(n) >= 1 && !(n >= 1900 && n <= 2099)));
  for (const other of ranked.slice(1)) {
    const otherNums = extractNumbersNormalized(other.content).filter((n) => Math.abs(n) >= 1 && !(n >= 1900 && n <= 2099));
    const differs = otherNums.some((n) => ![...winnerNums].some((w) => Math.abs(w - n) <= Math.max(0.5, Math.abs(w) * 1e-3)));
    const dateDiff = Boolean(winner.effective_date && other.effective_date && winner.effective_date !== other.effective_date);
    const prioDiff = (winner.source_priority ?? 0) !== (other.source_priority ?? 0);
    if (differs && (dateDiff || prioDiff)) {
      const reason = prioDiff ? 'higher priority' : 'newer effective date';
      const wDate = winner.effective_date ? ` (${winner.effective_date})` : '';
      const oDate = other.effective_date ? ` (${other.effective_date})` : '';
      notes.push(`Conflict resolved (${reason}): ${winner.name}${wDate} vs ${other.name}${oDate}`);
    }
  }
  return notes.slice(0, 2);
}

export interface VerifierIssue {
  code:
    | 'missing_citation'
    | 'unsupported_number'
    | 'period_mismatch'
    | 'unit_mismatch'
    | 'invented_estimate'
    | 'chart_invalid'
    | 'chart_type_mismatch'
    | 'full_page_for_chart'
    | 'empty_answer';
  message: string;
}

export interface VerificationResult {
  ok: boolean;
  issues: VerifierIssue[];
  citedSources: Source[];
}

const REDUCTION_CUE = /\b(reduc\w*|drop\w*|decreas\w*|declin\w*|cut\w*|cuts|lower\w*|down|fell|fall\w*|shrank|shrink\w*|short\w*|faster|less|sav\w*|minus|negative|delta|improv\w*|compress\w*|narrow\w*|loss|deficit|dip\w*|slip\w*)\b/i;

function collapseKernedYears(text: string): string {
  return text.replace(
    /(?<![\dA-Za-z])(1[\t ]9|2[\t ]0)[\t ](\d)[\t ](\d)(?![\dA-Za-z])/g,
    (_, p1: string, p2: string, p3: string) => `${p1.replace(/\s+/g, '')}${p2}${p3}`,
  );
}

const NAMED_INTERNAL_ID_RE = /^(?:caption|memory|web|comp|tbl|fig|doc|row)_\d+$/i;
const INLINE_NAMED_ID_RE = /\b(?:caption|memory|web|comp|tbl|fig|doc)_\d+\b/gi;
const CITATION_LABEL_RE = /^(?:sources?(?:\s*ids?)?|refs?|facts?|ids?|citations?|cited|from|per)\s*[:#]?\s*/i;

/**
 * Strip inline internal citation tags such as "(caption_1, caption_2)", "(sourceId: -1483)",
 * or "[source: -1483]" so numeric verification checks real claims instead of citation IDs
 * and rendered cards never leak raw internal IDs. Leaves real data like "($18,400)" or "-1483"
 * untouched outside citation contexts.
 */
export function stripInlineSourceRefs(text: string, sourceIds?: Iterable<string | number>): string {
  const idSet = new Set<string>();
  if (sourceIds) {
    for (const id of sourceIds) {
      const norm = String(id).trim().toLowerCase();
      if (norm) idSet.add(norm);
    }
  }
  const isRefToken = (token: string, hasLabel: boolean): boolean => {
    const clean = token.trim().replace(/^['"`]|['"`]$/g, '');
    if (!clean) return false;
    if (NAMED_INTERNAL_ID_RE.test(clean)) return true;
    const lower = clean.toLowerCase();
    if (hasLabel && /^-?\d+$/.test(clean)) return true;
    if (/^-\d+$/.test(clean) && idSet.has(lower)) return true;
    return false;
  };
  let out = text.replace(/(\(([^()]{1,120})\)|\[([^\[\]]{1,120})\])/g, (whole, _outer, parenBody?: string, bracketBody?: string) => {
    const rawBody = (parenBody ?? bracketBody ?? '').trim();
    if (!rawBody) return whole;
    const hasLabel = CITATION_LABEL_RE.test(rawBody);
    const body = rawBody.replace(CITATION_LABEL_RE, '').trim();
    if (!body) return whole;
    const tokens = body.split(/\s*(?:[,;]|\band\b|&)\s*/i).map((t) => t.trim()).filter(Boolean);
    if (tokens.length > 0 && tokens.every((t) => isRefToken(t, hasLabel))) return '';
    return whole;
  });
  out = out.replace(/\bsources?(?:\s*id)?s?\s*[:#]\s*(?:(?:caption|memory|web|comp|tbl|fig|doc|row)_\d+|-?\d+)(?:\s*(?:,|;|\band\b)\s*(?:(?:caption|memory|web|comp|tbl|fig|doc|row)_\d+|-?\d+))*/gi, '');
  out = out.replace(INLINE_NAMED_ID_RE, '');
  return out
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\(\s*[,;:\s]*\)|\[\s*[,;:\s]*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function extractNumbersNormalized(text: string): number[] {
  const out: number[] = [];
  // Collapse PDF-kerned spaced years like "2 0 2 6" -> "2026" and treat label-separator hyphens
  // like "Northwind Co. - $18,400" as punctuation instead of negative signs.
  const normalized = collapseKernedYears(text.replace(/\u2212/g, '-'))
    .replace(/(?<=[A-Za-z.)])\s+[-\u2013\u2014]\s+(?=[$€£₹]?\d)/g, ': ');
  const tokenRe = /(\()?\s*\+?\s*[$€£₹]?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*([KMB])?(?![A-Za-z])(\s*%?\s*\))?/gi;
  for (const match of normalized.matchAll(tokenRe)) {
    const start = match.index ?? 0;
    const rawNum = match[2];
    const numOffset = match[0].indexOf(rawNum);
    const prev = numOffset >= 0 ? (normalized[start + numOffset - 1] ?? '') : (normalized[start - 1] ?? '');
    const isRange = rawNum.startsWith('-') && /[A-Za-z0-9]/.test(prev);
    let value = Number((isRange ? rawNum.slice(1) : rawNum).replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    const suffix = match[3]?.toUpperCase();
    value *= suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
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
  return out;
}

function numberMatchesAny(want: number, pool: number[], allowAbsNegative = false): boolean {
  const tol = Math.abs(want) === 0 ? 0.01 : Math.abs(want) < 10 ? 0.05 : 0.5;
  return pool.some((got) => {
    if (Math.abs(got - want) <= Math.max(tol, Math.abs(want) * 1e-4)) return true;
    if (allowAbsNegative && want > 0 && got < 0) {
      return Math.abs(Math.abs(got) - want) <= Math.max(tol, Math.abs(want) * 1e-4);
    }
    return false;
  });
}

export function requestedYears(text: string): string[] {
  // Match fiscal/calendar years even with estimate/actual suffixes like FY2027E, 2026A, 2025F, 2024P, or kerned "2 0 2 6".
  return [...new Set([...collapseKernedYears(text).matchAll(/(?<![A-Za-z0-9])(?:FY\s*)?((?:19|20)\d{2})(?![0-9])/gi)].map((m) => m[1]))];
}

function requestedQuarters(question: string): string[] {
  const qs = [...question.matchAll(/(?<![A-Za-z0-9])Q([1-4])(?![0-9])/gi)].map((m) => `q${m[1]}`);
  const ord: Record<string, string> = { first: 'q1', second: 'q2', third: 'q3', fourth: 'q4' };
  for (const m of question.matchAll(/\b(first|second|third|fourth)\s+quarter\b/gi)) {
    qs.push(ord[m[1].toLowerCase()]);
  }
  return [...new Set(qs)];
}

export function verifyAgentDraft(input: {
  question: string;
  draft: AgentDraft;
  seenSources: Map<string, Source>;
  computations: Map<string, ComputationReceipt>;
  requestedChartType?: string;
  wantsChartOutput?: boolean;
  requiresPercent?: boolean;
  allowWebOnly?: boolean;
}): VerificationResult {
  const { question, draft, seenSources, computations } = input;
  const issues: VerifierIssue[] = [];

  if (draft.answerKind === 'refuse' || draft.answerKind === 'clarify') {
    return { ok: true, issues: [], citedSources: [] };
  }

  const citedSources: Source[] = [];
  const usedReceipts: ComputationReceipt[] = draft.computationIds
    .map((id) => computations.get(id))
    .filter((r): r is ComputationReceipt => Boolean(r));
  for (const rawId of draft.sourceIds) {
    const cleanId = String(rawId).trim().replace(/^(?:source(?:Id)?|id|ref|fact)[:\s#]+/i, '');
    const src = seenSources.get(cleanId) ?? seenSources.get(String(rawId).trim());
    if (src && !citedSources.some((s) => s.id === src.id)) {
      citedSources.push(src);
      continue;
    }
    const comp = computations.get(cleanId);
    if (comp && !usedReceipts.some((r) => r.id === comp.id)) {
      usedReceipts.push(comp);
    }
  }

  if (!citedSources.length && !usedReceipts.length && !input.allowWebOnly) {
    const received = draft.sourceIds.slice(0, 4).map(String).join(', ');
    issues.push({
      code: 'missing_citation',
      message: `Every factual answer must cite at least one valid sourceId returned by a tool, a computationId, or a caption_*/memory_* sourceId from contextSheet.${received ? ` Unrecognized sourceIds: [${received}].` : ''}`,
    });
  }

  const prose = [
    draft.title,
    draft.summary,
    ...draft.bullets,
    ...(draft.flowSteps ?? []),
    draft.insight?.headline ?? '',
    draft.insight?.summary ?? '',
    ...(draft.insight?.bullets ?? []),
  ].filter(Boolean).join(' ');

  if (!prose.trim() && !draft.chart && !draft.image) {
    issues.push({ code: 'empty_answer', message: 'The answer has no content, chart, or visual.' });
  }

  // Build authoritative numeric pool from cited sources + deterministic computation receipts
  const evidenceText = [
    ...citedSources.map((s) => `${s.name} ${s.effective_date ?? ''} ${s.location} ${s.content}`),
    ...usedReceipts.map((r) => r.summary),
  ].join(' ');
  const evidenceNumbers = [
    ...extractNumbersNormalized(evidenceText),
    ...usedReceipts.flatMap((r) => r.numbers),
    ...(draft.chart?.series.map((p) => p.value) ?? []),
    ...(draft.chart?.seriesGroups?.flatMap((g) => g.points.map((p) => p.value)) ?? []),
  ];
  // Check numbers appearing in prose/bullets/insight; strip inline citation IDs, formula "* 100" scale factors, and filenames
  const knownCitationIds = [...draft.sourceIds, ...draft.computationIds];
  const sanitizeForNumbers = (raw: string) =>
    stripInlineSourceRefs(raw, knownCitationIds)
      .replace(/(?:\*|×|\bx)\s*100\b/gi, '')
      .replace(/\b[\w.-]+\.(?:csv|xlsx|pdf|docx|pptx|txt|md)\b/gi, '');
  const assertedText = sanitizeForNumbers([draft.summary, ...draft.bullets, draft.insight?.headline ?? '', draft.insight?.summary ?? ''].join(' '));
  const questionNums = new Set(extractNumbersNormalized(question));
  // Check numbers sentence-by-sentence so positive magnitudes like "DSO reduced by 26 days"
  // match "-26 days" in the cited source without weakening sign checks on growth/gain sentences.
  const segments = [draft.summary, ...draft.bullets, draft.insight?.headline ?? '', draft.insight?.summary ?? '']
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map(sanitizeForNumbers)
    .filter(Boolean);
  const unsupported: number[] = [];
  for (const seg of segments) {
    const allowsAbs = REDUCTION_CUE.test(seg);
    for (const num of extractNumbersNormalized(seg)) {
      if (!questionNums.has(num) && !numberMatchesAny(num, evidenceNumbers, allowsAbs)) {
        unsupported.push(num);
      }
    }
  }
  if (assertedText && unsupported.length > 0 && (citedSources.length > 0 || usedReceipts.length > 0)) {
    issues.push({
      code: 'unsupported_number',
      message: `These numbers are absent from cited sources and computation receipts: ${[...new Set(unsupported)].slice(0, 6).join(', ')}. Either remove them, cite the exact supporting sourceId, or compute them via query_table.`,
    });
  }

  // Period / year coverage guard (fixes PR #8's "headcount in 2024" -> undated row bug!)
  const chartLabels = (draft.chart?.series ?? []).map((p) => p.label).join(' ');
  const askedYears = requestedYears(question);
  if (askedYears.length > 0 && citedSources.length > 0) {
    const corpusYears = new Set(requestedYears(`${evidenceText} ${chartLabels} ${citedSources.map((s) => `${s.name} ${s.effective_date ?? ''}`).join(' ')}`));
    const missingYears = askedYears.filter((y) => !corpusYears.has(y));
    if (missingYears.length > 0) {
      issues.push({
        code: 'period_mismatch',
        message: `The question asks about year ${missingYears.join(', ')}, which does not appear in the cited evidence. Search specifically for ${missingYears.join(', ')} or refuse with answerKind="refuse" — never substitute an undated or different-year value.`,
      });
    }
  }
  const askedQuarters = requestedQuarters(question);
  if (askedQuarters.length > 0 && citedSources.length > 0) {
    const evLower = `${evidenceText} ${chartLabels} ${citedSources.map((s) => s.location).join(' ')}`.toLowerCase();
    const missingQs = askedQuarters.filter((q) => {
      const n = q[1];
      const months = n === '1' ? /\b(jan|feb|mar)/i : n === '2' ? /\b(apr|may|jun)/i : n === '3' ? /\b(jul|aug|sep)/i : /\b(oct|nov|dec)/i;
      return !new RegExp(`(?<![a-z0-9])q${n}(?![0-9])`, 'i').test(evLower) && !months.test(evLower);
    });
    if (missingQs.length > 0) {
      issues.push({
        code: 'period_mismatch',
        message: `The question asks about ${missingQs.map((q) => q.toUpperCase()).join(', ')}, which is missing from cited evidence. Search for it or refuse honestly.`,
      });
    }
  }

  // Estimate-only guard (fixes Uber-style "raise a few million" -> invented bars/exact number)
  const precisionAsk = /\b(exact(?:ly)?|precise|specific (?:amount|figure|number)|how much exactly)\b/i.test(question);
  if (precisionAsk && citedSources.length && citedSources.every((s) => approx.test(s.content)) &&
      !/\b(no exact|not (?:given|stated|specified|available)|estimate only|approximately|roughly|a few)\b/i.test(draft.summary)) {
    issues.push({
      code: 'invented_estimate',
      message: 'The cited sources contain only an estimate. State explicitly that no exact figure is given.',
    });
  }

  // Unit & chart guards
  if (input.wantsChartOutput && draft.answerKind === 'cropped_figure' && !/\b(original|screenshot|photo|meme|diagram|logo)\b/i.test(question)) {
    issues.push({
      code: 'full_page_for_chart',
      message: 'A chart was requested — return answerKind="chart" with verified data series instead of a screenshot/cropped figure.',
    });
  }
  if (draft.chart) {
    const parsed = vaultChartSchema.safeParse(draft.chart);
    if (!parsed.success) {
      issues.push({
        code: 'chart_invalid',
        message: `Chart failed schema validation: ${parsed.error.issues[0]?.message ?? 'invalid chart'}.`,
      });
    } else {
      if (input.requiresPercent && draft.chart.unit !== '%') {
        issues.push({
          code: 'unit_mismatch',
          message: 'A percentage/margin series was requested, but the chart unit is not "%". Use query_table with op="ratio" to compute percentages in code.',
        });
      }
      if (
        input.requestedChartType &&
        input.requestedChartType !== 'auto' &&
        !(input.requestedChartType === 'bar' && draft.chart.type === 'horizontal') &&
        draft.chart.type !== input.requestedChartType
      ) {
        issues.push({
          code: 'chart_type_mismatch',
          message: `The user requested a "${input.requestedChartType}" chart, but the draft emitted "${draft.chart.type}".`,
        });
      }
    }
  } else if (input.requiresPercent && input.wantsChartOutput) {
    issues.push({
      code: 'unit_mismatch',
      message: 'A percentage/margin chart was requested. Compute the ratio via query_table (op="ratio") or refuse if inputs are missing.',
    });
  }

  // Sanity check that question subject tokens overlap at least partially when citing documents
  const qTerms = searchTerms(question).filter((t) => t.length >= 4 && !/^(what|when|where|explain|summarize|compare|chart|graph|show|tell|about|this|that|from|with|have|does|will|would|could|please)$/.test(t));
  if (qTerms.length && !citedSources.length && usedReceipts.length) {
    // Receipts supply citations automatically in presenter
  }

  return { ok: issues.length === 0, issues, citedSources };
}
