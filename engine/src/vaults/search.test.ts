import { describe, expect, it } from 'vitest';
import { BM25Index, dedupeEvidence, fuseResults, searchTerms, VaultSearch } from './search.js';
import { factToEvidence } from './artifacts.js';
import { extractTextTables } from './extract.js';
import { answerFromVault, type Source } from './answer.js';
import type { SupabaseClient } from '@supabase/supabase-js';

const table = `Forecasted Financials
PROFIT & LOSS Jul 2021 Aug 2021 Sep 2021 Oct 2021 Total
Revenue
Café Income $162,000 $162,162 $189,000 $181,440 $694,602
Gross Profit $58,143 $84,522 $114,238 $97,558 $354,461`;
const sources = (): Source[] => extractTextTables(table, 'Page 13').map((row, index) => ({ ...row, id: index + 1, name: 'Report.pdf' }));

describe('BM25 retrieval', () => {
  it('retrieves borderless quarterly figures for a broad performance question and excludes other quarters', () => {
    const index = new BM25Index(sources());
    const matches = index.search('What were our Q3 performances?');
    expect(matches).toHaveLength(6);
    expect(matches.every(row => row.cells?.some(cell => cell.heading === 'Quarter' && cell.text === 'Q3'))).toBe(true);
    expect(matches.some(row => row.content.includes('Café Income'))).toBe(true);
    expect(searchTerms('How was the third quarter?')).toEqual(['q3']);
  });

  it('matches full month names to abbreviations and ranks rare terms above repeated common terms', () => {
    const index = new BM25Index(sources());
    expect(index.search('October income')[0].cells?.find(cell => cell.heading === 'Period')?.text).toBe('Oct 2021');
    const corpus = [{ id: 10, name: 'a', location: '', content: 'revenue '.repeat(200) },
      { id: 11, name: 'b', location: '', content: 'revenue churn' }];
    expect(new BM25Index(corpus).search('revenue churn')[0].id).toBe(11);
    expect(index.search('unrelated zebras')).toEqual([]);
  });

  it('fuses lexical and semantic rankings without losing or duplicating exact evidence', () => {
    const corpus = sources();
    const fused = fuseResults(corpus.slice(0, 3), [corpus[1], corpus[3]]);
    expect(fused[0].id).toBe(corpus[1].id);
    expect(new Set(fused.map(row => row.id)).size).toBe(4);
  });

  it('reuses a versioned index, isolates owners and drops deleted evidence on the next question', async () => {
    let pageReads = 0;
    let revision = 'first';
    const corpus = sources();
    const db = { from(table: string) {
      const filters: Record<string, string> = {};
      return {
        select() { return this; },
        eq(field: string, value: string) { filters[field] = value; return this; },
        in() { return this; },
        order() { return table === 'vault_documents' ? Promise.resolve({ data:
          filters['knowledge_vaults.owner_id'] === 'owner' && revision !== 'deleted'
            ? [{ id: 'doc', name: 'Report.pdf', updated_at: revision }] : [], error: null }) : this; },
        async range() { pageReads++; return { data: corpus.map(row => ({ ...row, document_id: 'doc' })), error: null }; },
      };
    } } as unknown as SupabaseClient;
    const search = new VaultSearch(db);
    expect((await search.keyword('owner', 'vault', 'Q3 revenue')).length).toBeGreaterThan(0);
    await search.keyword('owner', 'vault', 'Q3 profit');
    expect(pageReads).toBe(1);
    expect(await search.keyword('intruder', 'vault', 'Q3 revenue')).toEqual([]);
    revision = 'second';
    await search.keyword('owner', 'vault', 'Q3 revenue');
    expect(pageReads).toBe(2);
    revision = 'deleted';
    expect(await search.keyword('owner', 'vault', 'Q3 revenue')).toEqual([]);
  });

  it('dedupes overlapping overlapping text passages while preserving atomic facts and structured figures', () => {
    const overlapA: Source = {
      id: 1,
      name: 'Report.pdf',
      location: 'Page 5',
      content: 'Scientists report seeing real productivity gains from AI with around seven hours saved each week across surveyed labs.',
    };
    const overlapB: Source = {
      id: 2,
      name: 'Report.pdf',
      location: 'Page 5',
      content: 'Scientists report seeing real productivity gains from AI with around seven hours saved each week across surveyed labs and more output.',
    };
    const fact: Source = {
      ...factToEvidence({
        metric: 'Time saved per week',
        valueNum: 7,
        valueText: '7',
        unit: 'hours',
        entity: 'Scientists',
        pageNumber: 5,
        sourceSpan: 'almost 7 hours saved a week',
      }),
      id: -10,
      name: 'Report.pdf',
    };
    const deduped = dedupeEvidence([fact, overlapA, overlapB], 14);
    expect(deduped.map((d) => d.id)).toEqual([-10, 1]);
  });
});

describe('multi-document retrieval', () => {
  const row = (id: number, document_id: string, content = 'price ' + id): Source =>
    ({ id, document_id, name: 'report.pdf', location: 'p1', content });

  it('reserves top slots before truncating even with identical filenames', () => {
    const pdf = Array.from({ length: 90 }, (_, i) => row(i, 'pdf'));
    const hits = fuseResults([...pdf, row(91, 'csv'), row(92, 'deck')], pdf, 14);
    expect(hits.slice(0, 3).map(r => r.document_id)).toEqual(['pdf', 'csv', 'deck']);
    expect(hits.filter(r => r.document_id === 'pdf')).toHaveLength(7);
    expect(fuseResults(pdf, [], 14)).toHaveLength(14);
  });

  it('keeps differing numbers and independent sources while collapsing repeated passages', () => {
    const price = 'Annual subscription price for all our enterprise accounts is $100 per seat';
    const hits = fuseResults([row(1, 'a', price), row(2, 'a', price + ' today'),
      row(3, 'a', price.replace('100', '120')), row(4, 'b', price)], []);
    expect(hits.map(r => r.id)).toEqual([1, 4, 3]);
  });

  it('ranks matching facts by authority then date and sends dated versions to synthesis', async () => {
    const price = (id: number, source_priority: number, effective_date: string): Source => ({
      ...row(id, String(id)),
      ...factToEvidence({ metric: 'Price', valueText: String(-id), unit: 'USD',
        pageNumber: 1, sourceSpan: 'Price in USD' }),
      source_priority, effective_date,
    });
    const evidence = dedupeEvidence([price(-10, 0, '2026-12-01'), price(-20, 1, '2026-01-01'),
      price(-30, 1, '2026-06-01')]);
    expect(evidence.map(r => r.id)).toEqual([-30, -20, -10]);
    const result = await answerFromVault({
      question: 'Compare price versions',
      evidence,
      provider: {
        id: 'bedrock', model: 'test',
        async generateStructured({ user }) {
          expect(JSON.parse(user).evidence[0]).toMatchObject({
            id: -30, sourcePriority: 1, effectiveDate: '2026-06-01',
          });
          return { json: { answerKind: 'text', answerText: '30 vs 20 USD', sourceIds: [-30, -20] },
            raw: '', provider: 'bedrock', model: 'test' };
        },
      },
    });
    expect(result.sources[0].location).toContain('2026-06-01');
    expect(result.sources[1].location).toContain('2026-01-01');
  });
});
