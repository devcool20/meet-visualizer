import { z } from 'zod';
import { factToEvidence, type FactRecord } from './artifacts.js';
import type { Evidence } from './extract.js';
import { fastVaultGenerator, geminiApiKey } from './hosted.js';

const factItemSchema = z.object({
  metric: z.string().trim().min(1).max(120),
  valueNum: z.number().finite().nullable().optional(),
  valueText: z.string().trim().min(1).max(48),
  unit: z.string().trim().max(24).nullable().optional(),
  period: z.string().trim().max(48).nullable().optional(),
  entity: z.string().trim().max(80).nullable().optional(),
  sectionPath: z.string().trim().max(120).nullable().optional(),
  pageNumber: z.number().int().min(1),
  sourceSpan: z.string().trim().min(4).max(260),
});

const batchFactsSchema = z.object({
  facts: z.array(factItemSchema).max(45).default([]),
});

const FACTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    facts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          metric: { type: 'string' },
          valueNum: { type: ['number', 'null'] },
          valueText: { type: 'string' },
          unit: { type: ['string', 'null'] },
          period: { type: ['string', 'null'] },
          entity: { type: ['string', 'null'] },
          sectionPath: { type: ['string', 'null'] },
          pageNumber: { type: 'integer' },
          sourceSpan: { type: 'string' },
        },
        required: ['metric', 'valueText', 'pageNumber', 'sourceSpan'],
      },
    },
  },
  required: ['facts'],
};

const FACT_PROMPT = [
  'Extract up to 15 highest-signal atomic, verifiable quantitative & factual claims from these document pages.',
  'Focus on exact numbers, survey percentages, hours/time saved, sample sizes, dataset counts, financial figures, years, rankings, and named benchmarks.',
  'Include brief verbatim evidence in sourceSpan (max 160 chars) so a citation card can quote it cleanly.',
  'Do NOT extract bibliographic reference years or footnote citation numbers.',
  'Extract each comparable observation in prose as a separate fact. Use the same metric name for the series, the category in entity, the time in period, and a consistent unit. Copy valueText and sourceSpan exactly. Keep forecasts distinct. Do not convert approximations into exact numbers or extract identifiers as measurements.',
  'Return JSON ONLY: { "facts": [{ metric, valueNum, valueText, unit, period, entity, sectionPath, pageNumber, sourceSpan }] }.',
].join(' ');

function hasLlmKey(): boolean {
  return Boolean(
    geminiApiKey() ||
      process.env.AWS_BEARER_TOKEN_BEDROCK ||
      process.env.OPENROUTER_API_KEY,
  );
}

