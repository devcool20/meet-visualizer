import type { Cell, Evidence } from './extract.js';

export type ArtifactType =
  | 'doc_overview'
  | 'text_passage'
  | 'structured_table'
  | 'extracted_figure'
  | 'atomic_fact';

export interface FactRecord {
  metric: string;
  valueNum?: number;
  valueText: string;
  unit?: string;
  period?: string;
  entity?: string;
  sectionPath?: string;
  pageNumber: number;
  sourceSpan: string;
}

export type TableBasis = 'actual' | 'forecast' | 'budget' | 'projected' | 'target' | 'mixed' | 'unspecified';

export interface TableSchema {
  title: string;
  headers: string[];
  rows: Array<Record<string, string | number>>;
  units?: Record<string, string>;
  cellUnits?: Array<Record<string,string>>;
  qualification?: string;
  basis?: TableBasis;
  pageNumber?: number;
  location: string;
}

export interface FullTableRecord extends TableSchema {
  rowCount: number;
}

export interface PageIndexRecord {
  pageNumber: number;
  title: string;
  synopsis: string;
  headings: string[];
  hasVisual: boolean;
  wordCount: number;
}

export interface DocCatalog {
  docType: string;
  entities: string[];
  metrics: string[];
  periods: string[];
  tableCount: number;
  figureCount: number;
  pageCount: number;
}

export interface FigureSeries {
  name: string;
  unit?: string;
  points: Array<{ label: string; value: number }>;
}

export interface FigureArtifact {
  figureId: string;
  title: string;
  caption: string;
  kind:
    | 'bar'
    | 'horizontal_bar'
    | 'grouped_bar'
    | 'stacked_bar'
    | 'line'
    | 'area'
    | 'pie'
    | 'donut'
    | 'scatter'
    | 'table'
    | 'diagram'
    | 'meme'
    | 'photo';
  bbox: [number, number, number, number]; // normalized 0..1000 [ymin, xmin, ymax, xmax]
  unit?: string;
  qualification?: string;
  confidence: 'high' | 'medium' | 'low';
  series: FigureSeries[];
  pageNumber: number;
  pageKey: string;
  cropKey?: string;
}

export interface DocOverview {
  title: string;
  pageCount: number;
  headings: string[];
  figures: string[];
  tables: string[];
  summary: string;
}

export const ARTIFACT_HEADING = '__vault_artifact';
export const PAYLOAD_HEADING = '__vault_payload';
export const IMAGE_HEADING = '__vault_image';
export const CROP_HEADING = '__vault_crop';

export function overviewToEvidence(overview: DocOverview): Evidence {
  const parts = [
    overview.title ? `Document: ${overview.title}` : '',
    `Pages: ${overview.pageCount}`,
    overview.headings.length ? `Sections: ${overview.headings.slice(0, 18).join(' | ')}` : '',
    overview.figures.length ? `Figures: ${overview.figures.slice(0, 24).join(' | ')}` : '',
    overview.tables.length ? `Tables: ${overview.tables.slice(0, 18).join(' | ')}` : '',
    overview.summary,
  ].filter(Boolean);

  return {
    location: 'Document Overview',
    content: parts.join('\n').slice(0, 5800),
    cells: [
      { heading: ARTIFACT_HEADING, text: 'doc_overview' },
      { heading: PAYLOAD_HEADING, text: JSON.stringify(overview) },
    ],
  };
}

export function overviewWithVisuals(overview: DocOverview, evidence: Evidence[]): DocOverview {
  const figures = new Set(overview.figures);
  const descriptions: string[] = [];
  const pages = new Set<number>();
  for (const entry of evidence) {
    const figure = parseArtifactPayload<FigureArtifact>(entry.cells);
    if (figure) figures.add(`p.${figure.pageNumber}: ${figure.title}`);
    const page = entry.page_num;
    if (page === undefined || pages.has(page) || !entry.content.trim()) continue;
    pages.add(page);
    const description = (figure?.caption || figure?.title || entry.content).replace(/\s+/g, ' ').trim();
    if (description) descriptions.push(description.slice(0, 180));
  }
  const existing = /^\d+-page PDF document\.?$/i.test(overview.summary.trim()) ? '' : overview.summary;
  return {
    ...overview,
    figures: [...figures].slice(0, 30),
    summary: [existing, ...descriptions.slice(0, 3)].filter(Boolean).join(' ').slice(0, 650),
  };
}

export function tableUnit(table: TableSchema, row: TableSchema['rows'][number], column: string, rowIndex?: number) {
  const explicit = table.cellUnits?.[rowIndex ?? table.rows.indexOf(row)]?.[column];
  if (explicit) return explicit;
  const label = String(row[table.headers[0]] ?? '');
  const rowUnit = /\(\s*([$%\u20ac\u00a3\u20b9][KMB]?)\s*\)/i.exec(label)?.[1];
  return rowUnit ?? table.units?.[column];
}

