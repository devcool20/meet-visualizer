import { expect, test } from 'vitest';
import { parseArtifactPayload, tableToEvidence, type TableSchema } from './artifacts.js';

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
