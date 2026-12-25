import type { SupabaseClient } from '@supabase/supabase-js';
import {
  parseArtifactPayload,
  parseArtifactType,
  type DocCatalog,
  type FactRecord,
  type FigureArtifact,
  type FullTableRecord,
  type PageIndexRecord,
  type TableBasis,
  type TableSchema,
} from '../artifacts.js';
import type { Source } from '../answer.js';
import { embeddingModel, marker } from '../gemini.js';
import { BM25Index, dedupeEvidence } from '../search.js';
import { rankEvidence } from '../intelligence.js';

export interface StoredTableMeta {
  tableId: string;
  documentId: string;
  documentName: string;
  title: string;
  location: string;
  pageNumber?: number;
  headers: string[];
  units?: Record<string, string>;
  qualification?: string;
  basis?: TableBasis;
  rowCount: number;
  effectiveDate?: string | null;
  sourcePriority?: number;
}

export interface StoredTableData extends StoredTableMeta {
  rows: Array<Record<string, string | number>>;
  cellUnits?: Array<Record<string, string>>;
}

export interface DocMapResult {
  documentId: string;
  name: string;
  summary?: string;
  catalog?: DocCatalog;
  factStatus?: string | null;
  pages: PageIndexRecord[];
  tables: StoredTableMeta[];
  figures: Array<{ id: number; figureId: string; title: string; kind: string; pageNumber: number; confidence: string; unit?: string }>;
}

export interface AgentVaultDoc {
  id: string;
  name: string;
  status: string;
  title?: string;
  pageCount?: number;
  summary?: string;
  headings?: string[];
  tables?: string[];
  figures?: string[];
  effectiveDate?: string | null;
  sourcePriority?: number;
  catalog?: DocCatalog;
  factStatus?: string | null;
}

export interface AgentStore {
  getVaultMap(documentIds?: string[]): Promise<AgentVaultDoc[]>;
  getDocMap(docId: string, allowedDocumentIds?: string[]): Promise<DocMapResult | null>;
  searchEvidence(query: string, opts: {
    documentIds?: string[];
    artifactTypes?: string[];
    limit?: number;
  }): Promise<Source[]>;
  searchFacts(query: string, opts: {
    documentIds?: string[];
    period?: string;
    entity?: string;
    limit?: number;
  }): Promise<Array<Source & { fact: FactRecord }>>;
  readPages(docId: string, pages: number[], allowedDocumentIds?: string[]): Promise<Source[]>;
  listTables(documentIds?: string[]): Promise<StoredTableMeta[]>;
  loadTable(tableId: string, allowedDocumentIds?: string[]): Promise<StoredTableData | null>;
  loadFigure(figureId: string, allowedDocumentIds?: string[]): Promise<{ row: Source; figure: FigureArtifact } | null>;
  rereadFigure?(figure: FigureArtifact, row: Source): Promise<FigureArtifact | null>;
  signUrl?(objectKey: string): Promise<string | null>;
}

function inAllowed(docId: string | undefined, allowed?: string[]): boolean {
  if (!allowed) return true;
  return Boolean(docId && allowed.includes(docId));
}

/**
 * In-memory AgentStore for offline tests & DEV-17 evals. Uses the exact same
 * extraction artifacts, FullTableRecord rows (up to 2,500), and BM25Index.
 */
export class LocalCorpusAgentStore implements AgentStore {
  private index: BM25Index;
  private tableMap = new Map<string, StoredTableData>();
  private figureMap = new Map<string, { row: Source; figure: FigureArtifact }>();

