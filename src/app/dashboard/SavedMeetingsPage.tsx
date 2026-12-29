import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bookmark, ChevronRight, Download, Search, Trash2 } from 'lucide-react';
import { useVaultIdentity } from '@/app/auth/useVaultIdentity';
import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';
import { SkeletonRows, StatusMessage, Surface } from '@/app/components/primitives';
import { vaultRequest } from '@/lib/vaults';
import { PageHeader } from './PageHeader';
import { VaultAnswerView } from './VaultAnswerView';
import { downloadMeeting, meetingTime, type MeetingArchive, type SavedMeeting } from './meeting-archive';

export default function SavedMeetingsPage() {
  const { token: getAccessToken, owner, error: identityError } = useVaultIdentity(true);
  const [search] = useSearchParams();
  const initialMeeting = search.get('meeting');
  const [meetings, setMeetings] = useState<SavedMeeting[]>();
  const [selected, setSelected] = useState<MeetingArchive>();
  const [query, setQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void vaultRequest<SavedMeeting[]>(getAccessToken, '/archives', { signal: controller.signal })
      .then(setMeetings).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [getAccessToken, owner]);

  useEffect(() => {
    if (!owner || !initialMeeting) return;
    const controller = new AbortController();
    void vaultRequest<MeetingArchive>(getAccessToken, '/archives/' + encodeURIComponent(initialMeeting), { signal: controller.signal })
      .then(archive => { if (!controller.signal.aborted) { setSelected(archive); setName(archive.name); } })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [getAccessToken, initialMeeting, owner]);

  const filtered = useMemo(() => {
    if (!meetings) return [];
    const term = query.trim().toLowerCase();
    if (!term) return meetings;
    return meetings.filter(m => m.name.toLowerCase().includes(term));
  }, [meetings, query]);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update this meeting.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-8">
    <PageHeader
      title="Saved meetings"
      description="Open a saved meeting to revisit or download its cards, chat, and captions."
    />
    {(error || identityError) && <StatusMessage tone="danger">{error || identityError}</StatusMessage>}
    {!meetings && !error && !identityError && <div role="status" aria-label="Loading meetings"><SkeletonRows count={3} /></div>}
    {meetings?.length === 0 && (
      <Surface className="dashboard-panel flex items-center gap-4 p-6">
        <Bookmark size={20} aria-hidden className="text-[var(--signal-violet)]" />
        <div>
          <h2 className="font-semibold tracking-[-0.02em]">No saved meetings yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Choose Save and end when closing a meeting to archive its cards and transcript here.</p>
        </div>
      </Surface>
    )}
    {!!meetings?.length && (
      <div className={selected ? 'grid gap-6 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] items-start' : 'space-y-4'}>
        <div className="space-y-3">
          {meetings.length > 3 && (
            <label className="flex items-center gap-2.5 rounded-xl bg-[var(--orumi-surface)] px-3.5 py-2.5 text-sm shadow-[var(--control-shadow)]">
              <Search size={15} className="shrink-0 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter saved meetings…"
                aria-label="Filter saved meetings"
                className="w-full min-w-0 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </label>
          )}
          <Surface className="dashboard-panel overflow-hidden">
            <ul className="divide-y divide-border">
              {filtered.map(meeting => (
                <li key={meeting.id}>
                  <button
                    className="dashboard-saved-row flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-accent/60 aria-pressed:bg-[color-mix(in_srgb,var(--accent-brand)_9%,var(--card))]"
                    type="button"
                    disabled={busy}
                    aria-pressed={selected?.id === meeting.id}
                    onClick={() => void act(async () => {
                      const archive = await vaultRequest<MeetingArchive>(getAccessToken, '/archives/' + meeting.id);
                      setSelected(archive);
                      setName(archive.name);
                    })}
                  >
                    <Bookmark size={16} aria-hidden className={selected?.id === meeting.id ? 'shrink-0 text-[var(--signal-violet)]' : 'shrink-0 text-muted-foreground'} />
                    <span className="min-w-0 flex-1 break-words text-sm font-medium">
                      {meeting.name.replace(/^\d{4}-\d{2}-\d{2}(?:\s*·\s*|$)/, '') || 'Meeting'}
                    </span>
                    <time
                      dateTime={meeting.started_at}
                      className="dashboard-saved-date font-mono text-right text-xs text-muted-foreground"
                    >
                      {new Date(meeting.started_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                    <ChevronRight size={15} aria-hidden className="shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
              {!filtered.length && (
                <li className="px-4 py-6 text-center text-sm text-muted-foreground">No meetings match “{query}”.</li>
              )}
            </ul>
          </Surface>
        </div>
        {selected && (
          <Surface className="dashboard-panel space-y-6 p-5 sm:p-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="break-words text-xl font-semibold tracking-[-0.025em]">{selected.name}</h2>
                <span className="font-mono text-xs text-muted-foreground">
                  {selected.context.cards.length} {selected.context.cards.length === 1 ? 'card' : 'cards'}
                </span>
              </div>
              <form
                className="flex flex-wrap items-end gap-2.5"
                onSubmit={event => {
                  event.preventDefault();
                  void act(async () => {
                    const updated = await vaultRequest<{ id: string; name: string }>(getAccessToken, '/archives/' + selected.id,
                      { method: 'PATCH', body: JSON.stringify({ name }) });
                    setMeetings(items => items?.map(item => item.id === updated.id ? { ...item, name: updated.name } : item));
                    setSelected({ ...selected, name: updated.name });
                    setName(updated.name);
                  });
                }}
              >
                <label className="grid min-w-[200px] flex-1 gap-1.5 text-xs font-medium text-muted-foreground">
                  Meeting name
                  <Input
                    required
                    value={name}
                    maxLength={180}
                    onChange={event => setName(event.target.value)}
                  />
                </label>
                <Button type="submit" size="sm" variant="outline" disabled={busy || name.trim() === selected.name}>Rename</Button>
                <Button type="button" size="sm" onClick={() => downloadMeeting(selected)}>
                  <Download size={15} /> Download HTML
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} /> Delete
                </Button>
              </form>
            </div>
            <div className="space-y-5">
              {selected.context.cards.map((entry, index) => (
                <article key={entry.card.id + '/' + index} className="space-y-2.5 border-t border-border pt-5">
                  <p className="font-mono text-xs text-muted-foreground">
                    {meetingTime(entry.at, Date.parse(selected.started_at))} · {entry.byName}
                    {entry.askedAt ? ' · Asked ' + meetingTime(entry.askedAt, Date.parse(selected.started_at)) : ''}
                    {entry.topic && ' · ' + entry.topic}
                  </p>
                  <VaultAnswerView
                    compact
                    showCitations
                    question={entry.topic}
                    answer={{
                      card: entry.card,
                      visualization: entry.visualization,
                      companion: entry.companion,
                      sources: entry.sources ?? [],
                      answerMs: 0,
                      retrievalMs: 0,
                    }}
                  />
                </article>
              ))}
            </div>
          </Surface>
        )}
      </div>
    )}

    <Dialog.Root open={confirmDelete} onOpenChange={open => { if (!open && !busy) setConfirmDelete(false); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="vault-edit-overlay" />
        <Dialog.Content className="vault-edit-dialog">
          <Dialog.Title>Delete saved meeting?</Dialog.Title>
          <Dialog.Description>
            This permanently deletes “{selected?.name}” along with its archived cards and transcript.
          </Dialog.Description>
          <footer>
            <Dialog.Close type="button" disabled={busy}>Cancel</Dialog.Close>
            <button
              type="button"
              className="ink-button"
              data-danger="true"
              disabled={busy || !selected}
              onClick={() => {
                const target = selected;
                if (!target) return;
                setConfirmDelete(false);
                void act(async () => {
                  await vaultRequest(getAccessToken, '/archives/' + target.id, { method: 'DELETE' });
                  setMeetings(items => items?.filter(item => item.id !== target.id));
                  setSelected(undefined);
                });
              }}
            >
              Delete meeting
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
