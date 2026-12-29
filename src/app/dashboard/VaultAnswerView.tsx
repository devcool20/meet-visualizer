import { useEffect, useMemo, useRef, useState } from "react";
import type { AccessToken, VaultAnswer } from "@/lib/vaults";
import { buildOpenUIAnswerProgram, suggestFollowUps } from "@/lib/openui/fromCardSpec";
import { OrumiOpenUIRenderer } from "@/lib/openui/OrumiOpenUIRenderer";
import { chartFor, chartInsight } from "./chartSummary";
import { measureName, percent } from "./FigurePlots";
import { VaultAnswerFeedback } from "./VaultAnswerFeedback";
import "./vaults.css";

function buildInsightCopy(
  chart: NonNullable<ReturnType<typeof chartFor>>,
  answer: VaultAnswer,
) {
  const { headline, detail } = chartInsight(chart);
  const notes =
    answer.card.blocks.flatMap((b) =>
      b.kind === "text" ? b.paragraphs : b.kind === "bullets" ? b.items : [],
    ) ?? [];
  if (answer.companion) {
    const first = measureName(chart);
    const second = measureName(answer.companion);
    const relative = (value: number) =>
      !value
        ? "at baseline"
        : percent(Math.abs(value)).replace("+", "") +
          (value < 0 ? " below baseline" : " above baseline");
    const pairs = chart.series.map((p, i) => ({
      ...p,
      other: answer.companion!.series[i].value,
    }));
    const contrast = pairs.reduce((a, b) =>
      Math.abs(a.value - a.other) >= Math.abs(b.value - b.other) ? a : b,
    );
    const peak = answer.companion.series.reduce((a, b) => (a.value >= b.value ? a : b));
    const positive = answer.companion.series.filter((p) => p.value > 0).length;
    return {
      eyebrow: "Largest contrast",
      headline: contrast.label,
      summary: `${first} was ${relative(contrast.value)}, while ${second.toLowerCase()} was ${relative(
        contrast.other,
      )}. ${second} was above baseline in ${
        positive === pairs.length ? "all " + positive : positive + " of " + pairs.length
      } categories. ${peak.label} ranked highest (${percent(peak.value)}).`,
      caveat: notes.join(" ") || undefined,
    };
  }
  if (chart.insight) {
    return {
      eyebrow: chart.measure,
      headline: chart.insight.headline,
      bullets: chart.insight.bullets?.slice(0, 3),
      summary:
        chart.insight.summary?.trim() &&
        chart.insight.summary.trim() !== chart.insight.headline &&
        !chart.insight.bullets?.includes(chart.insight.summary.trim())
          ? chart.insight.summary.trim()
          : undefined,
      caveat: chart.insight.caveat,
    };
  }
  if (notes.length === 2 && /(Figure \d+| · Chart$)/i.test(notes[1])) {
    const lead = chart.series.reduce((a, b) => (a.value >= b.value ? a : b));
    return {
      eyebrow: chart.composition ? "Largest share" : "Highest value",
      headline: chart.composition ? lead.label : `${lead.value}${chart.unit || ""}`,
      summary: notes[0],
      caveat: notes[1],
    };
  }
  const qualification =
    /forecast|budget|target|projected/i.test(answer.card.title) &&
    !notes.some((n) => /forecast|budget|target|projected/i.test(n))
      ? answer.card.title
      : "";
  const caveat = [qualification, ...notes].filter(Boolean).join(" ") || undefined;
  return {
    eyebrow: measureName(chart),
    headline,
    summary: detail,
    caveat,
  };
}

export function VaultAnswerView({
  answer,
  question,
  compact = false,
  collapsed = false,
  feedbackToken,
  streamIn = false,
  showCitations = false,
  onFollowUp,
}: {
  answer: VaultAnswer;
  question?: string;
  compact?: boolean;
  collapsed?: boolean;
  feedbackToken?: AccessToken;
  streamIn?: boolean;
  showCitations?: boolean;
  onFollowUp?: (prompt: string) => void;
}) {
  const visualization = chartFor(answer.card, answer.visualization);
  const viewport = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ overflow: false, end: false });
  const scrollable = compact && !visualization && !collapsed;

  useEffect(() => {
    const node = viewport.current;
    if (!scrollable || !node) return;
    const measure = () => {
      const distance = node.scrollHeight - node.clientHeight;
      setScroll({ overflow: distance > 2, end: distance - node.scrollTop <= 2 });
    };
    node.scrollTop = 0;
    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : undefined;
    observer?.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer?.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, [scrollable, answer.card.id]);

  const citations = useMemo(
    () =>
      showCitations
        ? answer.sources.map((src) => ({
            label: src.name,
            location: src.location,
          }))
        : [],
    [showCitations, answer.sources],
  );

  const followUps = useMemo(
    () => (onFollowUp && !compact ? suggestFollowUps(answer.card, visualization) : []),
    [onFollowUp, compact, answer.card, visualization],
  );

  const mainProgram = useMemo(
    () =>
      buildOpenUIAnswerProgram({
        mode: compact ? "compact" : "studio",
        card: answer.card,
        visualization,
        companion: answer.companion,
        sources: visualization ? [] : citations,
        question,
        followUps: visualization ? [] : followUps,
        visibility: !compact && answer.card.visibility ? answer.card.visibility : undefined,
      }),
    [compact, answer.card, visualization, answer.companion, citations, question, followUps],
  );

  const insightProgram = useMemo(() => {
    if (!visualization || compact || collapsed) return null;
    const copy = buildInsightCopy(visualization, answer);
    return buildOpenUIAnswerProgram({
      mode: "studio",
      card: answer.card,
      eyebrow: copy.eyebrow,
      insightOnly: {
        headline: copy.headline,
        summary: copy.summary,
        bullets: copy.bullets,
        caveat: copy.caveat,
      },
      sources: citations,
      followUps,
    });
  }, [visualization, compact, collapsed, answer, citations, followUps]);

  const feedbackNode = feedbackToken ? (
    <VaultAnswerFeedback
      key={answer.card.id}
      cardId={answer.card.id}
      token={feedbackToken}
      question={question}
      card={answer.card}
    />
  ) : undefined;

  return (
    <section
      className={"vault-answer" + (compact ? " vault-answer-compact" : "")}
      data-engine-ms={answer.answerMs}
      data-narrative={!visualization}
      tabIndex={compact && !visualization && !collapsed ? 0 : undefined}
      data-paired={!!visualization && !compact}
      data-collapsed={collapsed}
      aria-label="Private vault answer"
    >
      <div
        ref={viewport}
        className={scrollable ? "vault-answer-scroll" : "vault-answer-unclipped"}
      >
        <OrumiOpenUIRenderer
          key={answer.card.id + (compact ? ":c" : ":s")}
          program={mainProgram}
          compact={compact}
          collapsed={collapsed}
          streamIn={streamIn && !compact}
          onFollowUp={visualization ? undefined : onFollowUp}
          feedbackNode={feedbackNode}
        />
      </div>
      {scrollable && scroll.overflow && (
        <button
          type="button"
          className="vault-answer-more"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            const node = viewport.current;
            node?.scrollTo({
              top: scroll.end ? 0 : node.scrollTop + node.clientHeight * 0.82,
            });
          }}
        >
          {scroll.end ? "Back to top ↑" : "More below ↓"}
        </button>
      )}
      {insightProgram && (
        <OrumiOpenUIRenderer
          key={answer.card.id + ":insight"}
          program={insightProgram}
          streamIn={streamIn}
          onFollowUp={onFollowUp}
        />
      )}
    </section>
  );
}