  constructor(
    private docs: AgentVaultDoc[],
    private rows: Source[],
    private pagesByDoc: Map<string, PageIndexRecord[]> = new Map(),
    tables: Array<{ documentId: string; documentName: string; table: FullTableRecord; id?: string }> = [],
  ) {
    this.index = new BM25Index(rows);
    let tblSeq = 1;
    for (const item of tables) {
      const id = item.id ?? `tbl_${tblSeq++}`;
      const doc = docs.find((d) => d.id === item.documentId);
      this.tableMap.set(id, {
        tableId: id,
        documentId: item.documentId,
        documentName: item.documentName,
        title: item.table.title,
        location: item.table.location,
        pageNumber: item.table.pageNumber,
        headers: item.table.headers,
        units: item.table.units,
        qualification: item.table.qualification,
        basis: item.table.basis,
        rowCount: item.table.rowCount,
        rows: item.table.rows,
        cellUnits: item.table.cellUnits,
        effectiveDate: doc?.effectiveDate ?? null,
        sourcePriority: doc?.sourcePriority ?? 0,
      });
    }
    // Also register any structured_table / extracted_figure embedded inside rows[]
    for (const row of rows) {
      const kind = parseArtifactType(row.cells);
      if (kind === 'structured_table') {
        const tbl = parseArtifactPayload<TableSchema>(row.cells);
        if (tbl) {
          const already = [...this.tableMap.values()].some(
            (existing) => existing.documentId === (row.document_id ?? row.name) && existing.location === tbl.location,
          );
          if (!already) {
            const id = `tbl_row_${row.id}`;
            this.tableMap.set(id, {
              tableId: id,
              documentId: row.document_id ?? row.name,
              documentName: row.name,
              title: tbl.title,
              location: tbl.location,
              pageNumber: tbl.pageNumber,
              headers: tbl.headers,
              units: tbl.units,
              qualification: tbl.qualification,
              basis: tbl.basis,
              rowCount: tbl.rows.length,
              rows: tbl.rows,
              cellUnits: tbl.cellUnits,
              effectiveDate: row.effective_date ?? null,
              sourcePriority: row.source_priority ?? 0,
            });
          }
        }
      } else if (kind === 'extracted_figure') {
        const fig = parseArtifactPayload<FigureArtifact>(row.cells);
        if (fig) {
          this.figureMap.set(`fig_${row.id}`, { row, figure: fig });
        }
      }
    }
  }

  async getVaultMap(documentIds?: string[]): Promise<AgentVaultDoc[]> {
    return this.docs.filter((d) => d.status === 'ready' && inAllowed(d.id, documentIds));
  }

  async getDocMap(docId: string, allowedDocumentIds?: string[]): Promise<DocMapResult | null> {
    if (!inAllowed(docId, allowedDocumentIds)) return null;
    const doc = this.docs.find((d) => d.id === docId || d.name === docId);
    if (!doc) return null;
    const tables = [...this.tableMap.values()]
      .filter((t) => t.documentId === doc.id || t.documentName === doc.name)
      .map(({ rows: _r, cellUnits: _u, ...meta }) => meta);
    const figures = [...this.figureMap.entries()]
      .filter(([, entry]) => entry.row.document_id === doc.id || entry.row.name === doc.name)
      .map(([, entry]) => ({
        id: entry.row.id,
        figureId: entry.figure.figureId,
        title: entry.figure.title,
        kind: entry.figure.kind,
        pageNumber: entry.figure.pageNumber,
        confidence: entry.figure.confidence,
        ...(entry.figure.unit ? { unit: entry.figure.unit } : {}),
      }));
    return {
      documentId: doc.id,
      name: doc.name,
      summary: doc.summary,
      catalog: doc.catalog,
      factStatus: doc.factStatus,
      pages: this.pagesByDoc.get(doc.id) ?? [],
      tables,
      figures,
    };
  }

  async searchEvidence(query: string, opts: {
    documentIds?: string[];
    artifactTypes?: string[];
    limit?: number;
  }): Promise<Source[]> {
    const raw = this.index.search(query, Math.max(48, (opts.limit ?? 14) * 3));
    const filtered = raw.filter((row) => {
      if (!inAllowed(row.document_id, opts.documentIds)) return false;
      if (opts.artifactTypes?.length && !opts.artifactTypes.includes(parseArtifactType(row.cells))) return false;
      return true;
    });
    return dedupeEvidence(rankEvidence(filtered, query), opts.limit ?? 14);
  }

