import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { GenerationProvider } from '../generation/provider.js';
import { answerFromVault, deckBrief, documentFlow, documentVisual, vaultOverview, type Source } from './answer.js';
import { figureToEvidence, tableToEvidence, type FigureArtifact, type TableSchema } from './artifacts.js';
import { extractDocumentArtifacts, extractEvidence, extractTextTables, typedCell } from './extract.js';
import { BM25Index } from './search.js';

it('renders a numbered procedure as a sourced flow without assigning numeric values', () => {
  const result = documentFlow('Maintenance plan', { id: 1, name: 'Guide.pdf', location: 'Page 1',
    content: '1. Inspect the equipment: Review each panel. 2. Schedule the repair: Book a technician. 3. Verify operation: Document the result.' });
  expect(result?.card.blocks).toEqual([{ kind: 'status_list', rows: [
    { state: 'info', text: 'Inspect the equipment' },
    { state: 'info', text: 'Schedule the repair' },
    { state: 'info', text: 'Verify operation' },
  ] }]);
  expect(result?.sources[0].location).toBe('Page 1');
});

it('keeps steps across pages and renders unnumbered topics without implying order', () => {
  const doc = { name: 'Guide.pdf', title: 'Maintenance plan' };
  const pages = [
    { id: 1, name: doc.name, location: 'Page 1 · Preparation',
      content: '1. Inspect the equipment: review the panels.' },
    { id: 2, name: doc.name, location: 'Page 2 · Follow-up',
      content: '2. Schedule the repair: book a technician. 3. Verify operation: record the result.' },
  ];
  const flow = documentVisual(doc, pages, 'Visualize this document', 'auto');
  expect(flow?.sources.map(row => row.location)).toEqual(pages.map(row => row.location));
  expect(flow?.card.blocks[0]).toMatchObject({ kind: 'status_list', rows: [
    { text: 'Inspect the equipment' }, { text: 'Schedule the repair' }, { text: 'Verify operation' },
  ] });
  const map = documentVisual(doc, pages.map(page => ({ ...page, content: 'Reference material only.' })),
    'Visualize this document', 'auto');
  expect(map?.card.blocks[0]).toMatchObject({ kind: 'status_list', ordered: false,
    rows: [{ text: 'Preparation' }, { text: 'Follow-up' }] });
});

it('uses legacy slide synopses when briefing a pitch deck', () => {
  const name = 'examplepitchdeck.pdf';
  const brief = deckBrief({ name }, [
    { id: 1, name, location: 'Page 2 · Problem', content: 'Orders are lost when warehouse schedules diverge.' },
    { id: 2, name, location: 'Page 3 · Solution', content: 'Short extracted slide text.' },
    { id: 3, name, location: 'Page 3 · Visual', content: 'A shared inventory system sends alerts before items sell out. Keywords: inventory',
      cells: [{ heading: '__vault_image', text: 'pages/3.jpg' }] },
    { id: 4, name, location: 'Page 5 · Rollout', content: 'Two distribution centers will pilot the shared system.' },
  ]);
  expect(brief?.card.blocks[0]).toMatchObject({ kind: 'bullets', items: expect.arrayContaining([
    'The proposal: A shared inventory system sends alerts before items sell out.',
  ]) });
  expect(brief?.sources.map(row => row.location)).toContain('Page 3 · Visual');
});

it('describes a mixed vault from all ready document descriptions', () => {
  const result = vaultOverview('Trial vault', [
    { name: 'coastal.pdf', status: 'ready', title: 'Coastal reliability', headings: ['Outage timeline', 'Maintenance'],
      summary: 'Coastal reliability Explains the causes of recent outages and the maintenance response.' },
    { name: 'hiring.docx', status: 'ready', title: 'Hiring workflow', headings: ['Candidate intake', 'Interview stages'] },
    { name: 'unsynced.pdf', status: 'indexing' },
  ]);
  expect(result.card.title).toBe('Trial vault');
  expect(result.card.blocks).toContainEqual({ kind: 'bullets', items: [
    'Coastal reliability — Explains the causes of recent outages and the maintenance response.', 'Hiring workflow — Candidate intake, Interview stages',
  ] });
  expect(result.sources.map(source => source.name)).toEqual(['coastal.pdf', 'hiring.docx']);
});