export function tableToEvidence(table: TableSchema): Evidence {
  const previewRows = table.rows.slice(0, 24).map((row) =>
    table.headers
      .map((h) => (row[h] !== undefined && row[h] !== '' ? `${h}: ${row[h]}` : ''))
      .filter(Boolean)
      .join(' | '),
  );
  const content = [
    table.qualification ? `[${table.qualification}]` : '',
    table.title,
    `Columns: ${table.headers.join(', ')}`,
    ...previewRows,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 5800);

  return {
    location: table.location.slice(0, 180),
    content,
    cells: [
      { heading: ARTIFACT_HEADING, text: 'structured_table' },
      { heading: PAYLOAD_HEADING, text: JSON.stringify(table) },
    ],
  };
}

export function figureToEvidence(
  fig: FigureArtifact,
  pageSummary: string,
  keywords: string[],
): Evidence {
  const seriesText = fig.series
    .map((s) => {
      const pts = s.points
        .map((p) => `${p.label}: ${p.value}${s.unit ?? fig.unit ?? ''}`)
        .join(', ');
      return `${s.name}${s.unit ? ` (${s.unit})` : ''}: ${pts}`;
    })
    .join('\n');

  const content = [
    fig.figureId && fig.title ? `${fig.figureId}: ${fig.title}` : fig.title || fig.figureId,
    fig.caption,
    fig.qualification ? `Note: ${fig.qualification}` : '',
    seriesText,
    pageSummary,
    keywords.length ? `Keywords: ${keywords.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 5800);

  const cells: Cell[] = [
    { heading: ARTIFACT_HEADING, text: 'extracted_figure' },
    { heading: IMAGE_HEADING, text: fig.pageKey },
    ...(fig.cropKey ? [{ heading: CROP_HEADING, text: fig.cropKey }] : []),
    { heading: PAYLOAD_HEADING, text: JSON.stringify(fig) },
  ];

  return {
    location: `Page ${fig.pageNumber} · ${fig.figureId || 'Figure'}`.slice(0, 180),
    content,
    cells,
  };
}

export function factToEvidence(fact: FactRecord): Evidence {
  const summary = [
    `${fact.metric}: ${fact.valueText}${fact.unit ? ` ${fact.unit}` : ''}`,
    fact.entity ? `Entity: ${fact.entity}` : '',
    fact.period ? `Period: ${fact.period}` : '',
    fact.sectionPath ? `Section: ${fact.sectionPath}` : '',
    `"${fact.sourceSpan}"`,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    location: `Page ${fact.pageNumber} · Fact`.slice(0, 180),
    content: summary.slice(0, 2000),
    section_path: fact.sectionPath?.slice(0, 180),
    page_num: fact.pageNumber,
    cells: [
      { heading: ARTIFACT_HEADING, text: 'atomic_fact' },
      { heading: PAYLOAD_HEADING, text: JSON.stringify(fact) },
    ],
  };
}

export function parseArtifactType(cells?: Cell[]): ArtifactType {
  const marker = cells?.find((c) => c.heading === ARTIFACT_HEADING)?.text;
  if (
    marker === 'doc_overview' ||
    marker === 'structured_table' ||
    marker === 'extracted_figure' ||
    marker === 'text_passage' ||
    marker === 'atomic_fact'
  ) {
    return marker;
  }
  if (cells?.some((c) => c.heading === IMAGE_HEADING)) return 'extracted_figure';
  return 'text_passage';
}

export function parseArtifactPayload<T>(cells?: Cell[]): T | null {
  const raw = cells?.find((c) => c.heading === PAYLOAD_HEADING)?.text;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function parseNumericText(raw: string): { value?: number; unit?: string } {
  const normalized = raw.trim().replace(/\u2212/g, '-');
  const match = /^(\()?(-)?\s*([$€£₹])?\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([KMB])?\s*(%)?\s*(\))?$/i.exec(
    normalized,
  );
  if (!match || !!match[1] !== !!match[7]) return {};
  const scale =
    ({ K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[
      match[5]?.toUpperCase() ?? ''
    ] ?? 1;
  const rawValue =
    Number(match[4].replaceAll(',', '')) *
    scale *
    (match[1] || match[2] ? -1 : 1);
  if (!Number.isFinite(rawValue)) return {};
  // Strip IEEE-754 scaling artifacts like 16.6 * 1e6 === 16600000.000000002.
  const value = Number(rawValue.toPrecision(12));
  return { value, unit: match[3] || match[6] || undefined };
}
