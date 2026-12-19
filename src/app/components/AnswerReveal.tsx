import type { ReactNode } from 'react';
import './answer-reveal.css';

export function AnswerReveal({ pending, label = 'Checking the evidence', children }: {
  pending: boolean;
  label?: string;
  children?: ReactNode;
}) {
  return (
    <div className="answer-reveal" aria-busy={pending} aria-live="polite">
      {pending ? (
        <div className="answer-reveal__skeleton" role="status" aria-label={label}>
          <small aria-hidden="true">{label}</small>
          <span /><span /><span />
        </div>
      ) : (
        <div className="answer-reveal__result"><div>{children}</div></div>
      )}
    </div>
  );
}
