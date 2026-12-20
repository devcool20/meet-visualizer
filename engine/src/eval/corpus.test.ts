import { describe, expect, it } from 'vitest';
import { loadCorpus, retrieve } from './corpus.js';

describe('loadCorpus', () => {
  it('reads every committed fixture format', async () => {
    const corpus = await loadCorpus([
      'regional-performance.csv',
      'product-metrics.xlsx',
      'company-handbook.docx',
      'pricing-addendum-2026.pdf',
    ]);
    const docs = new Set(corpus.rows.map((r) => r.name));
    expect(docs.size).toBe(4);
    expect(corpus.rows.length).toBeGreaterThan(10);
  });

  it('gives every row a unique id and tags it with its document', async () => {
    const corpus = await loadCorpus(['regional-performance.csv', 'quarterly-revenue.csv']);
    expect(new Set(corpus.rows.map((r) => r.id)).size).toBe(corpus.rows.length);
    expect(corpus.rows.every((r) => r.document_id === r.name)).toBe(true);
  });

  it('carries the metadata conflict resolution ranks by', async () => {
    const corpus = await loadCorpus([
      { name: 'pricing-2026.csv', effective_date: '2026-10-01', source_priority: 1 },
      'pricing-2025.csv',
    ]);
    const newer = corpus.rows.find((r) => r.name === 'pricing-2026.csv');
    const older = corpus.rows.find((r) => r.name === 'pricing-2025.csv');
    expect(newer).toMatchObject({ effective_date: '2026-10-01', source_priority: 1 });
    expect(older).toMatchObject({ effective_date: null, source_priority: 0 });
  });

  it('refuses a format the extractor cannot read', async () => {
    await expect(loadCorpus(['notes.rtf'])).rejects.toThrow(/Unsupported fixture format/);
  });
});

describe('retrieve', () => {
  it('returns ranked candidates and a deduped subset for the planner', async () => {
    const corpus = await loadCorpus(['regional-performance.csv', 'quarterly-revenue.csv']);
    const { candidates, evidence } = retrieve(corpus, 'Revenue by region');
    expect(candidates.length).toBeGreaterThan(0);
    expect(evidence.length).toBeLessThanOrEqual(14);
    expect(evidence.length).toBeLessThanOrEqual(candidates.length);
  });
});
