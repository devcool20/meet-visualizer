import { describe, expect, it } from 'vitest';
import { extractDocumentArtifacts } from './extract.js';
import { tableToEvidence } from './artifacts.js';
import { observations } from './intelligence.js';
import { buildDocCatalog, buildPageIndex } from './doc-catalog.js';
import { extractDocumentFactsDetailed } from './facts.js';

describe('Indexing v2', () => {
  it('preserves full CSV tables beyond 200 rows without emitting duplicate legacy row entries', async () => {
    const lines = ['Region,Quarter,Revenue'];
    for (let i = 1; i <= 320; i++) {
      lines.push(`Region ${i % 4},Q${(i % 4) + 1} 2026,${i * 10}`);
    }
    const output = await extractDocumentArtifacts('csv', Buffer.from(lines.join('\n')), 'big.csv');
    expect(output.tables).toHaveLength(1);
    expect(output.tables![0].rowCount).toBe(320);
    expect(output.tables![0].rows).toHaveLength(320);
    // Compact entries skip emitting 320 duplicate legacy row entries
    expect(output.entries.filter((e) => e.location.startsWith('CSV · Row '))).toHaveLength(0);
    // Legacy structured_table artifact keeps a compact 200-row preview
    expect(output.entries.some((e) => e.cells?.some((c) => c.heading === '__vault_artifact' && c.text === 'structured_table'))).toBe(true);
  });

  it('keeps small CSV tables row-searchable for compatibility', async () => {
    const csv = 'Plan,MonthlyPrice\nStarter,29\nGrowth,99';
    const output = await extractDocumentArtifacts('csv', Buffer.from(csv), 'pricing.csv');
    expect(output.tables![0].rowCount).toBe(2);
    expect(output.entries.filter((e) => e.location.startsWith('CSV · Row '))).toHaveLength(2);
  });

  it('retains Actuals vs Target (mixed basis) tables in observations while excluding forecast-only tables', () => {
    const mixed = {
      id: 1,
      name: 'report.pdf',
      ...tableToEvidence({
        title: 'Revenue Performance',
        headers: ['Metric', 'Q1 2026', 'Q2 2026'],
        rows: [{ Metric: 'Revenue', 'Q1 2026': 100, 'Q2 2026': 120 }],
        qualification: 'Actuals vs Target',
        basis: 'mixed',
        location: 'Page 2 · Table 1',
      }),
    };
    const forecastOnly = {
      id: 2,
      name: 'report.pdf',
      ...tableToEvidence({
        title: 'Projected Revenue',
        headers: ['Metric', 'Q1 2027'],
        rows: [{ Metric: 'Revenue', 'Q1 2027': 200 }],
        qualification: 'Forecast',
        basis: 'forecast',
        location: 'Page 3 · Table 1',
      }),
    };
    expect(observations(mixed).length).toBe(2);
    expect(observations(forecastOnly)).toEqual([]);
  });

  it('builds doc catalog and page index from extracted artifacts', async () => {
    const csv = 'Region,Q4 2026\nNorth,150\nSouth,120';
    const out = await extractDocumentArtifacts('csv', Buffer.from(csv), 'Q4_financial_report.csv');
    const pages = buildPageIndex({
      pageCount: out.pageCount,
      basePages: out.pages,
      visualEntries: [],
      overview: out.overview,
      tables: out.tables ?? [],
    });
    const catalog = buildDocCatalog({
      name: 'Q4_financial_report.csv',
      pageCount: out.pageCount,
      overview: out.overview,
      entries: out.entries,
      tables: out.tables ?? [],
    });
    expect(pages).toHaveLength(1);
    expect(catalog.docType).toBe('financial_report');
    expect(catalog.tableCount).toBe(1);
    expect(catalog.periods).toContain('Q4 2026');
    expect(catalog.metrics).toContain('Region');
  });

  it('reports honest fact extraction status when offline', async () => {
    const savedGemini = process.env.STASH_GEMINI_EMBED_KEY;
    const savedKey = process.env.GEMINI_API_KEY;
    const savedBedrock = process.env.AWS_BEARER_TOKEN_BEDROCK;
    const savedOr = process.env.OPENROUTER_API_KEY;
    delete process.env.STASH_GEMINI_EMBED_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.AWS_BEARER_TOKEN_BEDROCK;
    delete process.env.OPENROUTER_API_KEY;
    try {
      const res = await extractDocumentFactsDetailed([
        { pageNumber: 1, sectionPath: 'Summary', text: 'Quarterly profit rose by 24.5% during Q4 2026 to $1.2M across all regions.' },
      ]);
      expect(res.status).toBe('fallback_regex');
      expect(res.entries.length).toBeGreaterThan(0);
    } finally {
      if (savedGemini !== undefined) process.env.STASH_GEMINI_EMBED_KEY = savedGemini;
      if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
      if (savedBedrock !== undefined) process.env.AWS_BEARER_TOKEN_BEDROCK = savedBedrock;
      if (savedOr !== undefined) process.env.OPENROUTER_API_KEY = savedOr;
    }
  });
});
