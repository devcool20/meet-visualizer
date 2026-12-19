import { useState } from 'react';
import { vaultRequest, type AccessToken } from '@/lib/vaults';

const reasons = [
  ['wrong_subject', 'Wrong subject'],
  ['wrong_values', 'Wrong values'],
  ['missing_evidence', 'Missed relevant evidence'],
  ['unclear_card', 'Unclear card'],
] as const;

export function VaultAnswerFeedback({ cardId, token }: { cardId: string; token: AccessToken }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  async function report(reason: (typeof reasons)[number][0]) {
    setState('sending');
    try {
      await vaultRequest(token, '/answer-feedback', { method: 'POST', body: JSON.stringify({ cardId, reason }) });
      setState('sent');
    } catch {
      setState('failed');
    }
  }
  if (state === 'sent') return <small role="status">Issue recorded for review.</small>;
  return <details className="vault-answer-feedback" onPointerDown={event => event.stopPropagation()}>
    <summary>Report an issue</summary>
    <div>
      {reasons.map(([reason, label]) => <button key={reason} type="button" disabled={state === 'sending'}
        onClick={() => void report(reason)}>{label}</button>)}
    </div>
    {state === 'failed' && <small role="alert">Could not record the issue. Try again.</small>}
  </details>;
}
