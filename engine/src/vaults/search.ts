import { LRUCache } from 'lru-cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeVoiceTranscript } from '@stash/meeting-spec';
import type { ContextVaultDoc } from '../context/session-context.js';
import {
  ARTIFACT_HEADING,
  type FactRecord,
  IMAGE_HEADING,
  parseArtifactPayload,
  parseArtifactType,
  type DocOverview,
  type FigureArtifact,
} from './artifacts.js';
import type { Source } from './answer.js';

export function normalizeVaultQuestion(question: string) {
  return normalizeVoiceTranscript(question);
}

const stop = new Set(
  'a an and are as at be by can could did do does for from give had has have how i in is it me of on or our please show that the their these this to us was were what when which with would you'.split(
    ' ',
  ),
);
const months: Record<string, string> = {
  january: 'jan',
  february: 'feb',
  march: 'mar',
  april: 'apr',
  june: 'jun',
  july: 'jul',
  august: 'aug',
  september: 'sep',
  october: 'oct',
  november: 'nov',
  december: 'dec',
};

export function searchTerms(text: string): string[] {
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(first|second|third|fourth)\s+quarter\b/g, (_, ordinal: string) =>
      'q' + (['first', 'second', 'third', 'fourth'].indexOf(ordinal) + 1),
    );
  return (normalized.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((term) => !stop.has(term))
    .map((term) =>
      months[term] ??
      (term.length > 4 && !term.endsWith('ss')
        ? term.replace(/(?:ies)$/u, 'y').replace(/(?:s)$/u, '')
        : term),
    );
}

function queryTerms(question: string) {
  const terms = new Map(searchTerms(question).map((term) => [term, 1]));
  const add = (words: string, weight: number) =>
    searchTerms(words).forEach((term) => {
      if (!terms.has(term)) terms.set(term, weight);
    });
  if (/\bperformances?|overview|results?|doing\b/i.test(question))
    add('revenue income gross profit operating expense margin', 0.35);
  if (/\brevenue\b/i.test(question)) add('sales income', 0.5);
  if (/\bsales\b/i.test(question)) add('revenue', 0.5);
  if (/\bprofits?\b/i.test(question)) add('earnings', 0.5);
  if (/\bloss(?:es)?\b/i.test(question)) add('operating profit earnings', 1);
  for (const [word, q] of [
    ['first', 'q1'],
    ['second', 'q2'],
    ['third', 'q3'],
    ['fourth', 'q4'],
  ]) {
    if (new RegExp('\\b' + word + '\\s+quarter\\b', 'i').test(question)) terms.set(q, 2);
  }
  return terms;
}

/**
 * Inverted BM25 index for local/in-memory scoring and unit-tested ranking.
 */
export class BM25Index {
  private postings = new Map<string, Map<number, number>>();
  private lengths: number[] = [];
  private average = 1;
  readonly bytes: number;

  constructor(readonly sources: Source[]) {
    sources.forEach((source, index) => {
      const tokens = searchTerms(source.content + ' ' + source.name + ' ' + source.location);
      this.lengths.push(tokens.length);
      tokens.forEach((term) => {
        let posting = this.postings.get(term);
        if (!posting) {
          posting = new Map();
          this.postings.set(term, posting);
        }
        posting.set(index, (posting.get(index) ?? 0) + 1);
      });
    });
    this.average =
      this.lengths.reduce((sum, length) => sum + length, 0) / (sources.length || 1) || 1;
    this.bytes =
      Buffer.byteLength(JSON.stringify(sources)) * 2 +
      [...this.postings.values()].reduce((sum, p) => sum + p.size * 32, 0);
  }

