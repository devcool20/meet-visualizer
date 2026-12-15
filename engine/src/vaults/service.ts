import { readChartImage, wantsChart } from './chart-data.js';
import { vaultChartPreferenceSchema, type CardBlock } from '@stash/card-spec';
import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { Router, raw, type Request, type RequestHandler } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { LRUCache } from 'lru-cache';
import { RateLimiter } from '../util/rate-limiter.js';
import { expandQuery, vaultGenerator } from './hosted.js';
import { config } from '../config.js';
import { namedFigure, answerFromVault, performanceOverview, type Source } from './answer.js';
import { DocumentError, FILE_LIMIT, formats, type Evidence, type Format } from './extract.js';
import { profitRequest, profitSummary, financialChart, normalizeVaultQuestion, resolveVaultFollowup, clarifyFinancialQuestion } from './followups.js';
import { VaultSearch, fuseResults } from './search.js';
import { embed, embedDocuments, marker } from './gemini.js';
import { indexVisualPages } from './visual.js';
import type { AuthProvider } from '../auth/supabase.js';
import { captureServerEvent } from '../analytics/posthog.js';

const bucket = 'stash-vault-files';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const documentFields = 'id,name,status,error,created_at';
type Selection = { owner: string; vault: string; history: string[]; revision: number };
type Job = { id: string; name: string; lease: string; object_key: string };
type EmbedText = (text: string, timeout: number, query?: boolean) => Promise<number[] | null>;
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }


function fileFormat(name: string) {
  const extension = name.split('.').at(-1)?.toLowerCase();
  return formats.find(format => format === extension);
}

