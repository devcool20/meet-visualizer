import { z } from 'zod';
import { chooseVaultChart, type VaultChart, type VaultChartPreference, type VaultChartType } from '@stash/card-spec';
import type { Source } from '../answer.js';
import { parseNumericText, tableUnit, type FigureArtifact } from '../artifacts.js';
import { buildChartFromFigure, calculateTablePercentage, inferChartPreferenceFromQuestion, wantsChart } from '../data-engine.js';
import { searchPublicWeb } from '../../generation/web-search.js';
import type { ToolDefinition } from '../../generation/provider.js';
import type { AgentStore, StoredTableData } from './store.js';
import { extractNumbersNormalized, type AgentDraft, type ComputationReceipt } from './verifier.js';

export type AgentProgressStage =
  | 'mapping'
  | 'searching'
  | 'reading_table'
  | 'checking_figure'
  | 'computing'
  | 'verifying'
  | 'recovering';

export interface ToolRuntimeState {
  store?: AgentStore;
  question: string;
  chartPreference: VaultChartPreference;
  allowedDocumentIds?: string[];
  allowWeb: boolean;
  deadline: number;
  seenSources: Map<string, Source>;
  webSources: Map<string, { title: string; url: string; excerpt: string }>;
  computations: Map<string, ComputationReceipt>;
  figures: Map<string, { row: Source; figure: FigureArtifact }>;
  onProgress?: (stage: AgentProgressStage, detail?: string) => void;
  finalDraft?: AgentDraft;
  toolTrace: Array<{ name: string; ok: boolean; ms: number; note?: string }>;
}

const TOOL_DEFS_BASE: ToolDefinition[] = [
  {
    name: 'get_vault_map',
    description: 'List every ready document in the active vault with summary, effectiveDate, priority, metrics, periods, table count, and figure count.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'get_doc_map',
    description: 'Inspect one document structure: headings, page/slide synopses, relational tables (IDs, headers, units, basis, row counts), and figures.',
    parameters: {
      type: 'object',
      properties: { docId: { type: 'string', description: 'Document ID or filename from the context sheet.' } },
      required: ['docId'],
    },
  },
  {
    name: 'search_evidence',
    description: 'Hybrid semantic + keyword search across authorized vault documents. Rewrite synonyms (e.g., search "net income EBITDA operating profit" for "profits") or split multi-part questions into parallel calls.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        docIds: { type: 'array', items: { type: 'string' }, description: 'Optional subset of document IDs.' },
        artifactTypes: {
          type: 'array',
          items: { type: 'string', enum: ['doc_overview', 'text_passage', 'structured_table', 'extracted_figure', 'atomic_fact'] },
        },
        limit: { type: 'integer', minimum: 1, maximum: 24 },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_facts',
    description: 'Semantic + exact lookup on extracted atomic facts with metric, value, unit, period, entity, effectiveDate, and priority for conflict resolution.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        period: { type: 'string' },
        entity: { type: 'string' },
        docIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_pages',
    description: 'Read full text, tables, footnotes, and visual synopses for up to 4 specific pages of a document (great for checking surrounding context or adjacent slides).',
    parameters: {
      type: 'object',
      properties: {
        docId: { type: 'string' },
        pages: { type: 'array', items: { type: 'integer', minimum: 1 }, maxItems: 4 },
      },
      required: ['docId', 'pages'],
    },
  },
  {
    name: 'query_table',
    description: 'Run deterministic calculations over ALL rows (up to 2,500) of a table using tableId from the context sheet or get_doc_map. Use op="raw" (with orientation="columns" for wide period-column tables) to read row values, group_sum/group_avg/sum/avg/min/max for aggregations, or ratio with joinTable for two-table percentage joins. For arbitrary row-to-row math (margins, deltas, growth %), call compute after reading rows.',
    parameters: {
      type: 'object',
      properties: {
        tableId: { type: 'string' },
        op: { type: 'string', enum: ['raw', 'sum', 'avg', 'min', 'max', 'count', 'difference', 'percent_change', 'group_sum', 'group_avg', 'ratio'] },
        labelColumn: { type: 'string' },
        valueColumns: { type: 'array', items: { type: 'string' } },
        groupBy: { type: 'string' },
        filters: {
          type: 'array',
          items: {
            type: 'object',
            properties: { column: { type: 'string' }, match: { type: 'string' } },
            required: ['column', 'match'],
          },
        },
        orientation: { type: 'string', enum: ['rows', 'columns'] },
        sort: { type: 'string', enum: ['none', 'asc', 'desc'] },
        topN: { type: 'integer', minimum: 1, maximum: 40 },
        chartType: { type: 'string', enum: ['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'radar', 'radial', 'composed', 'table'] },
        partsOfWhole: { type: 'boolean' },
        title: { type: 'string' },
        joinTable: {
          type: 'object',
          properties: {
            tableId: { type: 'string' },
            numeratorKey: { type: 'string' },
            numeratorMeasure: { type: 'string' },
            denominatorKey: { type: 'string' },
            denominatorMeasure: { type: 'string' },
          },
          required: ['tableId', 'numeratorKey', 'numeratorMeasure', 'denominatorKey', 'denominatorMeasure'],
        },
      },
      required: ['tableId', 'op'],
    },
  },
  {
    name: 'inspect_figure',
    description: 'Inspect an extracted figure or chart panel by ID (e.g. fig_123 or "Figure 6"). Returns verified series data; triggers a targeted Vision reread if confidence is low or series are missing.',
    parameters: {
      type: 'object',
      properties: {
        figureId: { type: 'string' },
        question: { type: 'string' },
      },
      required: ['figureId'],
    },
  },
  {
    name: 'compute',
    description: 'Safely evaluate exact arithmetic expressions (e.g., "(150000 - 100000) / 100000 * 100", "520000 - 175000") using numbers already retrieved from vault tools. Never do mental arithmetic — call compute and cite its computationId.',
    parameters: {
      type: 'object',
      properties: {
        expressions: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Short label for the derived metric.' },
              expr: { type: 'string', description: 'Arithmetic using +, -, *, /, parentheses, and retrieved numbers only.' },
              unit: { type: 'string', description: 'Optional unit such as "$", "%", or "x".' },
            },
            required: ['label', 'expr'],
          },
        },
        sourceIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional sourceIds supporting the operands.',
        },
      },
      required: ['expressions'],
    },
  },
  {
    name: 'finish_answer',
    description: 'Submit the final grounded answer draft for deterministic verification and card rendering. Always call this once evidence is ready — or with answerKind="refuse" if the requested period/entity/fact is absent from the vault.',
    parameters: {
      type: 'object',
      properties: {
        answerKind: { type: 'string', enum: ['metric', 'comparison', 'chart', 'flow', 'narrative', 'cropped_figure', 'clarify', 'refuse'] },
        title: { type: 'string', description: 'Short card header (<= 60 chars).' },
        summary: { type: 'string', description: 'Crisp direct answer (<= 320 chars), no filler.' },
        bullets: { type: 'array', items: { type: 'string' }, description: 'Up to 6 concise factual bullets without numeric prefixes.' },
        sourceIds: { type: 'array', items: { type: 'string' }, description: 'Exact string or numeric source IDs returned by tools.' },
        computationIds: { type: 'array', items: { type: 'string' }, description: 'computationId values returned by query_table / inspect_figure / build_chart.' },
        chartComputationId: { type: 'string', description: 'Optional computationId whose chart should be rendered on the card.' },
        imageFigureId: { type: 'string', description: 'Only for answerKind="cropped_figure" when original photo/meme/diagram is requested.' },
        flowSteps: { type: 'array', items: { type: 'string' }, description: 'Ordered process/flow steps (for answerKind="flow", 2..8 items).' },
        insight: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Concrete numeric takeaway <= 55 chars.' },
            summary: { type: 'string', description: '1 crisp sentence <= 115 chars.' },
            bullets: { type: 'array', items: { type: 'string' } },
            caveat: { type: 'string', description: 'Short scope/forecast/estimate note <= 75 chars.' },
          },
          required: ['headline', 'summary'],
        },
        refusalReason: { type: 'string' },
        conflictNote: { type: 'string', description: 'Optional 1-line conflict note when two files disagree (e.g., "pricing-2026.csv ($99) overrides pricing-2025.csv ($79)").' },
      },
      required: ['answerKind', 'title', 'summary', 'bullets', 'sourceIds'],
    },
  },
];

