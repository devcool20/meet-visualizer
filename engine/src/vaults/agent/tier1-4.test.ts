import { describe, expect, it, vi } from 'vitest';
import type { AgentMessage, GenerationProvider, ToolTurnRequest, ToolTurnResult } from '../../generation/provider.js';
import type { FigureArtifact } from '../artifacts.js';
import type { Source } from '../answer.js';
import { buildVaultCheatSheet } from '../doc-catalog.js';
import { runAgentLoop } from './loop.js';
import { presentVerifiedDraft } from './presenter.js';
import { LocalCorpusAgentStore, SupabaseAgentStore, type StoredTableMeta } from './store.js';
import { detectCrossDocConflicts } from './verifier.js';

function scriptedProvider(steps: Array<(req: ToolTurnRequest) => ToolTurnResult>): GenerationProvider {
  let idx = 0;
  return {
    id: 'mock',
    model: 'scripted-tier-test',
    async generateStructured() {
      throw new Error('unexpected generateStructured call');
    },
    async runToolTurn(req) {
      const fn = steps[Math.min(idx++, steps.length - 1)];
      return fn(req);
    },
  };
}

function mkFigRow(id: number, docId: string, name: string, fig: FigureArtifact): Source & { document_id: string } {
  return {
    id,
    document_id: docId,
    name,
    location: `Page ${fig.pageNumber} · ${fig.figureId}`,
    content: `${fig.figureId}: ${fig.title}. ${fig.caption ?? ''}`,
    cells: [
      { heading: '__vault_artifact', text: 'extracted_figure' },
      { heading: '__vault_payload', text: JSON.stringify(fig) },
    ],
  };
}

