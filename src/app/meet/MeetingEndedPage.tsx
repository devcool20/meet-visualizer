import { useState } from 'react';
import { useVaultIdentity } from '@/app/auth/useVaultIdentity';
import { vaultRequest } from '@/lib/vaults';
import { ArrowLeft as BackArrow } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Elephant } from "../components/Elephant";
import { ThemeToggle } from "../components/Appearance";
import { ArrowRight } from "lucide-react";
import { MeetFrame } from "./components/MeetFrame";
import { RoomBrand } from "./components/RoomBrand";
import { formatElapsed } from "./hooks/useMeetingClock";
import { normalizeCode } from "@stash/meeting-spec";

export default function MeetingEndedPage() {
  const { state } = useLocation();
  const draft = typeof state?.draft === 'string' ? state.draft : null;
  const { token, owner } = useVaultIdentity(!!draft);
  const [saved, setSaved] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await vaultRequest<{ id: string }>(token, '/archives/' + encodeURIComponent(draft) + '/save', { method: 'POST' });
      setSaved(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this meeting.');
    } finally {
      setSaving(false);
    }
  }
  const code = normalizeCode(state?.code);
  const elapsed = typeof state?.elapsed === "number" ? state.elapsed : 0;
  return (
    <MeetFrame className="meeting-ended">
      <header className="flow-header">
        <RoomBrand /><ThemeToggle/>
        <Link to="/"><BackArrow /> Back to the site</Link>
      </header>
      <main className="after-meeting">
        <Elephant interactive mood="bye"/>
        <h1>{state?.ended ? 'The meeting has ended.' : 'You’ve left the meeting.'}</h1>
        <p>Your camera and microphone are off.</p>
        {elapsed > 0 && <span className="after-duration">Time together · {formatElapsed(elapsed)}</span>}
        {error && <p role="alert">{error}</p>}
        <div>
          {saved ? <Link className="flow-primary" to={'/dashboard/saved?meeting=' + encodeURIComponent(saved)}>Open saved meeting</Link>
            : draft && <button className="flow-primary" disabled={saving || !owner} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save meeting'}
            </button>}
          <Link className={draft ? "flow-secondary" : "flow-primary"} to="/meet">
            Back to meetings
            <ArrowRight />
          </Link>
          {code && (
            <Link className="flow-secondary" to={"/meet/" + code}>
              Rejoin this room
            </Link>
          )}
        </div>
      </main>
    </MeetFrame>
  );
}
