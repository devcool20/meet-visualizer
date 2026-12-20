import { useRef, type ReactNode } from 'react';
import './answer-reveal.css';

export function AnswerReveal({ pending, label = 'Checking the evidence', children }: {
  pending: boolean;
  label?: string;
  children?: ReactNode;
}) {
  const loadingLabel = useRef<string>();
  if (pending) loadingLabel.current = label;
  return (
    <div className="answer-reveal" data-pending={pending} data-replacing={!pending && !!loadingLabel.current} aria-busy={pending} aria-live="polite">
      {(pending || loadingLabel.current) && (
        <div className="answer-reveal__skeleton" role={pending ? 'status' : undefined} aria-label={pending ? label : undefined} aria-hidden={!pending || undefined}>
          <small aria-hidden="true">{loadingLabel.current}</small>
          <span /><span /><span />
        </div>
      )}
      {!pending && <div className="answer-reveal__result"><div>{children}</div></div>}
    </div>
  );
}