  async searchFacts(query: string, opts: {
    documentIds?: string[];
    period?: string;
    entity?: string;
    limit?: number;
  }): Promise<Array<Source & { fact: FactRecord }>> {
    const raw = this.index.search(query, 64);
    const out: Array<Source & { fact: FactRecord }> = [];
    for (const row of raw) {
      if (!inAllowed(row.document_id, opts.documentIds)) continue;
      if (parseArtifactType(row.cells) !== 'atomic_fact') continue;
      const fact = parseArtifactPayload<FactRecord>(row.cells);
      if (!fact) continue;
      if (opts.period && !(fact.period ?? '').toLowerCase().includes(opts.period.toLowerCase())) continue;
      if (opts.entity && !(fact.entity ?? '').toLowerCase().includes(opts.entity.toLowerCase())) continue;
      out.push({ ...row, fact });
      if (out.length >= (opts.limit ?? 12)) break;
    }
    return out;
  }

  async readPages(docId: string, pages: number[], allowedDocumentIds?: string[]): Promise<Source[]> {
    if (!inAllowed(docId, allowedDocumentIds)) return [];
    const wanted = new Set(pages.slice(0, 4));
    const docRows = this.rows.filter((r) => r.document_id === docId || r.name === docId);
    const paged = docRows.filter((r) => {
      const p = r.page_num ?? Number(/^Page (\d+)/i.exec(r.location)?.[1] ?? NaN);
      return wanted.has(p);
    });
    if (paged.length) return paged.slice(0, 24);
    // Non-paginated formats (.docx, .txt, .md, .csv) have no "Page N" markers: treat page 1 as the document body.
    if (wanted.has(1)) {
      const unpaged = docRows.filter((r) => r.page_num == null && !/^Page \d+/i.test(r.location));
      if (unpaged.length) return unpaged.slice(0, 24);
    }
    return [];
  }

  async listTables(documentIds?: string[]): Promise<StoredTableMeta[]> {
    return [...this.tableMap.values()]
      .filter((t) => inAllowed(t.documentId, documentIds))
      .map(({ rows: _r, cellUnits: _u, ...meta }) => meta);
  }

  async loadTable(tableId: string, allowedDocumentIds?: string[]): Promise<StoredTableData | null> {
    const found = this.tableMap.get(tableId) ?? [...this.tableMap.values()].find((t) => t.title.toLowerCase() === tableId.toLowerCase());
    if (!found || !inAllowed(found.documentId, allowedDocumentIds)) return null;
    return found;
  }

  async loadFigure(figureId: string, allowedDocumentIds?: string[]): Promise<{ row: Source; figure: FigureArtifact } | null> {
    const byKey = this.figureMap.get(figureId) ?? this.figureMap.get(`fig_${figureId}`);
    if (byKey && inAllowed(byKey.row.document_id, allowedDocumentIds)) return byKey;
    const byNum = [...this.figureMap.values()].find(
      (f) => f.figure.figureId.toLowerCase() === figureId.toLowerCase() && inAllowed(f.row.document_id, allowedDocumentIds),
    );
    return byNum ?? null;
  }
}

/**
 * Production owner-scoped AgentStore backed by Supabase Postgres (Indexing v2),
 * gracefully falling back to v1/scoped RPCs if 20261221000000_indexing_v2.sql
 * is not applied yet.
 */
