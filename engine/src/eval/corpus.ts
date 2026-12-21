/**
 * Runs the shipping extraction and retrieval path rather than a
 * reimplementation, so a score here says something about production.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Source } from '../vaults/answer.js';
import type { FullTableRecord, PageIndexRecord } from '../vaults/artifacts.js';
import type { AgentVaultDoc } from '../vaults/agent/store.js';
import { buildDocCatalog, buildPageIndex } from '../vaults/doc-catalog.js';
import type { FixtureSpec } from './types.js';
import { extractDocumentArtifacts, formats, type Format } from '../vaults/extract.js';
import { BM25Index, dedupeEvidence } from '../vaults/search.js';
import { rankEvidence } from '../vaults/intelligence.js';

/** Resolved from this module so the cwd does not matter. */
export const EVAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'eval');
export const FIXTURE_DIR = path.join(EVAL_DIR, 'fixtures');

function formatOf(fileName: string): Format {
  const ext = path.extname(fileName).slice(1).toLowerCase();
  const match = (formats as readonly string[]).includes(ext) ? (ext as Format) : null;
  if (!match) throw new Error(`Unsupported fixture format: ${fileName}`);
  return match;
}

export interface Corpus {
  rows: Source[];
  index: BM25Index;
  docs: AgentVaultDoc[];
  pagesByDoc: Map<string, PageIndexRecord[]>;
  tables: Array<{ documentId: string; documentName: string; table: FullTableRecord }>;
}

export interface Retrieved {
  candidates: Source[];
  evidence: Source[];
}

export async function loadCorpus(fixtures: FixtureSpec[], dir = FIXTURE_DIR): Promise<Corpus> {
  const rows: Source[] = [];
  const docs: AgentVaultDoc[] = [];
  const pagesByDoc = new Map<string, PageIndexRecord[]>();
  const tables: Array<{ documentId: string; documentName: string; table: FullTableRecord }> = [];

  for (const fixture of fixtures) {
    const spec = typeof fixture === 'string' ? { name: fixture } : fixture;
    // Validate before reading, so an unusable name reports the real problem
    // rather than an ENOENT from a file nothing could have parsed anyway.
    const format = formatOf(spec.name);
    const bytes = await readFile(path.join(dir, spec.name));
    const extracted = await extractDocumentArtifacts(format, bytes, spec.name);
    for (const entry of extracted.entries) {
      rows.push({
        ...entry,
        id: rows.length + 1,
        name: spec.name,
        document_id: spec.name,
        // resolveClaims ranks conflicting values by these two.
        effective_date: spec.effective_date ?? null,
        source_priority: spec.source_priority ?? 0,
      });
    }
    const docTables = extracted.tables ?? [];
    for (const table of docTables) {
      tables.push({ documentId: spec.name, documentName: spec.name, table });
    }
    const pages = buildPageIndex({
      pageCount: extracted.pageCount,
      basePages: extracted.pages,
      visualEntries: [],
      overview: extracted.overview,
      tables: docTables,
    });
    pagesByDoc.set(spec.name, pages);
    const catalog = buildDocCatalog({
      name: spec.name,
      pageCount: extracted.pageCount,
      overview: extracted.overview,
      entries: extracted.entries,
      tables: docTables,
    });
    docs.push({
      id: spec.name,
      name: spec.name,
      status: 'ready',
      title: extracted.overview.title,
      pageCount: extracted.pageCount,
      summary: extracted.overview.summary,
      headings: extracted.overview.headings,
      tables: extracted.overview.tables,
      figures: extracted.overview.figures,
      effectiveDate: spec.effective_date ?? null,
      sourcePriority: spec.source_priority ?? 0,
      catalog,
    });
  }

  if (!rows.length) throw new Error('Fixture corpus is empty — check eval/fixtures/');
  return { rows, index: new BM25Index(rows), docs, pagesByDoc, tables };
}

/** Mirrors service.ts: the planner gets ranked candidates plus deduped evidence. */
export function retrieve(corpus: Corpus, question: string, take = 48): Retrieved {
  const candidates = rankEvidence(corpus.index.search(question, take), question);
  return { candidates, evidence: dedupeEvidence(candidates, 14) };
}
