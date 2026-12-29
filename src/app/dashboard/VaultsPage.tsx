import { Choice } from '@/app/components/Choice';
import { VaultLoader } from './VaultLoader';
import { glossaryKey, expandQuestion } from '@/lib/vaultGlossary';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Dialog from '@radix-ui/react-dialog';
import { Pencil, RefreshCw, Trash2 } from 'lucide-react';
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
  setVaultDirectoryCache,
  setSelectedVaultInCache,
  vaultRequest,
  vaultProgressLabel,
  type AccessToken,
  type Vault,
  type VaultAnswer,
  type VaultDocument,
  type VaultProgress,
} from '@/lib/vaults';
import { useVaultChartPreference } from '@/lib/useVaultChartPreference';
import { VaultChartSelect } from './VaultChartSelect';
import { VaultAnswerView } from './VaultAnswerView';
import { AnswerReveal } from '@/app/components/AnswerReveal';
import './vaults.css';

function VaultLoading({ documents = false }: { documents?: boolean }) {
  return <VaultLoader label={documents ? 'Preparing your documents…' : 'Getting your vaults ready…'} />;
}

export default function VaultsPage() {
  const { token, owner, error, retry } = useVaultIdentity(true);
  if (error) return <section className="vault-workspace vault-section">
    <h1>Vaults</h1><p role="alert">{error}</p>
    <button className="ink-button" type="button" onClick={retry}>Try again</button>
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
  const [newOpen, setNewOpen] = useState(false);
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
      setNewOpen(false);
    } catch (err) { setError((err as Error).message); }
    finally { setCreating(false); }
  }

  const [edit, setEdit] = useState<{ vault: Vault; mode: 'rename' | 'delete' }>();
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  function openEdit(vault: Vault, mode: 'rename' | 'delete') {
    setEditError('');
    setDraft(vault.name);
    setEdit({ vault, mode });
  }
  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!edit || saving) return;
    const id = edit.vault.id;
    setSaving(true);
    setEditError('');
    try {
      let rows: Vault[];
      if (edit.mode === 'rename') {
        const updated = await vaultRequest<Vault>(token, '/' + id, {
          method: 'PATCH', body: JSON.stringify({ name: draft.trim() }),
        });
        rows = vaults.map(item => item.id === id ? updated : item);
      } else {
        await vaultRequest(token, '/' + id, { method: 'DELETE' });
        invalidateVaultDocumentsCache(owner, id);
        rows = vaults.filter(item => item.id !== id);
      }
      const next = rows.some(item => item.id === selected) ? selected : rows[0]?.id;
      setVaultDirectoryCache(owner, rows, next);
      setVaults(rows);
      select(next);
      setEdit(undefined);
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const vault = vaults.find(item => item.id === selected);
  if (loading && !vaults.length) return <VaultLoading />;
  return <section className="vault-workspace">
    <header className="vault-hero">
      <div><h1>Document vaults</h1><p>Choose the files Orumi can use to answer questions in a meeting.</p></div>
      <Dialog.Root open={newOpen} onOpenChange={open => {
        if (creating) return;
        setNewOpen(open);
        setError('');
        setName('');
      }}>
        <Dialog.Trigger className="ink-button dashboard-action"><Plus size={16}/>New vault</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="vault-edit-overlay"/>
          <Dialog.Content className="vault-edit-dialog">
            <Dialog.Title>New vault</Dialog.Title>
            <Dialog.Description>Group documents for a project or meeting.</Dialog.Description>
            <form onSubmit={create}>
              <label>Vault name<input value={name} onChange={event => setName(event.target.value)}
                placeholder="Quarterly review" maxLength={80} required /></label>
              {error && <p role="alert">{error}</p>}
              <footer>
                <Dialog.Close type="button" disabled={creating}>Cancel</Dialog.Close>
                <button className="ink-button" disabled={creating || !name.trim()}>{creating ? 'Creating…' : 'Create vault'}</button>
              </footer>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </header>
    {error && !newOpen && <p role="alert">{error}</p>}
    <div className="vault-grid">
      <aside className="vault-section">
        <h2>Vaults <span>{vaults.length}</span></h2>
        {isGuestVaultEnabled() && <p>Use this browser to return to your vaults. Clearing site data removes access.</p>}
        <nav aria-label="Your vaults">
          {vaults.map(item => <div key={item.id} className="vault-nav-row" data-active={item.id === selected}>
            <button type="button" aria-pressed={item.id === selected} title={item.name} onClick={() => select(item.id)}>
              <Archive size={16} /> <span>{item.name}</span>
            </button>
            <Menu.Root>
              <Menu.Trigger disabled={creating} aria-label={'Vault actions for ' + item.name}><Ellipsis size={18}/></Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className="choice-list document-menu" sideOffset={5} align="end" collisionPadding={12}>
                  <Menu.Item className="choice-row" onSelect={() => openEdit(item, 'rename')}><Pencil size={16}/>Rename vault</Menu.Item>
                  <Menu.Item className="choice-row vault-danger" onSelect={() => openEdit(item, 'delete')}><Trash2 size={16}/>Delete vault</Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>)}
        </nav>
        <Dialog.Root open={!!edit} onOpenChange={open => { if (!open && !saving) setEdit(undefined); }}>
          <Dialog.Portal>
            <Dialog.Overlay className="vault-edit-overlay"/>
            <Dialog.Content className="vault-edit-dialog" onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}>
              <Dialog.Title>{edit?.mode === 'delete' ? 'Delete vault?' : 'Rename vault'}</Dialog.Title>
              <Dialog.Description>{edit?.mode === 'delete'
                ? 'This permanently deletes “' + edit.vault.name + '”, all its files and their search indexes.'
                : 'Choose a new name for this vault.'}</Dialog.Description>
              <form onSubmit={saveEdit}>
                {edit?.mode === 'rename' && <input aria-label="Vault name" required maxLength={80} value={draft}
                  onFocus={event => event.target.select()} onChange={event => setDraft(event.target.value)} />}
                {editError && <p role="alert">{editError}</p>}
                <footer>
                  <Dialog.Close type="button" disabled={saving}>Cancel</Dialog.Close>
                  <button className="ink-button" data-danger={edit?.mode === 'delete'}
                    disabled={saving || (edit?.mode === 'rename' && !draft.trim())}>
                    {saving ? 'Working…' : edit?.mode === 'delete' ? 'Delete vault' : 'Save changes'}
                  </button>
                </footer>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </aside>
      {vault ? <VaultPanel key={vault.id} owner={owner} vault={vault} token={token} />

        : <section className="vault-section vault-empty"><Elephant interactive/><h2>Start with one vault</h2><p>Select New vault above to add your first documents.</p></section>}
    </div>
  </section>;
}