export class SupabaseAgentStore implements AgentStore {
  private inFlightEmbeds = new Map<string, Promise<number[] | null>>();
  constructor(
    private db: SupabaseClient,
    private owner: string,
    private vaultId: string,
    private embedQuery: (query: string) => Promise<number[] | null>,
    private opts: {
      signUrl?: (key: string) => Promise<string | null>;
      rereadFigure?: (fig: FigureArtifact, row: Source) => Promise<FigureArtifact | null>;
      /** Preloaded RAM cache for listTables() keyed by (owner, vault, docsRevision) to skip a Postgres round-trip. */
      cachedTables?: StoredTableMeta[];
      onTablesLoaded?: (tables: StoredTableMeta[]) => void;
      /** Preloaded manifest docs + per-doc map cache to eliminate sequential Postgres round-trips in getDocMap(). */
      cachedDocs?: AgentVaultDoc[];
      getCachedDocMap?: (docId: string) => DocMapResult | undefined;
      onDocMapLoaded?: (docId: string, map: DocMapResult) => void;
    } = {},
  ) {}

  private embedOnce(query: string): Promise<number[] | null> {
    const key = query.trim().toLowerCase();
    const pending = this.inFlightEmbeds.get(key);
    if (pending) return pending;
    const promise = this.embedQuery(query).finally(() => {
      this.inFlightEmbeds.delete(key);
    });
    this.inFlightEmbeds.set(key, promise);
    return promise;
  }

  async getVaultMap(documentIds?: string[]): Promise<AgentVaultDoc[]> {
    let docsResp = await this.db
      .from('vault_documents')
      .select('id,name,status,effective_date,source_priority,doc_summary,doc_catalog,fact_status,page_count,knowledge_vaults!inner(owner_id)')
      .eq('vault_id', this.vaultId)
      .eq('knowledge_vaults.owner_id', this.owner)
      .eq('status', 'ready');
    if (docsResp.error) {
      // Fallback before Indexing v2 migration is applied
      docsResp = await this.db
        .from('vault_documents')
        .select('id,name,status,effective_date,source_priority,knowledge_vaults!inner(owner_id)')
        .eq('vault_id', this.vaultId)
        .eq('knowledge_vaults.owner_id', this.owner)
        .eq('status', 'ready') as typeof docsResp;
    }
    if (docsResp.error || !docsResp.data) return [];
    const filtered = docsResp.data.filter((d) => inAllowed(d.id, documentIds));
    return filtered.map((d) => ({
      id: d.id,
      name: d.name,
      status: d.status,
      effectiveDate: d.effective_date ?? null,
      sourcePriority: d.source_priority ?? 0,
      ...(d.page_count ? { pageCount: d.page_count } : {}),
      ...(d.doc_summary ? { summary: d.doc_summary } : {}),
      ...(d.doc_catalog ? { catalog: d.doc_catalog as DocCatalog } : {}),
      ...(d.fact_status ? { factStatus: d.fact_status } : {}),
    }));
  }

