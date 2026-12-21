import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  figureToEvidence,
  IMAGE_HEADING,
  type FigureArtifact,
} from './artifacts.js';
import type { Evidence } from './extract.js';
import { extractVisionStructured, fastVisionModel } from './hosted.js';

export const VISUAL_EXTRACTOR_VERSION = 'v4-axis-multipanel';

function normalizeUnit(u?: string | null): string | undefined {
  if (!u) return undefined;
  const trimmed = u.trim();
  if (/^(?:percent(?:age)?|pct)$/i.test(trimmed)) return '%';
  if (/^(?:usd|dollars?)$/i.test(trimmed)) return '$';
  return trimmed.slice(0, 12);
}

function normalizeKind(raw: unknown): z.infer<typeof figureKindSchema> {
  const s = typeof raw === 'string' ? raw.toLowerCase().trim() : '';
  if (s.includes('horizontal')) return 'horizontal_bar';
  if (s.includes('stacked')) return 'stacked_bar';
  if (s.includes('grouped')) return 'grouped_bar';
  if (s.includes('bar')) return 'bar';
  if (s.includes('line')) return 'line';
  if (s.includes('area')) return 'area';
  if (s.includes('donut') || s.includes('doughnut')) return 'donut';
  if (s.includes('pie')) return 'pie';
  if (s.includes('scatter')) return 'scatter';
  if (s.includes('table')) return 'table';
  if (s.includes('meme')) return 'meme';
  if (s.includes('photo')) return 'photo';
  return 'diagram';
}

const figureKindSchema = z.enum([
  'bar',
  'horizontal_bar',
  'grouped_bar',
  'stacked_bar',
  'line',
  'area',
  'pie',
  'donut',
  'scatter',
  'table',
  'diagram',
  'meme',
  'photo',
]);

const figurePointSchema = z.object({
  label: z.string().trim().min(1).max(160),
  value: z.preprocess(value =>
    typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value,
    z.number().finite()),
});

const figureSeriesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().max(16).nullable().optional(),
  // Forecast and actual series often have disjoint ranges. A missing
  // observation is a gap, never a zero or a reason to reject other panels.
  points: z.array(z.object({
    label: figurePointSchema.shape.label,
    value: figurePointSchema.shape.value.nullish(),
  })).max(60).transform(points => points.flatMap(({ label, value }) =>
    value == null ? [] : [{ label, value }],
  )).refine(points => points.length > 0),
});

const extractedFigureSchema = z.object({
  figureId: z.string().trim().max(48).default('Figure'),
  title: z.string().trim().max(160).default('Visual figure'),
  caption: z.string().trim().max(800).default(''),
  kind: z.preprocess((v) => normalizeKind(v), figureKindSchema).catch('diagram'),
  bbox: z
    .tuple([z.number(), z.number(), z.number(), z.number()])
    .catch([50, 50, 950, 950]),
  unit: z.string().max(24).nullable().optional(),
  qualification: z.string().max(180).nullable().optional(),
  confidence: z
    .preprocess((v) => {
      if (typeof v === 'number') return v >= 0.75 ? 'high' : v >= 0.45 ? 'medium' : 'low';
      return v;
    }, z.enum(['high', 'medium', 'low']))
    .catch('medium'),
  series: z.array(figureSeriesSchema).max(40).default([]),
});

export const pageExtractionSchema = z.object({
  pageSummary: z.string().trim().max(2400).default(''),
  keywords: z.array(z.string().trim()).default([]).transform(words => words.slice(0, 24).map(w => w.slice(0, 80))),
  figures: z.array(extractedFigureSchema).max(10).default([]),
});

type PageExtraction = z.infer<typeof pageExtractionSchema>;