function extractInWorker(format: Format, bytes: ArrayBuffer): Promise<Evidence[]> {
  const development = import.meta.url.endsWith('.ts');
  const path = new URL(development ? './extract-worker.ts' : './vaults/extract-worker.js', import.meta.url);
  return new Promise((resolve, reject) => {
    const worker = fork(path, {
      execArgv: ['--max-old-space-size=192', ...(development ? ['--import', 'tsx'] : [])],
      serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const timer = setTimeout(() => {
      reject(new DocumentError('This document took too long to extract. Split it into smaller files.'));
      worker.kill();
    }, 45_000);
    worker.once('message', (result: { entries?: Evidence[]; error?: string }) => {
      clearTimeout(timer);
      if (result.entries) resolve(result.entries);
      else reject(new DocumentError(result.error ?? 'Could not read this file.'));
      worker.kill();
    });
    worker.once('error', reject);
    worker.once('exit', () => { clearTimeout(timer); reject(new DocumentError('Document extraction stopped unexpectedly.')); });
    worker.send({ format, bytes: new Uint8Array(bytes) });
  });
}

async function indexNext(db: SupabaseClient) {
  const { data, error } = await db.rpc('claim_vault_document');
  if (error) throw error;
  const job = (data as Job[] | undefined)?.[0];
  if (!job) return;
  const heartbeat = setInterval(() => { void db.from('vault_documents').update({ updated_at: new Date().toISOString() }).eq('id', job.id).eq('lease', job.lease).then(() => {}); }, 30000);
  try {
    const format = fileFormat(job.name);
    if (!format) throw new DocumentError('Unsupported document type.');
    const downloaded = await db.storage.from(bucket).download(job.object_key);
    if (downloaded.error) throw downloaded.error;
    const bytes = await downloaded.data.arrayBuffer();
    const entries = await extractInWorker(format, bytes);
    const warnings: string[] = [];
    if (format === 'pdf' && (process.env.OPENROUTER_API_KEY || process.env.AWS_BEARER_TOKEN_BEDROCK)) {
      try { entries.push(...await indexVisualPages(bytes, job.object_key, db)); }
      catch (error) {
        console.warn('[vaults] Visual indexing failed:', error instanceof Error ? error.name + ': ' + error.message.slice(0, 180) : 'unknown');
        if (!entries.length) throw new DocumentError('Visual indexing was interrupted. Retry after checking the vision provider.');
        warnings.push('Text and tables are searchable. Reindex to retry image recognition.');
      }
    }
    // Embed each prose chunk and each table's shape. Full-text search still
    // ranks individual rows by their exact labels, periods and values.
    const groups = new Map<string, Evidence[]>();
    entries.forEach((entry, index) => {
      const key = entry.cells ? JSON.stringify([entry.location.split(' Â· ').slice(0, -1), entry.cells.map(cell => cell.heading)]) : String(index);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)?.push(entry);
    });
    const jobs = [...groups.values()];
    if (jobs.length > 280) throw new DocumentError('There are too many passages or distinct tables. Split this file into smaller documents.');
    const vectorIndices = new Map<Evidence, number>();
    const vectors: number[][] = [];
    for (let start = 0; start < jobs.length; start += 20) {
      const batch = jobs.slice(start, start + 20);
      try {
        const results = await embedDocuments(batch.map(group =>
          group.slice(0, 3).map(entry => entry.content).join('\n').slice(0, 6500)));
        results.forEach((vector, offset) => {
          const index = vectors.push(vector) - 1;
          for (const entry of batch[offset]) vectorIndices.set(entry, index);
        });
      } catch (error) {
        console.warn('[vaults] Embedding batch unavailable', error instanceof Error ? error.message : 'unknown');
        break;
      }
    }
    const indexed = entries.map(entry => ({ ...entry, location: entry.location + (vectorIndices.has(entry) ? marker : ''), vector_index: vectorIndices.get(entry) }));
    if (Buffer.byteLength(JSON.stringify(indexed)) + Buffer.byteLength(JSON.stringify(vectors)) > 8 * 1024 * 1024) {
      throw new DocumentError('The extracted index exceeds 8 MB. Split this file into smaller documents.');
    }
    const completed = await db.rpc('finish_vault_document', {
      document_key: job.id, job_lease: job.lease,
      entries: indexed, vectors,
    });
    if (completed.error) throw completed.error;
    if (vectors.length < jobs.length) warnings.push('Semantic search covers ' + vectors.length + ' of ' + jobs.length + ' groups. Keyword search is available. Reindex to retry.');
    if (completed.data && warnings.length) {
      await db.from('vault_documents').update({ error: warnings.join(' ') })
        .eq('id', job.id).eq('status', 'ready');
    }
  } catch (error) {
    const message = error instanceof DocumentError ? error.message :
      'Could not index this file. Check that it opens correctly, then retry.';
    const failed = await db.from('vault_documents').update({ status: 'failed', error: message, lease: null, updated_at: new Date().toISOString() })
      .eq('id', job.id).eq('lease', job.lease).eq('status', 'indexing');
    if (failed.error) throw failed.error;
  } finally { clearInterval(heartbeat); }
}

export function createVaultService(isHost: (seat: string) => boolean, authProvider?: AuthProvider) {
  const router = Router();
  const disabled = process.env.STASH_VAULTS_ENABLED !== '1' || !config.supabaseUrl || !config.supabaseServiceRoleKey;
  if (disabled) {
    router.use((_req, res) => { res.status(503).json({ message: 'Vaults are not configured on this server.' }); });
    return { router, enabled: false, release(_seat: string) {}, start: () => () => {} };
  }
  const db = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const search = new VaultSearch(db);
  const queryVectors = new LRUCache<string, number[]>({ max: 128, ttl: 5 * 60_000 });
  let retryEmbeddingsAt = 0;
  const embedText: EmbedText = async (text, timeout, query) => {
    if (Date.now() < retryEmbeddingsAt) return null;
    try { return await embed(text, timeout, query); }
    catch (error) {
      const status = error instanceof Error && /^Gemini HTTP \d{3}$/.test(error.message) ? error.message : 'request failed';
      console.warn('[vaults] Gemini embeddings unavailable:', status);
      retryEmbeddingsAt = Date.now() + (/40[13]|429/.test(status) ? 60_000 : 10_000);
      return null;
    }
  };
  const generator = vaultGenerator();
  const selectionBySeat = new Map<string, Selection>();
  const ownerBySeat = new Map<string, string>();
  const questions = new RateLimiter(15, 60_000);
  const uploads = new RateLimiter(20, 60_000);

  function wrap(handler: (req: Request, owner: string, res: Parameters<RequestHandler>[1]) => Promise<void>): RequestHandler {
    return (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      void (async () => {
        const header = req.get('authorization');
        if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Sign in to use private vaults.');
        const token = header.slice(7);
        if (authProvider && (config.clerkSecretKey || config.clerkJwtKey)) {
          const verified = await authProvider.verifyAccessToken(token);
          if (!verified) throw new HttpError(401, 'Sign in to use private vaults.');
          await handler(req, verified.id, res);
          return;
        }
        const { data, error } = await db.auth.getUser(token);
        const user = data.user;
        if (error || !user || (!user.is_anonymous && !user.email_confirmed_at)) {
          throw new HttpError(401, 'Open a guest workspace or use a verified account to access vaults.');
        }
        await handler(req, user.id, res);
      })().catch((error: unknown) => {
        if (error instanceof HttpError) res.status(error.status).json({ message: error.message });
        else res.status(503).json({ message: 'The vault service could not complete that request. Try again.' });
      });
    };
  }

  async function ownVault(owner: string, id: unknown) {
    if (typeof id !== 'string' || !uuid.test(id)) throw new HttpError(404, 'Vault not found.');
    const result = await db.from('knowledge_vaults').select('id,name').eq('owner_id', owner).eq('id', id).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new HttpError(404, 'Vault not found.');
    return result.data;
  }

  function hostSeat(req: Request, owner: string) {
    const seat = req.get('x-stash-vault-seat');
    if (!seat || !uuid.test(seat) || !isHost(seat)) throw new HttpError(403, 'Only the current host can use a vault in this meeting.');
    if (ownerBySeat.has(seat) && ownerBySeat.get(seat) !== owner) throw new HttpError(403, 'This host seat belongs to a different account.');
    ownerBySeat.set(seat, owner);
    return seat;
  }

  async function answer(owner: string, vault: string, question: unknown, history: string[], preference: unknown) {
    if (typeof question !== 'string' || question.trim().length < 2 || question.length > 260) {
      throw new HttpError(400, 'Enter a question between 2 and 260 characters.');
    }
    if (!questions.tryConsume(owner)) throw new HttpError(429, 'Wait a moment before asking another vault question.');
    question = normalizeVaultQuestion(question);
    const resolvedQuestion = resolveVaultFollowup(question as string, history);
    const query = resolvedQuestion.slice(0, 550);
    const chartPreference = vaultChartPreferenceSchema.safeParse(preference ?? 'auto');
    if (!chartPreference.success) throw new HttpError(400, 'Choose a supported chart format.');
    const start = performance.now();
    const profit = profitRequest(query);
    if (profit) {
      const summary = profitSummary(profit, await search.keyword(owner, vault, query, true), chartPreference.data);
      if (summary) return { ...summary, retrievalMs: Math.round(performance.now()-start), answerMs: Math.round(performance.now()-start) };
    }
    const keyword = await search.keyword(owner, vault, query);
    const clarification = clarifyFinancialQuestion(resolvedQuestion, keyword);
    if (clarification) return { ...clarification, retrievalMs: Math.round(performance.now() - start), answerMs: Math.round(performance.now() - start) };
    const overview = financialChart(resolvedQuestion, keyword, chartPreference.data) || performanceOverview(resolvedQuestion, keyword, chartPreference.data);
    if (overview) return { ...overview, retrievalMs: Math.round(performance.now() - start), answerMs: Math.round(performance.now() - start) };
    // An unambiguous page caption can answer directly without a second remote search.
    const exact = namedFigure(question as string, keyword);
    const vectorKey = owner + ':' + query;
    const vector = exact ? null : queryVectors.get(vectorKey) ?? await embedText(query, 3500, true).then(value => {
      if (value) queryVectors.set(vectorKey, value);
      return value;
    });
    let semantic: Source[] = [];
    if (vector) {
      const result = await db.rpc('search_vault', {
        owner_key: owner, vault_key: vault, question: query, query_vector: JSON.stringify(vector), take_count: 32,
      });
      if (result.error) console.warn('[vaults] Semantic retrieval unavailable; using BM25');
      else semantic = ((result.data ?? []) as Source[]).filter(row => row.location.endsWith(marker));
    }
    if (!exact && !semantic.length && process.env.AWS_BEARER_TOKEN_BEDROCK) {
      const synonyms = await expandQuery(query, generator);
      if (synonyms) semantic = await search.keyword(owner, vault, query + ' ' + synonyms);
    }
    const retrievalMs = Math.round(performance.now() - start);
    const evidence = fuseResults(keyword, semantic).map(row => ({ ...row, location: row.location.replace(marker, '') }));
    const result = await answerFromVault(generator, question as string, evidence, history, chartPreference.data, async row => {
      const key = row.cells?.find(cell=>cell.heading==='__vault_image')?.text;
      if (!key?.startsWith(owner+'/'+vault+'/') || key.includes('..')) return;
      const image = await db.storage.from(bucket).download(key);
      if (image.data) return readChartImage(await image.data.arrayBuffer(), question as string, chartPreference.data);
    })
      .catch(() => {
        const match = evidence.find(row=>row.content.trim() && !row.cells?.some(c=>c.heading==='__vault_image'));
        if (!match) throw new HttpError(503, 'The answer provider is unavailable. Please retry.');
        const excerpt = match.content.trim().slice(0, 210);
        return {card:{v:1 as const,id:randomUUID(),revision:1,title:'Matching passage',
          blocks:[{kind:'text' as const, paragraphs:['Answer unavailable. Matching passage: '+excerpt]}] as CardBlock[]},
          sources:[{name:match.name,location:match.location,excerpt}]};
      });
    for (const source of evidence) {
      if (!result.sources.some(cited => cited.name === source.name && cited.location === source.location)) continue;
      const image = source.cells?.find(cell => cell.heading === '__vault_image');
      if (wantsChart(question as string) || !image || !image.text.startsWith(owner + '/' + vault + '/') || ('visualization' in result && result.visualization)) continue;
      const signed = await db.storage.from(bucket).createSignedUrl(image.text, 900);
      if (signed.error) continue;
      result.card.blocks.unshift({ kind: 'image', url: signed.data.signedUrl, alt: source.content.slice(0, 150) });
      break;
    }
    return { ...result, retrievalMs, answerMs: Math.round(performance.now() - start) };
  }

  router.get('/', wrap(async (_req, owner, res) => {
    const { data, error } = await db.from('knowledge_vaults').select('id,name').eq('owner_id', owner).order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  }));
  router.post('/', wrap(async (req, owner, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 80) throw new HttpError(400, 'Use a vault name between 1 and 80 characters.');
    const { data, error } = await db.from('knowledge_vaults').insert({ owner_id: owner, name }).select('id,name').single();
    if (error?.code === '23505') throw new HttpError(409, 'You already have a vault with that name.');
    if (error) throw error;
    res.status(201).json(data);
  }));
  router.put('/meeting/selection', wrap(async (req, owner, res) => {
    const seat = hostSeat(req, owner);
    const vault = req.body?.vaultId === null ? null : await ownVault(owner, req.body?.vaultId);
    hostSeat(req, owner);
    if (vault) selectionBySeat.set(seat, { owner, vault: vault.id, history: [], revision: 0 });
    else selectionBySeat.delete(seat);
    res.json(vault);
  }));
  router.post('/meeting/answer', wrap(async (req, owner, res) => {
    const seat = hostSeat(req, owner);
    const selection = selectionBySeat.get(seat);
    if (!selection || selection.owner !== owner || selection.vault !== req.body?.vaultId) {
      throw new HttpError(409, 'Select your vault again before asking a private question.');
    }
    const revision = ++selection.revision;
    const result = await answer(owner, selection.vault, req.body?.question, selection.history, req.body?.chartPreference);
    if (res.destroyed) return;
    if (!isHost(seat) || selectionBySeat.get(seat) !== selection || selection.revision !== revision) {
      throw new HttpError(409, 'The meeting question or vault changed.');
    }
    const turn = String(req.body.question).slice(0, 260) + (result.sources.length ? ' | ' + result.card.title + ('visualization' in result && result.visualization ? ' | ' + result.visualization.measure + ' | ' + result.visualization.series.map(point => point.label).join(', ') : '') : '');
    selection.history = [turn, ...selection.history].slice(0, 4);
    captureServerEvent({
      distinctId: owner,
      event: 'card_generated',
      properties: {
        mode: 'vault_room',
        has_chart: Boolean('visualization' in result && result.visualization),
        source_used: 'vault',
        latency_ms: result.answerMs,
      },
    });
    res.json(result);
  }));
  router.post('/:id/answer', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    const history = Array.isArray(req.body?.history) ? req.body.history.filter((turn: unknown): turn is string => typeof turn === 'string').slice(0, 2).map((turn: string) => turn.slice(0, 700)) : [];
    const result = await answer(owner, vault.id, req.body?.question, history, req.body?.chartPreference);
    captureServerEvent({
      distinctId: owner,
      event: 'card_generated',
      properties: {
        mode: 'vault_preview',
        has_chart: Boolean('visualization' in result && result.visualization),
        source_used: 'vault',
        latency_ms: result.answerMs,
      },
    });
    res.json(result);
  }));

  router.get('/:id/speech-context', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    res.json(await search.speechContext(owner, vault.id));
  }));

  router.get('/:id/documents', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    const { data, error } = await db.from('vault_documents').select(documentFields).eq('vault_id', vault.id).order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  }));
  const readUpload = raw({ type: 'application/octet-stream', limit: FILE_LIMIT });
  router.post('/:id/documents', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    if (!uploads.tryConsume(owner)) throw new HttpError(429, 'Wait a moment before uploading another file.');
    let name: string;
    try { name = decodeURIComponent(req.get('x-vault-filename') ?? '').trim(); } catch { throw new HttpError(400, 'Invalid filename.'); }
    if (!name || name.length > 180 || !fileFormat(name)) throw new HttpError(400, 'Upload a PDF, DOCX, CSV, or XLSX file.');
    await new Promise<void>((resolve, reject) => readUpload(req, res, error => {
      if (error) reject(new HttpError(error.status === 413 ? 413 : 400, error.status === 413 ? 'Files can be up to 12 MB.' : 'Could not read the upload.'));
      else resolve();
    }));
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Select a file to upload.');
    const id = randomUUID();
    const object_key = owner + '/' + vault.id + '/' + id;
    const uploaded = await db.storage.from(bucket).upload(object_key, req.body, { contentType: 'application/octet-stream', upsert: false });
    if (uploaded.error) throw uploaded.error;
    const created = await db.from('vault_documents').insert({ id, vault_id: vault.id, name, object_key }).select(documentFields).single();
    if (created.error) {
      await db.storage.from(bucket).remove([object_key]);
      throw created.error;
    }
    captureServerEvent({
      distinctId: owner,
      event: 'vault_doc_uploaded',
      properties: {
        file_type: fileFormat(name) ?? 'unknown',
        status: created.data.status,
      },
    });
    res.status(201).json(created.data);
  }));
  router.post('/:id/documents/:document/retry', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    if (!uuid.test(req.params.document)) throw new HttpError(404, 'Document not found.');
    const changed = await db.from('vault_documents')
      .update({ status: 'queued', error: null, attempts: 0, lease: null, updated_at: new Date().toISOString() })
      .eq('vault_id', vault.id).eq('id', req.params.document)
      .in('status', ['failed', 'ready']).select(documentFields).maybeSingle();
    if (changed.error) throw changed.error;
    if (!changed.data) throw new HttpError(409, 'This document is not waiting for a retry.');
    search.invalidate(owner, vault.id);
    res.json(changed.data);
  }));
  router.delete('/:id/documents/:document', wrap(async (req, owner, res) => {
    const vault = await ownVault(owner, req.params.id);
    if (!uuid.test(req.params.document)) throw new HttpError(404, 'Document not found.');
    const doc = await db.from('vault_documents').update({ status: 'deleting', lease: null })
      .eq('vault_id', vault.id).eq('id', req.params.document).select('id,object_key').maybeSingle();
    if (doc.error) throw doc.error;
    if (!doc.data) { res.sendStatus(204); return; }
    const pages = await db.storage.from(bucket).list(doc.data.object_key + '/pages', { limit: 1000 });
    if (pages.error) throw pages.error;
    const objectKey = doc.data.object_key;
    const removed = await db.storage.from(bucket).remove([objectKey, ...(pages.data ?? []).map(page => objectKey + '/pages/' + page.name)]);
    if (removed.error) throw removed.error;
    const removedRow = await db.from('vault_documents').delete().eq('vault_id', vault.id).eq('id', doc.data.id);
    if (removedRow.error) throw removedRow.error;
    search.invalidate(owner, vault.id);
    res.sendStatus(204);
  }));
  router.use((err: { status?: number }, _req: Request, res: Parameters<RequestHandler>[1], _next: Parameters<RequestHandler>[2]) => {
    res.status(err.status === 413 ? 413 : 400).json({ message: err.status === 413 ? 'Files can be up to 12 MB.' : 'Could not read the upload.' });
  });

  return {
    router, enabled: true,
    release(seat: string) { selectionBySeat.delete(seat); ownerBySeat.delete(seat); },
    start() {
      let running = false;
      const timer = setInterval(() => {
        if (running) return;
        running = true;
        void indexNext(db).catch(() => console.error('[vaults] indexing service unavailable')).finally(() => { running = false; });
      }, 2500);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
