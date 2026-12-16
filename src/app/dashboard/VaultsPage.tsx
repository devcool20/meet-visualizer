import * as Menu from '@radix-ui/react-dropdown-menu';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Elephant } from "../components/Elephant";
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { Archive, FileText } from "@/app/components/InkIcons";
import { ArrowRight, Plus, Upload, FileSpreadsheet, Ellipsis } from "lucide-react";
import { useVaultIdentity } from '@/app/auth/useVaultIdentity';
import { isGuestVaultEnabled } from '@/lib/env';
import {
  addVaultToCache,
  askVault,
  ensureVaultDocumentsLoaded,
  ensureVaultsLoaded,
  getCachedVaultDocuments,
  getVaultDirectoryCache,
  hasPendingVaultDocuments,
  invalidateVaultDocumentsCache,
  setCachedVaultDocuments,
  setSelectedVaultInCache,
  vaultRequest,
  type AccessToken,
  type Vault,
  type VaultAnswer,
  type VaultDocument,
} from '@/lib/vaults';
import type { VaultChartPreference } from '@stash/card-spec';
import { VaultChartSelect } from './VaultChartSelect';
import { VaultAnswerView } from './VaultAnswerView';
import './vaults.css';

export default function VaultsPage() {
  const { token, owner, error, retry } = useVaultIdentity(true);
  if (error) return <section className="vault-workspace vault-section">
    <h1>Vaults</h1><p role="alert">{error}</p>
    <button className="vault-primary" type="button" onClick={retry}>Try again</button>
  </section>;
  if (!owner) return <p role="status">Opening your vault workspace…</p>;
  return <VaultWorkspace key={owner} owner={owner} token={token} />;
}

