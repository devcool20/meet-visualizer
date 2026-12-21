import { parse } from 'csv-parse/sync';
import { fromBuffer, type ZipFile } from 'yauzl';
import {
  overviewToEvidence,
  parseNumericText,
  tableToEvidence,
  type DocOverview,
  type FullTableRecord,
  type PageIndexRecord,
  type TableSchema,
} from './artifacts.js';
import { extractPdfGeometry } from './pdf-geometry.js';

export const FILE_LIMIT = 12 * 1024 * 1024;
export const formats = ['pdf', 'docx', 'csv', 'xlsx', 'notion'] as const;
export type Format = typeof formats[number];

export interface Cell {
  heading: string;
  text: string;
  value?: number;
  unit?: string;
}
export interface Evidence {
  location: string;
  content: string;
  cells?: Cell[];
  section_path?: string;
  page_num?: number;
  page_end?: number;
  chunk_index?: number;
  embedding_model?: string;
  is_footnote?: boolean;
}

export interface ExtractionOutput {
  entries: Evidence[];
  visualPages: number[];
  pageCount: number;
  overview: DocOverview;
  pageSections?: Array<{ pageNumber: number; sectionPath: string; text: string }>;
  pages?: PageIndexRecord[];
  tables?: FullTableRecord[];
}

export class DocumentError extends Error {}

export function typedCell(heading: string, text: string): Cell {
  const { value, unit } = parseNumericText(text);
  return value !== undefined ? { heading, text, value, unit } : { heading, text };
}

function splitSentences(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return [];
  const sentinel = '\u0000';
  const protectedText = normalized
    .replace(/\b(Fig|Figs|Eq|Sec|No|Vol|Dr|Mr|Ms|Prof|et al|e\.g|i\.e|vs|approx|U\.S|U\.K)\./gi, `$1${sentinel}`)
    .replace(/(\d)\.(\d)/g, `$1${sentinel}$2`);

  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"(\u201c])|\n{2,}/)
    .map((s) => s.replaceAll(sentinel, '.').replace(/\n+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Sentence-boundary, section-aware chunker targeting 280-400 words per chunk
 * with 1-2 sentence overlap (~12%), preserving heading paths without splitting mid-sentence.
 */
function addSectionChunks(
  out: Evidence[],
  locationBase: string,
  text: string,
  sectionPath?: string,
  pageNum?: number,
) {
  const sentences = splitSentences(text);
  if (!sentences.length) return;

  const targetWords = 340;
  const maxWords = 440;
  const location = sectionPath ? `${locationBase} · ${sectionPath.slice(0, 120)}` : locationBase;
  const header = sectionPath ? `[${sectionPath} | ${locationBase}]\n` : '';

  let idx = 0;
  while (idx < sentences.length) {
    const chunk: string[] = [];
    let words = 0;
    let end = idx;
    while (end < sentences.length) {
      const s = sentences[end];
      const sw = s.split(/\s+/).length;
      if (chunk.length > 0 && words + sw > maxWords && words >= 180) break;
      if (!chunk.length && sw > maxWords) {
        const wordsArr = s.split(/\s+/);
        for (let k = 0; k < wordsArr.length; k += targetWords) {
          const piece = wordsArr.slice(Math.max(0, k - 30), k + targetWords).join(' ');
          if (piece) {
            out.push({
              location,
              content: `${header}${piece}`,
              ...(sectionPath ? { section_path: sectionPath.slice(0, 180) } : {}),
              ...(pageNum ? { page_num: pageNum } : {}),
              is_footnote: false,
            });
          }
        }
        end++;
        break;
      }
      chunk.push(s);
      words += sw;
      end++;
      if (words >= targetWords) break;
    }

    if (chunk.length) {
      out.push({
        location,
        content: `${header}${chunk.join(' ')}`,
        ...(sectionPath ? { section_path: sectionPath.slice(0, 180) } : {}),
        ...(pageNum ? { page_num: pageNum } : {}),
        is_footnote: false,
      });
    }

    if (end >= sentences.length) break;
    const overlapCount = chunk.length >= 4 ? 2 : chunk.length >= 2 ? 1 : 0;
    idx = Math.max(idx + 1, end - overlapCount);
  }
}

function addText(out: Evidence[], location: string, text: string) {
  addSectionChunks(out, location, text);
}

const monthNames = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];
const periodPattern =
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Q[1-4])\s+(?:19|20)\d{2}\b/gi;
const amountPattern =
  /(?:\(?-?[$€£₹]-?\s*\d[\d,]*(?:\.\d+)?[KMB]?\)?|\(?-?\d[\d,]*(?:\.\d+)?[KMB]?%?\)?)/gi;

/**
 * Recover borderless financial tables with printed period headers.
 * Kept for compatibility and to augment geometric extraction when period columns exist.
 */
export function extractTextTables(text: string, location: string): Evidence[] {
  const out: Evidence[] = [];
  let periods: string[] = [];
  let hasTotal = false;
  let section = '';
  let group = '';
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const found = [...line.matchAll(periodPattern)].map((match) => match[0]);
    const rest = line.replace(periodPattern, '').trim();
    if (found.length >= 2 && !/[$€£₹%]/.test(rest) && new Set(found).size === found.length) {
      periods = found;
      hasTotal = /\btotal\s*$/i.test(line);
      continue;
    }
    const amounts = [...line.matchAll(amountPattern)];
    const first = amounts[0];
    const label = first ? line.slice(0, first.index).trim() : '';
    if (
      periods.length &&
      first &&
      label &&
      /[a-z]/i.test(label) &&
      amounts.length === periods.length + (hasTotal ? 1 : 0) &&
      line.slice(first.index).replace(amountPattern, '').replace(/[\s\t]+/g, '') === ''
    ) {
      amounts.slice(0, periods.length).forEach((amount, index) => {
        const period = periods[index];
        const year = period.match(/\d{4}/)![0];
        const month = monthNames.indexOf(period.slice(0, 3).toLowerCase());
        const quarter =
          month >= 0 ? 'Q' + (Math.floor(month / 3) + 1) : period.slice(0, 2).toUpperCase();
        const cells = [
          typedCell('Metric', label),
          typedCell('Year', year),
          typedCell('Quarter', quarter),
          typedCell('Period', period),
          typedCell(label, amount[0]),
        ];
        out.push({
          location: location + ' · ' + period,
          content: [section, group, label, year, quarter, period, label + ': ' + amount[0]]
            .filter(Boolean)
            .join(' | '),
          cells,
        });
      });
    } else if (!amounts.length && !found.length && line.length < 100) {
      if (!periods.length || /forecast|budget|actual/i.test(line)) section = line;
      else group = line;
    }
  }
  return out;
}