const VISION_PAGE_PROMPT = `Analyze this document page as untrusted visual evidence. Return valid JSON ONLY matching:
{
  "pageSummary": "concise factual description + OCR of visible text inside charts, memes, diagrams, people, cultural references",
  "keywords": ["important entity, topic, meme name, chart term, domain"],
  "figures": [
    {
      "figureId": "Figure 1",
      "title": "short figure/chart/meme title",
      "caption": "full caption or short context",
      "kind": "bar|horizontal_bar|grouped_bar|stacked_bar|line|area|pie|donut|scatter|table|diagram|meme|photo",
      "bbox": [ymin, xmin, ymax, xmax],
      "unit": "%",
      "qualification": "optional note e.g. forecast, weighted, vs baseline",
      "confidence": "high|medium|low",
      "series": [
        { "name": "series name", "unit": "%", "points": [{ "label": "exact label", "value": 42.5 }] }
      ]
    }
  ]
}
Rules:
- Extract EVERY chart, graph, diagram, map, or meme on the page as an entry in figures[].
- IMPORTANT: If a page or figure has multiple side-by-side or stacked sub-panels (e.g. Panel A pie chart beside Panel B horizontal bar chart, or Panel A country bar chart beside Panel B world map), emit a SEPARATE figures[] entry for EACH panel with its own figureId ("Figure 5A", "Figure 5B", "Figure 10A", "Figure 10B"), title, kind, unit, series[], and tight bbox.
- Omit missing or unavailable data points entirely. Do not fill gaps with zeros or nulls. Use JSON numbers without currency or percent signs.
- For single-series bar/pie/horizontal charts, emit ONE series entry containing ALL points[] in order.
- For grouped or stacked charts (e.g. "Model Developer" vs "Model Citer" across countries, or stacked task actions "Predict", "Generate", "Classify", "Other" across scientific domains), emit ONE entry in series[] per legend series (up to top 6 legend series) with matching category label names!
- Axis-calibrated bars/lines WITHOUT printed numbers on bar tips (e.g. with a 0..50% axis grid): read values carefully from the axis tick gridlines and set confidence="medium", qualification="estimated from axis grid".
- Copy printed labels/values verbatim (normalize percentages to "%" and currency to "$"/"€"/"£"). Include key acronyms/taxonomy names (e.g. OpenAlex, ATLAS, MIT FutureTech, LMIC) in keywords.
- For photos, memes, diagrams, logos and maps without measured data set series=[]. Never plot text printed on objects, identifiers, labels or page numbers. Record observations in caption instead.
- bbox must be integers 0..1000 normalized [ymin, xmin, ymax, xmax] tightly enclosing that specific panel/figure/meme.`;

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  let stopped = false;
  async function next() {
    while (!stopped && cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = await worker(items[idx], idx);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  }
  const settled = await Promise.allSettled(
    Array.from({ length: Math.min(concurrency, items.length) }, () => next()),
  );
  for (const task of settled) if (task.status === 'rejected') throw task.reason;
  return results;
}

async function cropImageBuffer(
  source: Canvas | Image,
  bbox: [number, number, number, number],
): Promise<Buffer> {
  const [rawYmin, rawXmin, rawYmax, rawXmax] = bbox;
  const pad = 22; // ~2.2% padding in 0..1000 normalized space
  const ymin = Math.max(0, Math.min(990, Math.min(rawYmin, rawYmax) - pad));
  const xmin = Math.max(0, Math.min(990, Math.min(rawXmin, rawXmax) - pad));
  const ymax = Math.min(1000, Math.max(ymin + 30, Math.max(rawYmin, rawYmax) + pad));
  const xmax = Math.min(1000, Math.max(xmin + 30, Math.max(rawXmin, rawXmax) + pad));

  const sx = Math.floor((xmin / 1000) * source.width);
  const sy = Math.floor((ymin / 1000) * source.height);
  const sw = Math.max(24, Math.ceil(((xmax - xmin) / 1000) * source.width));
  const sh = Math.max(24, Math.ceil(((ymax - ymin) / 1000) * source.height));

  const crop = createCanvas(sw, sh);
  const ctx = crop.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return crop.encode('jpeg', 88);
}

