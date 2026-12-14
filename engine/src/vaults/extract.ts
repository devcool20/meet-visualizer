import { parse } from 'csv-parse/sync';
import { fromBuffer, type ZipFile } from 'yauzl';

export const FILE_LIMIT = 12 * 1024 * 1024;
export const formats = ['pdf', 'docx', 'csv', 'xlsx'] as const;
export type Format = typeof formats[number];

export interface Cell { heading: string; text: string; value?: number; unit?: string }
export interface Evidence { location: string; content: string; cells?: Cell[] }

export class DocumentError extends Error {}

export function typedCell(heading: string, text: string): Cell {
  const normalized = text.trim().replace(/\u2212/g, '-');
  const match = /^(\()?(-)?\s*([$€£₹])?\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([KMB])?\s*(%)?\s*(\))?$/i.exec(normalized);
  if (!match) return { heading, text };
  if (!!match[1] !== !!match[7]) return { heading, text };
  const scale = ({ K: 1e3, M: 1e6, B: 1e9 } as Record<string, number>)[match[5]?.toUpperCase()] ?? 1;
  const value = Number(match[4].replaceAll(',', '')) * scale * (match[1] || match[2] ? -1 : 1);
  if (!Number.isFinite(value)) return { heading, text };
  return { heading, text, value, unit: match[3] || match[6] || undefined };
}

function addText(out: Evidence[], location: string, text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).flatMap(word => word.match(/[\s\S]{1,300}/g) ?? []);
  for (let index = 0; index < words.length; index += 155) {
    out.push({ location, content: words.slice(Math.max(0, index - 20), index + 155).join(' ') });
  }
}

const monthNames = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const periodPattern = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Q[1-4])\s+(?:19|20)\d{2}\b/gi;
const amountPattern = /(?:\(?-?[$€£₹]-?\s*\d[\d,]*(?:\.\d+)?[KMB]?\)?|\(?-?\d[\d,]*(?:\.\d+)?[KMB]?%?\)?)/gi;

/** Recover borderless financial tables without estimating values from chart pixels.
 * Only rows with an exact one-to-one match to a printed period header are accepted.
 * Each period becomes a row so every value keeps its metric, quarter and year.
 */
export function extractTextTables(text: string, location: string): Evidence[] {
  const out: Evidence[] = [];
  let periods: string[] = [];
  let hasTotal = false;
  let section = '';
  let group = '';
  for (const line of text.split('\n').map(line => line.trim()).filter(Boolean)) {
    const found = [...line.matchAll(periodPattern)].map(match => match[0]);
    const rest = line.replace(periodPattern, '').trim();
    if (found.length >= 2 && !/[$€£₹%]/.test(rest) && new Set(found).size === found.length) {
      periods = found;
      hasTotal = /\btotal\s*$/i.test(line);
      continue;
    }
    const amounts = [...line.matchAll(amountPattern)];
    const first = amounts[0];
    const label = first ? line.slice(0, first.index).trim() : '';
    // Reject prose, partial tables, axes and detached chart labels.
    if (periods.length && first && label && /[a-z]/i.test(label) &&
        amounts.length === periods.length + (hasTotal ? 1 : 0) &&
        line.slice(first.index).replace(amountPattern, '').replace(/[\s\t]+/g, '') === '') {
      amounts.slice(0, periods.length).forEach((amount, index) => {
        const period = periods[index];
        const year = period.match(/\d{4}/)![0];
        const month = monthNames.indexOf(period.slice(0, 3).toLowerCase());
        const quarter = month >= 0 ? 'Q' + (Math.floor(month / 3) + 1) : period.slice(0, 2).toUpperCase();
        const cells = [typedCell('Metric', label), typedCell('Year', year), typedCell('Quarter', quarter),
          typedCell('Period', period), typedCell(label, amount[0])];
        out.push({ location: location + ' · ' + period, content: [section, group, label, year, quarter, period,
          label + ': ' + amount[0]].filter(Boolean).join(' | '), cells });
      });
    } else if (!amounts.length && !found.length && line.length < 100) {
      // Retain the enclosing heading, especially forecast/budget qualification.
      if (!periods.length || /forecast|budget|actual/i.test(line)) section = line;
      else group = line;
    }
  }
  return out;
}

function addRows(out: Evidence[], rows: string[][], location: (row: number) => string) {
  const first = rows.findIndex(row => row.some(Boolean));
  if (first < 0) return;
  const headers = rows[first];
  rows.slice(first + 1).forEach((row, index) => {
    const cells = row.slice(0, 48).map((text, column) => typedCell(headers[column] || 'Column ' + (column + 1), text));
    if (!cells.some(cell => cell.text)) return;
    const here = location(first + index + 2);
    out.push({ location: here, content: here + ' | ' + cells.map(cell => cell.heading + ': ' + cell.text).join(' | '), cells });
  });
}