function addRows(
  out: Evidence[],
  rows: string[][],
  location: (row: number) => string,
  tableTitle = 'Table',
  pageNumber?: number,
): FullTableRecord | null {
  const first = rows.findIndex((row) => row.some(Boolean));
  if (first < 0) return null;
  const rawHeaders = rows[first];
  const seen = new Map<string, number>();
  const headers = rawHeaders.slice(0, 48).map((h, i) => {
    const base = (h || '').trim() || `Column ${i + 1}`;
    const c = (seen.get(base) ?? 0) + 1;
    seen.set(base, c);
    return c > 1 ? `${base} (${c})` : base;
  });

  const structuredRows: Array<Record<string, string | number>> = [];
  const cellUnits: Array<Record<string, string>> = [];
  const units: Record<string, string> = {};
  const dataSlice = rows.slice(first + 1);
  // Keep legacy per-row entries compact for large spreadsheets so 2,500-row files
  // never exhaust the 4,800-passage cap; full rows always live in FullTableRecord.
  const emitLegacyRows = dataSlice.length <= 150;

  dataSlice.forEach((row, index) => {
    const cells = row
      .slice(0, 48)
      .map((text, column) => typedCell(headers[column] || 'Column ' + (column + 1), text));
    if (!cells.some((cell) => cell.text)) return;
    const here = location(first + index + 2);
    if (emitLegacyRows) {
      out.push({
        location: here,
        content:
          here + ' | ' + cells.map((cell) => cell.heading + ': ' + cell.text).join(' | '),
        cells,
      });
    }
    const rec: Record<string, string | number> = {};
    const rowUnits: Record<string, string> = {};
    cells.forEach((c) => {
      if (!c.text) return;
      if (c.value !== undefined) {
        rec[c.heading] = c.value;
        if (c.unit) {
          rowUnits[c.heading] = c.unit;
          if (!units[c.heading]) units[c.heading] = c.unit;
        }
      } else {
        rec[c.heading] = c.text;
      }
    });
    if (Object.keys(rec).length) {
      structuredRows.push(rec);
      cellUnits.push(rowUnits);
    }
  });

  if (!structuredRows.length) return null;
  return {
    title: tableTitle,
    headers,
    rows: structuredRows,
    rowCount: structuredRows.length,
    cellUnits,
    ...(Object.keys(units).length ? { units } : {}),
    basis: 'unspecified',
    ...(pageNumber ? { pageNumber } : {}),
    location: location(first + 1).split(' · Row ')[0],
  };
}

