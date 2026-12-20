import { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import type { CardSpec } from '@stash/card-spec';
import './vault-answer-feedback.css';
import { vaultRequest, type AccessToken } from '@/lib/vaults';

const reasons = [
  ['wrong_subject', 'Wrong subject'],
  ['wrong_values', 'Wrong values'],
  ['missing_evidence', 'Missed relevant evidence'],
  ['unclear_card', 'Unclear card'],
] as const;

export function VaultAnswerFeedback({ cardId, token, question, card }: { cardId: string; token: AccessToken; question?: string; card?: CardSpec }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'done' | 'failed'>('idle');
  useEffect(() => {
    if (state !== 'sent') return;
    const timeout = setTimeout(() => setState('done'), 1700);
    return () => clearTimeout(timeout);
  }, [state]);
  async function report(reason: (typeof reasons)[number][0]) {
    setState('sending');
    try {
      await vaultRequest(token, '/answer-feedback', { method: 'POST', body: JSON.stringify({ cardId, reason, question: question?.slice(0, 2000), card }) });
      setState('sent');
    } catch {
      setState('failed');
    }
  }
  if (state === 'done') return null;
  if (state === 'sent') return <small role="status">Issue recorded for review.</small>;
  return <details className="vault-answer-feedback" onPointerDown={event => event.stopPropagation()}>
    <summary><Flag size={12} /> Report an issue</summary>
    <div>
      {reasons.map(([reason, label]) => <button key={reason} type="button" disabled={state === 'sending'}
        onClick={() => void report(reason)}>{label}</button>)}
    </div>
    {state === 'failed' && <small role="alert">Could not record the issue. Try again.</small>}
  </details>;
}