const BUILD_CHART_TOOL_DEF: ToolDefinition = {
  name: 'build_chart',
  description: 'Build a verified interactive chart from retrieved text/lists when no structured_table or extracted_figure covers the question (e.g. graphing skills, features, milestones, or prose metrics by category). Use countedCategories to count verbatim items found in cited sourceId text, or numericSeries for verbatim numbers found in cited sourceIds.',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short chart title (<= 80 chars).' },
      chartType: { type: 'string', enum: ['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'radar', 'radial', 'composed'] },
      unit: { type: 'string', description: 'Optional unit such as "skills", "items", "%", "$", or "count".' },
      partsOfWhole: { type: 'boolean' },
      countedCategories: {
        type: 'array',
        maxItems: 16,
        description: 'Each category value is computed deterministically as the count of unique verbatim items found in the cited sourceId.',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            items: { type: 'array', items: { type: 'string' } },
            sourceId: { type: 'string' },
          },
          required: ['label', 'items', 'sourceId'],
        },
      },
      numericSeries: {
        type: 'array',
        maxItems: 24,
        description: 'Each value must appear verbatim in the cited sourceId or a prior computation receipt.',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            value: { type: 'number' },
            sourceId: { type: 'string' },
          },
          required: ['label', 'value', 'sourceId'],
        },
      },
    },
    required: ['title'],
  },
};

const WEB_TOOL_DEF: ToolDefinition = {
  name: 'search_web',
  description: 'Search the public web for live or general facts NOT in the private vault. Never mix web claims with private vault citations.',
  parameters: {
    type: 'object',
    properties: { query: { type: 'string' } },
    required: ['query'],
  },
};

export function getAgentTools(opts: { hasVault: boolean; allowWeb: boolean; includeBuildChart?: boolean }): ToolDefinition[] {
  const baseFinish = TOOL_DEFS_BASE.find((t) => t.name === 'finish_answer')!;
  const finish: ToolDefinition = opts.includeBuildChart
    ? {
        ...baseFinish,
        parameters: {
          ...baseFinish.parameters,
          properties: {
            ...(baseFinish.parameters.properties as Record<string, unknown>),
            chartData: {
              ...BUILD_CHART_TOOL_DEF.parameters,
              description: 'Optional inline verified chart payload so text/list charts complete in 1 turn without a separate build_chart call.',
            },
          },
        },
      }
    : baseFinish;
  const extra: ToolDefinition[] = [];
  if (opts.includeBuildChart) extra.push(BUILD_CHART_TOOL_DEF);
  if (opts.allowWeb) extra.push(WEB_TOOL_DEF);
  if (!opts.hasVault) {
    return [...extra, finish];
  }
  return [...TOOL_DEFS_BASE.slice(0, -1), ...extra, finish];
}

