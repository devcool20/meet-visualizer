import { LRUCache } from 'lru-cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Source } from './answer.js';

const stop = new Set('a an and are as at be by can could did do does for from give had has have how i in is it me of on or our please show that the their these this to us was were what when which with would you'.split(' '));
const months: Record<string, string> = { january:'jan', february:'feb', march:'mar', april:'apr', june:'jun', july:'jul', august:'aug', september:'sep', october:'oct', november:'nov', december:'dec' };
export function searchTerms(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/\b(first|second|third|fourth)\s+quarter\b/g,
    (_, ordinal: string) => 'q' + (['first','second','third','fourth'].indexOf(ordinal) + 1));
  return (normalized.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(term => !stop.has(term)).map(term => months[term] ?? (term.length > 4 && !term.endsWith('ss') ? term.replace(/(?:ies)$/u, 'y').replace(/(?:s)$/u, '') : term));
}

function queryTerms(question: string) {
  const terms = new Map(searchTerms(question).map(term => [term, 1]));
  const add = (words: string, weight: number) => searchTerms(words).forEach(term => { if (!terms.has(term)) terms.set(term, weight); });
  if (/\bperformances?|overview|results?|doing\b/i.test(question)) add('revenue income gross profit operating expense margin', .35);
  if (/\brevenue\b/i.test(question)) add('sales income', .5);
  if (/\bsales\b/i.test(question)) add('revenue', .5);
  if (/\bprofits?\b/i.test(question)) add('earnings', .5);
  if (/\bloss(?:es)?\b/i.test(question)) add('operating profit earnings', 1);
  for (const [word, q] of [['first','q1'],['second','q2'],['third','q3'],['fourth','q4']]) {
    if (new RegExp('\\b' + word + '\\s+quarter\\b', 'i').test(question)) terms.set(q, 2);
  }
  return terms;
}

/** Inverted BM25 index. Built once per vault revision; query work visits only
 * postings for the requested terms, with k1=1.2 and b=.75 length normalization.
 */
export class BM25Index {
  private postings = new Map<string, Map<number, number>>();
  private lengths: number[] = [];
  private average = 1;
  readonly bytes: number;
  constructor(readonly sources: Source[]) {
    sources.forEach((source, index) => {
      const tokens = searchTerms(source.content + ' ' + source.name);
      this.lengths.push(tokens.length);
      tokens.forEach(term => {
        let posting = this.postings.get(term);
        if (!posting) { posting = new Map(); this.postings.set(term, posting); }
        posting.set(index, (posting.get(index) ?? 0) + 1);
      });
    });
    this.average = this.lengths.reduce((sum, length) => sum + length, 0) / (sources.length || 1) || 1;
    // Account for the source strings, objects and inverted postings, not just JSON.
    this.bytes = Buffer.byteLength(JSON.stringify(sources)) * 3 + [...this.postings.values()].reduce((sum, p) => sum + p.size * 32, 0);
  }

  search(question: string, take = 32): Source[] {
    const scores = new Map<number, number>();
    for (const [term, weight] of queryTerms(question)) {
      const posting = this.postings.get(term);
      if (!posting) continue;
      const idf = Math.log(1 + (this.sources.length - posting.size + .5) / (posting.size + .5));
      for (const [index, tf] of posting) {
        const score = weight * idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * this.lengths[index] / this.average));
        scores.set(index, (scores.get(index) ?? 0) + score);
      }
    }
    const quarter = /\bq[1-4]\b/i.exec(question)?.[0].toUpperCase();
    const years: string[] = question.match(/\b(?:19|20)\d{2}\b/g) ?? [];
    const requestedMonths = /\b(?:to|through)\b/i.test(question) && !/\bchange|difference|growth\b/i.test(question) ? [] :
      searchTerms(question).filter(term => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/.test(term));
    return [...scores].filter(([index]) => {
      const cells = this.sources[index].cells;
      const q = cells?.find(cell => cell.heading === 'Quarter')?.text.toUpperCase();
      const y = cells?.find(cell => cell.heading === 'Year')?.text;
      const period = cells?.find(cell => cell.heading === 'Period')?.text.slice(0, 3).toLowerCase();
      return (!quarter || !q || q === quarter) && (!years.length || !y || years.includes(y) ||
        (/\b(?:to|through)\b|[–-]/.test(question) && years.length === 2 && y >= years[0] && y <= years[1])) &&
        (!requestedMonths.length || !period || requestedMonths.includes(period));
    }).sort((a, b) => b[1] - a[1] || this.sources[a[0]].id - this.sources[b[0]].id)
      .slice(0, take).map(([index]) => this.sources[index]);
  }
}