function VaultPanel({ owner, vault, token }: { owner: string; vault: Vault; token: AccessToken }) {
  const initialDocs = getCachedVaultDocuments(owner, vault.id);
  const [opening, setOpening] = useState(initialDocs === undefined);
  const [docs, setDocs] = useState<VaultDocument[]>(initialDocs ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = glossaryKey(owner,vault.id);
  const [glossary,setGlossary] = useState(() => {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
  });
  const [saved,setSaved] = useState(false);
  const [question, setQuestion] = useState('');
  const [focusedDocument, setFocusedDocument] = useState('');
  const [chartPreference, setChartPreference] = useVaultChartPreference(owner);
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<VaultProgress>();
  const [answer, setAnswer] = useState<VaultAnswer>();
  const [revision, setRevision] = useState(0);
  const [deleteDoc, setDeleteDoc] = useState<VaultDocument>();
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
      finally { pending = false; if (active) setOpening(false); }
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

  async function runQuestion(raw: string) {
    const trimmed = raw.trim();
    if (asking || trimmed.length < 2) return;
    setQuestion(trimmed);
    setAsking(true);
    setProgress(undefined);
    setAnswer(undefined);
    setError('');
    try {
      const result = await askVault(token, vault.id, expandQuestion(owner, vault.id, trimmed), {
        chartPreference, history: history.current, documentIds: focusedDocument ? [focusedDocument] : undefined,
        onProgress: setProgress,
      });
      setAnswer(result);
      history.current = [trimmed + ' | ' + result.card.title + (result.visualization ? ' | ' + result.visualization.measure + ' | ' + result.visualization.series.map(point => point.label).join(', ') : '')];
    }
    catch (err) { setError((err as Error).message); }
    finally { setAsking(false); }
  }

  async function preview(event: FormEvent) {
    event.preventDefault();
    await runQuestion(question);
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
  if (opening) return <section className="vault-section"><VaultLoading documents /></section>;
  return <section className="vault-section vault-files" data-dropping={dropping}
    onDragOver={event=>{event.preventDefault(); if(!busy) setDropping(true)}}
    onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropping(false)}}
    onDrop={event=>{event.preventDefault();setDropping(false);if(!busy)upload(Array.from(event.dataTransfer.files))}}>
    <div className="vault-doc-header"><div><h2>{vault.name}</h2><p>{docs.length ? docs.filter(doc => doc.status === 'ready').length + ' of ' + docs.length + ' ready for questions' : 'Add files to get started'}</p></div>
      <label className="vault-upload ink-button dashboard-action"><Upload size={16} /> {busy ? 'Working…' : 'Upload documents'}
        <input type="file" accept=".pdf,.docx,.csv,.xlsx" multiple disabled={busy} onChange={event => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          upload(files);
        }} />
      </label>
    </div>
    {busy && <progress aria-label="Updating documents"/>}
    <div className="vault-file-label">Documents <span>PDF, DOCX, CSV, XLSX · 12 MB per file</span></div>
    <ul className="vault-document-list" aria-label="Documents">
      {docs.map(doc => <li key={doc.id}>{/\.(csv|xlsx)$/i.test(doc.name)?<FileSpreadsheet size={20}/>:<FileText size={20}/>}<div><strong>{doc.name}</strong>
        <p className="vault-doc-state"><span className="vault-status" data-status={doc.status === 'ready' && doc.error ? 'partial' : doc.status}>
          {doc.status === 'ready' && doc.error
            ? 'Partially indexed'
            : doc.status === 'indexing' && doc.progress?.stage
              ? doc.progress.total > 1
                ? `${doc.progress.stage} (${doc.progress.done}/${doc.progress.total})`
                : doc.progress.stage
              : doc.status === 'failed' ? 'Indexing failed' : doc.status}</span>
          {doc.status === 'failed' && <button type="button" disabled={busy} onClick={() => {
            setAnswer(undefined);
            void action(() => vaultRequest(token, documentPath + '/' + doc.id + '/retry', { method: 'POST' }));
          }}><RefreshCw size={13}/>Retry</button>}
        </p>
        {doc.error && <div className="vault-doc-error">{doc.error.startsWith('Could not complete indexing for this file')
          ? 'Retry indexing to check what went wrong.' : doc.error}</div>}
      </div><Menu.Root>
        <Menu.Trigger className="document-trigger" aria-label={"Actions for " + doc.name}><Ellipsis size={18}/></Menu.Trigger>
        <Menu.Portal><Menu.Content className="choice-list document-menu" side="left" align="center" collisionPadding={12} sideOffset={6}>
        {(doc.status === 'failed' || doc.status === 'ready') && <Menu.Item className="choice-row" disabled={busy} onSelect={() => { setAnswer(undefined); void action(() =>
          vaultRequest(token, documentPath + '/' + doc.id + '/retry', { method: 'POST' })); }}><RefreshCw size={16}/>{doc.status === 'failed' ? 'Retry' : 'Reindex'}</Menu.Item>}
        <Menu.Item className="choice-row vault-danger" disabled={busy} onSelect={() => setDeleteDoc(doc)}><Trash2 size={16}/>Delete</Menu.Item>
        </Menu.Content></Menu.Portal>
      </Menu.Root></li>)}
    </ul>
    <Dialog.Root open={!!deleteDoc} onOpenChange={open => { if (!open && !busy) setDeleteDoc(undefined); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="vault-edit-overlay" />
        <Dialog.Content className="vault-edit-dialog">
          <Dialog.Title>Delete document?</Dialog.Title>
          <Dialog.Description>
            This permanently deletes “{deleteDoc?.name}” and removes it from this vault’s search index.
          </Dialog.Description>
          <footer>
            <Dialog.Close type="button" disabled={busy}>Cancel</Dialog.Close>
            <button
              type="button"
              className="ink-button"
              data-danger="true"
              disabled={busy || !deleteDoc}
              onClick={() => {
                const target = deleteDoc;
                if (!target) return;
                setDeleteDoc(undefined);
                setAnswer(undefined);
                void action(() => vaultRequest(token, documentPath + '/' + target.id, { method: 'DELETE' }));
              }}
            >
              Delete file
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    {!docs.length && <p className="vault-empty-note">Drop files here or choose Upload documents above.</p>}
    {!!docs.length && <form className="vault-preview" onSubmit={preview}>
      <label>Ask this vault<input value={question} onChange={event => setQuestion(event.target.value)} maxLength={260}
        placeholder="Compare Q3 revenue" required /></label>
      <label>Source<Choice aria-label="Source" value={focusedDocument} disabled={asking} onValueChange={value => {
        setFocusedDocument(value);
        history.current = [];
        setAnswer(undefined);
      }}>
        <option value="">All ready documents</option>
        {docs.filter(doc => doc.status === 'ready').map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </Choice></label>
      <VaultChartSelect value={chartPreference} onChange={setChartPreference} />
      <button className="ink-button dashboard-action" disabled={asking || question.trim().length < 2 || !docs.some(doc => doc.status === 'ready')}>
        {asking ? 'Searching…' : 'Preview answer'} <ArrowRight size={16} />
      </button>
    </form>}
    {error && <p role="alert">{error}</p>}
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer">My vocabulary</summary>
      <p className="my-2">One shortcut per line, up to 30. Applies to this vault in previews and meetings on this device.</p>
      <textarea className="w-full rounded-xl bg-secondary p-3" aria-label="Vault vocabulary" rows={3}
        placeholder="ARR = annual recurring revenue" value={glossary} maxLength={1800}
        onChange={e=>{setGlossary(e.target.value);setSaved(false);}} />
      <button type="button" className="ink-button" onClick={()=>{
        const lines = glossary.split('\n').filter(line => line.trim());
        if (lines.length > 30 || lines.some(line => !/^\s*[\p{L}\p{N}_-]+\s*=\s*[^=\s][^=]*$/u.test(line))) {
          setError('Use one word per shortcut, followed by = and its meaning.');return;
        }
        try {
          if (lines.length) localStorage.setItem(key,lines.join('\n'));
          else localStorage.removeItem(key);
          setSaved(true); setError('');
        } catch { setError('This browser could not save your vocabulary.'); }
      }}>{saved ? 'Saved' : 'Save vocabulary'}</button>
    </details>
    {!asking && !answer && docs.some(doc => doc.status === 'ready') && (
      <div className="ou-followups vault-starters" role="group" aria-label="Suggested questions">
        {['Summarize the key takeaways', 'Show the main chart', 'List key numbers and trends'].map(prompt => (
          <button key={prompt} type="button" className="ou-followup-chip" onClick={() => void runQuestion(prompt)}>
            <span>{prompt}</span>
          </button>
        ))}
      </div>
    )}
    {(asking || answer) && <AnswerReveal pending={asking} label={progress ? vaultProgressLabel[progress] : 'Preparing the answer'}>
      {answer && (
        <VaultAnswerView
          answer={answer}
          question={question}
          feedbackToken={token}
          streamIn
          showCitations
          onFollowUp={(prompt) => void runQuestion(prompt)}
        />
      )}
    </AnswerReveal>}
  </section>;
}