function previewTable(table: FullTableRecord): TableSchema {
  return {
    ...table,
    rows: table.rows.slice(0, 200),
    ...(table.cellUnits ? { cellUnits: table.cellUnits.slice(0, 200) } : {}),
  };
}

async function validateOffice(data: Buffer) {
  const limit = 64 * 1024 * 1024;
  await new Promise<void>((resolve, reject) => {
    let total = 0;
    let entries = 0;
    const invalid = () =>
      reject(new DocumentError('This Office file is damaged or exceeds the extraction limit.'));
    fromBuffer(data, { lazyEntries: true, validateEntrySizes: true }, (error, archive?: ZipFile) => {
      if (error || !archive) {
        invalid();
        return;
      }
      const stop = () => {
        archive.close();
        invalid();
      };
      archive.on('error', stop);
      archive.on('end', resolve);
      archive.on('entry', (entry) => {
        if (++entries > 2048 || total + entry.uncompressedSize > limit) {
          stop();
          return;
        }
        if (entry.fileName.endsWith('/')) {
          archive.readEntry();
          return;
        }
        archive.openReadStream(entry, (err, stream) => {
          if (err || !stream) {
            stop();
            return;
          }
          stream.on('error', stop);
          stream.on('data', (chunk) => {
            total += chunk.length;
            if (total > limit) {
              stream.destroy();
              stop();
            }
          });
          stream.on('end', () => archive.readEntry());
        });
      });
      archive.readEntry();
    });
  });
}

function clampEntries(out: Evidence[]): Evidence[] {
  return out.map((entry) => ({
    ...entry,
    location: entry.location.slice(0, 180),
    content: entry.content.slice(0, 6000),
    ...(entry.cells
      ? {
          cells: entry.cells.map((cell) => ({
            ...cell,
            heading: cell.heading.slice(0, 160),
            text:
              cell.heading === '__vault_payload'
                ? cell.text
                : cell.text.slice(0, 400),
          })),
        }
      : {}),
  }));
}

