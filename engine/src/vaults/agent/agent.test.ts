import { describe, expect, it } from 'vitest';
import type { AgentMessage, GenerationProvider, ToolTurnRequest, ToolTurnResult } from '../../generation/provider.js';
import { extractDocumentArtifacts } from '../extract.js';
import { tableToEvidence, parseNumericText } from '../artifacts.js';
import { inferChartPreferenceFromQuestion } from '../data-engine.js';
import { requestedYears } from './verifier.js';
import { buildDocCatalog, buildPageIndex } from '../doc-catalog.js';
import { LocalCorpusAgentStore } from './store.js';
import { runAgentLoop } from './loop.js';
import { verifyAgentDraft } from './verifier.js';
import { buildContextSheet, renderContextSheetForPrompt } from './context-sheet.js';

function scriptedProvider(steps: Array<(req: ToolTurnRequest) => ToolTurnResult>): GenerationProvider {
  let idx = 0;
  return {
    id: 'mock',
    model: 'scripted-agent',
    async generateStructured() {
      throw new Error('unexpected generateStructured call');
    },
    async runToolTurn(req) {
      const fn = steps[Math.min(idx++, steps.length - 1)];
      return fn(req);
    },
  };
}

describe('Orumi Agentic Loop v2', () => {
  it('computes aggregations over ALL 320 rows in query_table with verified computation receipts', async () => {
    const lines = ['Region,Revenue'];
    let expectedNorth = 0;
    for (let i = 1; i <= 320; i++) {
      const region = i % 2 === 0 ? 'North' : 'South';
      const rev = i * 10;
      if (region === 'North') expectedNorth += rev;
      lines.push(`${region},${rev}`);
    }
    const ext = await extractDocumentArtifacts('csv', Buffer.from(lines.join('\n')), 'sales-320.csv');
    const rows = ext.entries.map((e, i) => ({ ...e, id: i + 1, name: 'sales-320.csv', document_id: 'doc-1' }));
    const store = new LocalCorpusAgentStore(
      [{ id: 'doc-1', name: 'sales-320.csv', status: 'ready', catalog: buildDocCatalog({ name: 'sales-320.csv', pageCount: 1, overview: ext.overview, entries: ext.entries, tables: ext.tables ?? [] }) }],
      rows,
      new Map([['doc-1', buildPageIndex({ pageCount: 1, visualEntries: [], overview: ext.overview, tables: ext.tables ?? [] })]]),
      (ext.tables ?? []).map((t) => ({ documentId: 'doc-1', documentName: 'sales-320.csv', table: t, id: 'tbl_sales' })),
    );

    const provider = scriptedProvider([
      () => ({
        toolCalls: [{ id: 'c1', name: 'query_table', args: { tableId: 'tbl_sales', op: 'group_sum', groupBy: 'Region', valueColumns: ['Revenue'], chartType: 'bar' } }],
        provider: 'mock',
        model: 'scripted-agent',
        stopReason: 'tool_calls',
        usage: { inputTokens: 100, outputTokens: 20 },
      }),
      (req) => {
        const toolMsg = req.messages.find((m): m is Extract<AgentMessage, { role: 'tool' }> => m.role === 'tool');
        const payload = JSON.parse(toolMsg!.content);
        return {
          toolCalls: [{
            id: 'c2',
            name: 'finish_answer',
            args: {
              answerKind: 'chart',
              title: 'Revenue by region',
              summary: `North generated $${expectedNorth.toLocaleString('en-US')} total revenue across all 320 rows.`,
              bullets: [`North total: $${expectedNorth.toLocaleString('en-US')}`],
              sourceIds: payload.sourceIds,
              computationIds: [payload.computationId],
              chartComputationId: payload.computationId,
            },
          }],
          provider: 'mock',
          model: 'scripted-agent',
          stopReason: 'tool_calls',
          usage: { inputTokens: 150, outputTokens: 40 },
        };
      },
    ]);

    const progress: string[] = [];
    const result = await runAgentLoop({
      question: 'Aggregate total revenue grouped across each region as a bar chart',
      store,
      docs: [{ id: 'doc-1', name: 'sales-320.csv', status: 'ready' }],
      routerProviders: [provider],
      synthProviders: [provider],
      onProgress: (stage) => progress.push(stage),
    });

    expect(result.card.visibility).toBe('room');
    expect(result.visualization?.type).toBe('bar');
    expect(result.visualization?.series.find((p) => p.label === 'North')?.value).toBe(expectedNorth);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.telemetry.repairUsed).toBe(false);
    expect(result.telemetry.usage.inputTokens).toBe(250);
    expect(progress).toContain('computing');
    expect(progress).toContain('verifying');
  });

  it('catches period_mismatch ("headcount in 2024" vs undated row) and repairs to honest refusal', async () => {
    const ext = await extractDocumentArtifacts('csv', Buffer.from('Region,Headcount\nEast,28\nWest,19'), 'regional.csv');
    const rows = ext.entries.map((e, i) => ({ ...e, id: i + 1, name: 'regional.csv', document_id: 'doc-r' }));
    const store = new LocalCorpusAgentStore([{ id: 'doc-r', name: 'regional.csv', status: 'ready' }], rows);

    const provider = scriptedProvider([
      () => ({
        toolCalls: [{ id: 't1', name: 'search_evidence', args: { query: 'East headcount 2024' } }],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
      (req) => {
        const toolMsg = req.messages.find((m): m is Extract<AgentMessage, { role: 'tool' }> => m.role === 'tool');
        const hitId = JSON.parse(toolMsg!.content).hits[0].sourceId;
        // Bad first draft: drops "2024" and asserts undated 28!
        return {
          toolCalls: [{
            id: 't2',
            name: 'finish_answer',
            args: {
              answerKind: 'metric',
              title: 'East headcount',
              summary: 'East region has 28 people.',
              bullets: [],
              sourceIds: [hitId],
            },
          }],
          provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
        };
      },
      () => ({
        toolCalls: [{
          id: 't3',
          name: 'finish_answer',
          args: {
            answerKind: 'refuse',
            title: 'No supporting source found',
            summary: 'The vault contains undated headcount figures only, not 2024 data.',
            bullets: [],
            sourceIds: [],
          },
        }],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
    ]);

    const res = await runAgentLoop({
      question: 'How many people were in the East region in 2024?',
      store,
      routerProviders: [provider],
      synthProviders: [provider],
    });
    expect(res.telemetry.repairUsed).toBe(true);
    expect(res.telemetry.verifierIssues.some((s) => s.startsWith('period_mismatch'))).toBe(true);
    expect(res.card.visibility).toBe('private');
    expect(res.evidenceOutcome).toBe('missing');
  });

  it('verifier catches unsupported numbers, invented estimates, and wrong chart unit', () => {
    const seen = new Map([
      ['1', { id: 1, name: 'deck.pdf', location: 'Page 25', content: 'Plan: Raise a few million dollars for SF launch.' }],
      ['2', { id: 2, name: 'fin.pdf', location: 'Page 4', ...tableToEvidence({ title: 'PL', headers: ['Metric', 'Q1'], rows: [{ Metric: 'Profit', Q1: 25 }], units: { Q1: '$' }, location: 'Page 4' }) }],
    ]);

    const estCheck = verifyAgentDraft({
      question: 'How much funding did Uber require exactly?',
      draft: { answerKind: 'metric', title: 'Funding', summary: 'Uber required $5 million.', bullets: [], sourceIds: ['1'], computationIds: [] },
      seenSources: seen,
      computations: new Map(),
    });
    expect(estCheck.ok).toBe(false);
    expect(estCheck.issues.map((i) => i.code)).toContain('unsupported_number');
    expect(estCheck.issues.map((i) => i.code)).toContain('invented_estimate');

    const unitCheck = verifyAgentDraft({
      question: 'Show gross margin as a percentage chart',
      draft: {
        answerKind: 'chart', title: 'Margin', summary: 'See chart.', bullets: [], sourceIds: ['2'], computationIds: [],
        chart: { type: 'bar', measure: 'Profit', unit: '$', series: [{ label: 'Q1', value: 25 }, { label: 'Q2', value: 30 }], chronological: false, composition: false },
      },
      seenSources: seen,
      computations: new Map(),
      wantsChartOutput: true,
      requiresPercent: true,
    });
    expect(unitCheck.ok).toBe(false);
    expect(unitCheck.issues.map((i) => i.code)).toContain('unit_mismatch');
  });

  it('computes cross-table margin ratio deterministically via query_table op=ratio', async () => {
    const profitTbl = {
      title: 'Gross Profit', headers: ['Quarter', 'Profit'],
      rows: [{ Quarter: 'Q1 2026', Profit: 25 }, { Quarter: 'Q2 2026', Profit: 30 }],
      units: { Profit: '$' }, location: 'Page 2 · Table 1', rowCount: 2, basis: 'actual' as const,
    };
    const revTbl = {
      title: 'Revenue', headers: ['Quarter', 'Revenue'],
      rows: [{ Quarter: 'Q1 2026', Revenue: 100 }, { Quarter: 'Q2 2026', Revenue: 100 }],
      units: { Revenue: '$' }, location: 'Page 3 · Table 1', rowCount: 2, basis: 'actual' as const,
    };
    const store = new LocalCorpusAgentStore(
      [{ id: 'd1', name: 'report.pdf', status: 'ready' }],
      [],
      new Map(),
      [
        { documentId: 'd1', documentName: 'report.pdf', table: profitTbl, id: 'tbl_profit' },
        { documentId: 'd1', documentName: 'report.pdf', table: revTbl, id: 'tbl_rev' },
      ],
    );

    const provider = scriptedProvider([
      () => ({
        toolCalls: [{
          id: 'r1',
          name: 'query_table',
          args: {
            tableId: 'tbl_profit', op: 'ratio', title: 'Gross margin',
            joinTable: { tableId: 'tbl_rev', numeratorKey: 'Quarter', numeratorMeasure: 'Profit', denominatorKey: 'Quarter', denominatorMeasure: 'Revenue' },
          },
        }],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
      (req) => {
        const payload = JSON.parse(req.messages.find((m): m is Extract<AgentMessage, { role: 'tool' }> => m.role === 'tool')!.content);
        return {
          toolCalls: [{
            id: 'r2',
            name: 'finish_answer',
            args: {
              answerKind: 'chart',
              title: 'Gross margin',
              summary: 'Gross margin was 25% in Q1 2026 and 30% in Q2 2026.',
              bullets: [],
              sourceIds: payload.sourceIds,
              computationIds: [payload.computationId],
              chartComputationId: payload.computationId,
            },
          }],
          provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
        };
      },
    ]);

    const res = await runAgentLoop({
      question: 'Chart gross margin % by quarter',
      store,
      routerProviders: [provider],
      synthProviders: [provider],
    });
    expect(res.visualization?.unit).toBe('%');
    expect(res.visualization?.series.map((p) => p.value)).toEqual([25, 30]);
    expect(res.sources.length).toBeGreaterThanOrEqual(2);
  });

  it('builds a clean scoped context sheet separating docs and preserving captions', () => {
    const sheet = buildContextSheet({
      vaultId: 'v1',
      vaultName: 'Board Vault',
      docs: [
        { id: 'd1', name: 'q4.pdf', status: 'ready', summary: 'Q4 P&L summary', effective_date: '2026-12-01' },
        { id: 'd2', name: 'secret.pdf', status: 'ready', summary: 'Unrelated doc' },
      ],
      scopedDocumentIds: ['d1'],
      selectedText: 'Q4 net income rose',
    });
    const rendered = JSON.parse(renderContextSheetForPrompt(sheet));
    expect(rendered.vault.documents).toHaveLength(1);
    expect(rendered.vault.documents[0].name).toBe('q4.pdf');
    expect(rendered.selectedText).toBe('Q4 net income rose');
  });

  it('deduplicates identical tool calls and enforces allowedDocumentIds scope', async () => {
    const ext = await extractDocumentArtifacts('csv', Buffer.from('Item,Val\nA,10\nB,20'), 'other.csv');
    const rows = ext.entries.map((e, i) => ({ ...e, id: i + 1, name: 'other.csv', document_id: 'doc-secret' }));
    const store = new LocalCorpusAgentStore([{ id: 'doc-secret', name: 'other.csv', status: 'ready' }], rows);
    const provider = scriptedProvider([
      () => ({
        toolCalls: [
          { id: 's1', name: 'search_evidence', args: { query: 'A', docIds: ['doc-secret'] } },
          { id: 's2', name: 'search_evidence', args: { query: 'A', docIds: ['doc-secret'] } },
        ],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
      () => ({
        toolCalls: [{ id: 's3', name: 'finish_answer', args: { answerKind: 'refuse', title: 'No supporting source found', summary: 'Not in selected document.', bullets: [], sourceIds: [] } }],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
    ]);
    const res = await runAgentLoop({
      question: 'What is A?',
      store,
      scopedDocumentIds: ['doc-allowed'],
      routerProviders: [provider],
      synthProviders: [provider],
    });
    expect(res.evidenceOutcome).toBe('missing');
    expect(res.telemetry.toolTrace.filter((t) => t.name === 'search_evidence')).toHaveLength(1);
  });

  it('evaluates grounded arithmetic safely in compute, rejects ungrounded/unsafe inputs, and preloads table catalog', async () => {
    const csv = 'LineItem,Q3 2026,Q4 2026\nRevenue,$400000,$520000\nNet Income,$100000,$150000';
    const ext = await extractDocumentArtifacts('csv', Buffer.from(csv), 'pnl.csv');
    const rows = ext.entries.map((e, i) => ({ ...e, id: i + 1, name: 'pnl.csv', document_id: 'doc-pnl' }));
    const store = new LocalCorpusAgentStore(
      [{ id: 'doc-pnl', name: 'pnl.csv', status: 'ready' }],
      rows,
      new Map(),
      (ext.tables ?? []).map((t) => ({ documentId: 'doc-pnl', documentName: 'pnl.csv', table: t, id: 'tbl_pnl' })),
    );

    let sawPreloadedTable = false;
    let sawRejects = false;
    const provider = scriptedProvider([
      (req) => {
        const userMsg = req.messages.find((m) => m.role === 'user');
        sawPreloadedTable = Boolean(userMsg && userMsg.content.includes('tbl_pnl'));
        return {
          toolCalls: [
            { id: 'r1', name: 'query_table', args: { tableId: 'tbl_pnl', op: 'raw', orientation: 'columns' } },
          ],
          provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
        };
      },
      () => ({
        toolCalls: [
          { id: 'c_bad_inj', name: 'compute', args: { expressions: [{ label: 'hack', expr: 'process.exit(1)' }] } },
          { id: 'c_bad_num', name: 'compute', args: { expressions: [{ label: 'guess', expr: '999999 / 2' }] } },
          { id: 'c_ok', name: 'compute', args: { expressions: [{ label: 'Q4 net margin', expr: '150000 / 520000 * 100', unit: '%' }, { label: 'QoQ profit change', expr: '150000 - 100000', unit: '$' }] } },
        ],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
      (req) => {
        const toolMsgs = req.messages.filter((m): m is Extract<AgentMessage, { role: 'tool' }> => m.role === 'tool');
        const inj = JSON.parse(toolMsgs.find((m) => m.toolCallId === 'c_bad_inj')!.content);
        const ungr = JSON.parse(toolMsgs.find((m) => m.toolCallId === 'c_bad_num')!.content);
        const ok = JSON.parse(toolMsgs.find((m) => m.toolCallId === 'c_ok')!.content);
        sawRejects = Boolean(inj.error && ungr.error && ok.computationId);
        return {
          toolCalls: [{
            id: 'f1',
            name: 'finish_answer',
            args: {
              answerKind: 'metric',
              title: 'Q4 net profit margin',
              summary: 'Q4 2026 net profit margin was 28.85%, up $50,000 from Q3 ($100,000 to $150,000).',
              bullets: ['Net income: $150,000 on $520,000 revenue'],
              sourceIds: ok.sourceIds,
              computationIds: [ok.computationId],
            },
          }],
          provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
        };
      },
    ]);

    const res = await runAgentLoop({
      question: 'What was net profit margin percentage in Q4 2026 and how much did Q4 profit change from Q3?',
      store,
      docs: [{ id: 'doc-pnl', name: 'pnl.csv', status: 'ready' }],
      routerProviders: [provider],
      synthProviders: [provider],
    });
    expect(sawPreloadedTable).toBe(true);
    expect(sawRejects).toBe(true);
    expect(res.card.visibility).toBe('room');
    expect(res.telemetry.repairUsed).toBe(false);
    expect(res.sources.length).toBeGreaterThan(0);
  });

  it('handles parenthesized percentages, filenames, effective dates, and * 100 formulas cleanly in verifier', () => {
    const seen = new Map([
      ['10', { id: 10, name: 'pricing-2026.csv', location: 'Row 2', effective_date: '2026-06-01', content: 'Growth monthly price $99; Q4 net income $150,000, revenue $520,000, Q3 net income $100,000.' }],
    ]);
    const comp = new Map([
      ['c1', { id: 'c1', op: 'compute', tableId: 'compute', tableTitle: 'Margin', location: 'Row 2', documentName: 'pricing-2026.csv', numbers: [28.8462, 50, 50000], summary: 'margin 28.85%, change $50,000, growth 50%', sourceIds: [10] }],
    ]);
    const ok = verifyAgentDraft({
      question: 'Compare Q4 2026 margin and Growth price',
      seenSources: seen,
      computations: comp,
      draft: {
        answerKind: 'metric',
        title: 'Q4 margin & Growth price',
        summary: 'Profit rose $50,000 (+50%) to $150,000 (28.85% margin = 150,000 / 520,000 × 100). Growth is $99 in pricing-2026.csv (2026-06-01).',
        bullets: ['Loss example check skipped here'],
        sourceIds: ['10'],
        computationIds: ['c1'],
      },
    });
    expect(ok.ok).toBe(true);
    expect(ok.issues).toHaveLength(0);
  });

  it('returns unpaged document rows for read_pages(page 1) and auto-attaches charts on "X by Y" breakdowns', async () => {
    const ext = await extractDocumentArtifacts('csv', Buffer.from('Plan,MonthlyPrice\nStarter,$29\nGrowth,$99\nScale,$249'), 'pricing.csv');
    const docRows = [
      { id: 1, document_id: 'sec-doc', name: 'security.docx', location: 'Section 1', content: 'Connector tokens rotate every ninety days.' },
    ];
    const store = new LocalCorpusAgentStore(
      [
        { id: 'sec-doc', name: 'security.docx', status: 'ready' },
        { id: 'price-doc', name: 'pricing.csv', status: 'ready' },
      ],
      [...docRows, ...ext.entries.map((e, i) => ({ ...e, id: i + 10, name: 'pricing.csv', document_id: 'price-doc' }))],
      new Map(),
      (ext.tables ?? []).map((t) => ({ documentId: 'price-doc', documentName: 'pricing.csv', table: t, id: 'tbl_price' })),
    );
    const unpaged = await store.readPages('sec-doc', [1]);
    expect(unpaged).toHaveLength(1);
    expect(unpaged[0].content).toContain('ninety days');

    const provider = scriptedProvider([
      () => ({
        toolCalls: [{ id: 'q1', name: 'query_table', args: { tableId: 'tbl_price', op: 'raw', labelColumn: 'Plan', valueColumns: ['MonthlyPrice'] } }],
        provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
      }),
      (req) => {
        const msg = req.messages.find((m): m is Extract<AgentMessage, { role: 'tool' }> => m.role === 'tool');
        const out = JSON.parse(msg!.content);
        return {
          toolCalls: [{
            id: 'f1',
            name: 'finish_answer',
            args: {
              answerKind: 'comparison',
              title: 'MonthlyPrice by plan',
              summary: 'Starter $29, Growth $99, Scale $249.',
              bullets: [],
              sourceIds: out.sourceIds,
              computationIds: [out.computationId],
              // Intentionally omitting chartComputationId!
            },
          }],
          provider: 'mock', model: 'scripted-agent', stopReason: 'tool_calls',
        };
      },
    ]);
    const res = await runAgentLoop({
      question: 'MonthlyPrice by plan',
      store,
      routerProviders: [provider],
      synthProviders: [provider],
    });
    expect(res.card.visibility).toBe('room');
    expect(res.telemetry.modelsUsed).toEqual(['deterministic/fast-chart']);
    expect(res.telemetry.usage.inputTokens).toBe(0);
    expect(res.visualization?.series.map((p) => p.label)).toEqual(['Starter', 'Growth', 'Scale']);
  });

  it('handles FY2027E suffixes, generic graph type auto-selection, float precision, and zero-LLM fast figure charts', async () => {
    expect(requestedYears('FY2023-FY2027E and 2026A and 2025F')).toEqual(['2023', '2027', '2026', '2025']);
    expect(requestedYears('order 12026 and id 20265')).toEqual([]);
    expect(inferChartPreferenceFromQuestion('Give me the graph for ARR by customer tier.', 'auto')).toBe('auto');
    expect(inferChartPreferenceFromQuestion('Show me a pie chart of ARR by customer tier.', 'auto')).toBe('pie');
    expect(parseNumericText('$16.6M').value).toBe(16_600_000);

    const figPie = {
      figureId: 'Figure 7',
      title: 'ARR by Customer Tier',
      caption: 'Enterprise accounts (> $50K ACV) contribute 56% of total ARR.',
      kind: 'pie' as const,
      bbox: [0, 0, 100, 100] as [number, number, number, number],
      unit: '%',
      qualification: 'ARR distribution',
      confidence: 'high' as const,
      pageNumber: 6,
      pageKey: 'p6.jpg',
      series: [{ name: 'Customer Tier', unit: '%', points: [{ label: 'Enterprise', value: 56 }, { label: 'Mid-Market', value: 29 }, { label: 'SMB', value: 15 }] }],
    };
    const figLine = {
      figureId: 'Figure 8',
      title: 'Gross Margin Expansion Trajectory (FY2023-FY2027E)',
      caption: 'Figure 8: Gross Margin Expansion Trajectory (FY2023-FY2027E)',
      kind: 'line' as const,
      bbox: [0, 0, 100, 100] as [number, number, number, number],
      unit: '%',
      qualification: 'forecast included for FY2026E and FY2027E',
      confidence: 'high' as const,
      pageNumber: 7,
      pageKey: 'p7.jpg',
      series: [{ name: 'Non-GAAP Gross Margin', unit: '%', points: [{ label: 'FY2023', value: 64 }, { label: 'FY2024', value: 69.5 }, { label: 'FY2025', value: 74.2 }, { label: 'FY2026E', value: 78.8 }, { label: 'FY2027E', value: 82.1 }] }],
    };

    const mkFigRow = (id: number, fig: typeof figPie | typeof figLine) => ({
      id,
      document_id: 'dossier',
      name: 'dossier.pdf',
      location: `Page ${fig.pageNumber} · ${fig.figureId}`,
      page_num: fig.pageNumber,
      content: `${fig.figureId}: ${fig.title}\n${fig.caption}\n${fig.series[0].points.map((p) => `${p.label}: ${p.value}%`).join(', ')}`,
      cells: [
        { heading: '__vault_artifact', text: 'extracted_figure' },
        { heading: '__vault_payload', text: JSON.stringify(fig) },
      ],
    });
    const store = new LocalCorpusAgentStore(
      [{ id: 'dossier', name: 'dossier.pdf', status: 'ready' }],
      [mkFigRow(1, figPie), mkFigRow(2, figLine)],
    );
    const shouldNotCall = scriptedProvider([
      () => { throw new Error('fast_figure_chart should bypass LLM'); },
    ]);

    const pieRes = await runAgentLoop({
      question: 'Give me the graph for ARR by customer tier.',
      store,
      routerProviders: [shouldNotCall],
      synthProviders: [shouldNotCall],
    });
    expect(pieRes.card.visibility).toBe('room');
    expect(pieRes.visualization?.type).toBe('pie');
    expect(pieRes.visualization?.unit).toBe('%');
    expect(pieRes.visualization?.series.map((p) => p.value)).toEqual([56, 29, 15]);
    expect(pieRes.telemetry.modelsUsed).toEqual(['deterministic/fast-figure']);

    const lineRes = await runAgentLoop({
      question: 'Give me the graph for... Graph gross margin expansion trajectory for FY 2023 to FY 2027 e.',
      store,
      routerProviders: [shouldNotCall],
      synthProviders: [shouldNotCall],
    });
    expect(lineRes.card.visibility).toBe('room');
    expect(lineRes.visualization?.type).toBe('line');
    expect(lineRes.visualization?.unit).toBe('%');
    expect(lineRes.visualization?.series.map((p) => p.value)).toEqual([64, 69.5, 74.2, 78.8, 82.1]);
    expect(lineRes.telemetry.modelsUsed).toEqual(['deterministic/fast-figure']);
  });
});
