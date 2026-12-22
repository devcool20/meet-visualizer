import { useState } from 'react';
import { useMeetingContext } from '../MeetingProvider';

/**
 * Compact collapsible Context Board pill showing zero-credit live speechBrief signals,
 * prior-call vault memory, and streaming partial answer previews before verification finishes.
 * Click any detected open question or metric to trigger an instant Ask card.
 */
export function ContextBoardPill() {
  const { sessionContext, vault, stash } = useMeetingContext();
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

  if (!partial && signalCount === 0) return null;

  const askQuick = (prompt: string) => {
    const clean = prompt.replace(/^[^:]+:\s*/, '').trim().slice(0, 220);
    if (!clean) return;
    setOpen(false);
    void stash.generateFrom(clean, { topicLabel: clean });
  };

  return (
    <div
      className="pointer-events-auto fixed bottom-20 left-4 z-40 flex max-w-[320px] flex-col gap-2"
      aria-live="polite"
    >
      {partial && (
        <div
          className="rounded-xl border border-violet-300/35 bg-[#120e1c]/90 px-3.5 py-2.5 text-white shadow-lg backdrop-blur-md"
          data-testid="vault-partial-preview"
        >
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-violet-200/80">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-violet-400" />
            Verifying sources…
          </div>
          <div className="text-sm font-semibold leading-snug">{partial.title}</div>
          {partial.summary && (
            <p className="mt-0.5 line-clamp-2 text-xs text-white/75">{partial.summary}</p>
          )}
        </div>
      )}

      {signalCount > 0 && (
        <div className="flex flex-col items-start gap-1.5">
          {open && (
            <div className="w-[300px] rounded-xl border border-white/15 bg-[#120e1c]/92 p-3 text-xs text-white shadow-xl backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-200">
                  Live Context Board
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-white/60 hover:bg-white/10 hover:text-white"
                >
                  Close
                </button>
              </div>

              {brief?.topics.length ? (
                <div className="mb-2">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-white/50">Active topics</div>
                  <div className="flex flex-wrap gap-1">
                    {brief.topics.slice(0, 6).map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => askQuick(`Explain ${topic} from our vault`)}
                        className="rounded-full border border-sky-300/25 bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-100 hover:bg-sky-500/30"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {brief?.metrics.length ? (
                <div className="mb-2">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-white/50">Mentioned metrics</div>
                  <div className="flex flex-wrap gap-1">
                    {brief.metrics.slice(0, 6).map((metric) => (
                      <button
                        key={metric}
                        type="button"
                        onClick={() => askQuick(`Explain ${metric} from our vault`)}
                        className="rounded-full border border-violet-300/25 bg-violet-500/15 px-2 py-0.5 text-[11px] text-violet-100 hover:bg-violet-500/30"
                      >
                        {metric}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {brief?.openQuestions.length ? (
                <div className="mb-2">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-white/50">Open questions (click to ask)</div>
                  <div className="flex flex-col gap-1">
                    {brief.openQuestions.slice(0, 2).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => askQuick(q)}
                        className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-left text-[11px] text-white/90 hover:border-violet-300/40 hover:bg-violet-500/15"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {brief?.decisions.length ? (
                <div className="mb-2">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-white/50">Decisions</div>
                  <ul className="space-y-0.5 text-[11px] text-white/75">
                    {brief.decisions.slice(0, 2).map((d) => (
                      <li key={d} className="truncate">• {d}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {memory.length > 0 && (
                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1 text-[10px] uppercase tracking-wide text-emerald-200/80">Last call memory</div>
                  <div className="text-[11px] font-medium text-white/90">{memory[0].title}</div>
                  {memory[0].decisions.slice(0, 1).map((d) => (
                    <div key={d} className="mt-0.5 truncate text-[11px] text-white/65">• {d}</div>
                  ))}
                  {memory[0].openQuestions.slice(0, 1).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => askQuick(q)}
                      className="mt-1 block w-full truncate rounded border border-emerald-300/20 bg-emerald-500/10 px-2 py-0.5 text-left text-[11px] text-emerald-100 hover:bg-emerald-500/20"
                    >
                      Follow up: {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#120e1c]/80 px-3 py-1 text-[11px] font-medium text-white/90 shadow-md backdrop-blur-md transition hover:border-violet-300/40 hover:bg-[#1a1329]/90"
            aria-expanded={open}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Context · {signalCount} {signalCount === 1 ? 'signal' : 'signals'}
          </button>
        </div>
      )}
    </div>
  );
}