/** Deterministic offline fallback for tests or zero-API runs. */
export function extractDeterministicFacts(
  pages: Array<{ pageNumber: number; sectionPath: string; text: string }>,
): FactRecord[] {
  const out: FactRecord[] = [];
  const seen = new Set<string>();
  const numSentenceRe =
    /(?:\d+(?:\.\d+)?%|\$[\d,.]+[KMB]?|\b\d+(?:\.\d+)?\s+(?:hours?|minutes?|days?|weeks?|months?|years?|scientists?|researchers?|models?|interactions?|papers?|percent)\b)/i;

  for (const p of pages) {
    const sentences = p.text.split(/(?<=[.!?])\s+/).filter((s) => s.length >= 20 && s.length <= 260);
    for (const s of sentences) {
      const m = numSentenceRe.exec(s);
      if (!m) continue;
      const valText = m[0].trim();
      const numMatch = /([\d,.]+)/.exec(valText);
      const valueNum = numMatch ? Number(numMatch[1].replaceAll(',', '')) : undefined;
      const key = `${p.pageNumber}:${valText}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        metric: s.slice(0, Math.max(16, Math.min(80, m.index || 60))).trim() || 'Reported figure',
        ...(Number.isFinite(valueNum) ? { valueNum } : {}),
        valueText: valText.slice(0, 48),
        sectionPath: p.sectionPath || undefined,
        pageNumber: p.pageNumber,
        sourceSpan: s.trim().slice(0, 240),
      });
    }
  }
  return out.slice(0, 120);
}

export type FactExtractionStatus = 'ok' | 'fallback_regex' | 'skipped' | 'failed';

/**
 * Extract typed atomic facts in parallel batched fast LLM passes (~1-2.5s total)
 * while reporting honest degradation status instead of hiding rate limits.
 */
export async function extractDocumentFactsDetailed(
  pages: Array<{ pageNumber: number; sectionPath: string; text: string }>,
): Promise<{ entries: Evidence[]; status: FactExtractionStatus }> {
  if (!pages.length) return { entries: [], status: 'skipped' };

  if (!hasLlmKey()) {
    return { entries: extractDeterministicFacts(pages).map(factToEvidence), status: 'fallback_regex' };
  }

  // Pack up to ~10,000 chars or 5 sections per batched call so dense financial PDFs finish cleanly within timeout.
  const batches: Array<typeof pages> = [];
  let cur: typeof pages = [];
  let curChars = 0;
  for (const p of pages) {
    for (let offset = 0; offset < p.text.length; offset += 3100) {
      const clipped = p.text.slice(offset, offset + 3200);
      if (cur.length >= 5 || (cur.length > 0 && curChars + clipped.length > 10_000)) {
        batches.push(cur);
        cur = [];
        curChars = 0;
      }
      cur.push({ ...p, text: clipped });
      curChars += clipped.length;
    }
  }
  if (cur.length) batches.push(cur);

  const generator = fastVaultGenerator();
  const collected: FactRecord[] = [];
  const concurrency = batches.length > 3 ? 2 : 3;
  let cursor = 0;
  let fallbackBatches = 0;

  async function worker() {
    while (cursor < batches.length) {
      const batch = batches[cursor++];
      try {
        const res = await generator.generateStructured({
          schemaName: 'atomic_facts_batch',
          schema: FACTS_SCHEMA,
          maxOutputTokens: 3200,
          timeoutMs: 18_000,
          system: FACT_PROMPT,
          user: JSON.stringify(
            batch.map((b) => ({
              pageNumber: b.pageNumber,
              sectionPath: b.sectionPath || undefined,
              text: b.text,
            })),
          ),
        });
        const rawObj = Array.isArray(res.json) ? res.json[0] : res.json;
        const parsed = batchFactsSchema.safeParse(rawObj);
        if (!parsed.success) {
          fallbackBatches++;
          collected.push(...extractDeterministicFacts(batch));
          continue;
        }
        for (const f of parsed.data.facts) {
          const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
          if (!batch.some(page => page.pageNumber === f.pageNumber &&
              normalize(page.text).includes(normalize(f.sourceSpan)))) continue;
          if (!normalize(f.sourceSpan).includes(normalize(f.valueText))) continue;
          collected.push({
            metric: f.metric,
            ...(typeof f.valueNum === 'number' ? { valueNum: f.valueNum } : {}),
            valueText: f.valueText,
            ...(f.unit ? { unit: f.unit } : {}),
            ...(f.period ? { period: f.period } : {}),
            ...(f.entity ? { entity: f.entity } : {}),
            ...(f.sectionPath ? { sectionPath: f.sectionPath } : {}),
            pageNumber: f.pageNumber,
            sourceSpan: f.sourceSpan,
          });
        }
      } catch {
        // Fallback deterministically for this batch so coverage stays usable, while recording degraded status
        fallbackBatches++;
        collected.push(...extractDeterministicFacts(batch));
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, batches.length) }, () => worker()),
  );

  const deduped = new Map<string, FactRecord>();
  for (const fact of collected) {
    const k = JSON.stringify([fact.pageNumber, fact.metric, fact.entity, fact.period, fact.unit,
      fact.valueText, fact.sourceSpan]).toLowerCase();
    if (!deduped.has(k)) deduped.set(k, fact);
  }
  const entries = [...deduped.values()].slice(0, 260).map(factToEvidence);
  const status: FactExtractionStatus = fallbackBatches === 0
    ? 'ok'
    : 'fallback_regex';
  return { entries, status };
}

export async function extractDocumentFacts(
  pages: Array<{ pageNumber: number; sectionPath: string; text: string }>,
): Promise<Evidence[]> {
  return (await extractDocumentFactsDetailed(pages)).entries;
}