// Validate the archive and actual inflated lengths before handing Office files to parsers.
async function validateOffice(data: Buffer) {
  const limit = 64 * 1024 * 1024;
  await new Promise<void>((resolve, reject) => {
    let total = 0;
    let entries = 0;
    const invalid = () => reject(new DocumentError('This Office file is damaged or exceeds the extraction limit.'));
    fromBuffer(data, { lazyEntries: true, validateEntrySizes: true }, (error, archive?: ZipFile) => {
      if (error || !archive) { invalid(); return; }
      const stop = () => { archive.close(); invalid(); };
      archive.on('error', stop);
      archive.on('end', resolve);
      archive.on('entry', entry => {
        if (++entries > 2048 || total + entry.uncompressedSize > limit) { stop(); return; }
        if (entry.fileName.endsWith('/')) { archive.readEntry(); return; }
        archive.openReadStream(entry, (err, stream) => {
          if (err || !stream) { stop(); return; }
          stream.on('error', stop);
          stream.on('data', chunk => {
            total += chunk.length;
            if (total > limit) { stream.destroy(); stop(); }
          });
          stream.on('end', () => archive.readEntry());
        });
      });
      archive.readEntry();
    });
  });
}

export async function extractEvidence(format: Format, data: Buffer): Promise<Evidence[]> {
  const out: Evidence[] = [];
  if (format === 'pdf') {
    if (!data.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new DocumentError('This file is not a readable PDF.');
    const { PDFParse } = await import('pdf-parse');
    const pdf = new PDFParse({ data: new Uint8Array(data), isEvalSupported: false });
    try {
      const info = await pdf.getInfo();
      if (info.total > 150) throw new DocumentError('PDF files can contain up to 150 pages.');
      const pages = await pdf.getText();
      for (const page of pages.pages) {
        const location = 'Page ' + page.num;
        addText(out, location, page.text);
        out.push(...extractTextTables(page.text, location));
      }
      if (!out.length && !process.env.OPENROUTER_API_KEY && !process.env.AWS_BEARER_TOKEN_BEDROCK) throw new DocumentError('This PDF has no extractable text. Upload a searchable PDF or run OCR first.');
      const tables = await pdf.getTable().catch(() => null);
      for (const page of tables?.pages ?? []) {
        page.tables.forEach((rows, index) => addRows(out, rows, row =>
          'Page ' + page.num + ' · Table ' + (index + 1) + ' · Row ' + row));
      }
    } finally { await pdf.destroy(); }
  } else if (format === 'csv') {
    const input = new TextDecoder('utf-8', { fatal: true }).decode(data);
    const rows = parse(input, { bom: true, relax_column_count: true, trim: true, max_record_size: 20_000, to: 2501 }) as string[][];
    if (rows.length > 2500) throw new DocumentError('CSV files can contain up to 2,500 rows.');
    addRows(out, rows, row => 'CSV · Row ' + row);
  } else {
    await validateOffice(data);
    if (format === 'xlsx') {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(data as Parameters<typeof workbook.xlsx.load>[0]);
      for (const sheet of workbook.worksheets) {
        if (sheet.rowCount > 2500 || sheet.columnCount > 48) throw new DocumentError('A sheet can contain up to 2,500 rows and 48 columns.');
        const rows = Array.from({ length: sheet.rowCount }, (_, index) => {
          const row = sheet.getRow(index + 1);
          return Array.from({ length: sheet.columnCount }, (_, col) => {
            const cell = row.getCell(col + 1);
            const value = cell.value;
            if (value instanceof Date) return value.toISOString().slice(0, 10);
            const numeric = typeof value === 'number' ? value : cell.result;
            if (typeof numeric === 'number' && cell.numFmt?.includes('%')) return String(Number((numeric * 100).toPrecision(12))) + '%';
            return cell.text.trim();
          });
        });
        addRows(out, rows, row => sheet.name + ' · A' + row + ':' + sheet.getColumn(Math.max(1, sheet.columnCount)).letter + row);
      }
    } else {
      const mammoth = await import('mammoth');
      const { parseDocument, DomUtils } = await import('htmlparser2');
      const converted = await mammoth.convertToHtml({ buffer: data }, { externalFileAccess: false,
        convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
      const doc = parseDocument(converted.value);
      const tables = DomUtils.findAll(node => node.name === 'table', doc.children);
      tables.forEach((table, index) => {
        const rows = DomUtils.findAll(node => node.name === 'tr', table.children);
        addRows(out, rows.map(row => DomUtils.getChildren(row).filter(node => node.type === 'tag')
          .map(node => DomUtils.textContent(node).trim())), row => 'Table ' + (index + 1) + ' · Row ' + row);
        DomUtils.removeElement(table);
      });
      const paragraphs = DomUtils.findAll(node => /^p$|^h[1-6]$|^li$/.test(node.name), doc.children);
      paragraphs.forEach((node, index) => addText(out, 'Paragraph ' + (index + 1), DomUtils.textContent(node)));
    }
  }
  if (!out.length && !(format === 'pdf' && (process.env.OPENROUTER_API_KEY || process.env.AWS_BEARER_TOKEN_BEDROCK))) throw new DocumentError('No searchable text or data rows were found.');
  if (out.length > 2400) throw new DocumentError('This file exceeds 2,400 indexed passages and rows. Split it into smaller files.');
  if (out.filter(entry => !entry.cells).length > 250) throw new DocumentError('This file has too many text passages. Split it into smaller files.');
  return out.map(entry => ({ ...entry, location: entry.location.slice(0, 180), content: entry.content.slice(0, 6000),
    ...(entry.cells ? { cells: entry.cells.map(cell => ({ ...cell, heading: cell.heading.slice(0, 160), text: cell.text.slice(0, 400) })) } : {}),
  }));
}