describe('Tier 1-4 agent upgrades', () => {
  it('buildVaultCheatSheet maps cross-doc metric overlaps and ignores generic headers', () => {
    const sheet = buildVaultCheatSheet([
      {
        id: 'd1',
        name: 'pricing-2025.csv',
        status: 'ready',
        effective_date: '2025-01-01',
        source_priority: 1,
        catalog: {
          docType: 'spreadsheet',
          metrics: ['Gross Margin', 'Total', 'Value', 'Enterprise Price'],
          periods: ['FY2025'],
          entities: ['Acme'],
          tableCount: 1,
          figureCount: 0,
          pageCount: 1,
        },
      },
      {
        id: 'd2',
        name: 'pricing-2026.csv',
        status: 'ready',
        effective_date: '2026-01-01',
        source_priority: 2,
        doc_catalog: {
          docType: 'spreadsheet',
          metrics: ['gross margin', 'Enterprise Price', 'Total'],
          periods: ['FY2026'],
          entities: ['Acme'],
          tableCount: 1,
          figureCount: 0,
          pageCount: 1,
        },
      },
      {
        id: 'd3',
        name: 'pending.pdf',
        status: 'indexing',
        catalog: { docType: 'document', metrics: ['Gross Margin'], periods: [], entities: [], tableCount: 0, figureCount: 0, pageCount: 2 },
      },
    ]);

    expect(sheet.docCount).toBe(2);
    expect(sheet.overlaps.map((o) => o.metric.toLowerCase())).toEqual(['gross margin', 'enterprise price']);
    expect(sheet.overlaps[0].files).toEqual(['pricing-2025.csv', 'pricing-2026.csv']);
  });

  it('detectCrossDocConflicts flags priority/date disagreements and presenter renders warn status_list', async () => {
    const oldSrc: Source = {
      id: 1,
      name: 'pricing-2025.csv',
      location: 'Row 1',
      content: 'Enterprise plan price is $79 per seat.',
      effective_date: '2025-01-01',
      source_priority: 1,
    };
    const newSrc: Source = {
      id: 2,
      name: 'pricing-2026.csv',
      location: 'Row 1',
      content: 'Enterprise plan price is $99 per seat.',
      effective_date: '2026-01-01',
      source_priority: 2,
    };
    const conflicts = detectCrossDocConflicts([oldSrc, newSrc]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toContain('higher priority');
    expect(conflicts[0]).toContain('pricing-2026.csv');
    expect(conflicts[0]).toContain('pricing-2025.csv');

    // Unrelated same-priority undated sources should not produce noisy conflict alerts.
    expect(
      detectCrossDocConflicts([
        { id: 10, name: 'resume.pdf', location: 'Page 1', content: '5 years experience' },
        { id: 11, name: 'deck.pdf', location: 'Page 2', content: '120 enterprise logos' },
      ]),
    ).toEqual([]);

    const presented = await presentVerifiedDraft({
      draft: {
        answerKind: 'metric',
        title: 'Enterprise pricing',
        summary: 'Current price is $99 per seat.',
        bullets: ['Updated in pricing-2026.csv'],
        sourceIds: ['2', '1'],
        computationIds: [],
        conflictNote: 'pricing-2026.csv ($99) overrides pricing-2025.csv ($79)',
      },
      citedSources: [newSrc, oldSrc],
      computations: new Map(),
      figures: new Map(),
      conflictNotes: conflicts,
    });
    const statusBlock = presented.card.blocks.find((b) => b.kind === 'status_list');
    expect(statusBlock).toBeDefined();
    if (statusBlock && statusBlock.kind === 'status_list') {
      expect(statusBlock.rows.length).toBe(2);
      expect(statusBlock.rows.every((r) => r.state === 'warn')).toBe(true);
    }
  });

  it('skips searchFacts prefetch when scoped ready docs are fallback_regex and runs it when ok', async () => {
    const baseStore = new LocalCorpusAgentStore(
      [{ id: 'd1', name: 'dossier.pdf', status: 'ready' }],
      [{ id: 1, document_id: 'd1', name: 'dossier.pdf', location: 'Page 1', content: 'Annual revenue reached $48M in FY2025.' }],
    );
    const spyFallback = vi.spyOn(baseStore, 'searchFacts');
    const makeFinish = () =>
      scriptedProvider([
        () => ({
          toolCalls: [{
            id: 'f1',
            name: 'finish_answer',
            args: {
              answerKind: 'metric',
              title: 'FY2025 revenue',
              summary: 'Annual revenue reached $48M in FY2025.',
              bullets: ['$48M revenue in FY2025'],
              sourceIds: ['1'],
            },
          }],
          provider: 'mock',
          model: 'scripted-tier-test',
          stopReason: 'tool_calls',
          usage: { inputTokens: 20, outputTokens: 10 },
        }),
      ]);

    const partials: Array<{ title: string; summary: string }> = [];
    await runAgentLoop({
      question: 'What was annual revenue in FY2025?',
      store: baseStore,
      docs: [{ id: 'd1', name: 'dossier.pdf', status: 'ready', factStatus: 'fallback_regex' }],
      routerProviders: [makeFinish()],
      synthProviders: [makeFinish()],
      onPartial: (p) => partials.push(p),
    });
    expect(spyFallback).not.toHaveBeenCalled();
    expect(partials).toEqual([{ title: 'FY2025 revenue', summary: 'Annual revenue reached $48M in FY2025.' }]);

    await runAgentLoop({
      question: 'What was annual revenue in FY2025?',
      store: baseStore,
      docs: [{ id: 'd1', name: 'dossier.pdf', status: 'ready', factStatus: 'ok' }],
      routerProviders: [makeFinish()],
      synthProviders: [makeFinish()],
    });
    expect(spyFallback).toHaveBeenCalledTimes(1);
  });

  it('does not emit onPartial for refusals', async () => {
    const store = new LocalCorpusAgentStore([{ id: 'd1', name: 'doc.pdf', status: 'ready' }], []);
    const refuseProvider = scriptedProvider([
      () => ({
        toolCalls: [{
          id: 'r1',
          name: 'finish_answer',
          args: {
            answerKind: 'refuse',
            title: 'Not found',
            summary: 'Missing evidence.',
            bullets: [],
            sourceIds: [],
            refusalReason: 'No evidence in vault.',
          },
        }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
    ]);
    const onPartial = vi.fn();
    await runAgentLoop({
      question: 'What is our Mars revenue?',
      store,
      docs: [{ id: 'd1', name: 'doc.pdf', status: 'ready' }],
      routerProviders: [refuseProvider],
      synthProviders: [refuseProvider],
      onPartial,
    });
    expect(onPartial).not.toHaveBeenCalled();
  });

  it('inlines top 2 ranked candidateFigures with series and computationIds in Turn 0 for ambiguous multi-metric queries', async () => {
    const gmFig: FigureArtifact = {
      figureId: 'Figure 8',
      title: 'Gross Margin Expansion Trajectory',
      caption: 'Gross margin by fiscal year',
      kind: 'line',
      pageNumber: 6,
      unit: '%',
      confidence: 'high',
      series: [{ name: 'Gross Margin', unit: '%', points: [{ label: 'FY2023', value: 64 }, { label: 'FY2024', value: 69.5 }] }],
    };
    const retFig: FigureArtifact = {
      figureId: 'Figure 10',
      title: 'Cohort Retention Curve',
      caption: 'Enterprise cohort retention over quarters',
      kind: 'line',
      pageNumber: 7,
      unit: '%',
      confidence: 'high',
      series: [{ name: 'Cohort Retention', unit: '%', points: [{ label: 'Q1', value: 98 }, { label: 'Q2', value: 94 }] }],
    };
    const otherFig: FigureArtifact = {
      figureId: 'Figure 3',
      title: 'Office Headcount by City',
      caption: 'Headcount distribution',
      kind: 'bar',
      pageNumber: 2,
      confidence: 'high',
      series: [{ name: 'Headcount', points: [{ label: 'SF', value: 40 }, { label: 'NYC', value: 25 }] }],
    };
    const store = new LocalCorpusAgentStore(
      [{ id: 'd1', name: 'dossier.pdf', status: 'ready' }],
      [mkFigRow(1, 'd1', 'dossier.pdf', gmFig), mkFigRow(2, 'd1', 'dossier.pdf', retFig), mkFigRow(3, 'd1', 'dossier.pdf', otherFig)],
    );

    let capturedUserPayload: Record<string, any> | undefined;
    const provider = scriptedProvider([
      (req) => {
        const userMsg = req.messages.find((m): m is Extract<AgentMessage, { role: 'user' }> => m.role === 'user');
        capturedUserPayload = JSON.parse(userMsg!.content);
        const [first, second] = capturedUserPayload!.candidateFigures;
        return {
          toolCalls: [{
            id: 'c1',
            name: 'finish_answer',
            args: {
              answerKind: 'chart',
              title: 'Gross margin vs cohort retention',
              summary: 'Gross margin rose from 64% to 69.5% while cohort retention remained above 94%.',
              bullets: ['Gross Margin FY2024: 69.5%', 'Cohort Retention Q2: 94%'],
              sourceIds: ['1', '2'],
              computationIds: [first.computationId, second.computationId],
              chartComputationId: first.computationId,
            },
          }],
          provider: 'mock',
          model: 'scripted-tier-test',
          stopReason: 'tool_calls',
        };
      },
    ]);

    const res = await runAgentLoop({
      question: 'Compare gross margin with cohort retention',
      store,
      docs: [{ id: 'd1', name: 'dossier.pdf', status: 'ready' }],
      routerProviders: [provider],
      synthProviders: [provider],
    });

    expect(capturedUserPayload?.candidateFigures).toHaveLength(2);
    expect(capturedUserPayload?.candidateFigures.map((f: any) => f.figureId).sort()).toEqual(['Figure 10', 'Figure 8']);
    expect(capturedUserPayload?.candidateFigures.every((f: any) => Boolean(f.computationId))).toBe(true);
    expect(res.telemetry.turns).toBe(1);
    expect(res.visualization?.series.length).toBeGreaterThan(0);
  });

  it('SupabaseAgentStore.listTables serves cachedTables without hitting Postgres and calls onTablesLoaded on miss', async () => {
    const cached: StoredTableMeta[] = [
      { tableId: 't1', documentId: 'd1', documentName: 'a.csv', title: 'A', location: 'Sheet 1', pageNumber: null, headers: ['x'], units: {}, qualification: null, basis: null, rowCount: 3, effectiveDate: null, sourcePriority: 0 },
      { tableId: 't2', documentId: 'd2', documentName: 'b.csv', title: 'B', location: 'Sheet 1', pageNumber: null, headers: ['y'], units: {}, qualification: null, basis: null, rowCount: 4, effectiveDate: null, sourcePriority: 0 },
    ];
    const fromSpy = vi.fn();
    const cachedStore = new SupabaseAgentStore({ from: fromSpy } as any, 'owner', 'vault', async () => [], { cachedTables: cached });
    expect(await cachedStore.listTables()).toEqual(cached);
    expect(await cachedStore.listTables(['d2'])).toEqual([cached[1]]);
    expect(fromSpy).not.toHaveBeenCalled();

    const loadedRows = [{
      id: 't9',
      document_id: 'd9',
      title: 'Live Table',
      location: 'Page 1',
      page_num: 1,
      headers: ['Region', 'Revenue'],
      units: {},
      qualification: null,
      basis: null,
      row_count: 5,
      vault_documents: { name: 'live.pdf', effective_date: null, source_priority: 0 },
    }];
    const queryChain: any = {
      select: () => queryChain,
      eq: () => queryChain,
      in: () => queryChain,
      limit: () => queryChain,
      then: (resolve: any) => resolve({ data: loadedRows, error: null }),
    };
    const onTablesLoaded = vi.fn();
    const missStore = new SupabaseAgentStore({ from: () => queryChain } as any, 'owner', 'vault', async () => [], { onTablesLoaded });
    const result = await missStore.listTables();
    expect(result).toHaveLength(1);
    expect(result[0].tableId).toBe('t9');
    expect(onTablesLoaded).toHaveBeenCalledWith(result);
  });
});
