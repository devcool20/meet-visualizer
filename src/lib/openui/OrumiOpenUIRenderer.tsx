import { Renderer } from "@openuidev/react-lang";
import { Component, useEffect, useMemo, useState, type ReactNode } from "react";
import { orumiLibrary, OpenUIHostContext } from "./library";

class OpenUIBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export interface OrumiOpenUIRendererProps {
  /** OpenUI Lang 1.0 program text (rooted in AnswerStack). */
  program: string;
  compact?: boolean;
  collapsed?: boolean;
  /** Incrementally reveal OpenUI statements so replies assemble progressively. */
  streamIn?: boolean;
  /** Optional external streaming state (for live SSE OpenUI streams). */
  isStreaming?: boolean;
  onFollowUp?: (prompt: string) => void;
  feedbackNode?: ReactNode;
  fallback?: ReactNode;
}

function prefersReducedMotion(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement.dataset.motion === "reduced") return true;
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Renders any Orumi OpenUI Lang program through `@openuidev/react-lang`'s
 * `<Renderer />`, with progressive line-by-line streaming assembly, error
 * containment, and full reduced-motion support.
 */
export function OrumiOpenUIRenderer({
  program,
  compact = false,
  collapsed = false,
  streamIn = false,
  isStreaming = false,
  onFollowUp,
  feedbackNode,
  fallback = null,
}: OrumiOpenUIRendererProps) {
  const lines = useMemo(() => program.split("\n").filter((l) => l.trim().length > 0), [program]);
  const [visibleLines, setVisibleLines] = useState<number>(() =>
    streamIn && !prefersReducedMotion() && lines.length > 1 ? 2 : lines.length,
  );

  useEffect(() => {
    if (!streamIn || prefersReducedMotion() || lines.length <= 2) {
      setVisibleLines(lines.length);
      return;
    }
    setVisibleLines(2);
    let current = 2;
    const step = () => {
      current += 1;
      setVisibleLines(Math.min(current, lines.length));
      if (current < lines.length) {
        timer = window.setTimeout(step, 70);
      }
    };
    let timer = window.setTimeout(step, 65);
    return () => window.clearTimeout(timer);
  }, [program, streamIn, lines.length]);

  const streamingNow = isStreaming || (streamIn && visibleLines < lines.length);
  const activeProgram =
    visibleLines < lines.length ? lines.slice(0, visibleLines).join("\n") : program;

  const hostValue = useMemo(
    () => ({
      compact,
      collapsed,
      streaming: streamingNow,
      onFollowUp,
      feedbackNode: streamingNow ? undefined : feedbackNode,
    }),
    [compact, collapsed, streamingNow, onFollowUp, feedbackNode],
  );

  return (
    <OpenUIBoundary fallback={fallback}>
      <OpenUIHostContext.Provider value={hostValue}>
        <Renderer
          library={orumiLibrary}
          response={activeProgram}
          isStreaming={streamingNow}
          onAction={(event) => {
            if (event.type === "AskFollowUp" && event.params?.prompt && onFollowUp) {
              onFollowUp(String(event.params.prompt));
            }
          }}
        />
      </OpenUIHostContext.Provider>
    </OpenUIBoundary>
  );
}
