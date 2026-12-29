import {
  createLibrary,
  defineAction,
  defineComponent,
  defineFunction,
} from "@openuidev/react-lang";
import { ArrowUpRight, FileText, LockKeyhole, Radio } from "lucide-react";
import { Component, createContext, lazy, Suspense, useContext, type ReactNode } from "react";
import { z } from "zod/v4";
import type { VaultChart } from "@stash/card-spec";
import { FigurePlots } from "@/app/dashboard/FigurePlots";
import { VaultMiniChart } from "@/app/dashboard/VaultMiniChart";
import "./openui.css";

const VaultChartCard = lazy(() =>
  import("@/app/dashboard/VaultChartCard").then((m) => ({ default: m.VaultChartCard })),
);

class OpenUIChartBoundary extends Component<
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

export interface OpenUIHostContextValue {
  compact?: boolean;
  collapsed?: boolean;
  streaming?: boolean;
  onFollowUp?: (prompt: string) => void;
  feedbackNode?: ReactNode;
}

export const OpenUIHostContext = createContext<OpenUIHostContextValue>({});

const MetricItemSchema = z.object({
  label: z.string(),
  value: z.string(),
  delta: z.string().optional(),
  direction: z.enum(["up", "down", "flat"]).optional(),
  emphasis: z.boolean().optional(),
});

const CitationSchema = z.object({
  label: z.string(),
  location: z.string(),
  url: z.string().optional(),
});

const ChartGroupSchema = z.object({
  name: z.string(),
  unit: z.string().optional(),
  points: z.array(z.object({ label: z.string(), value: z.number() })),
});

const chartTypes = [
  "bar",
  "horizontal",
  "line",
  "area",
  "donut",
  "pie",
  "table",
] as const;

export const AnswerHeader = defineComponent({
  name: "AnswerHeader",
  description:
    "Card header showing title, optional mono eyebrow label, and optional visibility badge (private, room, or screen).",
  props: z.object({
    title: z.string(),
    eyebrow: z.string().optional(),
    visibility: z.enum(["private", "room", "screen"]).optional(),
  }),
  component: ({ props }) => {
    const host = useContext(OpenUIHostContext);
    return (
      <header className="ou-header ou-node">
        {(props.eyebrow || props.visibility) && (
          <div className="ou-header-top">
            {props.eyebrow ? (
              <span className="ou-eyebrow">{props.eyebrow}</span>
            ) : (
              <span className="ou-stream-rule" aria-hidden="true" />
            )}
            {props.visibility && (
              <span className="ou-badge" data-visibility={props.visibility}>
                {props.visibility === "room" ? (
                  <>
                    <Radio size={11} aria-hidden="true" />
                    Shared stage
                  </>
                ) : props.visibility === "screen" ? (
                  "Screen Ask"
                ) : (
                  <>
                    <LockKeyhole size={11} aria-hidden="true" />
                    Private vault
                  </>
                )}
              </span>
            )}
          </div>
        )}
        <h3 className="ou-title">{props.title}</h3>
        {!host.compact && !props.eyebrow && !props.visibility && (
          <span className="ou-stream-rule" aria-hidden="true" />
        )}
      </header>
    );
  },
});