  async getDocMap(docId: string, allowedDocumentIds?: string[]): Promise<DocMapResult | null> {
    if (!inAllowed(docId, allowedDocumentIds)) return null;
    const cachedDoc = this.opts.cachedDocs?.find((d) => d.status === 'ready' && (d.id === docId || d.name === docId));
    const resolvedId = cachedDoc?.id ?? docId;
    if (!inAllowed(resolvedId, allowedDocumentIds)) return null;
    const cachedMap = this.opts.getCachedDocMap?.(resolvedId);
    if (cachedMap) return cachedMap;
    const doc = cachedDoc ?? (await this.getVaultMap([resolvedId]))[0];
    if (!doc) return null;

    const [pagesRes, tablesRes, figsRes] = await Promise.all([
      this.db
        .from('vault_pages')
        .select('page_num,title,synopsis,headings,has_visual,word_count')
        .eq('owner_id', this.owner)
        .eq('vault_id', this.vaultId)
        .eq('document_id', doc.id)
        .eq('doc_status', 'ready')
        .order('page_num')
        .limit(80),
      this.db
        .from('vault_tables')
        .select('id,document_id,title,location,page_num,headers,units,qualification,basis,row_count')
        .eq('owner_id', this.owner)
        .eq('vault_id', this.vaultId)
        .eq('document_id', doc.id)
        .eq('doc_status', 'ready')
        .limit(40),
      this.db
        .from('vault_evidence')
        .select('id,cells')
        .eq('owner_id', this.owner)
        .eq('vault_id', this.vaultId)
        .eq('document_id', doc.id)
        .eq('doc_status', 'ready')
        .eq('artifact_type', 'extracted_figure')
        .limit(40),
    ]);

    const pages: PageIndexRecord[] = pagesRes.error || !pagesRes.data
      ? []
      : pagesRes.data.map((p) => ({
          pageNumber: p.page_num,
          title: p.title,
          synopsis: p.synopsis,
          headings: p.headings ?? [],
          hasVisual: Boolean(p.has_visual),
          wordCount: p.word_count ?? 0,
        }));
    const tables: StoredTableMeta[] = tablesRes.error || !tablesRes.data
      ? []
      : tablesRes.data.map((t) => ({
          tableId: t.id,
          documentId: t.document_id,
          documentName: doc.name,
          title: t.title,
          location: t.location,
          pageNumber: t.page_num ?? undefined,
          headers: (t.headers ?? []) as string[],
          units: (t.units ?? undefined) as Record<string, string> | undefined,
          qualification: t.qualification ?? undefined,
          basis: (t.basis ?? 'unspecified') as TableBasis,
          rowCount: t.row_count ?? 0,
          effectiveDate: doc.effectiveDate,
          sourcePriority: doc.sourcePriority,
        }));
    const figures = (figsRes.data ?? []).flatMap((r) => {
      const fig = parseArtifactPayload<FigureArtifact>(r.cells as Source['cells']);
      return fig
        ? [{
            id: r.id,
            figureId: fig.figureId,
            title: fig.title,
            kind: fig.kind,
            pageNumber: fig.pageNumber,
            confidence: fig.confidence,
            ...(fig.unit ? { unit: fig.unit } : {}),
          }]
        : [];
    });

    const result: DocMapResult = {
      documentId: doc.id,
      name: doc.name,
      summary: doc.summary,
      catalog: doc.catalog,
      factStatus: doc.factStatus,
      pages,
      tables,
      figures,
    };
    this.opts.onDocMapLoaded?.(doc.id, result);
    return result;
  }

  async searchEvidence(query: string, opts: {
    documentIds?: string[];
    artifactTypes?: string[];
    limit?: number;
  }): Promise<Source[]> {
    if (opts.documentIds?.length === 0) return [];
    const vector = await this.embedOnce(query);
    const take = Math.min(60, Math.max(8, (opts.limit ?? 14) * 2));
    let res = await this.db.rpc('search_vault_v2', {
      owner_key: this.owner,
      vault_key: this.vaultId,
      question: query,
      query_vector: vector ? JSON.stringify(vector) : null,
      take_count: take,
      document_keys: opts.documentIds ?? null,
      expected_embed_model: embeddingModel,
      artifact_types: opts.artifactTypes?.length ? opts.artifactTypes : null,
    });
    if (res.error?.code === 'PGRST202') {
      res = await this.db.rpc(opts.documentIds ? 'search_vault_scoped' : 'search_vault', {
        owner_key: this.owner,
        vault_key: this.vaultId,
        question: query,
        query_vector: vector ? JSON.stringify(vector) : null,
        take_count: take,
        ...(opts.documentIds ? { document_keys: opts.documentIds } : {}),
      });
    }
    if (res.error || !res.data) return [];
    const rows = (res.data as Source[]).filter((row) => {
      if (row.id >= 0 && !row.location.endsWith(marker)) return false;
      if (opts.artifactTypes?.length && !opts.artifactTypes.includes(parseArtifactType(row.cells))) return false;
      return true;
    }).map((row) => ({ ...row, location: row.location.replace(marker, '') }));
    return dedupeEvidence(rankEvidence(rows, query), opts.limit ?? 14);
  }

