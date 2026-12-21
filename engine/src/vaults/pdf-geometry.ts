import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  parseNumericText,
  type DocOverview,
  type TableBasis,
  type TableSchema,
} from './artifacts.js';

interface TextRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextLine {
  y: number;
  height: number;
  runs: TextRun[];
  text: string;
}

export interface PageSection {
  path: string;
  text: string;
}

export interface PageGeometry {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  sections: PageSection[];
  footnotes: string[];
  headings: string[];
  tables: TableSchema[];
  figureCaptions: string[];
  needsVision: boolean;
  imgOps: number;
  pathOps: number;
  wordCount: number;
}

export interface PdfGeometryResult {
  pageCount: number;
  pages: PageGeometry[];
  visualPages: number[];
  overview: DocOverview;
}

const FIGURE_CAPTION_RE =
  /\b(?:Figure|Fig\.?|Chart|Graph|Diagram|Exhibit|Plot)\s+\d+[a-z]?\s*[:.–-]\s*([^\n]{4,180})/gi;

function clusterLines(runs: TextRun[], yTol: number): TextLine[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextLine[] = [];
  for (const run of sorted) {
    if (!run.text.trim()) continue;
    const target = lines.find((l) => Math.abs(l.y - run.y) <= yTol);
    if (target) {
      target.runs.push(run);
      target.height = Math.max(target.height, run.height);
    } else {
      lines.push({ y: run.y, height: run.height, runs: [run], text: '' });
    }
  }
  for (const line of lines) {
    line.runs.sort((a, b) => a.x - b.x);
    let out = '';
    let prevEnd = -Infinity;
    for (const r of line.runs) {
      if (prevEnd > -Infinity) {
        const gap = r.x - prevEnd;
        if (gap > Math.max(2, r.height * 0.25)) {
          out += gap > r.height * 1.6 ? '   ' : ' ';
        }
      }
      out += r.text;
      prevEnd = Math.max(prevEnd, r.x + r.width);
    }
    line.text = out.replace(/\s+$/, '').trim();
  }
  return lines.filter((l) => l.text.length > 0);
}

/**
 * Split two-column academic pages cleanly by detecting a clear central vertical
 * gutter, so left-column prose never interleaves with right-column prose.
 */
function orderReadingRuns(runs: TextRun[], pageWidth: number): TextRun[] {
  if (runs.length < 18 || pageWidth <= 0) return runs;
  const midMin = pageWidth * 0.44;
  const midMax = pageWidth * 0.56;
  const left = runs.filter((r) => r.x + r.width <= midMax);
  const right = runs.filter((r) => r.x >= midMin);
  const crossing = runs.filter((r) => r.x < midMin && r.x + r.width > midMax);
  if (left.length >= 8 && right.length >= 8 && crossing.length <= runs.length * 0.12) {
    const gutterX = pageWidth * 0.5;
    const fullWidth = runs.filter((r) => r.width > pageWidth * 0.45);
    if (fullWidth.length <= 4) {
      const topFull = runs.filter(
        (r) => r.x < gutterX && r.x + r.width > gutterX && r.width > pageWidth * 0.35,
      );
      const minTopY = topFull.length ? Math.min(...topFull.map((r) => r.y)) : Infinity;
      const bodyLeft = runs.filter((r) => r.y < minTopY && r.x + r.width <= midMax);
      const bodyRight = runs.filter((r) => r.y < minTopY && r.x >= midMin);
      const headerRuns = runs.filter((r) => r.y >= minTopY);
      // Offset column Y coordinates virtually so clusterLines emits top, then left, then right
      const span = 10_000;
      return [
        ...headerRuns.map((r) => ({ ...r, y: r.y + span * 2 })),
        ...bodyLeft.map((r) => ({ ...r, y: r.y + span })),
        ...bodyRight,
      ];
    }
  }
  return runs;
}

/**
 * Detect aligned multi-column tables from geometric runs on a page.
 * Works for borderless financial reports, research benchmark tables, and KPI grids.
 */