it('routes unrelated imported documents to the right answer evidence', async () => {
  const xlsx = new ExcelJS.Workbook();
  xlsx.addWorksheet('Farmland').addRows([['Plot', 'Irrigation litres'], ['North', 410], ['South', 370]]);
  const inputs = [
    { format: 'xlsx' as const, name: 'Irrigation.xlsx', id: 'orchard', bytes: Buffer.from(await xlsx.xlsx.writeBuffer()) },
    { format: 'csv' as const, name: 'Warehouse.csv', id: 'warehouse', bytes: Buffer.from('Week,Incoming pallets\nWeek 1,240\nWeek 2,260\n') },
    { format: 'notion' as const, name: 'Cold chain incident notes', id: 'incident', bytes: Buffer.from(JSON.stringify([
      'Why the cold chain alarm stopped. During a storm, rain seeped into the relay enclosure and tripped the alarm circuit. The backup battery remained fully charged.',
    ])) },
  ];
  const extracted = await Promise.all(inputs.map(async input => ({
    ...input, artifacts: await extractDocumentArtifacts(input.format, input.bytes, input.name),
  })));
  let nextId = 0;
  const rows: Source[] = extracted.flatMap(input => input.artifacts.entries.map(entry => ({
    ...entry, id: ++nextId, document_id: input.id, name: input.name,
  })));
  const question = 'Why did the cold chain alarm stop during the storm?';
  const evidence = new BM25Index(rows).search(question, 14);
  expect(evidence[0]?.document_id).toBe('incident');
  const cited = evidence.find(row => row.document_id === 'incident' && row.location !== 'Document Overview');
  expect(cited?.content).toContain('rain seeped into the relay enclosure');
  const result = await answerFromVault({ question, evidence, provider: mockAnswer({
    answerKind: 'text', title: 'Relay fault', answerText: 'Rain seeped into the relay enclosure and tripped the alarm circuit.', sourceIds: [cited?.id],
  }) });
  expect(result.sources.map(source => source.name)).toEqual(['Cold chain incident notes']);
  expect(result.card.blocks).toContainEqual({ kind: 'text', paragraphs: ['Rain seeped into the relay enclosure and tripped the alarm circuit.'] });
});

function mockAnswer(json: unknown): GenerationProvider {
  return {
    id: 'bedrock',
    model: 'test',
    async generateStructured() {
      return { json, raw: '', provider: 'bedrock', model: 'test' };
    },
  };
}

async function performanceEvidence(): Promise<Source[]> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Performance');
  sheet.addRows([
    ['Year', 'Quarter', 'Revenue', 'Margin'],
    [2025, 'Q3', 120000, 0.18],
    [2026, 'Q3', 150000, 0.22],
  ]);
  sheet.getColumn(4).numFmt = '0%';
  return (await extractEvidence('xlsx', Buffer.from(await book.xlsx.writeBuffer()))).map((entry, index) => ({
    ...entry,
    id: index + 1,
    name: 'Performance.xlsx',
  }));
}