const queryTableSchema = z.object({
  tableId: z.string().min(1),
  op: z.enum(['raw', 'sum', 'avg', 'min', 'max', 'count', 'difference', 'percent_change', 'group_sum', 'group_avg', 'ratio']),
  labelColumn: z.string().optional(),
  valueColumns: z.array(z.string()).optional(),
  groupBy: z.string().optional(),
  filters: z.array(z.object({ column: z.string(), match: z.string() })).optional(),
  orientation: z.enum(['rows', 'columns']).optional(),
  sort: z.enum(['none', 'asc', 'desc']).optional(),
  topN: z.number().int().min(1).max(40).optional(),
  chartType: z.enum(['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'radar', 'radial', 'composed', 'table']).optional(),
  partsOfWhole: z.boolean().optional(),
  title: z.string().optional(),
  joinTable: z.object({
    tableId: z.string(),
    numeratorKey: z.string(),
    numeratorMeasure: z.string(),
    denominatorKey: z.string(),
    denominatorMeasure: z.string(),
  }).optional(),
});

const buildChartSchema = z.object({
  title: z.string().min(1).max(115),
  chartType: z.enum(['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'radar', 'radial', 'composed']).optional(),
  unit: z.string().max(24).optional(),
  partsOfWhole: z.boolean().optional(),
  countedCategories: z.array(z.object({
    label: z.string().min(1).max(60),
    items: z.array(z.string().min(1).max(80)).min(1).max(40),
    sourceId: z.union([z.string(), z.number()]).optional(),
  })).min(2).max(16).optional(),
  numericSeries: z.array(z.object({
    label: z.string().min(1).max(60),
    value: z.number().finite(),
    sourceId: z.union([z.string(), z.number()]).optional(),
  })).min(2).max(24).optional(),
});

function normMatchText(s: string): string {
  return s.toLowerCase().replace(/[.,;:!?'"`()\[\]]/g, '').replace(/\s+/g, ' ').trim();
}

function buildVerifiedChartReceipt(
  rawArgs: unknown,
  state: ToolRuntimeState,
): { ok: true; receipt: ComputationReceipt; sourceIds: string[] } | { ok: false; error: string } {
  const parsed = buildChartSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return { ok: false, error: `Invalid build_chart args: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}` };
  }
  const points: Array<{ label: string; value: number }> = [];
  const usedSources: Source[] = [];
  const pushUsed = (src: Source) => {
    if (!usedSources.some((s) => s.id === src.id)) usedSources.push(src);
  };
  const allSeen = [...new Map([...state.seenSources.values()].map((s) => [s.id, s])).values()];
  const detailParts: string[] = [];

  if (parsed.data.countedCategories?.length) {
    for (const cat of parsed.data.countedCategories) {
      const unique = [...new Map(cat.items.map((item) => [normMatchText(item), item.trim()])).entries()].filter(([k]) => Boolean(k));
      if (!unique.length) return { ok: false, error: `Category "${cat.label}" has no valid items.` };
      const cleanId = cat.sourceId !== undefined ? String(cat.sourceId).trim().replace(/^(?:source(?:Id)?|id|ref|fact)[:\s#]+/i, '') : '';
      const explicitSrc = cleanId ? state.seenSources.get(cleanId) : undefined;
      const matchesAll = (src: Source) => {
        const hay = normMatchText(`${src.location} ${src.content}`);
        return unique.every(([k]) => hay.includes(k));
      };
      const resolved = explicitSrc && matchesAll(explicitSrc) ? explicitSrc : allSeen.find(matchesAll);
      if (!resolved) {
        const checkSrc = explicitSrc ?? allSeen[0];
        const hay = checkSrc ? normMatchText(`${checkSrc.location} ${checkSrc.content}`) : '';
        const missing = unique.filter(([k]) => !hay.includes(k)).map(([, orig]) => orig);
        return {
          ok: false,
          error: `Items for "${cat.label}" not found verbatim in retrieved sources: ${missing.slice(0, 5).join(', ')}. Include only verbatim items from retrieved text.`,
        };
      }
      points.push({ label: cat.label.trim().slice(0, 60), value: unique.length });
      detailParts.push(`${cat.label.trim()}=${unique.length}`);
      pushUsed(resolved);
    }
  } else if (parsed.data.numericSeries?.length) {
    const compNums = [...state.computations.values()].flatMap((r) => [...r.numbers, ...extractNumbersNormalized(r.summary)]);
    for (const pt of parsed.data.numericSeries) {
      const cleanId = pt.sourceId !== undefined ? String(pt.sourceId).trim().replace(/^(?:source(?:Id)?|id|ref|fact)[:\s#]+/i, '') : '';
      const explicitSrc = cleanId ? state.seenSources.get(cleanId) : undefined;
      const hasVal = (src: Source) => poolMatches(pt.value, [...extractNumbersNormalized(`${src.location} ${src.content}`), ...compNums]);
      const resolved = explicitSrc && hasVal(explicitSrc) ? explicitSrc : allSeen.find(hasVal);
      if (!resolved) {
        return { ok: false, error: `Value ${pt.value} for "${pt.label}" was not found in retrieved sources or computation receipts.` };
      }
      points.push({ label: pt.label.trim().slice(0, 60), value: pt.value });
      detailParts.push(`${pt.label.trim()}=${fmt(pt.value, parsed.data.unit)}`);
      pushUsed(resolved);
    }
  } else {
    return { ok: false, error: 'Provide either countedCategories (>=2) or numericSeries (>=2).' };
  }

  const unit = parsed.data.unit?.trim() || (parsed.data.countedCategories?.length ? 'items' : undefined);
  const requestedPref = inferChartPreferenceFromQuestion(state.question, state.chartPreference);
  const rec: VaultChartType = parsed.data.chartType
    ? parsed.data.chartType
    : points.length > 5 || points.some((p) => p.label.length > 14)
      ? 'horizontal'
      : 'bar';
  const chart = chooseVaultChart(
    points,
    parsed.data.title.trim().slice(0, 115),
    unit,
    requestedPref,
    rec,
    parsed.data.partsOfWhole === true,
  );
  const compId = `comp_${state.computations.size + 1}`;
  const summary = `${parsed.data.title.trim()}: ${detailParts.join(', ')}`;
  const primary = usedSources[0];
  const receipt: ComputationReceipt = {
    id: compId,
    op: 'build_chart',
    tableId: 'build_chart',
    tableTitle: parsed.data.title.trim(),
    location: primary?.location ?? 'Vault evidence',
    documentName: primary?.name ?? 'Vault',
    numbers: points.map((p) => p.value),
    summary,
    chart,
    sourceIds: usedSources.map((s) => s.id),
  };
  state.computations.set(compId, receipt);
  return { ok: true, receipt, sourceIds: usedSources.map((s) => String(s.id)) };
}

const computeSchema = z.object({
  expressions: z.array(z.object({
    label: z.string().min(1).max(80),
    expr: z.string().min(1).max(200),
    unit: z.string().max(16).optional(),
  })).min(1).max(8),
  sourceIds: z.array(z.union([z.string(), z.number()])).max(16).optional(),
});

/**
 * Strict recursive-descent arithmetic evaluator (+, -, *, /, parentheses, unary -).
 * Never uses eval/Function. Collects every numeric literal so callers can verify
 * that each operand came from retrieved vault evidence.
 */
function evalArithmetic(raw: string): { value: number; literals: number[] } | { error: string } {
  const src = raw
    .replace(/\u2212/g, '-')
    .replace(/[$€£₹,]/g, '')
    .replace(/(\d)%/g, '$1')
    .trim();
  if (!src || /[^0-9+\-*/().\s]/.test(src)) {
    return { error: `Unsupported characters in expression "${raw}". Use only numbers, +, -, *, /, and parentheses.` };
  }
  let pos = 0;
  const literals: number[] = [];
  const skipWs = () => { while (pos < src.length && /\s/.test(src[pos])) pos++; };
  const parseExpr = (): number => {
    let val = parseTerm();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '+') { pos++; val += parseTerm(); }
      else if (ch === '-') { pos++; val -= parseTerm(); }
      else break;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    for (;;) {
      skipWs();
      const ch = src[pos];
      if (ch === '*') { pos++; val *= parseFactor(); }
      else if (ch === '/') {
        pos++;
        const rhs = parseFactor();
        if (rhs === 0) throw new Error('Division by zero');
        val /= rhs;
      } else break;
    }
    return val;
  };
  const parseFactor = (): number => {
    skipWs();
    if (src[pos] === '+') { pos++; return parseFactor(); }
    if (src[pos] === '-') { pos++; return -parseFactor(); }
    if (src[pos] === '(') {
      pos++;
      const val = parseExpr();
      skipWs();
      if (src[pos] !== ')') throw new Error('Missing closing parenthesis');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < src.length && /[0-9.]/.test(src[pos])) pos++;
    if (pos === start) throw new Error(`Unexpected token at position ${pos}`);
    const num = Number(src.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number literal');
    literals.push(num);
    return num;
  };
  try {
    const value = parseExpr();
    skipWs();
    if (pos < src.length) return { error: `Unexpected trailing syntax in "${raw}".` };
    if (!Number.isFinite(value)) return { error: `Expression "${raw}" did not produce a finite number.` };
    return { value, literals };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid arithmetic expression' };
  }
}

function poolMatches(want: number, pool: number[]): boolean {
  const tol = Math.abs(want) === 0 ? 0.01 : Math.abs(want) < 10 ? 0.05 : 0.5;
  return pool.some((got) => Math.abs(got - want) <= Math.max(tol, Math.abs(want) * 1e-4));
}

const finishSchema = z.object({
  answerKind: z.enum(['metric', 'comparison', 'chart', 'flow', 'narrative', 'cropped_figure', 'clarify', 'refuse']),
  title: z.string().min(1).max(160),
  summary: z.string().max(1200).default(''),
  bullets: z.array(z.string().max(500)).max(8).default([]),
  sourceIds: z.array(z.union([z.string(), z.number()])).max(24).default([]),
  computationIds: z.array(z.string()).max(8).default([]),
  chartComputationId: z.string().optional(),
  imageFigureId: z.string().optional(),
  flowSteps: z.array(z.string().max(180)).max(8).optional(),
  insight: z.object({
    headline: z.string().max(160),
    summary: z.string().max(400),
    bullets: z.array(z.string().max(180)).max(4).optional(),
    caveat: z.string().max(180).optional(),
  }).optional(),
  conflictNote: z.string().max(220).optional(),
  refusalReason: z.string().max(360).optional(),
  chartData: buildChartSchema.optional(),
});

function numericCell(table: StoredTableData, row: Record<string, string | number>, col: string, rowIdx: number): { value?: number; unit?: string } {
  const raw = row[col];
  if (raw === undefined || raw === null || raw === '') return {};
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { value: raw, unit: tableUnit(table, row, col, rowIdx) };
  }
  const parsed = parseNumericText(String(raw));
  return { value: parsed.value, unit: parsed.unit ?? tableUnit(table, row, col, rowIdx) };
}

function matchHeader(headers: string[], candidate?: string): string | undefined {
  if (!candidate) return undefined;
  const target = candidate.trim().toLowerCase();
  return (
    headers.find((h) => h.toLowerCase() === target) ??
    headers.find((h) => h.toLowerCase().includes(target))
  );
}

function fmt(val: number, unit?: string): string {
  const rounded = Number(val.toFixed(4));
  const abs = Math.abs(rounded);
  const str = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(abs);
  const sign = rounded < 0 ? '-' : '';
  if (unit && /^[$€£₹]$/.test(unit)) return `${sign}${unit}${str}`;
  if (unit === '%') return `${sign}${str}%`;
  return unit ? `${sign}${str} ${unit}` : `${sign}${str}`;
}

function registerTableSource(state: ToolRuntimeState, table: StoredTableData, locationOverride: string, summaryText: string): number {
  const syntheticId = 900_000 + state.seenSources.size + 1;
  const src: Source = {
    id: syntheticId,
    document_id: table.documentId,
    name: table.documentName,
    location: locationOverride,
    content: summaryText.slice(0, 1200),
    effective_date: table.effectiveDate ?? null,
    source_priority: table.sourcePriority ?? 0,
  };
  state.seenSources.set(String(syntheticId), src);
  return syntheticId;
}

function executeDeterministicTable(
  args: z.infer<typeof queryTableSchema>,
  table: StoredTableData,
  joinTable: StoredTableData | null,
  state: ToolRuntimeState,
): ComputationReceipt | { error: string } {
  const compId = `comp_${state.computations.size + 1}`;
  const requestedPref = args.chartType && args.chartType !== 'table'
    ? args.chartType
    : inferChartPreferenceFromQuestion(state.question, state.chartPreference);

  // Cross-table ratio / margin computation
  if (args.op === 'ratio') {
    if (!args.joinTable || !joinTable) return { error: 'op="ratio" requires joinTable with a valid tableId.' };
    const ratio = calculateTablePercentage(
      { table, key: args.joinTable.numeratorKey, measure: args.joinTable.numeratorMeasure },
      { table: joinTable, key: args.joinTable.denominatorKey, measure: args.joinTable.denominatorMeasure },
    );
    if (!ratio) return { error: 'Tables have incompatible units, duplicate keys, or mismatched basis/qualification.' };
    const chart = ratio.points.length >= 2
      ? chooseVaultChart(ratio.points, args.title || 'Derived percentage', '%', requestedPref === 'pie' || requestedPref === 'donut' ? 'horizontal' : requestedPref, 'bar', false)
      : undefined;
    const srcA = registerTableSource(state, table, table.location, `${table.title}: ${args.joinTable.numeratorMeasure}`);
    const srcB = joinTable.tableId === table.tableId
      ? srcA
      : registerTableSource(state, joinTable, joinTable.location, `${joinTable.title}: ${args.joinTable.denominatorMeasure}`);
    const summary = ratio.points.map((p) => `${p.label}: ${fmt(p.value, '%')}`).join(', ') +
      (ratio.omitted ? ` (${ratio.omitted} unmatched/incompatible rows omitted)` : '');
    return {
      id: compId,
      op: 'ratio',
      tableId: table.tableId,
      tableTitle: args.title || table.title,
      location: table.location,
      documentName: table.documentName,
      numbers: ratio.points.map((p) => p.value),
      summary,
      chart,
      sourceIds: [...new Set([srcA, srcB])],
      omitted: ratio.omitted,
      basis: table.basis,
    };
  }

  // Row filtering while keeping original 1-based row numbers for precise citations
  let indexedRows = table.rows.map((row, idx) => ({ row, idx, rowNum: idx + 2 }));
  if (args.filters?.length) {
    for (const f of args.filters) {
      const col = matchHeader(table.headers, f.column);
      if (!col) return { error: `Column "${f.column}" not found. Available: ${table.headers.join(', ')}` };
      const needle = f.match.trim().toLowerCase();
      indexedRows = indexedRows.filter(({ row }) => String(row[col] ?? '').toLowerCase().includes(needle));
    }
  }
  if (!indexedRows.length) return { error: 'No rows matched the filter criteria.' };

  const location = indexedRows.length === 1
    ? `${table.location.replace(/ · Row \d+$/, '')} · Row ${indexedRows[0].rowNum}`
    : table.location;

  if (args.op === 'count') {
    const srcId = registerTableSource(state, table, location, `${table.title}: ${indexedRows.length} matching rows`);
    return {
      id: compId,
      op: 'count',
      tableId: table.tableId,
      tableTitle: args.title || table.title,
      location,
      documentName: table.documentName,
      numbers: [indexedRows.length],
      summary: `Row count: ${indexedRows.length}`,
      sourceIds: [srcId],
      basis: table.basis,
    };
  }

  const labelCol = matchHeader(table.headers, args.labelColumn) ?? table.headers[0];
  const orient = args.orientation ?? 'rows';

  // Grouped aggregation (e.g., sum/avg Revenue by Region across 2,500 rows)
  if ((args.op === 'group_sum' || args.op === 'group_avg') && (args.groupBy || labelCol)) {
    const gCol = matchHeader(table.headers, args.groupBy) ?? labelCol;
    const valCol = matchHeader(table.headers, args.valueColumns?.[0]) ?? table.headers.find((h) => h !== gCol);
    if (!valCol) return { error: 'No numeric valueColumn specified.' };
    const buckets = new Map<string, { sum: number; count: number; unit?: string }>();
    for (const item of indexedRows) {
      const g = String(item.row[gCol] ?? '').trim();
      const { value, unit } = numericCell(table, item.row, valCol, item.idx);
      if (!g || value === undefined) continue;
      const prev = buckets.get(g) ?? { sum: 0, count: 0, unit };
      prev.sum += value;
      prev.count += 1;
      if (!prev.unit && unit) prev.unit = unit;
      buckets.set(g, prev);
    }
    let pts = [...buckets.entries()].map(([label, b]) => ({
      label: label.slice(0, 120),
      value: Number((args.op === 'group_avg' ? b.sum / b.count : b.sum).toFixed(4)),
      unit: b.unit,
    }));
    if (args.sort === 'asc') pts.sort((a, b) => a.value - b.value);
    else if (args.sort === 'desc' || !args.sort) pts.sort((a, b) => b.value - a.value);
    if (args.topN) pts = pts.slice(0, args.topN);
    if (!pts.length) return { error: `No numeric values found in column "${valCol}".` };
    const unit = pts.find((p) => p.unit)?.unit;
    const chart = pts.length >= 2
      ? chooseVaultChart(pts.map(({ label, value }) => ({ label, value })), args.title || `${valCol} by ${gCol}`, unit, requestedPref, pts.length > 5 ? 'horizontal' : 'bar', args.partsOfWhole === true)
      : undefined;
    const summary = `${pts.map((p) => `${p.label}: ${fmt(p.value, unit)}`).join(', ')} (${indexedRows.length} rows analyzed)`;
    const srcId = registerTableSource(state, table, location, `${table.title} (${args.op} ${valCol} by ${gCol}): ${summary}`);
    return {
      id: compId,
      op: args.op,
      tableId: table.tableId,
      tableTitle: args.title || `${valCol} by ${gCol}`,
      location,
      documentName: table.documentName,
      numbers: pts.map((p) => p.value),
      summary,
      chart,
      sourceIds: [srcId],
      basis: table.basis,
    };
  }

  // Wide-table (columns = periods) or tall-table extraction
  const valCols = (args.valueColumns?.length ? args.valueColumns : table.headers.slice(1))
    .map((c) => matchHeader(table.headers, c))
    .filter((c): c is string => Boolean(c));
  if (!valCols.length) return { error: `No matching valueColumns. Available: ${table.headers.join(', ')}` };

  const seriesGroups: Array<{ name: string; unit?: string; points: Array<{ label: string; value: number }> }> = [];
  if (orient === 'columns') {
    for (const item of indexedRows.slice(0, 5)) {
      const pts: Array<{ label: string; value: number }> = [];
      let rowUnit: string | undefined;
      for (const col of valCols) {
        const { value, unit } = numericCell(table, item.row, col, item.idx);
        if (value !== undefined) {
          pts.push({ label: col, value });
          if (!rowUnit && unit) rowUnit = unit;
        }
      }
      if (pts.length) {
        seriesGroups.push({
          name: String(item.row[labelCol] ?? table.title).slice(0, 64),
          ...(rowUnit ? { unit: rowUnit } : {}),
          points: pts,
        });
      }
    }
  } else {
    for (const col of valCols.slice(0, 5)) {
      const pts: Array<{ label: string; value: number }> = [];
      let colUnit: string | undefined;
      for (const item of indexedRows) {
        const label = String(item.row[labelCol] ?? '').trim();
        const { value, unit } = numericCell(table, item.row, col, item.idx);
        if (label && value !== undefined) {
          pts.push({ label: label.slice(0, 120), value });
          if (!colUnit && unit) colUnit = unit;
        }
      }
      if (pts.length) seriesGroups.push({ name: col.slice(0, 64), ...(colUnit ? { unit: colUnit } : {}), points: pts });
    }
  }
  if (!seriesGroups.length || !seriesGroups[0].points.length) {
    return { error: 'No numeric series matched the requested columns/rows.' };
  }

  // Scalar aggregations
  if (['sum', 'avg', 'min', 'max', 'difference', 'percent_change'].includes(args.op)) {
    const results: string[] = [];
    const numbers: number[] = [];
    for (const g of seriesGroups) {
      const vals = g.points.map((p) => p.value);
      let computed: number;
      let unit = g.unit;
      if (args.op === 'sum') computed = vals.reduce((a, b) => a + b, 0);
      else if (args.op === 'avg') computed = vals.reduce((a, b) => a + b, 0) / vals.length;
      else if (args.op === 'min') computed = Math.min(...vals);
      else if (args.op === 'max') computed = Math.max(...vals);
      else if (args.op === 'difference') {
        if (vals.length < 2) return { error: 'difference requires at least 2 points.' };
        computed = vals[vals.length - 1] - vals[0];
      } else {
        if (vals.length < 2 || vals[0] === 0) return { error: 'percent_change requires at least 2 points with non-zero start.' };
        computed = ((vals[vals.length - 1] - vals[0]) / Math.abs(vals[0])) * 100;
        unit = '%';
      }
      const rounded = Number(computed.toFixed(4));
      numbers.push(rounded);
      results.push(`${args.op} ${g.name}: ${fmt(rounded, unit)}`);
    }
    const summary = `${results.join('; ')} (${indexedRows.length} rows analyzed)`;
    const srcId = registerTableSource(state, table, location, `${table.title} — ${summary}`);
    return {
      id: compId,
      op: args.op,
      tableId: table.tableId,
      tableTitle: args.title || table.title,
      location,
      documentName: table.documentName,
      numbers,
      summary,
      sourceIds: [srcId],
      basis: table.basis,
    };
  }

  // Raw series / chart
  let primaryPts = [...seriesGroups[0].points];
  if (args.sort === 'asc') primaryPts.sort((a, b) => a.value - b.value);
  else if (args.sort === 'desc') primaryPts.sort((a, b) => b.value - a.value);
  if (args.topN) primaryPts = primaryPts.slice(0, args.topN);
  const unit = seriesGroups[0].unit;
  let chart: VaultChart | undefined;
  if (primaryPts.length >= 2) {
    const rec: VaultChartType = args.chartType && args.chartType !== 'table'
      ? args.chartType
      : primaryPts.length > 5 || primaryPts.some((p) => p.label.length > 14)
        ? 'horizontal'
        : 'bar';
    chart = chooseVaultChart(
      primaryPts.slice(0, 40),
      (args.title || seriesGroups[0].name || table.title).slice(0, 115),
      unit,
      requestedPref,
      rec,
      args.partsOfWhole === true,
    );
    if (seriesGroups.length > 1 && new Set(seriesGroups.map((g) => g.unit ?? '')).size === 1) {
      chart.seriesGroups = seriesGroups.map((g) => ({
        name: g.name,
        ...(g.unit ? { unit: g.unit } : {}),
        points: chart!.series.map((p) => g.points.find((pt) => pt.label === p.label) ?? { label: p.label, value: 0 }),
      }));
    }
  }
  const numbers = seriesGroups.flatMap((g) => g.points.map((p) => p.value));
  const summary = `${seriesGroups.map((g) => `${g.name}: ${g.points.slice(0, 12).map((p) => `${p.label}=${fmt(p.value, g.unit)}`).join(', ')}`).join(' | ')} (${indexedRows.length} rows analyzed)`;
  const srcId = registerTableSource(state, table, location, `${table.title} — ${summary}`);
  return {
    id: compId,
    op: 'raw',
    tableId: table.tableId,
    tableTitle: args.title || table.title,
    location,
    documentName: table.documentName,
    numbers,
    summary,
    chart,
    sourceIds: [srcId],
    basis: table.basis,
  };
}

export async function executeAgentTool(
  name: string,
  rawArgs: Record<string, unknown>,
  state: ToolRuntimeState,
): Promise<string> {
  const started = performance.now();
  const finish = (ok: boolean, payload: unknown, note?: string) => {
    const errNote = !ok && !note && payload && typeof payload === 'object' && 'error' in payload
      ? String((payload as { error?: unknown }).error ?? '').slice(0, 120)
      : note;
    state.toolTrace.push({ name, ok, ms: Math.round(performance.now() - started), ...(errNote ? { note: errNote } : {}) });
    return JSON.stringify(payload);
  };

  try {
    if (name === 'finish_answer') {
      const parsed = finishSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return finish(false, { error: 'Invalid finish_answer payload', issues: parsed.error.issues.slice(0, 4) });
      }
      const isBreakdownAsk = /\bby\s+[a-z][a-z0-9\s]{1,28}\??$/i.test(state.question.trim());
      const wantsAnyChart =
        parsed.data.answerKind === 'chart' ||
        parsed.data.answerKind === 'comparison' ||
        wantsChart(state.question) ||
        (isBreakdownAsk && !['refuse', 'clarify', 'flow', 'cropped_figure'].includes(parsed.data.answerKind));
      let inlineCompId: string | undefined;
      if (parsed.data.chartData && !parsed.data.chartComputationId) {
        const inlineBuilt = buildVerifiedChartReceipt(parsed.data.chartData, state);
        if (!inlineBuilt.ok) {
          return finish(false, { error: inlineBuilt.error });
        }
        inlineCompId = inlineBuilt.receipt.id;
      }
      const chartReceiptId =
        parsed.data.chartComputationId ??
        inlineCompId ??
        (wantsAnyChart
          ? parsed.data.computationIds.find((id) => Boolean(state.computations.get(id)?.chart)) ??
            [...state.computations.values()].find((r) =>
              Boolean(r.chart) && r.sourceIds.some((sid) => parsed.data.sourceIds.some((d) => String(d) === String(sid))),
            )?.id
          : undefined);
      const chart = chartReceiptId ? state.computations.get(chartReceiptId)?.chart : undefined;
      const mergedCompIds = inlineCompId && !parsed.data.computationIds.includes(inlineCompId)
        ? [...parsed.data.computationIds, inlineCompId]
        : parsed.data.computationIds;
      state.finalDraft = {
        answerKind: parsed.data.answerKind,
        title: parsed.data.title,
        summary: parsed.data.summary,
        bullets: parsed.data.bullets,
        sourceIds: parsed.data.sourceIds,
        computationIds: mergedCompIds,
        chart,
        ...(parsed.data.imageFigureId ? { image: { figureId: parsed.data.imageFigureId } } : {}),
        ...(parsed.data.flowSteps?.length ? { flowSteps: parsed.data.flowSteps } : {}),
        ...(parsed.data.insight ? { insight: parsed.data.insight } : {}),
        ...(parsed.data.conflictNote ? { conflictNote: parsed.data.conflictNote } : {}),
        ...(parsed.data.refusalReason ? { refusalReason: parsed.data.refusalReason } : {}),
      };
      return finish(true, { accepted: true });
    }

    if (name === 'search_web') {
      if (!state.allowWeb) return finish(false, { error: 'Web search is disabled for this vault-scoped question.' });
      const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().slice(0, 260) : '';
      if (!query) return finish(false, { error: 'Provide a search query.' });
      state.onProgress?.('searching', query);
      const remaining = Math.max(500, Math.min(4000, Math.floor(state.deadline - performance.now())));
      const results = await searchPublicWeb(query, remaining);
      const items = results.map((r) => {
        const key = `web_${state.webSources.size + 1}`;
        state.webSources.set(key, { title: r.title, url: r.pageUrl, excerpt: r.extract });
        const synthetic: Source = { id: 800_000 + state.webSources.size, name: r.title, location: r.pageUrl, content: r.extract };
        state.seenSources.set(key, synthetic);
        return { sourceId: key, title: r.title, url: r.pageUrl, excerpt: r.extract.slice(0, 600) };
      });
      return finish(true, { results: items });
    }

    if (!state.store) {
      return finish(false, { error: 'No vault is active for this question.' });
    }
    const scope = (requested?: string[]) => {
      if (!state.allowedDocumentIds) return requested;
      if (!requested?.length) return state.allowedDocumentIds;
      const allowed = new Set(state.allowedDocumentIds);
      return requested.filter((id) => allowed.has(id));
    };

    if (name === 'get_vault_map') {
      state.onProgress?.('mapping');
      const docs = await state.store.getVaultMap(state.allowedDocumentIds);
      const tables = await state.store.listTables(state.allowedDocumentIds);
      return finish(true, {
        documents: docs.map((d) => ({
          id: d.id,
          name: d.name,
          pages: d.pageCount,
          summary: d.summary,
          effectiveDate: d.effectiveDate,
          sourcePriority: d.sourcePriority,
          catalog: d.catalog,
          tables: tables.filter((t) => t.documentId === d.id || t.documentName === d.name).map((t) => ({
            tableId: t.tableId,
            title: t.title,
            headers: t.headers,
            rowCount: t.rowCount,
            basis: t.basis,
          })),
        })),
      });
    }

    if (name === 'get_doc_map') {
      state.onProgress?.('mapping');
      const docId = typeof rawArgs.docId === 'string' ? rawArgs.docId.trim() : '';
      if (!docId) return finish(false, { error: 'Provide docId.' });
      const map = await state.store.getDocMap(docId, state.allowedDocumentIds);
      if (!map) return finish(false, { error: 'Document not found or out of scope.' });
      return finish(true, map);
    }

    if (name === 'search_evidence') {
      const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().slice(0, 260) : '';
      if (!query) return finish(false, { error: 'Provide a search query.' });
      state.onProgress?.('searching', query);
      const requestedIds = Array.isArray(rawArgs.docIds) ? rawArgs.docIds.filter((x): x is string => typeof x === 'string') : undefined;
      const artifactTypes = Array.isArray(rawArgs.artifactTypes) ? rawArgs.artifactTypes.filter((x): x is string => typeof x === 'string') : undefined;
      const limit = typeof rawArgs.limit === 'number' ? Math.max(1, Math.min(24, rawArgs.limit)) : 12;
      const hits = await state.store.searchEvidence(query, {
        documentIds: scope(requestedIds),
        artifactTypes,
        limit,
      });
      const serialized = hits.map((row) => {
        state.seenSources.set(String(row.id), row);
        return {
          sourceId: String(row.id),
          docId: row.document_id,
          file: row.name,
          location: row.location,
          effectiveDate: row.effective_date ?? null,
          sourcePriority: row.source_priority ?? 0,
          text: row.content.slice(0, 900),
        };
      });
      return finish(true, { hits: serialized });
    }

    if (name === 'search_facts') {
      const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().slice(0, 260) : '';
      if (!query) return finish(false, { error: 'Provide a query.' });
      state.onProgress?.('searching', query);
      const requestedIds = Array.isArray(rawArgs.docIds) ? rawArgs.docIds.filter((x): x is string => typeof x === 'string') : undefined;
      const hits = await state.store.searchFacts(query, {
        documentIds: scope(requestedIds),
        period: typeof rawArgs.period === 'string' ? rawArgs.period : undefined,
        entity: typeof rawArgs.entity === 'string' ? rawArgs.entity : undefined,
      });
      const serialized = hits.map((row) => {
        state.seenSources.set(String(row.id), row);
        return {
          sourceId: String(row.id),
          file: row.name,
          location: row.location,
          effectiveDate: row.effective_date ?? null,
          sourcePriority: row.source_priority ?? 0,
          ...row.fact,
        };
      });
      return finish(true, { facts: serialized });
    }

    if (name === 'read_pages') {
      state.onProgress?.('searching');
      const docId = typeof rawArgs.docId === 'string' ? rawArgs.docId.trim() : '';
      const pages = Array.isArray(rawArgs.pages) ? rawArgs.pages.filter((p): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 1).slice(0, 4) : [];
      if (!docId || !pages.length) return finish(false, { error: 'Provide docId and 1-4 page numbers.' });
      const rows = await state.store.readPages(docId, pages, state.allowedDocumentIds);
      const serialized = rows.map((row) => {
        state.seenSources.set(String(row.id), row);
        return { sourceId: String(row.id), file: row.name, location: row.location, text: row.content.slice(0, 1200) };
      });
      return finish(true, { pages: serialized });
    }

    if (name === 'query_table') {
      const parsed = queryTableSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return finish(false, { error: 'Invalid query_table args', issues: parsed.error.issues.slice(0, 4) });
      }
      state.onProgress?.(parsed.data.op === 'raw' ? 'reading_table' : 'computing');
      const table = await state.store.loadTable(parsed.data.tableId, state.allowedDocumentIds);
      if (!table) return finish(false, { error: 'Table not found or out of scope. Call get_doc_map first to get valid tableId values.' });
      const joinTable = parsed.data.joinTable
        ? await state.store.loadTable(parsed.data.joinTable.tableId, state.allowedDocumentIds)
        : null;
      const result = executeDeterministicTable(parsed.data, table, joinTable, state);
      if ('error' in result) return finish(false, result);
      state.computations.set(result.id, result);
      return finish(true, {
        computationId: result.id,
        tableTitle: result.tableTitle,
        location: result.location,
        documentName: result.documentName,
        basis: result.basis,
        summary: result.summary,
        numbers: result.numbers.slice(0, 30),
        hasChart: Boolean(result.chart),
        chartType: result.chart?.type,
        sourceIds: result.sourceIds.map(String),
        ...(result.omitted ? { omitted: result.omitted } : {}),
      });
    }

    if (name === 'build_chart') {
      state.onProgress?.('computing');
      const built = buildVerifiedChartReceipt(rawArgs, state);
      if (!built.ok) return finish(false, { error: built.error });
      const { receipt, sourceIds } = built;
      return finish(true, {
        computationId: receipt.id,
        chartType: receipt.chart?.type,
        title: receipt.chart?.measure,
        summary: receipt.summary,
        numbers: receipt.numbers,
        sourceIds,
      });
    }

    if (name === 'compute') {
      const parsed = computeSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return finish(false, { error: 'Invalid compute args', issues: parsed.error.issues.slice(0, 4) });
      }
      state.onProgress?.('computing');
      const seenEntries = [...state.seenSources.values()];
      const pool: number[] = [
        ...seenEntries.flatMap((s) => extractNumbersNormalized(`${s.location} ${s.content}`)),
        ...[...state.computations.values()].flatMap((r) => [
          ...r.numbers,
          ...extractNumbersNormalized(r.summary),
        ]),
        ...extractNumbersNormalized(state.question),
      ];
      const results: Array<{ label: string; value: number; formatted: string; unit?: string }> = [];
      const usedOperands = new Set<number>();
      for (const item of parsed.data.expressions) {
        const evaluated = evalArithmetic(item.expr);
        if ('error' in evaluated) return finish(false, { error: evaluated.error, label: item.label });
        const ungrounded = evaluated.literals.filter(
          (lit) => lit !== 100 && lit !== 0 && !poolMatches(lit, pool),
        );
        if (ungrounded.length) {
          return finish(false, {
            error: `Ungrounded operand(s) in "${item.label}": ${ungrounded.join(', ')}. Retrieve the supporting row/fact via search_evidence or query_table first.`,
          });
        }
        for (const lit of evaluated.literals) usedOperands.add(lit);
        const rounded = Number(evaluated.value.toFixed(4));
        results.push({
          label: item.label,
          value: rounded,
          formatted: fmt(rounded, item.unit),
          ...(item.unit ? { unit: item.unit } : {}),
        });
      }
      const explicitIds = (parsed.data.sourceIds ?? [])
        .map((id) => state.seenSources.get(String(id))?.id)
        .filter((id): id is number => typeof id === 'number');
      const autoIds = explicitIds.length
        ? explicitIds
        : seenEntries
            .filter((s) => {
              const nums = extractNumbersNormalized(`${s.location} ${s.content}`);
              return [...usedOperands].some((op) => op !== 100 && op !== 0 && poolMatches(op, nums));
            })
            .slice(0, 6)
            .map((s) => s.id);
      const compId = `comp_${state.computations.size + 1}`;
      const summary = results.map((r) => `${r.label}: ${r.formatted}`).join('; ');
      const primarySrc = state.seenSources.get(String(autoIds[0] ?? ''));
      state.computations.set(compId, {
        id: compId,
        op: 'compute',
        tableId: 'compute',
        tableTitle: results[0]?.label ?? 'Computed metrics',
        location: primarySrc?.location ?? 'Computed from retrieved evidence',
        documentName: primarySrc?.name ?? 'Vault calculation',
        numbers: results.map((r) => r.value),
        summary,
        sourceIds: [...new Set(autoIds)],
      });
      return finish(true, {
        computationId: compId,
        summary,
        results,
        sourceIds: [...new Set(autoIds)].map(String),
      });
    }

    if (name === 'inspect_figure') {
      state.onProgress?.('checking_figure');
      const figureId = typeof rawArgs.figureId === 'string' ? rawArgs.figureId.trim() : '';
      if (!figureId) return finish(false, { error: 'Provide figureId.' });
      const loaded = await state.store.loadFigure(figureId, state.allowedDocumentIds);
      if (!loaded) return finish(false, { error: 'No cropped figure artifact found for that ID. For figure captions/references in PDF text, call search_evidence or read_pages instead.' });
      let fig = loaded.figure;
      if (
        (fig.confidence === 'low' || (!fig.series.length && !['photo', 'meme', 'diagram'].includes(fig.kind))) &&
        state.store.rereadFigure &&
        state.deadline - performance.now() > 2500
      ) {
        const upgraded = await state.store.rereadFigure(fig, loaded.row).catch(() => null);
        if (upgraded) fig = upgraded;
      }
      state.seenSources.set(String(loaded.row.id), loaded.row);
      state.figures.set(figureId, { row: loaded.row, figure: fig });
      state.figures.set(String(loaded.row.id), { row: loaded.row, figure: fig });
      const built = buildChartFromFigure(fig, String(rawArgs.question ?? state.question), state.chartPreference, undefined, loaded.row.name);
      let computationId: string | undefined;
      if (built?.visualization) {
        computationId = `comp_${state.computations.size + 1}`;
        state.computations.set(computationId, {
          id: computationId,
          op: 'figure_chart',
          tableId: figureId,
          tableTitle: fig.title,
          location: `Page ${fig.pageNumber} · ${fig.figureId}`,
          documentName: loaded.row.name,
          numbers: built.visualization.series.map((p) => p.value),
          summary: built.visualization.series.map((p) => `${p.label}=${p.value}${built.visualization.unit ?? ''}`).join(', '),
          chart: built.visualization,
          sourceIds: [loaded.row.id],
        });
      }
      return finish(true, {
        sourceId: String(loaded.row.id),
        figureId: fig.figureId,
        title: fig.title,
        kind: fig.kind,
        caption: fig.caption,
        unit: fig.unit,
        confidence: fig.confidence,
        pageNumber: fig.pageNumber,
        series: fig.series,
        ...(computationId ? { computationId } : {}),
      });
    }

    return finish(false, { error: `Unknown tool "${name}".` });
  } catch (error) {
    return finish(false, { error: error instanceof Error ? error.message : 'Tool failed.' });
  }
}