export function fuseResults(keyword: Source[], semantic: Source[], take = 48): Source[] {
  const scored = new Map<number, { source: Source; score: number }>();
  [keyword, semantic].forEach((list, listIndex) => list.forEach((source, rank) => {
    const entry = scored.get(source.id) ?? { source, score: 0 };
    entry.score += (listIndex === 0 ? 1.25 : 1) / (30 + rank + 1);
    scored.set(source.id, entry);
  }));
  return [...scored.values()].sort((a, b) => b.score - a.score || a.source.id - b.source.id).slice(0, take).map(entry => entry.source);
}

export class VaultSearch {
  private cache = new LRUCache<string, { revision: string; index: BM25Index }>({
    maxSize: 24 * 1024 * 1024, sizeCalculation: value => Math.max(1, value.index.bytes),
  });
  private loading = new Map<string, Promise<BM25Index>>();
  constructor(private db: SupabaseClient) {}
  invalidate(owner: string, vault: string) { this.cache.delete(owner + ':' + vault); }

  async speechContext(owner: string, vault: string) {
    await this.keyword(owner, vault, '');
    const rows = this.cache.get(owner + ':' + vault)?.index.sources ?? [];
    const metrics = rows.flatMap(row => row.cells?.flatMap(cell => cell.heading === 'Metric' ? [cell.text] :
      cell.heading.startsWith('__') ? [] : [cell.heading]) ?? []);
    const financial = metrics.some(value => /profit|revenue|earnings|expenses|margin/i.test(value));
    const names = rows.filter(row => row.cells?.some(cell => cell.heading === '__vault_image'))
      .flatMap(row => row.content.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2}/g) ?? []);
    const terms = [...new Set([...(financial ? ['Q1','Q2','Q3','Q4','quarter one','quarter two','quarter three','quarter four','EBIT','gross profit','operating profit','losses'] : []), ...metrics, ...names])]
      .filter(value => value.length > 1 && value.length <= 48 && /[a-z]/i.test(value)).slice(0, 25);
    return { terms, financial };
  }

  async keyword(owner: string, vault: string, question: string, fullTable = false): Promise<Source[]> {
    // Always revalidate against ready documents; deleted/reindexed data never
    // survives in a warm cache, and ownership is checked even with service_role.
    const docs = await this.db.from('vault_documents').select('id,name,updated_at,knowledge_vaults!inner(owner_id)')
      .eq('vault_id', vault).eq('knowledge_vaults.owner_id', owner).eq('status', 'ready').order('id');
    if (docs.error) throw docs.error;
    if (!docs.data?.length) { this.invalidate(owner, vault); return []; }
    const revision = JSON.stringify(docs.data.map(doc => [doc.id, doc.updated_at]));
    const key = owner + ':' + vault;
    const cached = this.cache.get(key);
    if (cached?.revision === revision) return fullTable ? cached.index.sources : cached.index.search(question, 48);
    const loadingKey = key + ':' + revision;
    let pending = this.loading.get(loadingKey);
    if (!pending) {
      pending = (async () => {
        const names = new Map(docs.data.map(doc => [doc.id, doc.name]));
        const sources: Source[] = [];
        for (let offset = 0; ; offset += 500) {
          const page = await this.db.from('vault_evidence').select('id,document_id,location,content,cells')
            .in('document_id', [...names.keys()]).order('id').range(offset, offset + 499);
          if (page.error) throw page.error;
          for (const row of page.data ?? []) sources.push({ id: row.id, name: names.get(row.document_id)!,
            location: row.location, content: row.content, ...(row.cells ? { cells: row.cells } : {}) });
          if ((page.data?.length ?? 0) < 500) break;
          if (sources.length >= 48_000) throw new Error('Vault index is too large for this engine.');
        }
        const index = new BM25Index(sources);
        this.cache.set(key, { revision, index });
        return index;
      })();
      this.loading.set(loadingKey, pending);
    }
    try { const index = await pending; return fullTable ? index.sources : index.search(question, 48); }
    finally { this.loading.delete(loadingKey); }
  }
}
