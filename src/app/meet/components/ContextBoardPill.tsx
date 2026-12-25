import { useState } from 'react';
import { X } from 'lucide-react';
import { useMeetingContext } from '../MeetingProvider';

/**
 * Compact collapsible Context Board pill styled to match the meeting room dock chrome
 * (`var(--card)`, `var(--border)`, `var(--signal-font)`, 17px outer pill / 16px popover).
 * Shows zero-credit live speechBrief signals, prior-call vault memory, and streaming
 * partial answer previews before verification completes.
 */
export function ContextBoardPill() {
  const { sessionContext, vault, stash, contextOn } = useMeetingContext();
  const [open, setOpen] = useState(false);

  const brief = sessionContext.speechBrief;
  const memory = vault.priorMeetings ?? [];
  const partial = vault.partial;

  const signalCount =
    (brief?.topics.length ?? 0) +
    (brief?.metrics.length ?? 0) +
    (brief?.openQuestions.length ?? 0) +
    (brief?.decisions.length ?? 0) +
    (memory.length > 0 ? 1 : 0);

  if (!partial && signalCount === 0 && !contextOn) return null;

  const askQuick = (prompt: string) => {
    const clean = prompt.replace(/^[^:]+:\s*/, '').trim().slice(0, 220);
    if (!clean) return;
    setOpen(false);
    void stash.generateFrom(clean, { topicLabel: clean });
  };

  return (
    <div className="room-context-dock" aria-live="polite">
      {partial && (
        <div className="room-context-partial" data-testid="vault-partial-preview">
          <div className="room-context-partial-status">
            <span className="room-context-pulse" aria-hidden="true" />
            Verifying sources…
          </div>
          <div className="room-context-partial-title">{partial.title}</div>
          {partial.summary && (
            <p className="room-context-partial-summary">{partial.summary}</p>
          )}
        </div>
      )}

      {(signalCount > 0 || contextOn) && (
        <>
          {open && signalCount > 0 && (
            <section className="room-context-board" aria-label="Live context board">
              <header className="room-context-board-header">
                <h3>Live context</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close context board"
                  className="room-context-close"
                >
                  <X className="size-3.5" />
                </button>
              </header>

              <div className="room-context-board-body">
                {brief?.topics.length ? (
                  <div className="room-context-section">
                    <span className="room-context-label">Active topics</span>
                    <div className="room-context-chips">
                      {brief.topics.slice(0, 6).map((topic) => (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => askQuick(`Explain ${topic} from our vault`)}
                          className="room-context-chip"
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {brief?.metrics.length ? (
                  <div className="room-context-section">
                    <span className="room-context-label">Mentioned metrics</span>
                    <div className="room-context-chips">
                      {brief.metrics.slice(0, 6).map((metric) => (
                        <button
                          key={metric}
                          type="button"
                          onClick={() => askQuick(`Explain ${metric} from our vault`)}
                          className="room-context-chip room-context-chip-metric"
                        >
                          {metric}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {brief?.openQuestions.length ? (
                  <div className="room-context-section">
                    <span className="room-context-label">Open questions</span>
                    <div className="room-context-list">
                      {brief.openQuestions.slice(0, 2).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => askQuick(q)}
                          className="room-context-row"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {brief?.decisions.length ? (
                  <div className="room-context-section">
                    <span className="room-context-label">Decisions</span>
                    <ul className="room-context-bullets">
                      {brief.decisions.slice(0, 2).map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {memory.length > 0 && (
                  <div className="room-context-section room-context-memory">
                    <span className="room-context-label">Last call</span>
                    <div className="room-context-memory-title">{memory[0].title}</div>
                    {memory[0].decisions.slice(0, 1).map((d) => (
                      <div key={d} className="room-context-memory-note">
                        {d}
                      </div>
                    ))}
                    {memory[0].openQuestions.slice(0, 1).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => askQuick(q)}
                        className="room-context-row"
                      >
                        Follow up: {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={() => { if (signalCount > 0) setOpen((v) => !v); }}
            className="room-context-pill"
            aria-expanded={signalCount > 0 ? open : undefined}
          >
            <span className="room-context-dot" aria-hidden="true" />
            <span className="room-context-pill-label">Context</span>
            <span className="room-context-pill-count">
              {signalCount > 0 ? `${signalCount} ${signalCount === 1 ? 'signal' : 'signals'}` : 'Listening'}
            </span>
          </button>
        </>
      )}
    </div>
  );
}
