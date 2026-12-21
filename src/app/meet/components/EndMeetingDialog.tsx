import { useEffect, useRef, useState } from 'react';
import { useMeetingContext } from '../MeetingProvider';

export function EndMeetingDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), ctx = useMeetingContext();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  async function save() {
    setSaving(true);
    setError('');
    try { await ctx.saveMeeting(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save this meeting.'); }
    finally { setSaving(false); }
  }
  return <dialog ref={ref} className="meeting-room room-device-dialog room-end-dialog" aria-labelledby="end-room-title" onClose={onClose}>
    <h2 id="end-room-title">End this meeting?</h2>
    <p>Save the meeting to keep its cards, chat, and available captions in Saved.</p>
    {error && <p role="alert">{error}</p>}
    <div>
      <button type="button" className="flow-secondary" disabled={saving} onClick={onClose}>Keep meeting</button>
      <button type="button" className="flow-secondary" disabled={saving} onClick={ctx.endMeeting}>End without saving</button>
      <button type="button" className="flow-primary" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save and end'}</button>
    </div>
  </dialog>;
}