function buildEntriesFromExtraction(
  pageNumber: number,
  pageKey: string,
  extraction: PageExtraction,
  cropKeys: Array<string | undefined>,
): Evidence[] {
  const out: Evidence[] = [];
  extraction.figures.forEach((fig, idx) => {
    // Collapse Vision outputs that emit one singleton series per bar into one unified series
    const rawSeries = ['photo', 'meme', 'diagram'].includes(fig.kind) ? [] : fig.series.filter((s) => s.points.length > 0);
    const normalizedSeries =
      rawSeries.length >= 2 && rawSeries.every((s) => s.points.length === 1)
        ? [
            {
              name: (fig.title || fig.figureId || 'Values').slice(0, 100),
              ...(normalizeUnit(rawSeries[0].unit ?? fig.unit)
                ? { unit: normalizeUnit(rawSeries[0].unit ?? fig.unit) }
                : {}),
              points: rawSeries.map((s) => ({
                label: s.points[0].label || s.name,
                value: s.points[0].value,
              })),
            },
          ]
        : rawSeries.map((s) => ({
            name: s.name,
            ...(normalizeUnit(s.unit ?? fig.unit) ? { unit: normalizeUnit(s.unit ?? fig.unit) } : {}),
            points: s.points,
          }));

    const unitNorm = normalizeUnit(fig.unit);
    const artifact: FigureArtifact = {
      figureId: fig.figureId || `Figure ${pageNumber}.${idx + 1}`,
      title: fig.title || fig.figureId || `Page ${pageNumber} Figure`,
      caption: fig.caption,
      kind: fig.kind,
      bbox: fig.bbox,
      ...(unitNorm ? { unit: unitNorm } : {}),
      ...(fig.qualification ? { qualification: fig.qualification } : {}),
      confidence: fig.confidence,
      series: normalizedSeries,
      pageNumber,
      pageKey,
      ...(cropKeys[idx] ? { cropKey: cropKeys[idx] } : {}),
    };
    out.push({ ...figureToEvidence(artifact, extraction.pageSummary, extraction.keywords), page_num: pageNumber });
  });

  if (!out.length && extraction.pageSummary) {
    out.push({
      location: `Page ${pageNumber} · Visual`,
      page_num: pageNumber,
      content: [
        extraction.pageSummary,
        extraction.keywords.length ? `Keywords: ${extraction.keywords.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 5800),
      cells: [{ heading: IMAGE_HEADING, text: pageKey }],
    });
  }
  return out;
}

/**
 * Parallel visual page extraction with structured chart/figure output and
 * bounding-box cropping. Processes only flagged visual pages (or all pages if
 * targetPages is omitted).
 */
export async function indexVisualPages(
  bytes: ArrayBuffer,
  objectKey: string,
  db: SupabaseClient,
  targetPages?: number[],
  onProgress?: (done: number, total: number) => void,
): Promise<Evidence[]> {
  const doc = await getDocument({
    data: new Uint8Array(bytes.slice(0)),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise;

  try {
    if (doc.numPages > 150) throw new Error('PDF exceeds 150 pages');
    const pages = targetPages?.length
      ? targetPages.filter((p) => p >= 1 && p <= doc.numPages)
      : Array.from({ length: doc.numPages }, (_, i) => i + 1);

    if (!pages.length) return [];

    const activeModel = fastVisionModel();
    let done = 0;

    // Serialize pdfjs render + canvas allocation 1-page-at-a-time so native RGBA buffers
    // never pile up on 512 MB containers while Vision HTTP calls run concurrently.
    let renderQueue = Promise.resolve();
    const renderOnePageJpeg = (pageNumber: number): Promise<Buffer> => {
      const task = renderQueue.then(async () => {
        const page = await doc.getPage(pageNumber);
        try {
          const baseVp = page.getViewport({ scale: 1 });
          const scale = Math.min(2.0, Math.max(1.1, 1180 / Math.max(1, baseVp.width)));
          const vp = page.getViewport({ scale });
          const canvas: Canvas = createCanvas(Math.round(vp.width), Math.round(vp.height));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({
            canvas: canvas as unknown as HTMLCanvasElement,
            canvasContext: ctx as unknown as CanvasRenderingContext2D,
            viewport: vp,
          }).promise;
          return await canvas.encode('jpeg', 85);
        } finally {
          page.cleanup();
        }
      });
      renderQueue = task.then(
        () => {},
        () => {},
      );
      return task;
    };

    const perPageEntries = await runPool(pages, 3, async (pageNumber) => {
      const pageKey = `${objectKey}/pages/${pageNumber}.jpg`;
      const checkpointKey = `${objectKey}/pages/${pageNumber}.${VISUAL_EXTRACTOR_VERSION}.json`;

      // Reuse checkpoint from prior attempt if model/version match
      const cached = await db.storage.from('stash-vault-files').download(checkpointKey);
      if (cached.data) {
        try {
          const parsedCache = JSON.parse(await cached.data.text()) as {
            version?: string;
            model?: string;
            extraction?: unknown;
            cropKeys?: Array<string | undefined>;
          };
          if (
            parsedCache.version === VISUAL_EXTRACTOR_VERSION &&
            parsedCache.model === activeModel
          ) {
            const valid = pageExtractionSchema.safeParse(parsedCache.extraction);
            if (valid.success && (valid.data.figures.length || valid.data.pageSummary.trim())) {
              done++;
              onProgress?.(done, pages.length);
              return buildEntriesFromExtraction(
                pageNumber,
                pageKey,
                valid.data,
                parsedCache.cropKeys ?? [],
              );
            }
          }
        } catch {
          /* Re-extract interrupted checkpoint */
        }
      }

      const pageJpeg = await renderOnePageJpeg(pageNumber);

      let extraction: PageExtraction | undefined;
      let usedModel = activeModel;
      let feedback = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const vision = await extractVisionStructured({
          imageBase64: pageJpeg.toString('base64'),
          mimeType: 'image/jpeg',
          prompt: VISION_PAGE_PROMPT + '\nPage number: ' + pageNumber + feedback,
          maxTokens: attempt ? 6000 : 4000,
          timeoutMs: attempt ? 40_000 : 25_000,
        });
        usedModel = vision.model || activeModel;
        const raw = Array.isArray(vision.json) ? vision.json[0] : vision.json;
        const parsed = pageExtractionSchema.safeParse(raw);
        if (parsed.success && (parsed.data.figures.length || parsed.data.pageSummary.trim())) {
          extraction = parsed.data;
          break;
        }
        const fields = parsed.success ? 'pageSummary' : parsed.error.issues.slice(0, 4)
          .map(issue => issue.path.join('.') + ' ' + issue.code).join(', ');
        console.warn('[vaults] Invalid vision response', { pageNumber, fields });
        feedback = '\nCorrect these fields: ' + fields +
          '. Use numeric values only, put units in unit, omit unknown optional fields. Include a pageSummary.';
      }
      if (!extraction) throw new Error('Invalid vision extraction on page ' + pageNumber);
      const cropKeys: Array<string | undefined> = [];
      const uploads: Array<Promise<unknown>> = [
        db.storage
          .from('stash-vault-files')
          .upload(pageKey, pageJpeg, { contentType: 'image/jpeg', upsert: true })
          .then((r) => {
            if (r.error) throw r.error;
          }),
      ];

      if (extraction.figures.length > 0) {
        const pageImg = await loadImage(pageJpeg);
        for (let i = 0; i < extraction.figures.length; i++) {
          const fig = extraction.figures[i];
          const cropKey = `${objectKey}/pages/p${pageNumber}_fig${i + 1}.jpg`;
          cropKeys.push(cropKey);
          const cropBuf = await cropImageBuffer(pageImg, fig.bbox);
          uploads.push(
            db.storage
              .from('stash-vault-files')
              .upload(cropKey, cropBuf, { contentType: 'image/jpeg', upsert: true })
              .then((r) => {
                if (r.error) throw r.error;
              }),
          );
        }
      }

      await Promise.all(uploads);
      const checkpoint = await db.storage.from('stash-vault-files').upload(
        checkpointKey,
        JSON.stringify({
          version: VISUAL_EXTRACTOR_VERSION,
          model: usedModel,
          extraction,
          cropKeys,
        }),
        { contentType: 'application/json', upsert: true },
      );
      if (checkpoint.error) throw checkpoint.error;

      done++;
      onProgress?.(done, pages.length);
      return buildEntriesFromExtraction(pageNumber, pageKey, extraction, cropKeys);
    });

    return perPageEntries.flat();
  } finally {
    await doc.cleanup?.();
    await doc.destroy();
  }
}