function extractGeometricTables(
  lines: TextLine[],
  pageNumber: number,
  bodyHeight: number,
): TableSchema[] {
  const tables: TableSchema[] = [];
  // Represent each line as horizontal segments separated by gaps > 1.2 * bodyHeight
  const lineSegments = lines.map((line) => {
    const cells: Array<{ x0: number; x1: number; text: string }> = [];
    let cur: { x0: number; x1: number; text: string } | null = null;
    for (const r of line.runs) {
      const gap = cur ? r.x - cur.x1 : 0;
      if (!cur || gap > Math.max(8, bodyHeight * 1.15)) {
        if (cur) cells.push({ ...cur, text: cur.text.trim() });
        cur = { x0: r.x, x1: r.x + r.width, text: r.text };
      } else {
        cur.text += (gap > Math.max(1.5, r.height * 0.2) ? ' ' : '') + r.text;
        cur.x1 = Math.max(cur.x1, r.x + r.width);
      }
    }
    if (cur) cells.push({ ...cur, text: cur.text.trim() });
    return { line, cells };
  });

  // Find runs of consecutive multi-cell lines where at least 2 lines carry numeric cells
  let start = 0;
  while (start < lineSegments.length) {
    if (lineSegments[start].cells.length < 2) {
      start++;
      continue;
    }
    let end = start + 1;
    while (
      end < lineSegments.length &&
      lineSegments[end].cells.length >= 2 &&
      Math.abs(lineSegments[end - 1].line.y - lineSegments[end].line.y) <= bodyHeight * 3.5
    ) {
      end++;
    }
    const block = lineSegments.slice(start, end);
    const numericRows = block.filter((b) =>
      b.cells.some((c) => parseNumericText(c.text).value !== undefined),
    );
    if (block.length >= 3 && numericRows.length >= 2) {
      const converted = buildTableFromBlock(
        block,
        lines.slice(Math.max(0, start - 3), start),
        pageNumber,
        tables.length + 1,
      );
      if (converted) tables.push(converted);
    }
    start = end;
  }
  return tables;
}

function buildTableFromBlock(
  block: Array<{ line: TextLine; cells: Array<{ x0: number; x1: number; text: string }> }>,
  precedingLines: TextLine[],
  pageNumber: number,
  tableNum: number,
): TableSchema | null {
  // Determine column anchors by clustering x0/center positions across all cells
  const anchors: number[] = [];
  const sortedX = block.flatMap((b) => b.cells.map((c) => c.x0)).sort((a, b) => a - b);
  for (const x of sortedX) {
    const existing = anchors.find((a) => Math.abs(a - x) <= 28);
    if (existing === undefined) anchors.push(x);
  }
  anchors.sort((a, b) => a - b);
  // Right-aligned amounts shift their left edges as digit counts change. When
  // every line has the same cell count, order is more reliable than x0.
  const columns = block[0]?.cells.length ?? 0;
  const rectangular = columns >= 2 && columns <= 24 && block.every(b => b.cells.length === columns);
  if (!rectangular && (anchors.length < 2 || anchors.length > 24)) return null;

  const grid: string[][] = block.map(({ cells }) => {
    if (rectangular) return cells.map(c => c.text);
    const row = Array.from({ length: anchors.length }, () => '');
    for (const c of cells) {
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < anchors.length; i++) {
        const d = Math.abs(anchors[i] - c.x0);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      row[best] = row[best] ? `${row[best]} ${c.text}` : c.text;
    }
    return row;
  });

  // Header is the row right above the first numeric row; if row 0 itself already holds numbers,
  // treat all rows as data rows under generic positional headers so data row 0 isn't swallowed as a header.
  const firstNumericIdx = grid.findIndex(
    (r) => r.filter((c) => parseNumericText(c).value !== undefined).length >= 1,
  );
  // Reject author/affiliation blocks with lone footnote indices (1, 2, 3...)
  const allSmallIntegers = grid.every((r) =>
    r.every((c) => {
      const n = parseNumericText(c).value;
      return n === undefined || (Number.isInteger(n) && n >= 1 && n <= 12 && !/[$€£₹%]/.test(c));
    }),
  );
  if (allSmallIntegers && firstNumericIdx <= 0) return null;

  const hasExplicitHeader = firstNumericIdx > 0;
  const rawHeaders = hasExplicitHeader
    ? grid[firstNumericIdx - 1]
    : Array.from({ length: grid[0].length }, (_, i) => (i === 0 ? 'Item' : i === 1 ? 'Value' : `Column ${i + 1}`));
  const dataRows = grid.slice(hasExplicitHeader ? firstNumericIdx : 0).filter((r) => r.some(Boolean));
  if (!dataRows.length) return null;

  // Require at least 2 data rows with real values (not just footnote markers)
  const meaningfulDataRows = dataRows.filter((r) =>
    r.some((c) => {
      const parsed = parseNumericText(c);
      return parsed.value !== undefined && (Math.abs(parsed.value) >= 15 || /[$€£₹%.]/.test(c) || parsed.value === 0);
    }),
  );
  if (meaningfulDataRows.length < 2) return null;

  const headers = rawHeaders.map((h, i) => {
    const clean = h.trim();
    if (clean) return clean;
    return i === 0 ? 'Item' : `Column ${i + 1}`;
  });
  // Ensure unique headers
  const seen = new Map<string, number>();
  const uniqueHeaders = headers.map((h) => {
    const count = (seen.get(h) ?? 0) + 1;
    seen.set(h, count);
    return count > 1 ? `${h} (${count})` : h;
  });

  const units: Record<string, string> = {};
  const cellUnits: Record<string, string>[] = [];
  const rows: Array<Record<string, string | number>> = [];
  for (const raw of dataRows) {
    const record: Record<string, string | number> = {};
    const rowUnits: Record<string,string> = {};
    let hasValue = false;
    for (let i = 0; i < uniqueHeaders.length; i++) {
      const text = (raw[i] ?? '').trim();
      if (!text) continue;
      hasValue = true;
      const parsed = parseNumericText(text);
      if (parsed.value !== undefined) {
        record[uniqueHeaders[i]] = parsed.value;
        if (parsed.unit) rowUnits[uniqueHeaders[i]] = parsed.unit;
      } else {
        record[uniqueHeaders[i]] = text;
      }
    }
    if (hasValue) {
      rows.push(record);
      cellUnits.push(rowUnits);
    }
  }
  if (rows.length < 2) return null;

  for (const column of uniqueHeaders) {
    const observed = new Set(cellUnits.map(row => row[column]).filter(Boolean));
    if (observed.size === 1) units[column] = [...observed][0];
  }

  const contextText = precedingLines.map((l) => l.text).join(' · ');
  const hasActual = /\bactuals?\b/i.test(contextText);
  const hasProjected = /\b(forecast(?:ed)?|budget(?:ed)?|projected|target)\b/i.test(contextText);
  const basis: TableBasis = hasActual && hasProjected
    ? 'mixed'
    : hasActual
      ? 'actual'
      : /\bforecast(?:ed)?\b/i.test(contextText)
        ? 'forecast'
        : /\bbudget(?:ed)?\b/i.test(contextText)
          ? 'budget'
          : /\bprojected\b/i.test(contextText)
            ? 'projected'
            : /\btarget\b/i.test(contextText)
              ? 'target'
              : 'unspecified';
  const qualMatch = hasActual || hasProjected;
  const title =
    precedingLines.at(-1)?.text.slice(0, 120) || `Page ${pageNumber} Table ${tableNum}`;

  return {
    title,
    headers: uniqueHeaders,
    rows,
    cellUnits,
    ...(Object.keys(units).length ? { units } : {}),
    ...(qualMatch ? { qualification: contextText.slice(0, 140) } : {}),
    basis,
    pageNumber,
    location: `Page ${pageNumber} · Table ${tableNum}`,
  };
}

