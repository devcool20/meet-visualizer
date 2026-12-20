import { expect, test } from 'vitest';
import { overviewWithVisuals, parseArtifactPayload, tableToEvidence, type TableSchema } from './artifacts.js';

test('uses indexed scan descriptions for an otherwise textless PDF overview', () => {
  const overview = { title: 'Field notes', pageCount: 2, headings: [], figures: [], tables: [], summary: '2-page PDF document.' };
  const updated = overviewWithVisuals(overview, [
    { page_num: 1, location: 'Page 1 · Visual', content: 'Pumps shut down after flooding.' },
    { page_num: 2, location: 'Page 2 · Visual', content: 'The repair crew moved the batteries.' },
  ]);
  expect(updated.summary).toBe('Pumps shut down after flooding. The repair crew moved the batteries.');
});

test('large table evidence keeps the complete structured payload and a compact preview', () => {
  const table: TableSchema = {
    title: 'Weekly output',
    location: 'Production sheet',
    headers: ['Team', 'Output'],
    rows: Array.from({ length: 2000 }, (_, index) => ({
      Team: `Production team ${index}`,
      Output: index,
    })),
  };

  const evidence = tableToEvidence(table);

  expect(evidence.content.length).toBeLessThanOrEqual(5800);
  expect(parseArtifactPayload<TableSchema>(evidence.cells)).toEqual(table);
});
