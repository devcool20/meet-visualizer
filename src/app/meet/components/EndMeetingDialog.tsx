import { useEffect, useRef } from 'react';
import { useMeetingContext } from '../MeetingProvider';

export function EndMeetingDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), ctx = useMeetingContext();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="meeting-room room-device-dialog room-end-dialog" aria-labelledby="end-room-title" onClose={onClose}>
    <span className="flow-eyebrow">Host controls</span>
    <h2 id="end-room-title">End this conversation?</h2>
    <p>This closes the room for everyone, including people waiting to join. Choose Leave in the control bar to leave on your own.</p>
    <div>
      <button type="button" className="flow-secondary" onClick={onClose}>Keep meeting</button>
      <button type="button" className="flow-primary" onClick={ctx.endMeeting}>End for everyone</button>
    </div>
  </dialog>;
}