  search(question: string, take = 32): Source[] {
    const scores = new Map<number, number>();
    for (const [term, weight] of queryTerms(question)) {
      const posting = this.postings.get(term);
      if (!posting) continue;
      const idf = Math.log(
        1 + (this.sources.length - posting.size + 0.5) / (posting.size + 0.5),
      );
      for (const [index, tf] of posting) {
        const score =
          (weight * idf * tf * 2.2) /
          (tf + 1.2 * (0.25 + (0.75 * this.lengths[index]) / this.average));
        scores.set(index, (scores.get(index) ?? 0) + score);
      }
    }

    // Boost doc_overview rows on summary/overview queries, atomic_fact rows on numeric queries, and extracted_figure rows on chart queries
    const wantsOverview = /\b(summary|summarize|overview|about|contents|topics|inside)\b/i.test(
      question,
    );
    const wantsFigure = /\b(figure|fig\.?|chart|graph|plot|diagram|pie|bar|line|distribution|representation|meme)\b/i.test(
      question,
    );
    const wantsFact = /\b(how\s+many|how\s+much|what\s+(?:share|percent|percentage|number|amount|average|mean)|which\s+year|total)\b/i.test(
      question,
    );
    const wantsBar = /\bbars?\b/i.test(question);
    const wantsPie = /\b(pie|donut|doughnut)\b/i.test(question);
    const figNum = /\b(?:figure|fig\.?)\s*(\d+[a-z]?)\b/i.exec(question)?.[1]?.toLowerCase();

    this.sources.forEach((src, index) => {
      const type = parseArtifactType(src.cells);
      if (wantsOverview && type === 'doc_overview') {
        scores.set(index, (scores.get(index) ?? 0) + 2.5);
      }
      if (wantsFact && type === 'atomic_fact') {
        scores.set(index, (scores.get(index) ?? 0) + 2.2);
      }
      if (wantsFigure && type === 'extracted_figure') {
        scores.set(index, (scores.get(index) ?? 0) + 0.85);
        const fig = parseArtifactPayload<FigureArtifact>(src.cells);
        if (fig) {
          if (wantsBar && /bar/i.test(fig.kind)) {
            scores.set(index, (scores.get(index) ?? 0) + 2.0);
          }
          if (wantsPie && /pie|donut/i.test(fig.kind)) {
            scores.set(index, (scores.get(index) ?? 0) + 2.0);
          }
        }
        if (figNum && src.location.toLowerCase().includes(`figure ${figNum}`)) {
          scores.set(index, (scores.get(index) ?? 0) + 6.0);
        }
      }
    });

    const quarter = /\bq[1-4]\b/i.exec(question)?.[0].toUpperCase();
    const years: string[] = question.match(/\b(?:19|20)\d{2}\b/g) ?? [];
    const requestedMonths =
      /\b(?:to|through)\b/i.test(question) && !/\bchange|difference|growth\b/i.test(question)
        ? []
        : searchTerms(question).filter((term) =>
            /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/.test(term),
          );

    return [...scores]
      .filter(([index]) => {
        const cells = this.sources[index].cells;
        const q = cells?.find((cell) => cell.heading === 'Quarter')?.text.toUpperCase();
        const y = cells?.find((cell) => cell.heading === 'Year')?.text;
        const period = cells
          ?.find((cell) => cell.heading === 'Period')
          ?.text.slice(0, 3)
          .toLowerCase();
        return (
          (!quarter || !q || q === quarter) &&
          (!years.length ||
            !y ||
            years.includes(y) ||
            (/\b(?:to|through)\b|[–-]/.test(question) &&
              years.length === 2 &&
              y >= years[0] &&
              y <= years[1])) &&
          (!requestedMonths.length || !period || requestedMonths.includes(period))
        );
      })
      .sort((a, b) => b[1] - a[1] || this.sources[a[0]].id - this.sources[b[0]].id)
      .slice(0, take)
      .map(([index]) => this.sources[index]);
  }
}

export function fuseResults(keyword: Source[], semantic: Source[], take = 32): Source[] {
  const scored = new Map<number, { source: Source; score: number }>();
  [keyword, semantic].forEach((list, listIndex) =>
    list.forEach((source, rank) => {
      const entry = scored.get(source.id) ?? { source, score: 0 };
      entry.score += (listIndex === 0 ? 1.25 : 1) / (25 + rank + 1);
      scored.set(source.id, entry);
    }),
  );
  const ranked = [...scored.values()]
    .sort((a, b) => b.score - a.score || a.source.id - b.source.id)
    .map((entry) => entry.source);
  return dedupeEvidence(ranked, take);
}

