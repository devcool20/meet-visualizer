import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bookmark, ChevronRight, Download } from 'lucide-react';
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

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update this meeting.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-8">
    <PageHeader title="Saved meetings" description="Open a saved meeting to revisit or download its cards, chat, and captions." />
    {(error || identityError) && <StatusMessage tone="danger">{error || identityError}</StatusMessage>}
    {!meetings && !error && !identityError && <div role="status" aria-label="Loading meetings"><SkeletonRows count={3} /></div>}
    {meetings?.length === 0 && <Surface className="dashboard-panel flex items-center gap-4 p-5"><Bookmark size={20} aria-hidden /><div><h2 className="font-medium">No saved meetings yet</h2><p className="text-sm text-muted-foreground">Choose Save and end when closing a meeting.</p></div></Surface>}
    {!!meetings?.length && <Surface className="dashboard-panel overflow-hidden"><ul className="divide-y divide-border">
      {meetings.map(meeting => <li key={meeting.id}>
        <button className="dashboard-saved-row flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-accent/50 aria-pressed:bg-accent/60 focus-visible:outline focus-visible:outline-inset"
          type="button" disabled={busy} aria-pressed={selected?.id === meeting.id}
          onClick={() => void act(async () => {
            const archive = await vaultRequest<MeetingArchive>(getAccessToken, '/archives/' + meeting.id);
            setSelected(archive);
            setName(archive.name);
          })}>
          <Bookmark size={17} aria-hidden className="shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 break-words font-medium">{meeting.name.replace(/^\d{4}-\d{2}-\d{2}(?:\s*·\s*|$)/, '') || 'Meeting'}</span>
          <time dateTime={meeting.started_at} className="dashboard-saved-date text-right text-sm text-muted-foreground">{new Date(meeting.started_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
          <ChevronRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
        </button>
      </li>)}
    </ul></Surface>}
    {selected && <Surface className="dashboard-panel space-y-5 p-5 sm:p-6">
      <h2 className="break-words text-lg font-semibold">{selected.name}</h2>
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        void act(async () => {
          const updated = await vaultRequest<{ id: string; name: string }>(getAccessToken, '/archives/' + selected.id,
            { method: 'PATCH', body: JSON.stringify({ name }) });
          setMeetings(items => items?.map(item => item.id === updated.id ? { ...item, name: updated.name } : item));
          setSelected({ ...selected, name: updated.name });
          setName(updated.name);
        });
      }}>
        <label className="grid gap-1">Meeting name<Input
          required value={name} maxLength={180} onChange={event => setName(event.target.value)} /></label>
        <Button type="submit" size="sm" variant="outline" disabled={busy || name.trim() === selected.name}>Rename</Button>
        <Button type="button" size="sm" onClick={() => downloadMeeting(selected)}>
          <Download size={16} /> Download HTML
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => {
          if (window.confirm('Delete this saved meeting?')) void act(async () => {
            await vaultRequest(getAccessToken, '/archives/' + selected.id, { method: 'DELETE' });
            setMeetings(items => items?.filter(item => item.id !== selected.id));
            setSelected(undefined);
          });
        }}>Delete</Button>
      </form>
      {selected.context.cards.map((entry, index) => <article key={entry.card.id + '/' + index} className="space-y-2 border-t pt-4">
        <p className="text-sm">{meetingTime(entry.at, Date.parse(selected.started_at))} · {entry.byName}{entry.askedAt ? ' · Asked ' + meetingTime(entry.askedAt, Date.parse(selected.started_at)) : ''}{entry.topic && ' · ' + entry.topic}</p>
        <VaultAnswerView compact question={entry.topic} answer={{ card: entry.card, visualization: entry.visualization,
          companion: entry.companion, sources: entry.sources ?? [], answerMs: 0, retrievalMs: 0 }} />
      </article>)}
    </Surface>}
  </div>;
}
