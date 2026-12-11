import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { GenerationProvider } from '../generation/provider.js';
import { answerFromVault, type Source } from './answer.js';
import { extractEvidence } from './extract.js';

function mockAnswer(json: unknown): GenerationProvider {
  return {
    id: 'bedrock', model: 'test',
    async generateStructured() { return { json, raw: '', provider: 'bedrock', model: 'test' }; },
  };
}

async function performanceEvidence(): Promise<Source[]> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Performance');
  sheet.addRows([
    ['Year', 'Quarter', 'Revenue', 'Margin'],
    [2025, 'Q3', 120000, .18],
    [2026, 'Q3', 150000, .22],
  ]);
  sheet.getColumn(4).numFmt = '0%';
  return (await extractEvidence('xlsx', Buffer.from(await book.xlsx.writeBuffer()))).map((entry, index) => ({
    ...entry, id: index + 1, name: 'Performance.xlsx',
  }));
}

const q3 = [
  { source: 1, column: 2, labelColumns: [0, 1] },
  { source: 2, column: 2, labelColumns: [0, 1] },
];

describe('private vault evidence', () => {
  it('creates a year-over-year chart from exact cells with sheet citations', async () => {
    const evidence = await performanceEvidence();
    const response = await answerFromVault(mockAnswer({
      title: 'Q3 revenue across years', kind: 'bar', text: '', points: q3,
    }), 'Chart Q3 revenue across years', evidence, []);
    expect(response.card.blocks).toEqual([{ kind: 'bar_chart', series: [
      { label: '2025 · Q3', value: 120000 }, { label: '2026 · Q3', value: 150000 },
    ] }]);
    expect(response.sources.map(source => source.location)).toEqual(['Performance · A2:D2', 'Performance · A3:D3']);
  });

  it('calculates an explicitly requested change from cited cells and accepts a single quarter', async () => {
    const evidence = await performanceEvidence();
    const response = await answerFromVault(mockAnswer({
      title: 'Revenue change', kind: 'metric', operation: 'percent_change', points: q3,
    }), 'How much did it change?', evidence, ['Compare Q3 revenue in 2025 and 2026']);
    expect(response.card.blocks[0]).toMatchObject({ items: [{ value: '25%' }] });
    const metric = await answerFromVault(mockAnswer({
      title: 'Q3 2026 revenue', kind: 'bar', points: q3.slice(-1),
    }), 'What was Q3 2026 revenue?', evidence, []);
    expect(metric.card.blocks[0]).toMatchObject({ kind: 'metric_row', items: [{ value: '150000' }] });
  });

  it('keeps clarification private and discards charts with invented points or mixed metrics', async () => {
    const evidence = await performanceEvidence();
    const clarification = await answerFromVault(mockAnswer({
      title: '', kind: 'clarify', text: 'Do you mean Q3 2025 or Q3 2026?',
    }), 'What was Q3 revenue?', evidence, []);
    expect(clarification.card.title).toBe('Which reporting period?');
    for (const points of [[q3[0], { ...q3[1], column: 3 }], [{ ...q3[0], source: 200 }]]) {
      const response = await answerFromVault(mockAnswer({ kind: 'bar', points }), 'Show Q3 revenue', evidence, []);
      expect(response.sources).toEqual([]);
      expect(response.card.title).toBe('No supporting source found');
    }
  });

  it('converts percentages and preserves empty CSV cells instead of treating them as zero', async () => {
    const [row] = await extractEvidence('csv', Buffer.from('Quarter,Revenue,Margin\r\nQ3,,22%\r\n'));
    expect(row.cells?.[1].value).toBeUndefined();
    expect(row.cells?.[2]).toMatchObject({ value: 22, unit: '%' });
    await expect(extractEvidence('xlsx', Buffer.from('invalid archive'))).rejects.toThrow('Office file');
  });
});
