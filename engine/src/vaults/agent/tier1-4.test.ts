import { describe, expect, it, vi } from 'vitest';
import type { AgentMessage, GenerationProvider, ToolTurnRequest, ToolTurnResult } from '../../generation/provider.js';
import type { FigureArtifact } from '../artifacts.js';
import type { Source } from '../answer.js';
import { buildVaultCheatSheet } from '../doc-catalog.js';
import { GeminiFlashGenerationProvider } from '../hosted.js';
import { runAgentLoop } from './loop.js';
import { resetModelCooldowns, roleCandidates, runRoleToolTurn } from './model-router.js';
import { extractNumbersNormalized, stripInlineSourceRefs, verifyAgentDraft } from './verifier.js';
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

  it('GeminiFlashGenerationProvider preserves thoughtSignature, flattens unsigned tool history, omits empty tool parameters, and skips 400 models', async () => {
    const prevKey = process.env.STASH_GEMINI_EMBED_KEY;
    process.env.STASH_GEMINI_EMBED_KEY = 'test-key-only';
    const bodies: Array<{ url: string; body: any }> = [];
    let callIdx = 0;
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push({ url, body });
      callIdx++;
      if (callIdx === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            finishReason: 'STOP',
            content: {
              parts: [{
                functionCall: { id: 'call_sig_1', name: 'get_vault_map', args: {} },
                thoughtSignature: 'sig_abc123',
              }],
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (callIdx === 2) {
        return new Response(JSON.stringify({ error: { code: 400, message: 'bad arg' } }), { status: 400 });
      }
      return new Response(JSON.stringify({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'done' }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const provider = new GeminiFlashGenerationProvider('gemini-3.5-flash-lite');
      const turn0 = await provider.runToolTurn({
        messages: [{ role: 'user', content: 'List docs' }],
        tools: [{
          name: 'get_vault_map',
          description: 'List docs',
          parameters: { type: 'object', properties: {}, additionalProperties: false, $schema: 'http://json-schema.org/draft-07/schema#' },
        }],
        timeoutMs: 5000,
      });
      expect(turn0.toolCalls[0]).toMatchObject({ id: 'call_sig_1', name: 'get_vault_map', thoughtSignature: 'sig_abc123' });
      expect(bodies[0].body.tools[0].functionDeclarations[0].parameters).toBeUndefined();

      // Turn 1 with signed call replays thoughtSignature; first model returns 400 and skips cleanly to fallback model.
      const turn1 = await provider.runToolTurn({
        messages: [
          { role: 'user', content: 'List docs' },
          { role: 'assistant', toolCalls: turn0.toolCalls },
          { role: 'tool', toolCallId: 'call_sig_1', name: 'get_vault_map', content: '{"docs":[]}' },
        ],
        tools: [],
        timeoutMs: 5000,
      });
      expect(turn1.text).toBe('done');
      expect(bodies[1].body.contents[1].parts[0].thoughtSignature).toBe('sig_abc123');
      expect(bodies[2].url).not.toBe(bodies[1].url);

      // Unsigned cross-provider tool history (e.g., Turn 0 from Bedrock) is flattened to plain text so Gemini never gets unsigned functionCall parts.
      await provider.runToolTurn({
        messages: [
          { role: 'user', content: 'List docs' },
          { role: 'assistant', toolCalls: [{ id: 'bed_1', name: 'get_vault_map', args: {} }] },
          { role: 'tool', toolCallId: 'bed_1', name: 'get_vault_map', content: '{"docs":["a.pdf"]}' },
        ],
        tools: [],
        timeoutMs: 5000,
      });
      const lastContents = bodies.at(-1)!.body.contents;
      expect(lastContents.every((c: any) => c.parts.every((p: any) => !p.functionCall && !p.functionResponse))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      if (prevKey === undefined) delete process.env.STASH_GEMINI_EMBED_KEY;
      else process.env.STASH_GEMINI_EMBED_KEY = prevKey;
    }
  });

  it('runRoleToolTurn skips a provider returning HTTP 400 and succeeds on the next provider', async () => {
    resetModelCooldowns();
    const bad400 = scriptedProvider([() => { throw new Error('Gemini HTTP 400'); }]);
    const good = scriptedProvider([() => ({
      text: 'ok',
      toolCalls: [],
      provider: 'mock',
      model: 'good-fallback',
      stopReason: 'stop',
    })]);
    const res = await runRoleToolTurn('router', { messages: [{ role: 'user', content: 'hi' }], tools: [], timeoutMs: 4000 }, [bad400, good]);
    expect(res.text).toBe('ok');
    expect(res.model).toBe('good-fallback');
    resetModelCooldowns();
  });

  it('verifies and cites live meeting captions (caption_*) and prior-call memory (memory_*) honestly', async () => {
    const store = new LocalCorpusAgentStore([{ id: 'd1', name: 'empty.pdf', status: 'ready' }], []);
    let seenPayload: any;
    const provider = scriptedProvider([
      (req) => {
        const userMsg = req.messages.find((m): m is Extract<AgentMessage, { role: 'user' }> => m.role === 'user');
        seenPayload = JSON.parse(userMsg!.content);
        const capId = seenPayload.contextSheet.recentCaptions[0].sourceId;
        return {
          toolCalls: [{
            id: 'cap_finish',
            name: 'finish_answer',
            args: {
              answerKind: 'metric',
              title: 'Projects in TypeScript',
              summary: 'Divyanshu Sharma states that 95% of his projects are built in TypeScript.',
              bullets: ['95% of projects in TypeScript'],
              sourceIds: [capId],
            },
          }],
          provider: 'mock',
          model: 'scripted-tier-test',
          stopReason: 'tool_calls',
        };
      },
    ]);

    const res = await runAgentLoop({
      question: 'How much percentage of projects has he made in TypeScript?',
      store,
      session: {
        ownerId: 'u1',
        roomCode: 'abc',
        mode: 'meeting',
        speaker: { name: 'Divyanshu Sharma', role: 'host' },
        participants: [{ name: 'Divyanshu Sharma', role: 'host' }],
        recentCards: [],
        recentUtterances: [{ speaker: 'Divyanshu Sharma', text: '95% of my projects are in TypeScript.', at: 1 }],
        updatedAt: Date.now(),
      } as any,
      priorMeetings: [{
        title: 'Kickoff call',
        endedAt: '2026-12-20T10:00:00Z',
        keyCards: [],
        decisions: ['Launch beta on January 15'],
        openQuestions: [],
        entities: [],
      }],
      routerProviders: [provider],
      synthProviders: [provider],
    });

    expect(seenPayload.contextSheet.recentCaptions[0].sourceId).toBe('caption_1');
    expect(seenPayload.contextSheet.priorMeetings[0].sourceId).toBe('memory_1');
    expect(res.card.visibility).toBe('room');
    expect(res.card.title).toBe('Projects in TypeScript');
    expect(res.sources[0]).toMatchObject({ name: 'Live captions', location: 'Divyanshu Sharma' });
    expect(res.telemetry.verifierIssues).toEqual([]);
  });

  it('handles PDF-kerned years and signed reduction magnitudes without weakening growth sign checks', () => {
    expect(extractNumbersNormalized('S A L E S D E C K · 2 0 2 6')).toContain(2026);
    expect(extractNumbersNormalized('−26 days 67 days → 41 days')).toEqual([-26, 67, 41]);
    expect(extractNumbersNormalized('Northwind Co. - $18,400, Beacon Labs – $22,100')).toEqual([18400, 22100]);

    const seen = new Map<string, Source>([
      ['1', { id: 1, name: 'deck.pdf', location: 'Page 1', content: 'S A L E S D E C K · 2 0 2 6. DSO comparison of −26 days. Margin -26%.' }],
    ]);
    const okReduction = verifyAgentDraft({
      question: 'Summarize the 2026 deck results',
      draft: {
        answerKind: 'metric',
        title: '2026 DSO improvement',
        summary: 'In the 2026 deck, DSO was reduced by 26 days.',
        bullets: ['26-day reduction in DSO'],
        sourceIds: ['1'],
        computationIds: [],
      },
      seenSources: seen,
      computations: new Map(),
    });
    expect(okReduction.ok).toBe(true);

    const badGrowthSign = verifyAgentDraft({
      question: 'What was margin?',
      draft: {
        answerKind: 'metric',
        title: 'Margin',
        summary: 'Margin grew by 26%.',
        bullets: [],
        sourceIds: ['1'],
        computationIds: [],
      },
      seenSources: seen,
      computations: new Map(),
    });
    expect(badGrowthSign.ok).toBe(false);
    expect(badGrowthSign.issues[0]?.code).toBe('unsupported_number');
  });

  it('returns single high-confidence chart on generic ask in 0 LLM turns and omits redundant get_vault_map / listTables', async () => {
    const diagram: FigureArtifact = {
      figureId: 'Figure 1',
      title: 'Payment Timeline Diagram',
      kind: 'diagram',
      pageNumber: 1,
      confidence: 'high',
      series: [],
    };
    const chart: FigureArtifact = {
      figureId: 'Figure 1',
      title: 'Likelihood to Pay Today',
      kind: 'bar',
      pageNumber: 3,
      unit: '%',
      confidence: 'high',
      series: [{ name: 'Likelihood to Pay', unit: '%', points: [{ label: 'Northwind Co.', value: 92 }, { label: 'Acme Retail', value: 71 }] }],
    };
    const store = new LocalCorpusAgentStore(
      [{ id: 'd1', name: 'sales.pdf', status: 'ready' }],
      [mkFigRow(10, 'd1', 'sales.pdf', diagram), mkFigRow(11, 'd1', 'sales.pdf', chart)],
    );
    const tablesSpy = vi.spyOn(store, 'listTables');
    const neverCall = scriptedProvider([() => { throw new Error('Should hit 0-LLM single-chart fast-path'); }]);
    const fastRes = await runAgentLoop({
      question: "There's a graph in this document. Present that graph.",
      store,
      docs: [{
        id: 'd1',
        name: 'sales.pdf',
        status: 'ready',
        catalog: { docType: 'visual_report', metrics: [], periods: [], entities: [], tableCount: 0, figureCount: 2, pageCount: 6 },
      }],
      routerProviders: [neverCall],
      synthProviders: [neverCall],
    });
    expect(tablesSpy).not.toHaveBeenCalled();
    expect(fastRes.telemetry.modelsUsed).toEqual(['deterministic/fast-figure']);
    expect(fastRes.visualization?.series.map((p) => p.value)).toEqual([92, 71]);

    // Redundant get_vault_map is omitted when vault docs are already inline in contextSheet.
    let toolNames: string[] = [];
    const inspectTools = scriptedProvider([
      (req) => {
        toolNames = req.tools.map((t) => t.name);
        return {
          toolCalls: [{ id: 'f', name: 'finish_answer', args: { answerKind: 'refuse', title: 'None', summary: '', bullets: [], sourceIds: [], refusalReason: 'test' } }],
          provider: 'mock',
          model: 'scripted-tier-test',
          stopReason: 'tool_calls',
        };
      },
    ]);
    await runAgentLoop({
      question: 'What is this document about?',
      store,
      vaultId: 'v1',
      vaultName: 'sales',
      docs: [{
        id: 'd1',
        name: 'sales.pdf',
        status: 'ready',
        summary: 'Sales deck',
        catalog: { docType: 'visual_report', metrics: [], periods: [], entities: [], tableCount: 0, figureCount: 2, pageCount: 6 },
      }],
      routerProviders: [inspectTools],
      synthProviders: [inspectTools],
    });
    expect(toolNames).not.toContain('get_vault_map');
  });

  it('strips inline citation IDs without weakening real numeric verification and keeps caption IDs disjoint from vault_facts', async () => {
    expect(stripInlineSourceRefs('Inflated (caption_1, caption_2).', ['caption_1', 'caption_2'])).toBe('Inflated.');
    expect(stripInlineSourceRefs('92% likelihood (sourceId: -1483).', ['-1483'])).toBe('92% likelihood.');
    expect(stripInlineSourceRefs('Invoice ($18,400) dropped (-26 days), Net income was -1483 dollars.', ['-1483'])).toBe(
      'Invoice ($18,400) dropped (-26 days), Net income was -1483 dollars.',
    );

    const seen = new Map<string, Source>([
      ['-1483', { id: -1483, name: 'deck.pdf', location: 'Page 3 · Fact', content: 'Northwind Co. $18,400: 92% likelihood to pay' }],
      ['caption_1', { id: -5_000_000, name: 'Live captions', location: 'Host', content: 'Host: Northwind data is inflated' }],
      ['caption_2', { id: -5_000_001, name: 'Live captions', location: 'Host', content: 'Host: That amount is absurd' }],
    ]);
    const draft = {
      answerKind: 'narrative' as const,
      title: 'Northwind Data Assessment',
      summary: 'Deck shows Northwind Co. at 92% on $18,400; speaker called it inflated.',
      bullets: [
        'Speaker called data inflated and absurd (caption_1, caption_2).',
        'Northwind Co. shows 92% likelihood to pay $18,400 (sourceId: -1483).',
      ],
      sourceIds: ['-1483', 'caption_1', 'caption_2'],
      computationIds: [],
    };
    const ver = verifyAgentDraft({ question: 'What do you think about the Northwind data?', draft, seenSources: seen, computations: new Map() });
    expect(ver.ok).toBe(true);

    const presented = await presentVerifiedDraft({
      draft,
      citedSources: ver.citedSources,
      computations: new Map(),
      figures: new Map(),
    });
    const renderedText = JSON.stringify(presented.card.blocks);
    expect(renderedText).not.toContain('-1483');
    expect(renderedText).not.toContain('caption_1');
    expect(renderedText).not.toContain('caption_2');

    // A hallucinated real number in prose MUST still be rejected.
    const bad = verifyAgentDraft({
      question: 'What do you think about the Northwind data?',
      draft: { ...draft, bullets: ['Net income was -1483 dollars.'] },
      seenSources: seen,
      computations: new Map(),
    });
    expect(bad.ok).toBe(false);
    expect(bad.issues[0]?.code).toBe('unsupported_number');

    // vault_facts returning id: -1 must NEVER overwrite caption_1 in seenSources.
    const factNegOne: Source & { document_id: string } = {
      id: -1,
      document_id: 'd1',
      name: 'deck.pdf',
      location: 'Page 3 · Fact',
      content: 'Northwind Co.: $18,400 (92% likelihood)',
      cells: [{ heading: '__vault_artifact', text: 'text_passage' }],
    };
    const store = new LocalCorpusAgentStore([{ id: 'd1', name: 'deck.pdf', status: 'ready' }], [factNegOne]);
    const oneTurn = scriptedProvider([
      () => ({
        toolCalls: [{
          id: 'f1',
          name: 'finish_answer',
          args: {
            answerKind: 'narrative',
            title: 'Northwind Assessment',
            summary: 'Deck lists $18,400 at 92%; speaker called it inflated (caption_1).',
            bullets: ['Fact shows 92% likelihood (source: -1).'],
            sourceIds: ['-1', 'caption_1'],
          },
        }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
    ]);
    const loopRes = await runAgentLoop({
      question: 'What do you think about Northwind?',
      store,
      docs: [{ id: 'd1', name: 'deck.pdf', status: 'ready' }],
      routerProviders: [oneTurn],
      synthProviders: [oneTurn],
      session: {
        ownerId: 'u1',
        roomCode: 'r1',
        mode: 'meeting',
        speaker: { name: 'Host', role: 'host' },
        participants: [{ name: 'Host', role: 'host' }],
        cardLedger: [],
        recentUtterances: [{ speaker: 'Host', text: 'Northwind looks inflated', at: 1 }],
        updatedAt: Date.now(),
      } as any,
    });
    expect(loopRes.card.visibility).toBe('room');
    expect(loopRes.sources.map((s) => s.name)).toContain('Live captions');
    expect(loopRes.sources.map((s) => s.name)).toContain('deck.pdf');
    expect(JSON.stringify(loopRes.card.blocks)).not.toContain('caption_1');
  });

  it('build_chart creates verified counted-category charts, rejects hallucinated items, and prunes struct tools on 0-table/0-figure docs', async () => {
    const resumeRow: Source & { document_id: string } = {
      id: 701,
      document_id: 'r1',
      name: 'resume.pdf',
      location: 'Page 1 · Skills',
      content: 'Languages: Python, TypeScript, JavaScript, SQL. Frameworks: Flask, FastAPI, React, Next.js, React Native. Databases: PostgreSQL, SQLite, Redis, MongoDB. Tools: Docker, Kubernetes, Git, Kafka.',
      cells: [{ heading: '__vault_artifact', text: 'text_passage' }],
    };
    const extraRows: Array<Source & { document_id: string }> = [
      resumeRow,
      { id: 702, document_id: 'r1', name: 'resume.pdf', location: 'Page 1 · Header', content: 'Skills Summary Engineer', cells: [{ heading: '__vault_artifact', text: 'text_passage' }] },
      { id: 703, document_id: 'r1', name: 'resume.pdf', location: 'Page 1 · Exp', content: 'Built web skills in Python and TypeScript', cells: [{ heading: '__vault_artifact', text: 'text_passage' }] },
      { id: 704, document_id: 'r1', name: 'resume.pdf', location: 'Page 1 · Projects', content: 'Applied skills across APIs and databases', cells: [{ heading: '__vault_artifact', text: 'text_passage' }] },
    ];
    const store = new LocalCorpusAgentStore([{ id: 'r1', name: 'resume.pdf', status: 'ready', pageCount: 1 }], extraRows);
    const searchSpy = vi.spyOn(store, 'searchEvidence');

    let seenTools: string[] = [];
    const provider = scriptedProvider([
      (req) => {
        seenTools = req.tools.map((t) => t.name);
        return {
          toolCalls: [{
            id: 'bc1',
            name: 'build_chart',
            args: {
              title: 'Skills by Category',
              chartType: 'bar',
              unit: 'skills',
              countedCategories: [
                { label: 'Languages', items: ['Python', 'TypeScript', 'JavaScript', 'SQL', 'python'], sourceId: '701' },
                { label: 'Frameworks', items: ['Flask', 'FastAPI', 'React', 'Next.js', 'React Native'], sourceId: '701' },
                { label: 'Databases', items: ['PostgreSQL', 'SQLite', 'Redis', 'MongoDB'], sourceId: '701' },
                { label: 'Tools', items: ['Docker', 'Kubernetes', 'Git', 'Kafka'], sourceId: '701' },
              ],
            },
          }],
          provider: 'mock',
          model: 'scripted-tier-test',
          stopReason: 'tool_calls',
        };
      },
      () => ({
        toolCalls: [{
          id: 'fa1',
          name: 'finish_answer',
          args: {
            answerKind: 'chart',
            title: 'Skills by Category',
            summary: 'Frameworks leads with 5 skills, followed by Languages, Databases, and Tools at 4 each.',
            bullets: ['Frameworks: 5', 'Languages: 4'],
            sourceIds: ['701'],
            computationIds: ['comp_1'],
            chartComputationId: 'comp_1',
          },
        }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
    ]);

    const res = await runAgentLoop({
      question: 'Can you create a graph reading all my skills?',
      store,
      vaultId: 'v1',
      vaultName: 'test-vault',
      docs: [{
        id: 'r1',
        name: 'resume.pdf',
        status: 'ready',
        pageCount: 1,
        catalog: { docType: 'document', metrics: [], periods: [], entities: [], tableCount: 0, figureCount: 0, pageCount: 1 },
      }],
      routerProviders: [provider],
      synthProviders: [provider],
    });

    expect(seenTools).toContain('build_chart');
    expect(seenTools).not.toContain('get_doc_map');
    expect(seenTools).not.toContain('query_table');
    expect(seenTools).not.toContain('inspect_figure');
    // Skipped redundant extracted_figure RPC when figureCount === 0
    expect(searchSpy.mock.calls.some(([, opts]) => opts.artifactTypes?.includes('extracted_figure'))).toBe(false);
    expect(res.card.visibility).toBe('room');
    expect(res.visualization?.series).toEqual([
      { label: 'Languages', value: 4 },
      { label: 'Frameworks', value: 5 },
      { label: 'Databases', value: 4 },
      { label: 'Tools', value: 4 },
    ]);

    // Hallucinated items must fail verification in build_chart
    const badProvider = scriptedProvider([
      () => ({
        toolCalls: [{
          id: 'bc_bad',
          name: 'build_chart',
          args: {
            title: 'Fake Skills',
            countedCategories: [
              { label: 'Languages', items: ['Rust', 'Haskell'], sourceId: '701' },
              { label: 'Tools', items: ['Docker'], sourceId: '701' },
            ],
          },
        }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
      () => ({
        toolCalls: [{ id: 'f', name: 'finish_answer', args: { answerKind: 'refuse', title: 'None', summary: '', bullets: [], sourceIds: [] } }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
    ]);
    const badRes = await runAgentLoop({
      question: 'Graph my skills',
      store,
      docs: [{ id: 'r1', name: 'resume.pdf', status: 'ready', pageCount: 1 }],
      routerProviders: [badProvider],
      synthProviders: [badProvider],
    });
    expect(badRes.telemetry.toolTrace[0]?.name).toBe('build_chart');
    expect(badRes.telemetry.toolTrace[0]?.ok).toBe(false);

    // 1-turn inline finish_answer.chartData builds the verified chart without a separate build_chart turn
    const oneTurnChart = scriptedProvider([
      () => ({
        toolCalls: [{
          id: 'fa_inline',
          name: 'finish_answer',
          args: {
            answerKind: 'chart',
            title: 'Skills by Category',
            summary: 'Frameworks leads with 5 skills; Languages and Databases have 4 each.',
            bullets: ['Frameworks: 5', 'Languages: 4'],
            sourceIds: ['sourceId: 701'],
            chartData: {
              title: 'Skills by Category',
              unit: 'skills',
              countedCategories: [
                { label: 'Languages', items: ['Python', 'TypeScript', 'JavaScript', 'SQL'] },
                { label: 'Frameworks', items: ['Flask', 'FastAPI', 'React', 'Next.js', 'React Native'] },
              ],
            },
          },
        }],
        provider: 'mock',
        model: 'scripted-tier-test',
        stopReason: 'tool_calls',
      }),
    ]);
    const inlineRes = await runAgentLoop({
      question: 'Graph my skills',
      store,
      docs: [{ id: 'r1', name: 'resume.pdf', status: 'ready', pageCount: 1 }],
      routerProviders: [oneTurnChart],
      synthProviders: [oneTurnChart],
    });
    expect(inlineRes.telemetry.turns).toBe(1);
    expect(inlineRes.card.visibility).toBe('room');
    expect(inlineRes.visualization?.series).toEqual([
      { label: 'Languages', value: 4 },
      { label: 'Frameworks', value: 5 },
    ]);
  });

  it('verifier normalizes prefixed sourceIds and recognizes computationIds placed in sourceIds', () => {
    const seen = new Map<string, Source>([
      ['4121', { id: 4121, name: 'deck.pdf', location: 'Page 2', content: 'Revenue was $120K.' }],
    ]);
    const comps = new Map([
      ['comp_1', { id: 'comp_1', op: 'compute', tableId: 'compute', tableTitle: 'Total', location: 'Page 2', documentName: 'deck.pdf', numbers: [120], summary: 'Total: $120K', sourceIds: [4121] }],
    ]);
    const verPrefixed = verifyAgentDraft({
      question: 'What was revenue?',
      draft: { answerKind: 'metric', title: 'Revenue', summary: 'Revenue was $120K.', bullets: [], sourceIds: ['sourceId: 4121'], computationIds: [] },
      seenSources: seen,
      computations: new Map(),
    });
    expect(verPrefixed.ok).toBe(true);
    const verComp = verifyAgentDraft({
      question: 'What was total?',
      draft: { answerKind: 'metric', title: 'Total', summary: 'Total was $120K.', bullets: [], sourceIds: ['comp_1'], computationIds: [] },
      seenSources: new Map(),
      computations: comps,
    });
    expect(verComp.ok).toBe(true);
  });

  it('roleCandidates keeps qwen.qwen3-32b in router failover pool even when STASH_AGENT_ROUTER_MODEL is overridden', () => {
    const prevOverride = process.env.STASH_AGENT_ROUTER_MODEL;
    const prevKey = process.env.AWS_BEARER_TOKEN_BEDROCK;
    process.env.AWS_BEARER_TOKEN_BEDROCK = 'dummy-token';
    process.env.STASH_AGENT_ROUTER_MODEL = 'openai.gpt-oss-120b';
    resetModelCooldowns();
    try {
      const models = roleCandidates('router').map((p) => p.model);
      expect(models).toContain('openai.gpt-oss-120b');
      expect(models).toContain('qwen.qwen3-32b');
    } finally {
      if (prevOverride === undefined) delete process.env.STASH_AGENT_ROUTER_MODEL;
      else process.env.STASH_AGENT_ROUTER_MODEL = prevOverride;
      if (prevKey === undefined) delete process.env.AWS_BEARER_TOKEN_BEDROCK;
      else process.env.AWS_BEARER_TOKEN_BEDROCK = prevKey;
    }
  });
});