  async searchFacts(query: string, opts: {
    documentIds?: string[];
    period?: string;
    entity?: string;
    limit?: number;
  }): Promise<Array<Source & { fact: FactRecord }>> {
    const rows = await this.searchEvidence(query, {
      documentIds: opts.documentIds,
      artifactTypes: ['atomic_fact'],
      limit: Math.max(16, opts.limit ?? 12),
    });
    const out: Array<Source & { fact: FactRecord }> = [];
    for (const row of rows) {
      const fact = parseArtifactPayload<FactRecord>(row.cells);
      if (!fact) continue;
      if (opts.period && !(fact.period ?? '').toLowerCase().includes(opts.period.toLowerCase())) continue;
      if (opts.entity && !(fact.entity ?? '').toLowerCase().includes(opts.entity.toLowerCase())) continue;
      out.push({ ...row, fact });
      if (out.length >= (opts.limit ?? 12)) break;
    }
    return out;
  }

  async readPages(docId: string, pages: number[], allowedDocumentIds?: string[]): Promise<Source[]> {
    if (!inAllowed(docId, allowedDocumentIds)) return [];
    const cleanPages = [...new Set(pages.filter((p) => Number.isInteger(p) && p >= 1))].slice(0, 4);
    if (!cleanPages.length) return [];
    const { data, error } = await this.db
      .from('vault_evidence')
      .select('id,document_id,name:doc_name,location,content,cells,page_num,section_path')
      .eq('owner_id', this.owner)
      .eq('vault_id', this.vaultId)
      .eq('document_id', docId)
      .eq('doc_status', 'ready')
      .in('page_num', cleanPages)
      .order('page_num')
      .order('id')
      .limit(24);
    if (error) return [];
    let rows = (data ?? []) as Source[];
    if (!rows.length && cleanPages.includes(1)) {
      const fallback = await this.db
        .from('vault_evidence')
        .select('id,document_id,name:doc_name,location,content,cells,page_num,section_path')
        .eq('owner_id', this.owner)
        .eq('vault_id', this.vaultId)
        .eq('document_id', docId)
        .eq('doc_status', 'ready')
        .is('page_num', null)
        .order('id')
        .limit(24);
      if (!fallback.error && fallback.data) rows = fallback.data as Source[];
    }
    return rows
      .filter((r) => r.location.endsWith(marker))
      .map((r) => ({ ...r, location: r.location.replace(marker, '') }));
  }

  async listTables(documentIds?: string[]): Promise<StoredTableMeta[]> {
    if (this.opts.cachedTables) {
      return documentIds?.length
        ? this.opts.cachedTables.filter((t) => documentIds.includes(t.documentId))
        : this.opts.cachedTables;
    }
    let q = this.db
      .from('vault_tables')
      .select('id,document_id,title,location,page_num,headers,units,qualification,basis,row_count,vault_documents!inner(name,effective_date,source_priority)')
      .eq('owner_id', this.owner)
      .eq('vault_id', this.vaultId)
      .eq('doc_status', 'ready')
      .limit(50);
    if (documentIds?.length) q = q.in('document_id', documentIds);
    const { data, error } = await q;
    if (error || !data) return [];
    const mapped = data.map((t: any) => ({
      tableId: t.id,
      documentId: t.document_id,
      documentName: t.vault_documents?.name ?? 'Document',
      title: t.title,
      location: t.location,
      pageNumber: t.page_num ?? undefined,
      headers: t.headers ?? [],
      units: t.units ?? undefined,
      qualification: t.qualification ?? undefined,
      basis: (t.basis ?? 'unspecified') as TableBasis,
      rowCount: t.row_count ?? 0,
      effectiveDate: t.vault_documents?.effective_date ?? null,
      sourcePriority: t.vault_documents?.source_priority ?? 0,
    }));
    if (!documentIds?.length) this.opts.onTablesLoaded?.(mapped);
    return mapped;
  }