function wordShingles(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
  const shingles = new Set<string>();
  for (let i = 0; i <= words.length - 4; i++) {
    shingles.add(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`);
  }
  return shingles;
}

// Reorder only matching claims, preserving unrelated relevance ranks and
// retaining older evidence for explicit historical or comparison questions.
function preferAuthoritativeFacts(rows: Source[]) {
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    if (parseArtifactType(row.cells) !== 'atomic_fact') return;
    const fact = parseArtifactPayload<FactRecord>(row.cells);
    if (!fact?.metric) return;
    const key = JSON.stringify([fact.metric, fact.entity, fact.period, fact.unit]);
    const slots = groups.get(key) ?? [];
    slots.push(index);
    groups.set(key, slots);
  });
  for (const slots of groups.values()) {
    if (slots.length < 2) continue;
    const ranked = slots.map(i => rows[i]).sort((a, b) =>
      (b.source_priority ?? 0) - (a.source_priority ?? 0) ||
      (b.effective_date ?? '').localeCompare(a.effective_date ?? ''),
    );
    slots.forEach((slot, i) => { rows[slot] = ranked[i]; });
  }
  return rows;
}

export function dedupeEvidence(sources: Source[], maxCount = 14): Source[] {
  const first: Source[] = [];
  const extra: Source[] = [];
  const seen = new Set<number>();
  const counts = new Map<string, number>();
  const passages = new Map<string, Set<string>[]>();
  const key = (row: Source) => row.document_id ?? row.name;
  // Allow single-document questions the full budget. Reserve one hit per
  // document before filling the remaining slots in relevance order.
  const cap = new Set(sources.map(key)).size > 1 ? Math.ceil(maxCount / 2) : maxCount;
  for (const row of sources) {
    const doc = key(row);
    const count = counts.get(doc) ?? 0;
    if (seen.has(row.id) || count >= cap) continue;
    seen.add(row.id);
    const legacyRow = row.cells?.length && !row.cells.some(c => c.heading === ARTIFACT_HEADING);
    if (!legacyRow && parseArtifactType(row.cells) === 'text_passage') {
      // Preserve numeric revisions, including sign and decimal differences.
      const numbers = row.content.match(/[+\-\u2212]?\d+(?:[.,]\d+)*%?/g) ?? [];
      const words = wordShingles(row.content);
      const group = JSON.stringify([doc, numbers, words.size < 4 ? row.content.trim().toLowerCase() : null]);
      const prior = passages.get(group) ?? [];
      if (prior.some(prev => {
        if (!words.size) return true;
        let common = 0;
        for (const word of words) if (prev.has(word)) common++;
        return common / (words.size + prev.size - common) >= 0.45;
      })) continue;
      prior.push(words);
      passages.set(group, prior);
    }
    counts.set(doc, count + 1);
    (count ? extra : first).push(row);
    if (first.length >= maxCount) break;
  }
  return preferAuthoritativeFacts(first).concat(preferAuthoritativeFacts(extra)).slice(0, maxCount);
}

export class VaultSearch {
  private cache = new LRUCache<string, { revision: string; index: BM25Index }>({
    maxSize: 16 * 1024 * 1024,
    sizeCalculation: (value) => Math.max(1, value.index.bytes),
  });
  private manifestCache = new LRUCache<string, { revision: string; docs: ContextVaultDoc[]; freshUntil: number }>({
    max: 500,
    ttl: 10 * 60_000,
  });
  private loading = new Map<string, Promise<BM25Index>>();

  constructor(private db: SupabaseClient) {}

  invalidate(owner: string, vault: string) {
    this.cache.delete(owner + ':' + vault);
    this.manifestCache.delete(owner + ':' + vault);
  }

  async manifest(owner: string, vault: string): Promise<ContextVaultDoc[]> {
    const key = owner + ':' + vault;
    const freshHit = this.manifestCache.get(key);
    if (freshHit && Date.now() < freshHit.freshUntil) return freshHit.docs;

    let docs: { data: any[] | null; error: any } = await this.db
      .from('vault_documents')
      .select('id,name,status,updated_at,effective_date,source_priority,fact_status,doc_catalog,doc_summary,knowledge_vaults!inner(owner_id)')
      .eq('vault_id', vault)
      .eq('knowledge_vaults.owner_id', owner)
      .order('created_at', { ascending: false });
    if (docs.error?.code === '42703') {
      docs = await this.db
        .from('vault_documents')
        .select('id,name,status,updated_at,effective_date,source_priority,knowledge_vaults!inner(owner_id)')
        .eq('vault_id', vault)
        .eq('knowledge_vaults.owner_id', owner)
        .order('created_at', { ascending: false });
    }
    if (docs.error) throw docs.error;
    if (!docs.data?.length) return [];

    const revision = JSON.stringify(docs.data.map((d) => [d.id, d.status, d.updated_at, d.effective_date, d.source_priority, d.fact_status ?? null]));
    const hit = this.manifestCache.get(key);
    if (hit?.revision === revision) {
      hit.freshUntil = Date.now() + 30_000;
      return hit.docs;
    }

    const readyIds = docs.data.filter((d) => d.status === 'ready').map((d) => d.id);
    const overviews = new Map<string, DocOverview>();
    for (let offset = 0; offset < readyIds.length; offset += 100) {
      const ev = await this.db
        .from('vault_evidence')
        .select('document_id,cells')
        .eq('owner_id', owner)
        .eq('vault_id', vault)
        .eq('doc_status', 'ready')
        .in('document_id', readyIds.slice(offset, offset + 100))
        .eq('artifact_type', 'doc_overview');
      if (ev.error) throw ev.error;
      for (const row of ev.data ?? []) {
        const parsed = parseArtifactPayload<DocOverview>(row.cells as Source['cells']);
        if (parsed) overviews.set(row.document_id, parsed);
      }
    }

    const result: ContextVaultDoc[] = docs.data.map((d) => {
      const ov = overviews.get(d.id);
      const summary = typeof d.doc_summary === 'string' && d.doc_summary.trim() ? d.doc_summary.trim() : ov?.summary;
      return {
        id: d.id,
        updated_at: d.updated_at,
        name: d.name,
        status: d.status,
        effective_date: d.effective_date,
        source_priority: d.source_priority,
        ...(d.fact_status != null ? { factStatus: d.fact_status } : {}),
        ...(d.doc_catalog ? { catalog: d.doc_catalog } : {}),
        ...(ov
          ? { title: ov.title, pageCount: ov.pageCount, summary, headings: ov.headings, figures: ov.figures, tables: ov.tables }
          : summary ? { summary } : {}),
      };
    });
    this.manifestCache.set(key, { revision, docs: result, freshUntil: Date.now() + 30_000 });
    return result;
  }

  async speechContext(owner: string, vault: string) {
    // Query lightweight structured metadata only instead of loading every vault chunk into RAM
    const docs = await this.db
      .from('vault_documents')
      .select('id,name,knowledge_vaults!inner(owner_id)')
      .eq('vault_id', vault)
      .eq('knowledge_vaults.owner_id', owner)
      .eq('status', 'ready');
    if (docs.error || !docs.data?.length) return { terms: [], financial: false };

    const ev = await this.db
      .from('vault_evidence')
      .select('id,document_id,location,content,cells')
      .in('document_id', docs.data.map((d) => d.id))
      .not('cells', 'is', null)
      .limit(120);

    const rows = (ev.data ?? []) as Array<{ location: string; content: string; cells?: Source['cells'] }>;
    const metrics = rows.flatMap(
      (row) =>
        row.cells?.flatMap((cell) =>
          cell.heading === 'Metric'
            ? [cell.text]
            : cell.heading.startsWith('__')
              ? []
              : [cell.heading],
        ) ?? [],
    );
    const figures = rows
      .filter((row) => parseArtifactType(row.cells) === 'extracted_figure')
      .map((row) => parseArtifactPayload<FigureArtifact>(row.cells)?.title ?? '')
      .filter(Boolean);
    const financial = metrics.some((value) =>
      /profit|revenue|earnings|expenses|margin/i.test(value),
    );
    const names = rows
      .filter((row) => row.cells?.some((cell) => cell.heading === IMAGE_HEADING))
      .flatMap((row) => row.content.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2}/g) ?? []);
    const docTerms = docs.data.flatMap((d) => {
      const base = String(d.name ?? '').replace(/\.[a-z0-9]{2,5}$/i, '');
      const clean = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const parts = clean.split(' ').filter((w) => w.length >= 4 && !/^(?:20\d{2}|final|draft|copy|deck|report|pitch|sheet|data|file|pdf|csv|docx|xlsx)$/i.test(w));
      return [clean, ...parts.slice(0, 4)];
    });
    const terms = [
      ...new Set([
        ...(financial
          ? [
              'Q1', 'Q2', 'Q3', 'Q4',
              'quarter one', 'quarter two', 'quarter three', 'quarter four',
              'EBIT', 'EBITDA', 'gross profit', 'operating profit', 'net income', 'losses',
            ]
          : []),
        ...docTerms,
        ...metrics,
        ...figures,
        ...names,
      ]),
    ]
      .filter((value) => value.length > 1 && value.length <= 48 && /[a-z]/i.test(value))
      .slice(0, 65);
    return { terms, financial };
  }

  async keyword(
    owner: string,
    vault: string,
    question: string,
    fullTable = false,
  ): Promise<Source[]> {
    const docs = await this.db
      .from('vault_documents')
      .select('id,name,updated_at,effective_date,source_priority,knowledge_vaults!inner(owner_id)')
      .eq('vault_id', vault)
      .eq('knowledge_vaults.owner_id', owner)
      .eq('status', 'ready')
      .order('id');
    if (docs.error) throw docs.error;
    if (!docs.data?.length) {
      this.invalidate(owner, vault);
      return [];
    }
    const revision = JSON.stringify(docs.data.map((doc) => [doc.id, doc.updated_at, doc.effective_date, doc.source_priority]));
    const key = owner + ':' + vault;
    const cached = this.cache.get(key);
    if (cached?.revision === revision) {
      return fullTable ? cached.index.sources : dedupeEvidence(cached.index.search(question, Infinity), 32);
    }
    const loadingKey = key + ':' + revision;
    let pending = this.loading.get(loadingKey);
    if (!pending) {
      pending = (async () => {
        const documents = new Map(docs.data.map((doc) => [doc.id, doc]));
        const sources: Source[] = [];
        for (let offset = 0; ; offset += 500) {
          const page = await this.db
            .from('vault_evidence')
            .select('id,document_id,location,content,cells')
            .in('document_id', [...documents.keys()])
            .order('id')
            .range(offset, offset + 499);
          if (page.error) throw page.error;
          for (const row of page.data ?? []) {
            const doc = documents.get(row.document_id)!;
            sources.push({
              id: row.id,
              name: doc.name,
              document_id: doc.id,
              effective_date: doc.effective_date,
              source_priority: doc.source_priority,
              location: row.location,
              content: row.content,
              ...(row.cells ? { cells: row.cells } : {}),
            });
          }
          if ((page.data?.length ?? 0) < 500) break;
          if (sources.length >= 48_000) {
            throw new Error('Vault index is too large for this engine.');
          }
        }
        const index = new BM25Index(sources);
        this.cache.set(key, { revision, index });
        return index;
      })();
      this.loading.set(loadingKey, pending);
    }
    try {
      const index = await pending;
      return fullTable ? index.sources : dedupeEvidence(index.search(question, Infinity), 32);
    } finally {
      this.loading.delete(loadingKey);
    }
  }
}
