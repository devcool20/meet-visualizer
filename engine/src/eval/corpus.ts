/**
 * Fixture corpus (DEV-17).
 *
 * Builds an in-memory vault from files on disk using the real extraction and
 * retrieval path — `extractDocumentArtifacts` -> `BM25Index` -> `rankEvidence`
 * -> `dedupeEvidence` — so the harness scores the shipping code, not a
 * reimplementation of it. No Supabase and no network: this is the offline tier
 * of the harness. The Supabase-backed tier (pgvector recall, `search_vault`)
 * hangs off the same `GoldenSet` once STASH_GEMINI_EMBED_KEY is configured.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Source } from '../vaults/answer.js';
import { extractDocumentArtifacts, formats, type Format } from '../vaults/extract.js';
import { BM25Index, dedupeEvidence } from '../vaults/search.js';
import { rankEvidence } from '../vaults/intelligence.js';

/** `engine/eval/`, resolved from this module so the cwd does not matter. */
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
}

export async function loadCorpus(fixtures: string[], dir = FIXTURE_DIR): Promise<Corpus> {
  const rows: Source[] = [];

  for (const name of fixtures) {
    const bytes = await readFile(path.join(dir, name));
    const { entries } = await extractDocumentArtifacts(formatOf(name), bytes, name);
    for (const entry of entries) {
      rows.push({ ...entry, id: rows.length + 1, name, document_id: name });
    }
  }

  if (!rows.length) throw new Error('Fixture corpus is empty — check eval/fixtures/');
  return { rows, index: new BM25Index(rows) };
}

/** The retrieval stage, exactly as `service.ts` runs it. */
export function retrieve(corpus: Corpus, question: string, take = 48): Source[] {
  return dedupeEvidence(rankEvidence(corpus.index.search(question, take), question));
}
