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
    try { await ctx.prepareAndEndMeeting(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save this meeting.'); }
    finally { setSaving(false); }
  }
  return <dialog ref={ref} className="meeting-room room-device-dialog room-end-dialog" aria-labelledby="end-room-title" onClose={onClose}>
    <h2 id="end-room-title">End this meeting?</h2>
    <p>This closes the room for everyone. You can save the meeting on the next screen.</p>
    {error && <p role="alert">{error}</p>}
    <div>
      <button type="button" className="flow-secondary" disabled={saving} onClick={onClose}>Keep meeting</button>
      {error && <button type="button" className="flow-secondary" disabled={saving} onClick={ctx.endMeeting}>End without saving</button>}
      <button type="button" className="flow-primary" disabled={saving} onClick={() => void save()}>{saving ? 'Ending…' : 'End meeting'}</button>
    </div>
  </dialog>;
}