function VaultWorkspace({ token, owner }: { token: AccessToken; owner: string }) {
  const initial = getVaultDirectoryCache(owner);
  const [vaults, setVaults] = useState<Vault[]>(initial.vaults);
  const [loading, setLoading] = useState(!initial.loaded);
  const [selected, setSelected] = useState<string | undefined>(initial.selectedId ?? initial.vaults[0]?.id);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  function select(next: string | undefined | ((prev: string | undefined) => string | undefined)) {
    setSelected((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      setSelectedVaultInCache(owner, resolved);
      return resolved;
    });
  }

  useEffect(() => {
    const cached = getVaultDirectoryCache(owner);
    if (cached.loaded) {
      setVaults(cached.vaults);
      setSelected((current) =>
        cached.vaults.some((row) => row.id === current)
          ? current
          : cached.selectedId ?? cached.vaults[0]?.id,
      );
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void ensureVaultsLoaded(owner, token)
      .then((rows) => {
        if (!active) return;
        setVaults(rows);
        setSelected((current) => {
          const picked = rows.some((row) => row.id === current) ? current : rows[0]?.id;
          setSelectedVaultInCache(owner, picked);
          return picked;
        });
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token, owner]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setError('');
    try {
      const vault = await vaultRequest<Vault>(token, '', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      addVaultToCache(owner, vault);
      setVaults((rows) => [vault, ...rows.filter((item) => item.id !== vault.id)]);
      select(vault.id);
      setName('');
    } catch (err) { setError((err as Error).message); }
    finally { setCreating(false); }
  }

  const vault = vaults.find(item => item.id === selected);
  return <section className="vault-workspace">
    <header className="vault-hero">
      <div><h1>Your workspace</h1><p>Keep your documents ready for questions during a call.</p></div>

    </header>
    <div className="vault-grid">
      <aside className="vault-section">
        <h2>Your vaults</h2>
        {isGuestVaultEnabled() && <p>Use this browser to return to your vaults. Clearing site data removes access.</p>}
        <form onSubmit={create} className="vault-create">
          <label>New vault name<input value={name} onChange={event => setName(event.target.value)} placeholder="Company performance" maxLength={80} required /></label>
          <button className="vault-primary" disabled={creating || (loading && vaults.length === 0)}><Plus size={16} /> Create vault</button>
        </form>
        {error && <p role="alert">{error}</p>}
        {loading && vaults.length === 0 && <p role="status">Loading vaults…</p>}
        <nav aria-label="Your vaults">
          {vaults.map(item => <button key={item.id} type="button" aria-pressed={item.id === selected} onClick={() => select(item.id)}>
            <Archive size={16} /> <span>{item.name}</span>
          </button>)}
        </nav>
      </aside>
      {vault ? <VaultPanel key={vault.id} owner={owner} vault={vault} token={token} />
        : loading ? <section className="vault-section vault-empty" aria-busy="true"><Elephant /></section>
        : <section className="vault-section vault-empty"><Elephant interactive/><h2>Start with one vault</h2><p>Give it a name, then add the source files you want to ask about.</p></section>}
    </div>
  </section>;
}

function VaultPanel({ owner, vault, token }: { owner: string; vault: Vault; token: AccessToken }) {
  const initialDocs = getCachedVaultDocuments(owner, vault.id);
  const [docs, setDocs] = useState<VaultDocument[]>(initialDocs ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const [chartPreference, setChartPreference] = useState<VaultChartPreference>('auto');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<VaultAnswer>();
  const [revision, setRevision] = useState(0);
  const history = useRef<string[]>([]);
  const documentPath = '/' + vault.id + '/documents';

  useEffect(() => {
    const cachedDocs = getCachedVaultDocuments(owner, vault.id);
    if (revision === 0 && cachedDocs !== undefined && !hasPendingVaultDocuments(cachedDocs)) {
      setDocs(cachedDocs);
      return;
    }

    let active = true;
    let pending = false;
    let timer: number | undefined;
    let retries = 0;
    let forceFetch = revision > 0;
    let activePendingDocs = cachedDocs ? hasPendingVaultDocuments(cachedDocs) : true;
    async function refresh() {
      if (pending || document.hidden || !active) return;
      pending = true;
      const shouldForce = forceFetch || activePendingDocs;
      forceFetch = false;
      try {
        const rows = await ensureVaultDocumentsLoaded(owner, vault.id, token, shouldForce);
        if (!active) return;
        if (retries) setError("");
        retries = 0;
        setCachedVaultDocuments(owner, vault.id, rows);
        setDocs(rows);
        activePendingDocs = hasPendingVaultDocuments(rows);
        if (activePendingDocs) timer = window.setTimeout(refresh, 2200);
      }
      catch (err) {
        if (!active) return;
        setError((err as Error).message);
        if (++retries <= 3) timer = window.setTimeout(refresh, 2500 * retries);
      }
      finally { pending = false; }
    }
    void refresh();
    const resume = () => {
      if (!document.hidden && activePendingDocs) {
        if (timer !== undefined) clearTimeout(timer);
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', resume);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [owner, vault.id, revision, token]);

  async function action(task: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    history.current = [];
    setError('');
    try { await task(); }
    catch (err) { setError((err as Error).message); }
    finally {
      invalidateVaultDocumentsCache(owner, vault.id);
      setRevision(current => current + 1);
      setBusy(false);
    }
  }

  async function preview(event: FormEvent) {
    event.preventDefault();
    if (asking || question.trim().length < 2) return;
    setAsking(true);
    setAnswer(undefined);
    setError('');
    try {
      const result = await askVault(token, vault.id, question.trim(), { chartPreference, history: history.current });
      setAnswer(result);
      history.current = [question.trim() + ' | ' + result.card.title + (result.visualization ? ' | ' + result.visualization.measure + ' | ' + result.visualization.series.map(point => point.label).join(', ') : '')];
    }
    catch (err) { setError((err as Error).message); }
    finally { setAsking(false); }
  }

  const [dropping,setDropping] = useState(false);
  function upload(files: File[]) {
    if (!files.length) return;
    void action(async () => {
      const failures: string[] = [];
      for (const file of files) {
        try { await vaultRequest(token, documentPath, { method: 'POST', body: file,
          headers: { 'Content-Type': 'application/octet-stream', 'x-vault-filename': encodeURIComponent(file.name) } }); }
        catch (err) { failures.push(file.name + ' · ' + (err as Error).message); }
      }
      if (failures.length) throw new Error(failures.join(' '));
    });
  }
  return <section className="vault-section vault-files" data-dropping={dropping}
    onDragOver={event=>{event.preventDefault(); if(!busy) setDropping(true)}}
    onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropping(false)}}
    onDrop={event=>{event.preventDefault();setDropping(false);if(!busy)upload(Array.from(event.dataTransfer.files))}}>
    <div className="vault-doc-header"><div><h2>{vault.name}</h2><p>PDF, DOCX, CSV, and XLSX. Up to 12 MB per file.</p></div>
      <label className="vault-upload"><Upload size={16} /> {busy ? 'Working…' : 'Upload documents'}
        <input type="file" accept=".pdf,.docx,.csv,.xlsx" multiple disabled={busy} onChange={event => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          upload(files);
        }} />
      </label>
    </div>
    {busy && <progress aria-label="Updating documents"/>}
    <ul className="vault-document-list" aria-label="Documents">
      {docs.map(doc => <li key={doc.id}>{/\.(csv|xlsx)$/i.test(doc.name)?<FileSpreadsheet size={20}/>:<FileText size={20}/>}<div><strong>{doc.name}</strong>
        <p><span className="vault-status" data-status={doc.status === 'ready' && doc.error ? 'partial' : doc.status}>
          {doc.status === 'ready' && doc.error
            ? 'Partially indexed'
            : doc.status === 'indexing' && doc.progress?.stage
              ? doc.progress.total > 1
                ? `${doc.progress.stage} (${doc.progress.done}/${doc.progress.total})`
                : doc.progress.stage
              : doc.status}</span>{doc.error && ' ' + doc.error}</p>
      </div><Menu.Root>
        <Menu.Trigger className="document-trigger" aria-label={"Actions for " + doc.name}><Ellipsis size={18}/></Menu.Trigger>
        <Menu.Portal><Menu.Content className="choice-list document-menu" side="left" align="center" collisionPadding={12} sideOffset={6}>
        {(doc.status === 'failed' || doc.status === 'ready') && <Menu.Item className="choice-row" disabled={busy} onSelect={() => { setAnswer(undefined); void action(() =>
          vaultRequest(token, documentPath + '/' + doc.id + '/retry', { method: 'POST' })); }}><RefreshCw size={16}/>{doc.status === 'failed' ? 'Retry' : 'Reindex'}</Menu.Item>}
        <Menu.Item className="choice-row" disabled={busy} onSelect={() => {
          if (!window.confirm('Delete ' + doc.name + '? This removes the original file and its search index.')) return;
          setAnswer(undefined);
          void action(() => vaultRequest(token, documentPath + '/' + doc.id, { method: 'DELETE' }));
        }}><Trash2 size={16}/>Delete</Menu.Item>
        </Menu.Content></Menu.Portal>
      </Menu.Root></li>)}
    </ul>
    {!docs.length && <p className="vault-empty-note">Drop documents here or use Upload documents.</p>}
    <form className="vault-preview" onSubmit={preview}>
      <label>Try a question<input value={question} onChange={event => setQuestion(event.target.value)} maxLength={260}
        placeholder="How did Q3 revenue compare across years?" required /></label>
      <VaultChartSelect value={chartPreference} onChange={setChartPreference} />
      <button className="vault-primary" disabled={asking || question.trim().length < 2 || !docs.some(doc => doc.status === 'ready')}>
        {asking ? 'Searching…' : 'Preview answer'} <ArrowRight size={16} />
      </button>
    </form>
    {error && <p role="alert">{error}</p>}
    {answer && <VaultAnswerView answer={answer} />}
  </section>;
}