export const MetricStrip = defineComponent({
  name: "MetricStrip",
  description:
    "Horizontal strip of 1 to 4 concise KPI callouts with preformatted values and optional deltas.",
  props: z.object({
    items: z.array(MetricItemSchema),
  }),
  component: ({ props }) => (
    <dl className="ou-metrics ou-node">
      {props.items.map((item, idx) => (
        <div
          key={`${item.label}-${idx}`}
          className="ou-metric"
          data-emphasis={item.emphasis ? "true" : undefined}
        >
          <dt>{item.label}</dt>
          <dd>
            <span>{item.value}</span>
            {item.delta && (
              <span className="ou-delta" data-dir={item.direction ?? "flat"}>
                {item.delta}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  ),
});

export const ChartBlock = defineComponent({
  name: "ChartBlock",
  description:
    "Interactive data chart. Supply chartType, measure title, optional unit, parallel labels and numeric values arrays, optional composition flag, optional serialized seriesGroups JSON, and optional companion chart JSON.",
  props: z.object({
    chartType: z.enum(chartTypes),
    measure: z.string(),
    unit: z.string().optional(),
    labels: z.array(z.string()),
    values: z.array(z.number()),
    composition: z.boolean().optional(),
    seriesGroups: z.array(ChartGroupSchema).optional(),
    companionJson: z.string().optional(),
  }),
  component: ({ props }) => {
    const host = useContext(OpenUIHostContext);
    const series = props.labels.map((label, i) => ({
      label,
      value: Number.isFinite(props.values[i]) ? props.values[i] : 0,
    }));
    const chart: VaultChart = {
      type: props.chartType,
      measure: props.measure,
      unit: props.unit,
      series,
      composition: Boolean(props.composition),
      chronological: props.chartType === "line" || props.chartType === "area",
      ...(props.seriesGroups?.length ? { seriesGroups: props.seriesGroups } : {}),
    };
    let companion: VaultChart | undefined;
    if (props.companionJson) {
      try {
        companion = JSON.parse(props.companionJson) as VaultChart;
      } catch {
        companion = undefined;
      }
    }
    if (companion) {
      return (
        <div className="ou-node">
          <FigurePlots first={chart} second={companion} />
        </div>
      );
    }
    if (host.compact) {
      return (
        <div className="ou-node">
          <VaultMiniChart chart={chart} />
        </div>
      );
    }
    return (
      <div className="ou-node">
        <div className="vault-chart-narrow">
          <VaultMiniChart showValues={false} chart={chart} />
        </div>
        <div className="vault-chart-wide">
          <OpenUIChartBoundary
            key={props.measure + series.length}
            fallback={
              <dl className="ou-metrics">
                {series.map((point) => (
                  <div key={point.label} className="ou-metric">
                    <dt>{point.label}</dt>
                    <dd>
                      {point.value.toLocaleString()}
                      {props.unit ? ` ${props.unit}` : ""}
                    </dd>
                  </div>
                ))}
              </dl>
            }
          >
            <Suspense
              fallback={
                <p className="vault-chart-loading" role="status">
                  Loading chart…
                </p>
              }
            >
              <VaultChartCard chart={chart} compact={false} />
            </Suspense>
          </OpenUIChartBoundary>
        </div>
      </div>
    );
  },
});

export const InsightBrief = defineComponent({
  name: "InsightBrief",
  description:
    "Concise editorial takeaway with a sharp headline, short summary sentence, up to 3 crisp bullets, and an optional caveat.",
  props: z.object({
    headline: z.string(),
    summary: z.string().optional(),
    bullets: z.array(z.string()).optional(),
    caveat: z.string().optional(),
  }),
  component: ({ props }) => (
    <section className="ou-insight ou-node" aria-label="Chart insight">
      <strong className="ou-insight-headline">{props.headline}</strong>
      {props.bullets && props.bullets.length > 0 && (
        <ul className="ou-bullets">
          {props.bullets.slice(0, 3).map((item, idx) => {
            const match = /^([^:\n]{1,64}):\s+(.+)$/s.exec(item);
            return (
              <li key={idx}>
                {match ? (
                  <>
                    <strong>{match[1]}</strong>
                    {match[2]}
                  </>
                ) : (
                  item
                )}
              </li>
            );
          })}
        </ul>
      )}
      {props.summary && props.summary !== props.headline && (
        <p className="ou-insight-summary">{props.summary}</p>
      )}
      {props.caveat && <p className="ou-caveat">{props.caveat}</p>}
    </section>
  ),
});

export const TextBlock = defineComponent({
  name: "TextBlock",
  description: "One or more upright body paragraphs for concise answers.",
  props: z.object({
    paragraphs: z.array(z.string()),
  }),
  component: ({ props }) => (
    <div className="ou-node" style={{ display: "grid", gap: "8px" }}>
      {props.paragraphs.map((text, idx) => (
        <p key={idx} className="ou-text">
          {text}
        </p>
      ))}
    </div>
  ),
});

export const BulletList = defineComponent({
  name: "BulletList",
  description: "Concise list of factual bullet points; supports 'Label: detail' bold lead-ins.",
  props: z.object({
    items: z.array(z.string()),
  }),
  component: ({ props }) => (
    <ul className="ou-bullets ou-node">
      {props.items.map((item, idx) => {
        const match = /^([^:\n]{1,64}):\s+(.+)$/s.exec(item);
        return (
          <li key={idx}>
            {match ? (
              <>
                <strong>{match[1]}</strong>
                {match[2]}
              </>
            ) : (
              item
            )}
          </li>
        );
      })}
    </ul>
  ),
});

export const StepFlow = defineComponent({
  name: "StepFlow",
  description: "Ordered or unordered sequence of concise process steps.",
  props: z.object({
    rows: z.array(z.string()),
    ordered: z.boolean().optional(),
  }),
  component: ({ props }) => (
    <ol className="ou-steps ou-node">
      {props.rows.map((text, idx) => (
        <li key={idx}>
          {props.ordered !== false && (
            <span className="ou-step-num">{String(idx + 1).padStart(2, "0")}</span>
          )}
          <span>{text}</span>
        </li>
      ))}
    </ol>
  ),
});

export const FigureCrop = defineComponent({
  name: "FigureCrop",
  description: "Displays a cropped PDF figure or diagram with a link to open the original page.",
  props: z.object({
    url: z.string(),
    alt: z.string().optional(),
    pageUrl: z.string().optional(),
    sourceLabel: z.string().optional(),
  }),
  component: ({ props }) => (
    <a
      className="vault-original ou-node"
      href={props.pageUrl || props.url}
      target="_blank"
      rel="noopener noreferrer"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <img
        className="vault-answer-image"
        src={props.url}
        alt={props.alt ?? "Document figure"}
        draggable={false}
      />
      <span>Open original {props.sourceLabel || "source"} ↗</span>
    </a>
  ),
});

export const GeometrySketch = defineComponent({
  name: "GeometrySketch",
  description: "Renders a clean geometric diagram preset (circle-rect).",
  props: z.object({
    preset: z.enum(["circle-rect"]),
    caption: z.string().optional(),
  }),
  component: ({ props }) => (
    <svg
      className="ou-geometry ou-node"
      viewBox="0 0 200 100"
      fill="color-mix(in srgb, var(--accent-brand) 16%, var(--card))"
      stroke="var(--signal-violet)"
      strokeWidth="2.5"
      aria-label={props.caption ?? "Circle and rectangle"}
    >
      <circle cx="46" cy="50" r="34" />
      <rect x="102" y="20" width="86" height="60" rx="6" />
    </svg>
  ),
});

export const SourceCitations = defineComponent({
  name: "SourceCitations",
  description: "Inline citation pills listing exact source document names and page locations.",
  props: z.object({
    sources: z.array(CitationSchema),
  }),
  component: ({ props }) => (
    <footer className="ou-citations ou-node" aria-label="Sources">
      {props.sources.map((src, idx) => {
        const inner = (
          <>
            <FileText size={12} aria-hidden="true" />
            <span>{src.label}</span>
            {src.location && <small>{src.location}</small>}
          </>
        );
        return src.url ? (
          <a
            key={`${src.label}-${idx}`}
            className="ou-citation"
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {inner}
          </a>
        ) : (
          <span key={`${src.label}-${idx}`} className="ou-citation">
            {inner}
          </span>
        );
      })}
    </footer>
  ),
});

export const FollowUpChips = defineComponent({
  name: "FollowUpChips",
  description: "2 or 3 clickable follow-up question chips to continue exploring the vault.",
  props: z.object({
    prompts: z.array(z.string()),
  }),
  component: ({ props }) => {
    const host = useContext(OpenUIHostContext);
    if (!host.onFollowUp || !props.prompts.length) return null;
    return (
      <div className="ou-followups ou-node" role="group" aria-label="Follow-up questions">
        {props.prompts.slice(0, 3).map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="ou-followup-chip"
            onClick={() => host.onFollowUp?.(prompt)}
          >
            <span>{prompt}</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        ))}
      </div>
    );
  },
});

const AnswerBlockUnion = z.union([
  AnswerHeader.ref,
  MetricStrip.ref,
  ChartBlock.ref,
  InsightBrief.ref,
  TextBlock.ref,
  BulletList.ref,
  StepFlow.ref,
  FigureCrop.ref,
  GeometrySketch.ref,
  SourceCitations.ref,
  FollowUpChips.ref,
]);

export const AnswerStack = defineComponent({
  name: "AnswerStack",
  description:
    "Root container for an Orumi answer card. mode selects studio (dashboard wide), paired (chart + insight side by side), compact (in-call card), or screen-ask (floating lasso explanation).",
  props: z.object({
    mode: z.enum(["studio", "paired", "compact", "screen-ask"]),
    children: z.array(AnswerBlockUnion),
  }),
  component: ({ props, renderNode }) => {
    const host = useContext(OpenUIHostContext);
    const mode = host.compact ? "compact" : props.mode;
    return (
      <article
        className="ou-stack"
        data-mode={mode}
        data-stream={host.streaming ? "true" : undefined}
        data-collapsed={host.collapsed ? "true" : undefined}
      >
        <div className="ou-card">
          {renderNode(props.children)}
          {host.feedbackNode}
        </div>
      </article>
    );
  },
});

export const formatPercentFn = defineFunction({
  name: "FormatPercent",
  description: "Format part / total as a whole percentage string, e.g. '45%'.",
  params: z.object({ part: z.number(), total: z.number() }),
  returns: z.string(),
  fn: ({ part, total }) => (total === 0 ? "0%" : `${Math.round((part / total) * 100)}%`),
});

export const askFollowUpAction = defineAction({
  name: "AskFollowUp",
  description: "Submit a follow-up question to the active Orumi vault or demo.",
  params: z.object({ prompt: z.string() }),
});

export const orumiLibrary = createLibrary({
  root: "AnswerStack",
  components: [
    AnswerStack,
    AnswerHeader,
    MetricStrip,
    ChartBlock,
    InsightBrief,
    TextBlock,
    BulletList,
    StepFlow,
    FigureCrop,
    GeometrySketch,
    SourceCitations,
    FollowUpChips,
  ],
  functions: [formatPercentFn],
  actions: [askFollowUpAction],
});

export const library = orumiLibrary;
export { orumiPromptOptions } from "./prompt-options";