export async function extractPdfGeometry(data: Uint8Array): Promise<PdfGeometryResult> {
  const doc = await getDocument({
    data: data.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise;

  try {
    if (doc.numPages > 150) {
      throw new Error('PDF files can contain up to 150 pages.');
    }

    const pages: PageGeometry[] = [];
    const visualPages: number[] = [];
    const allHeadings: string[] = [];
    const allFigures: string[] = [];
    const allTables: string[] = [];
    let currentMajorSection = '';
    let currentSubSection = '';

    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const ops = await page.getOperatorList();

      let imgOps = 0;
      let pathOps = 0;
      for (const fn of ops.fnArray) {
        if (
          fn === OPS.paintImageXObject ||
          fn === OPS.paintInlineImageXObject ||
          fn === OPS.paintImageMaskXObject
        ) {
          imgOps++;
        } else if (fn === OPS.constructPath) {
          pathOps++;
        }
      }

      const rawRuns: TextRun[] = [];
      for (const item of tc.items) {
        if (!('str' in item) || !item.str) continue;
        const h = Math.abs(item.height || item.transform?.[3] || 10);
        rawRuns.push({
          text: item.str,
          x: item.transform?.[4] ?? 0,
          y: item.transform?.[5] ?? 0,
          width: item.width ?? item.str.length * h * 0.5,
          height: h,
        });
      }

      const heights = rawRuns.map((r) => r.height).filter((h) => h > 4).sort((a, b) => a - b);
      const medianH = heights[Math.floor(heights.length / 2)] || 10;
      // A whitespace gutter can separate numeric columns in a wide table.
      // Recognize repeated aligned measurements before splitting prose columns.
      const physical = clusterLines(rawRuns, Math.max(2.5, medianH * 0.45));
      const spansPage = physical.filter(line => {
        const numbers = line.runs.filter(r => parseNumericText(r.text).value !== undefined);
        return numbers.length >= 3 && numbers.some(r => r.x < vp.width * .5) &&
          numbers.some(r => r.x > vp.width * .5);
      }).length >= 2;
      const ordered = spansPage ? rawRuns : orderReadingRuns(rawRuns, vp.width);
      const lines = clusterLines(ordered, Math.max(2.5, medianH * 0.45));

      const isSectionHeadingLine = (l: TextLine): boolean => {
        const t = l.text.trim();
        if (t.length < 3 || t.length > 120) return false;
        if (!/[a-zA-Z]{3,}/.test(t) || /\s{3,}/.test(t)) return false;
        if (/^[\d,.\s$€£₹%()-]+$/.test(t)) return false;
        if (/^(?:Figure|Fig\.?|Table|Chart|Exhibit|Notes?:)\b/i.test(t)) return false;
        if (/[.!?]$/.test(t) && !/^\d+(?:\.\d+)*\s+[A-Z]/.test(t)) return false;
        const numbered = /^\d+(?:\.\d+){0,2}\s+[A-Z][a-zA-Z]/.test(t);
        const appendix = /^Appendix\s+[A-Z0-9]+(?:\s*[:.–-]\s*|\s+)[A-Z]/i.test(t);
        const largeFont = l.height >= medianH * 1.15 && (t.match(/\d/g)?.length ?? 0) <= t.length * 0.35;
        return numbered || appendix || largeFont;
      };

      const isFootnoteOrFooterLine = (l: TextLine): boolean => {
        const t = l.text.trim();
        const modY = l.y % 10_000; // handles virtual Y offset in orderReadingRuns
        const nearBottom = modY < vp.height * 0.22;
        if (/^\d{1,3}$/.test(t) && (modY < vp.height * 0.14 || modY > vp.height * 0.90)) {
          return true; // page number header/footer
        }
        if (nearBottom && l.height < medianH * 0.88) {
          return true;
        }
        if (nearBottom && /^(?:\d{1,3}|[†*])[A-Z"\u201c(]/.test(t)) {
          return true; // superscript footnote e.g. "17Depending on the model..."
        }
        return false;
      };

      const bodyLines: TextLine[] = [];
      const footnotes: string[] = [];
      const headings: string[] = [];
      const sections: PageSection[] = [];
      let activeBuf: string[] = [];

      const flushSection = () => {
        if (!activeBuf.length) return;
        const path =
          [currentMajorSection, currentSubSection].filter(Boolean).join(' > ') || '';
        sections.push({ path, text: activeBuf.join('\n') });
        activeBuf = [];
      };

      for (const l of lines) {
        if (isFootnoteOrFooterLine(l)) {
          if (!/^\d{1,3}$/.test(l.text.trim())) footnotes.push(l.text.trim());
          continue;
        }
        bodyLines.push(l);
        if (isSectionHeadingLine(l)) {
          flushSection();
          const t = l.text.trim();
          headings.push(t);
          if (/^\d+\.\d+/.test(t)) {
            currentSubSection = t;
          } else {
            currentMajorSection = t;
            currentSubSection = '';
          }
          activeBuf.push(t);
        } else {
          activeBuf.push(l.text.trim());
        }
      }
      flushSection();

      const text = bodyLines.map((l) => l.text).join('\n');

      const figureCaptions: string[] = [];
      for (const match of text.matchAll(FIGURE_CAPTION_RE)) {
        figureCaptions.push(match[0].replace(/\s+/g, ' ').trim());
      }

      const tables = extractGeometricTables(bodyLines, pageNumber, medianH);
      const wordCount = (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;

      // Avoid sending text pages with simple slide borders/logos (24-59 pathOps) to Vision.
      const needsVision =
        imgOps > 0 ||
        pathOps >= 60 ||
        wordCount < 25 ||
        figureCaptions.length > 0;

      if (needsVision) visualPages.push(pageNumber);
      for (const h of headings.slice(0, 6)) {
        if (!allHeadings.includes(h)) allHeadings.push(h);
      }
      for (const f of figureCaptions) allFigures.push(`p.${pageNumber}: ${f}`);
      for (const t of tables) allTables.push(`p.${pageNumber}: ${t.title}`);

      pages.push({
        pageNumber,
        width: vp.width,
        height: vp.height,
        text,
        sections,
        footnotes,
        headings,
        tables,
        figureCaptions,
        needsVision,
        imgOps,
        pathOps,
        wordCount,
      });
    }

    const firstAlphaLine =
      pages[0]?.text
        .split('\n')
        .find(
          (l) =>
            /[a-zA-Z]{4,}/.test(l) &&
            !/\s{3,}/.test(l) &&
            !/^\d[\d,.\s]+/.test(l) &&
            (l.match(/\d/g)?.length ?? 0) <= l.length * 0.3,
        )
        ?.trim() ?? '';
    const title = (allHeadings[0] || firstAlphaLine || 'Uploaded PDF').slice(0, 120);
    const sampleIntro = pages
      .slice(0, 2)
      .map((p) => p.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);

    return {
      pageCount: doc.numPages,
      pages,
      visualPages,
      overview: {
        title,
        pageCount: doc.numPages,
        headings: allHeadings.slice(0, 24),
        figures: allFigures.slice(0, 30),
        tables: allTables.slice(0, 24),
        summary: sampleIntro || `${doc.numPages}-page PDF document.`,
      },
    };
  } finally {
    await doc.destroy();
  }
}