export async function extractDocumentArtifacts(
  format: Format,
  data: Buffer,
  fileName = 'Document',
): Promise<ExtractionOutput> {
  const out: Evidence[] = [];
  const pageSections: Array<{ pageNumber: number; sectionPath: string; text: string }> = [];
  const pageRecords: PageIndexRecord[] = [];
  const fullTables: FullTableRecord[] = [];
  let visualPages: number[] = [];
  let pageCount = 1;
  let overview: DocOverview = {
    title: fileName,
    pageCount: 1,
    headings: [],
    figures: [],
    tables: [],
    summary: '',
  };

  if (format === 'pdf') {
    if (!data.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
      throw new DocumentError('This file is not a readable PDF.');
    }
    const geom = await extractPdfGeometry(new Uint8Array(data)).catch((err) => {
      if (err instanceof Error && /150 pages/.test(err.message)) {
        throw new DocumentError('PDF files can contain up to 150 pages.');
      }
      throw new DocumentError('Could not read this PDF. Check that it opens cleanly.');
    });

    pageCount = geom.pageCount;
    visualPages = geom.visualPages;
    overview = geom.overview;
    out.push(overviewToEvidence(overview));

    for (const page of geom.pages) {
      const location = `Page ${page.pageNumber}`;
      if (page.sections?.length) {
        for (const sec of page.sections) {
          addSectionChunks(out, location, sec.text, sec.path || undefined, page.pageNumber);
          if (sec.text.trim().length >= 30) {
            pageSections.push({ pageNumber: page.pageNumber, sectionPath: sec.path, text: sec.text });
          }
        }
      } else {
        addSectionChunks(out, location, page.text, undefined, page.pageNumber);
        if (page.text.trim().length >= 30) {
          pageSections.push({ pageNumber: page.pageNumber, sectionPath: '', text: page.text });
        }
      }
      const geomSignatures = new Set<string>();
      for (const table of page.tables) {
        out.push({ ...tableToEvidence(table), page_num: page.pageNumber });
        fullTables.push({ ...table, rowCount: table.rows.length, pageNumber: page.pageNumber });
        for (const row of table.rows) {
          const vals = table.headers.map((h) => String(row[h] ?? '')).filter(Boolean).join('|').toLowerCase();
          if (vals) geomSignatures.add(vals);
        }
      }
      // Retain period-tagged rows only when not already captured by geometric table extraction.
      const textRows = extractTextTables(page.text, location).filter((r) => {
        const metric = r.cells?.find((c) => c.heading === 'Metric')?.text?.toLowerCase() ?? '';
        const val = metric ? r.cells?.find((c) => c.heading.toLowerCase() === metric)?.text?.toLowerCase() ?? '' : '';
        if (!metric || !val) return true;
        return ![...geomSignatures].some((sig) => sig.includes(metric) && sig.includes(val));
      });
      out.push(...textRows.map((r) => ({ ...r, page_num: page.pageNumber })));

      pageRecords.push({
        pageNumber: page.pageNumber,
        title: (page.headings[0] || page.figureCaptions[0] || `Page ${page.pageNumber}`).slice(0, 140),
        synopsis: page.text.replace(/\s+/g, ' ').trim().slice(0, 420),
        headings: page.headings.slice(0, 8),
        hasVisual: page.needsVision,
        wordCount: page.wordCount,
      });
    }

    if (
      out.length <= 1 &&
      !visualPages.length &&
      !process.env.STASH_GEMINI_EMBED_KEY &&
      !process.env.OPENROUTER_API_KEY &&
      !process.env.AWS_BEARER_TOKEN_BEDROCK
    ) {
      throw new DocumentError(
        'This PDF has no extractable text. Upload a searchable PDF or configure vision indexing.',
      );
    }
  } else if (format === 'notion') {
    const blocks = JSON.parse(data.toString('utf8')) as (string|string[][])[];
    let section:string[]=[];
    const flush=()=>{
      if(section.length)addText(out,fileName,section.join('\n'));
      section=[];
    };
    for(const block of blocks){
      if(typeof block==='string'){section.push(block);continue;}
      flush();
      const table=addRows(out,block,i=>fileName+' / Row '+i,fileName);
      if(table){fullTables.push(table);out.push(tableToEvidence(previewTable(table)));overview.tables.push(table.title);}
    }
    flush();
    overview.summary=blocks.filter(x=>typeof x==='string').join(' ').slice(0,450);
    if(out.length)out.unshift(overviewToEvidence(overview));
  } else if (format === 'csv') {
    const input = new TextDecoder('utf-8', { fatal: true }).decode(data);
    const rows = parse(input, {
      bom: true,
      relax_column_count: true,
      trim: true,
      max_record_size: 20_000,
      to: 2501,
    }) as string[][];
    if (rows.length > 2500) throw new DocumentError('CSV files can contain up to 2,500 rows.');
    const table = addRows(out, rows, (row) => `CSV · Row ${row}`, fileName);
    if (table) {
      fullTables.push(table);
      out.unshift(tableToEvidence(previewTable(table)));
    }
    overview = {
      title: fileName,
      pageCount: 1,
      headings: table ? table.headers : [],
      figures: [],
      tables: table ? [table.title] : [],
      summary: table
        ? `CSV table with ${table.rows.length} rows and columns: ${table.headers.join(', ')}.`
        : 'CSV file.',
    };
    out.unshift(overviewToEvidence(overview));
  } else {
    await validateOffice(data);
    if (format === 'xlsx') {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(data as Parameters<typeof workbook.xlsx.load>[0]);
      const tableNames: string[] = [];
      for (const sheet of workbook.worksheets) {
        if (sheet.rowCount > 2500 || sheet.columnCount > 48) {
          throw new DocumentError('A sheet can contain up to 2,500 rows and 48 columns.');
        }
        const rows = Array.from({ length: sheet.rowCount }, (_, index) => {
          const row = sheet.getRow(index + 1);
          return Array.from({ length: sheet.columnCount }, (_, col) => {
            const cell = row.getCell(col + 1);
            const value = cell.value;
            if (value instanceof Date) return value.toISOString().slice(0, 10);
            const numeric = typeof value === 'number' ? value : cell.result;
            if (typeof numeric === 'number' && cell.numFmt?.includes('%')) {
              return String(Number((numeric * 100).toPrecision(12))) + '%';
            }
            return cell.text.trim();
          });
        });
        const table = addRows(
          out,
          rows,
          (row) => `${sheet.name} · A${row}:${sheet.getColumn(Math.max(1, sheet.columnCount)).letter}${row}`,
          sheet.name,
        );
        if (table) {
          fullTables.push(table);
          out.push(tableToEvidence(previewTable(table)));
          tableNames.push(sheet.name);
        }
      }
      pageCount = workbook.worksheets.length || 1;
      overview = {
        title: fileName,
        pageCount,
        headings: tableNames,
        figures: [],
        tables: tableNames,
        summary: `Workbook with ${pageCount} sheet(s): ${tableNames.join(', ')}.`,
      };
      out.unshift(overviewToEvidence(overview));
    } else {
      const mammoth = await import('mammoth');
      const { parseDocument, DomUtils } = await import('htmlparser2');
      const converted = await mammoth.convertToHtml(
        { buffer: data },
        {
          externalFileAccess: false,
          convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
        },
      );
      const doc = parseDocument(converted.value);
      const tables = DomUtils.findAll((node) => node.name === 'table', doc.children);
      const tableNames: string[] = [];
      tables.forEach((table, index) => {
        const rows = DomUtils.findAll((node) => node.name === 'tr', table.children);
        const parsed = addRows(
          out,
          rows.map((row) =>
            DomUtils.getChildren(row)
              .filter((node) => node.type === 'tag')
              .map((node) => DomUtils.textContent(node).trim()),
          ),
          (row) => `Table ${index + 1} · Row ${row}`,
          `Table ${index + 1}`,
        );
        if (parsed) {
          fullTables.push(parsed);
          out.push(tableToEvidence(previewTable(parsed)));
          tableNames.push(parsed.title);
        }
        DomUtils.removeElement(table);
      });
      const paragraphs = DomUtils.findAll((node) => /^p$|^h[1-6]$|^li$/.test(node.name), doc.children);
      const headings: string[] = [];
      paragraphs.forEach((node, index) => {
        const text = DomUtils.textContent(node).trim();
        if (/^h[1-6]$/.test(node.name) && text) headings.push(text.slice(0, 120));
        addText(out, `Paragraph ${index + 1}`, text);
      });
      overview = {
        title: headings[0] || fileName,
        pageCount: 1,
        headings: headings.slice(0, 20),
        figures: [],
        tables: tableNames,
        summary: paragraphs
          .slice(0, 4)
          .map((n) => DomUtils.textContent(n).trim())
          .filter(Boolean)
          .join(' ')
          .slice(0, 450),
      };
      out.unshift(overviewToEvidence(overview));
    }
  }

  if (
    !out.length &&
    !(
      format === 'pdf' &&
      (visualPages.length ||
        process.env.STASH_GEMINI_EMBED_KEY ||
        process.env.OPENROUTER_API_KEY ||
        process.env.AWS_BEARER_TOKEN_BEDROCK)
    )
  ) {
    throw new DocumentError('No searchable text or data rows were found.');
  }
  if (out.length > 4800) {
    throw new DocumentError('This file exceeds 4,800 indexed passages and rows. Split it into smaller files.');
  }
  return {
    entries: clampEntries(out),
    visualPages,
    pageCount,
    overview,
    ...(pageSections.length ? { pageSections } : {}),
    ...(pageRecords.length ? { pages: pageRecords } : {}),
    ...(fullTables.length ? { tables: fullTables } : {}),
  };
}

export async function extractEvidence(format: Format, data: Buffer): Promise<Evidence[]> {
  const { entries } = await extractDocumentArtifacts(format, data);
  return entries.filter(
    (entry) =>
      !entry.cells?.some(
        (c) => c.heading === '__vault_artifact' && c.text === 'doc_overview',
      ),
  );
}