  async loadTable(tableId: string, allowedDocumentIds?: string[]): Promise<StoredTableData | null> {
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(tableId)) {
      const metaRes = await this.db
        .from('vault_tables')
        .select('id,document_id,title,location,page_num,headers,units,qualification,basis,row_count,vault_documents!inner(name,effective_date,source_priority)')
        .eq('owner_id', this.owner)
        .eq('vault_id', this.vaultId)
        .eq('id', tableId)
        .eq('doc_status', 'ready')
        .maybeSingle();
      if (!metaRes.error && metaRes.data && inAllowed(metaRes.data.document_id, allowedDocumentIds)) {
        const rowsRes = await this.db.rpc('read_vault_table_rows', {
          owner_key: this.owner,
          vault_key: this.vaultId,
          table_key: metaRes.data.id,
          row_offset: 0,
          row_limit: 2500,
        });
        if (!rowsRes.error && Array.isArray(rowsRes.data)) {
          const t = metaRes.data as any;
          return {
            tableId: t.id,
            documentId: t.document_id,
            documentName: t.vault_documents?.name ?? 'Document',
            title: t.title,
            location: t.location,
            pageNumber: t.page_num ?? undefined,
            headers: t.headers ?? [],
            units: t.units ?? undefined,
            qualification: t.qualification ?? undefined,
            basis: (t.basis ?? 'unspecified') as TableBasis,
            rowCount: rowsRes.data.length,
            rows: rowsRes.data.map((r: any) => r.data),
            cellUnits: rowsRes.data.map((r: any) => r.units ?? {}),
            effectiveDate: t.vault_documents?.effective_date ?? null,
            sourcePriority: t.vault_documents?.source_priority ?? 0,
          };
        }
      }
    }
    // Fallback for pre-v2 documents whose structured_table lives inside vault_evidence.cells
    const numericId = Number(tableId.replace(/^tbl_row_/, ''));
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const evRes = await this.db
      .from('vault_evidence')
      .select('id,document_id,name:doc_name,location,cells')
      .eq('owner_id', this.owner)
      .eq('vault_id', this.vaultId)
      .eq('id', numericId)
      .eq('doc_status', 'ready')
      .maybeSingle();
    if (evRes.error || !evRes.data || !inAllowed(evRes.data.document_id, allowedDocumentIds)) return null;
    const tbl = parseArtifactPayload<TableSchema>(evRes.data.cells as Source['cells']);
    if (!tbl) return null;
    return {
      tableId: `tbl_row_${evRes.data.id}`,
      documentId: evRes.data.document_id,
      documentName: evRes.data.name,
      title: tbl.title,
      location: tbl.location,
      pageNumber: tbl.pageNumber,
      headers: tbl.headers,
      units: tbl.units,
      qualification: tbl.qualification,
      basis: tbl.basis,
      rowCount: tbl.rows.length,
      rows: tbl.rows,
      cellUnits: tbl.cellUnits,
    };
  }

  async loadFigure(figureId: string, allowedDocumentIds?: string[]): Promise<{ row: Source; figure: FigureArtifact } | null> {
    const numericId = Number(figureId.replace(/^fig_/, ''));
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const evRes = await this.db
      .from('vault_evidence')
      .select('id,document_id,name:doc_name,location,content,cells')
      .eq('owner_id', this.owner)
      .eq('vault_id', this.vaultId)
      .eq('id', numericId)
      .eq('doc_status', 'ready')
      .eq('artifact_type', 'extracted_figure')
      .maybeSingle();
    if (evRes.error || !evRes.data || !inAllowed(evRes.data.document_id, allowedDocumentIds)) return null;
    const figure = parseArtifactPayload<FigureArtifact>(evRes.data.cells as Source['cells']);
    if (!figure) return null;
    return { row: evRes.data as Source, figure };
  }

  async rereadFigure(figure: FigureArtifact, row: Source): Promise<FigureArtifact | null> {
    return this.opts.rereadFigure ? this.opts.rereadFigure(figure, row) : null;
  }

  async signUrl(objectKey: string): Promise<string | null> {
    return this.opts.signUrl ? this.opts.signUrl(objectKey) : null;
  }
}