function financialTableSource(id = 1): Source {
  const table: TableSchema = {
    title: 'Forecasted Financials · PROFIT & LOSS',
    qualification: 'Forecasted Financials',
    location: 'Page 13 · Table 1',
    headers: ['Metric', 'Jul 2021', 'Aug 2021', 'Sep 2021', 'Oct 2021', 'Total'],
    units: {
      'Jul 2021': '$',
      'Aug 2021': '$',
      'Sep 2021': '$',
      'Oct 2021': '$',
      Total: '$',
    },
    rows: [
      { Metric: 'Café Income', 'Jul 2021': 162000, 'Aug 2021': 162162, 'Sep 2021': 189000, 'Oct 2021': 181440, Total: 694602 },
      { Metric: 'Gross Profit', 'Jul 2021': 58143, 'Aug 2021': 84522, 'Sep 2021': 114238, 'Oct 2021': 97558, Total: 354461 },
      { Metric: 'Operating Profit', 'Jul 2021': -39276, 'Aug 2021': -17931, 'Sep 2021': -457, 'Oct 2021': 8513, Total: -49151 },
    ],
  };
  return { ...tableToEvidence(table), id, name: 'Report.pdf' };
}

describe('universal private vault engine', () => {
  it('recovers exact borderless monthly data, signs, units and forecast context', () => {
    const rows = extractTextTables(
      `Forecasted Financials
PROFIT & LOSS Jul 2021 Aug 2021 Sep 2021 Total
Revenue
Café Income $162,000 $162,162 $189,000 $513,162
Operating Profit -$39,276 -$17,931 -$457 -$57,664
Misaligned $10 $20
Prose about 3 periods and 4 results`,
      'Page 13',
    );
    expect(rows).toHaveLength(6);
    expect(rows[0].cells?.at(-1)).toMatchObject({ value: 162000, unit: '$' });
    expect(rows[0].content).toContain('Forecasted Financials | Revenue');
    expect(rows[5].cells?.at(-1)).toMatchObject({ value: -457, unit: '$' });
    expect(rows[0].cells?.find((cell) => cell.heading === 'Quarter')?.text).toBe('Q3');
    expect(typedCell('Loss', '($1,200)')).toMatchObject({ value: -1200, unit: '$' });
    expect(typedCell('Budget', '$1.943M')).toMatchObject({ value: 1943000, unit: '$' });
    expect(typedCell('Missing', '-').value).toBeUndefined();
  });

  it('builds wide financial Q3 performance charts from structured tables and preserves forecast caveats', async () => {
    const evidence = [financialTableSource(1)];
    const bm25 = new BM25Index(evidence).search('What were our Q3 performances?', 12);
    expect(bm25.length).toBeGreaterThan(0);

    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'table_chart',
        title: 'Q3 · Jul–Sep 2021',
        artifactId: 1,
        sourceIds: [1],
        insight: {
          headline: 'Revenue grew through Q3 while losses narrowed',
          summary: 'Café Income climbed from $162,000 in Jul 2021 to $189,000 in Sep 2021.',
        },
        tablePlan: {
          orientation: 'columns',
          labelColumn: 'Metric',
          valueColumns: ['Jul 2021', 'Aug 2021', 'Sep 2021'],
          filters: [{ column: 'Metric', match: 'Café Income' }],
          operation: 'raw',
          chartType: 'bar',
          highlightMetrics: ['Operating Profit'],
        },
      }),
      question: 'What were our Q3 performances?',
      evidence: bm25,
    });

    expect(response.visualization?.series).toEqual([
      { label: 'Jul 2021', value: 162000 },
      { label: 'Aug 2021', value: 162162 },
      { label: 'Sep 2021', value: 189000 },
    ]);
    expect(response.card.title).toBe('Q3 · Jul–Sep 2021');
    expect(response.card.blocks.find((block) => block.kind === 'metric_row')?.items?.[0]).toMatchObject({
      value: '-$457',
    });
    expect(response.card.blocks.at(-1)).toMatchObject({
      paragraphs: ['Figures from: Forecasted Financials'],
    });
  });

  it('plots universal 12-category figures with long labels instead of falling back to full pages', async () => {
    const categories = [
      'Programming, Software Development, and Engineering',
      'Core Sciences (CS, AI, Math, Physics, Biology, Chem)',
      'Writing, Editing, and Content Creation',
      'Education, Learning, and Academic Tutoring',
      'General Knowledge, Research, and Fact-Finding',
      'Personal Advice, Counseling, and Life Guidance',
      'Creative Media, Design, and Entertainment',
      'Data Analysis, Visualization, and Modeling',
      'Business Strategy, Operations, and Finance',
      'Language Translation and Linguistics',
      'Health, Wellness, and Medical Information',
      'Policy, Law, and Governance Analysis',
    ];
    const fig: FigureArtifact = {
      figureId: 'Figure 4',
      title: 'Level-1 Task Representation in Gemini Interactions (including API)',
      kind: 'horizontal_bar',
      pageNumber: 14,
      pageKey: 'vault/doc/pages/14.jpg',
      cropKey: 'vault/doc/pages/p14_fig1.jpg',
      unit: '%',
      confidence: 'high',
      caption: 'Percentage breakdown across 12 task categories in Gemini interactions.',
      series: [
        {
          name: 'Share of interactions',
          unit: '%',
          points: categories.map((label, idx) => ({
            label,
            value: Number((42.5 - idx * 3.5).toFixed(1)),
          })),
        },
      ],
    };
    const ev: Source = {
      ...figureToEvidence(fig, fig.caption, ['gemini', 'tasks']),
      id: 14,
      name: 'AI-in-Science.pdf',
    };

    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'figure_chart',
        title: 'Task Representation in Gemini',
        artifactId: 14,
        sourceIds: [14],
        insight: {
          headline: 'Software & core sciences lead usage',
          summary: 'Programming and Core Sciences together make up over 80% of interactions.',
        },
      }),
      question: 'Can you draw the bar graph of task representation in Gemini interactions?',
      evidence: [ev],
      signUrl: async (key) => `https://signed.example/${key}`,
    });

    expect(response.visualization?.type).toBe('bar');
    const misrouted = await answerFromVault({
      provider: mockAnswer({answerKind:'cropped_figure', artifactId:14, sourceIds:[14]}),
      question:'Draw a bar graph of task representation', evidence:[ev],
      signUrl:async()=> 'https://signed.example/image',
    });
    expect(misrouted.visualization?.series).toHaveLength(12);
    expect(response.visualization?.series).toHaveLength(12);
    expect(response.visualization?.series[0].label).toBe(categories[0]);
    expect(response.visualization?.insight?.headline).toBe('Software & core sciences lead usage');
    expect(response.card.blocks.every((b) => b.kind !== 'image')).toBe(true);
  });

  it.each(['cropped_figure','clarify','text'])('recovers a legacy graph despite a %s decision', async answerKind => {
    const result = await answerFromVault({
      provider: mockAnswer({answerKind, title:'Fleet', artifactId:8, sourceIds:[8], answerText:'See the original.'}),
      question:'Draw the bar graph of fleet capacity',
      evidence:[{id:8, name:'Fleet.pdf', location:'Page 7', cells:[{heading:'__vault_image',text:'page.png'}],
        content:'Figure 3: Fleet capacity\n- North harbour and surrounding districts: 1,200\n- East: 800\n- South: 520\n\nTable 1: 99'}],
    });
    expect(result.visualization?.series.map(p=>p.value)).toEqual([1200,800,520]);
  });

  it('serves cropped figure images for unplottable diagrams or memes alongside original page URL', async () => {
    const memeFig: FigureArtifact = {
      figureId: 'Meme 1',
      title: 'Debugging at 3 AM',
      kind: 'photo',
      pageNumber: 1,
      pageKey: 'vault/meme/pages/1.jpg',
      cropKey: 'vault/meme/pages/p1_fig1.jpg',
      confidence: 'high',
      caption: 'Two developers staring at green tests that fail in production.',
      series: [],
    };
    const ev: Source = {
      ...figureToEvidence(memeFig, memeFig.caption, ['debugging', 'meme']),
      id: 9,
      name: 'memes.pdf',
    };

    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'cropped_figure',
        title: 'Debugging at 3 AM',
        answerText: 'Tests pass locally while production burns.',
        artifactId: 9,
        sourceIds: [9],
      }),
      question: 'Show me the debugging meme',
      evidence: [ev],
      signUrl: async (key) => `https://signed.example/${key}`,
    });

    const img = response.card.blocks.find((b) => b.kind === 'image');
    expect(img).toMatchObject({
      kind: 'image',
      url: 'https://signed.example/vault/meme/pages/p1_fig1.jpg',
      cropUrl: 'https://signed.example/vault/meme/pages/p1_fig1.jpg',
      pageUrl: 'https://signed.example/vault/meme/pages/1.jpg',
    });
  });

  it('reconstructs legacy Metric/Period tables for backward compatibility and calculates metrics', async () => {
    const evidence = extractTextTables(
      `Forecast Data
Period Oct 2021 Nov 2021
Revenue $181,440 $174,182`,
      'Page 14',
    ).map((entry, index) => ({ ...entry, id: index + 1, name: 'Forecast.pdf' }));

    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'metric',
        title: 'Revenue change',
        artifactId: 1,
        sourceIds: [1],
        tablePlan: {
          orientation: 'columns',
          labelColumn: 'Metric',
          valueColumns: ['Oct 2021', 'Nov 2021'],
          filters: [{ column: 'Metric', match: 'Revenue' }],
          operation: 'difference',
        },
      }),
      question: 'How did revenue change between October and November 2021?',
      evidence,
    });

    expect(response.card.blocks[0]).toMatchObject({ items: [{ value: '-$7,258' }] });
    expect(response.card.blocks.at(-1)).toMatchObject({
      paragraphs: ['Figures from: Forecast Data'],
    });
  });

  it('extracts structured tables from XLSX spreadsheets and calculates YoY growth', async () => {
    const evidence = await performanceEvidence();
    const tableRow = evidence.find((e) => e.cells?.some((c) => c.heading === '__vault_artifact' && c.text === 'structured_table'));
    expect(tableRow).toBeDefined();

    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'metric',
        title: 'Q3 revenue change',
        artifactId: tableRow!.id,
        sourceIds: [tableRow!.id],
        tablePlan: {
          orientation: 'rows',
          labelColumn: 'Year',
          valueColumns: ['Revenue'],
          operation: 'percent_change',
        },
      }),
      question: 'How much did Q3 revenue change?',
      evidence,
    });

    expect(response.card.blocks[0]).toMatchObject({ items: [{ value: '25%' }] });
  });

  it('keeps clarification private and reports missing evidence cleanly', async () => {
    const evidence = await performanceEvidence();
    const clarification = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'clarify',
        title: '',
        answerText: 'Do you mean Q3 2025 or Q3 2026?',
      }),
      question: 'What was Q3 revenue?',
      evidence,
    });
    expect(clarification.card.title).toBe('Quick clarification');
    expect(clarification.card.kindHint).toBe('clarify');
    expect(clarification.card.visibility).toBe('private');

    const missing = await answerFromVault({
      provider: mockAnswer({ answerKind: 'missing' }),
      question: 'What is on Mars?',
      evidence,
    });
    expect(missing.sources).toEqual([]);
    expect(missing.card.title).toBe('No supporting source found');
  });

  it('picks the bar panel over sibling pie panel without asking an absurd clarification question', async () => {
    const pieFig: FigureArtifact = {
      figureId: 'Figure 5A',
      title: 'Share of Specialized Models by Domain',
      caption: 'Panel A OpenAlex domains.',
      kind: 'pie',
      pageNumber: 15,
      pageKey: 'v/d/pages/15.jpg',
      cropKey: 'v/d/pages/p15_fig1.jpg',
      unit: '%',
      confidence: 'high',
      series: [
        {
          name: 'Domains',
          unit: '%',
          points: [
            { label: 'Physical Sciences', value: 54.1 },
            { label: 'Life Sciences', value: 20.4 },
            { label: 'Health Sciences', value: 15.3 },
            { label: 'Social Sciences', value: 10.2 },
          ],
        },
      ],
    };
    const barFig: FigureArtifact = {
      figureId: 'Figure 5B',
      title: 'Top 10 OpenAlex Fields (Specialized Models)',
      caption: 'Panel B top 10 OpenAlex fields percentage of models.',
      kind: 'horizontal_bar',
      pageNumber: 15,
      pageKey: 'v/d/pages/15.jpg',
      cropKey: 'v/d/pages/p15_fig2.jpg',
      unit: '%',
      confidence: 'high',
      series: [
        {
          name: 'OpenAlex fields',
          unit: '%',
          points: [
            { label: 'Computer Science', value: 31.8 },
            { label: 'Medicine', value: 13.3 },
            { label: 'Biochemistry, Genetics and Molecular Biology', value: 10.4 },
            { label: 'Engineering', value: 7.7 },
            { label: 'Earth and Planetary Sciences', value: 3.4 },
            { label: 'Agricultural and Biological Sciences', value: 3.2 },
            { label: 'Mathematics', value: 2.9 },
            { label: 'Pharmacology, Toxicology and Pharmaceutics', value: 2.8 },
            { label: 'Social Sciences', value: 2.7 },
            { label: 'Materials Science', value: 2.6 },
          ],
        },
      ],
    };
    const evs: Source[] = [
      { ...figureToEvidence(pieFig, pieFig.caption, ['domains', 'models']), id: 501, name: 'AI.pdf' },
      { ...figureToEvidence(barFig, barFig.caption, ['openalex', 'top 10', 'fields']), id: 502, name: 'AI.pdf' },
    ];

    // Even if an LLM erroneously returns answerKind='clarify', answerFromVault picks Panel B (bar) directly
    const response = await answerFromVault({
      provider: mockAnswer({
        answerKind: 'clarify',
        title: 'Which graph?',
        answerText: 'Which kind of graph are you asking for?',
      }),
      question: 'Percentage of models in bar graph',
      evidence: evs,
      signUrl: async (k) => `https://signed.example/${k}`,
    });
    expect(response.card.kindHint).not.toBe('clarify');
    expect(response.visualization?.type).toBe('bar');
    expect(response.visualization?.series).toHaveLength(10);
    expect(response.visualization?.series[0]).toEqual({ label: 'Computer Science', value: 31.8 });
    expect(response.card.blocks.every((b) => b.kind !== 'image')).toBe(true);
  });

  it('emits doc_overview + structured_table for CSV/XLSX and validates corrupt archives', async () => {
    const csvOut = await extractDocumentArtifacts(
      'csv',
      Buffer.from('Quarter,Revenue,Margin\r\nQ3,,22%\r\nQ4,150000,25%\r\n'),
      'metrics.csv',
    );
    expect(csvOut.overview.title).toBe('metrics.csv');
    expect(csvOut.entries.some((e) => e.cells?.some((c) => c.text === 'structured_table'))).toBe(true);
    await expect(extractEvidence('xlsx', Buffer.from('invalid archive'))).rejects.toThrow('Office file');
  });
});

it('preserves the complete comparison and its final number beyond the old character limits', async () => {
  const summary = 'Quarterly results. '.repeat(28).trim();
  const point = 'Forecast: ' + 'Additional context. '.repeat(13) + 'Ending ARR reached $19.80M.';
  const result = await answerFromVault({
    question: 'Compare the two reports',
    evidence: [{ id: 1, name: 'Report.pdf', location: 'Page 4', content: point }],
    provider: mockAnswer({ answerKind: 'bullets', answerText: summary, bullets: [point], sourceIds: [1] }),
  });
  expect(result.card.blocks).toEqual([
    { kind: 'text', paragraphs: [summary] },
    { kind: 'bullets', items: [point] },
  ]);
});
