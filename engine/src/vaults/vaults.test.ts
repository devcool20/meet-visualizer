import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { GenerationProvider } from '../generation/provider.js';
import { answerFromVault, performanceOverview, type Source } from './answer.js';
import { extractEvidence, extractTextTables, typedCell } from './extract.js';
import { BM25Index } from './search.js';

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
  it('recovers exact borderless monthly data, signs, units and forecast context', () => {
    const rows = extractTextTables(`Forecasted Financials
PROFIT & LOSS Jul 2021 Aug 2021 Sep 2021 Total
Revenue
Café Income $162,000 $162,162 $189,000 $513,162
Operating Profit -$39,276 -$17,931 -$457 -$57,664
Misaligned $10 $20
Prose about 3 periods and 4 results`, 'Page 13');
    expect(rows).toHaveLength(6);
    expect(rows[0].cells?.at(-1)).toMatchObject({ value: 162000, unit: '$' });
    expect(rows[0].content).toContain('Forecasted Financials | Revenue');
    expect(rows[5].cells?.at(-1)).toMatchObject({ value: -457, unit: '$' });
    expect(rows[0].cells?.find(cell => cell.heading === 'Quarter')?.text).toBe('Q3');
    expect(typedCell('Loss', '($1,200)')).toMatchObject({ value: -1200, unit: '$' });
    expect(typedCell('Budget', '$1.943M')).toMatchObject({ value: 1943000, unit: '$' });
    expect(typedCell('Missing', '-').value).toBeUndefined();
  });

  it('builds a complete Q3 performance card without a model call and keeps the forecast qualification', async () => {
    const evidence = extractTextTables(`Forecasted Financials
PROFIT & LOSS Jul 2021 Aug 2021 Sep 2021 Oct 2021 Total
Revenue
Café Income $162,000 $162,162 $189,000 $181,440 $694,602
Gross Profit $58,143 $84,522 $114,238 $97,558 $354,461
Operating Profit -$39,276 -$17,931 -$457 $8,513 -$49,151`, 'Page 13')
      .map((entry, index) => ({ ...entry, id: index + 1, name: 'Report.pdf' }));
    const response = await answerFromVault({ ...mockAnswer(null), async generateStructured() { throw new Error('Unnecessary model call'); } },
      'What were our Q3 performances?', new BM25Index(evidence).search('What were our Q3 performances?', 48), []);
    expect(response.visualization?.series).toEqual([
      { label: 'Jul 2021', value: 162000 }, { label: 'Aug 2021', value: 162162 }, { label: 'Sep 2021', value: 189000 },
    ]);
    expect(response.card.title).toBe('Q3 · Jul–Sep 2021');
    expect(response.card.blocks.find(block => block.kind === 'metric_row')?.items).toHaveLength(2);
    expect(response.card.blocks.at(-1)).toMatchObject({ paragraphs: ['Figures from the report’s Forecasted Financials table.'] });
    expect(performanceOverview('What were our Q3 performances in London?', evidence, 'auto')).toBeNull();
    expect(performanceOverview('What were our Q3 gross profit performances?', evidence, 'auto')).toBeNull();
  });

  it('does not invent a complete quarter from partial monthly data', async () => {
    const evidence = extractTextTables(`Actuals
Period Jul 2021 Aug 2021
Revenue $10 $20`, 'Page 1').map((entry, index) => ({ ...entry, id: index + 1, name: 'Partial.pdf' }));
    const response = await answerFromVault(mockAnswer({ kind: 'missing' }), 'Q3 performance', evidence, []);
    expect(response.card.title).toBe('No supporting source found');
  });

  it('preserves forecast qualification and formats negative currency on calculated metrics', async () => {
    const evidence = extractTextTables(`Forecast Data
Period Oct 2021 Nov 2021
Revenue $181,440 $174,182`, 'Page 14').map((entry, index) => ({ ...entry, id: index + 1, name: 'Forecast.pdf' }));
    const response = await answerFromVault(mockAnswer({ title: 'Revenue change', kind: 'metric', operation: 'difference',
      points: [{ source: 1, column: 4, labelColumns: [3] }, { source: 2, column: 4, labelColumns: [3] }] }),
      'How did revenue change between October and November 2021?', evidence, []);
    expect(response.card.blocks[0]).toMatchObject({ items: [{ value: '-$7,258' }] });
    expect(response.card.blocks[1]).toMatchObject({ paragraphs: ['Figures from the report’s Forecast Data table.'] });
    const wrongYear = await answerFromVault(mockAnswer({ kind: 'metric', points: [{ source: 1, column: 4, labelColumns: [3] }] }),
      'What was revenue in October 2022?', evidence, []);
    expect(wrongYear.sources).toEqual([]);
  });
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
