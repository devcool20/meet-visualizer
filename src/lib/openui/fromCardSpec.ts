import type { CardSpec, VaultChart } from "@stash/card-spec";

export interface OpenUICitationInput {
  label: string;
  location: string;
  url?: string;
}

export interface BuildAnswerProgramInput {
  mode?: "studio" | "paired" | "compact" | "screen-ask";
  card: CardSpec;
  visualization?: VaultChart;
  companion?: VaultChart;
  sources?: OpenUICitationInput[];
  question?: string;
  followUps?: string[];
  visibility?: "private" | "room" | "screen";
  eyebrow?: string;
  geometryPreset?: "circle-rect";
  insightOnly?: {
    headline: string;
    summary?: string;
    bullets?: string[];
    caveat?: string;
  };
}

function q(value: string): string {
  return JSON.stringify(value);
}

/**
 * Deterministically compiles any Orumi CardSpec + chart + sources into a valid
 * OpenUI Lang 1.0 program so every AI reply, sample meeting card, Screen Ask
 * explanation, and saved meeting replay renders through `<Renderer />`.
 */
export function buildOpenUIAnswerProgram(input: BuildAnswerProgramInput): string {
  const {
    mode = "studio",
    card,
    visualization,
    companion,
    sources = [],
    question,
    followUps = [],
    visibility,
    eyebrow,
    geometryPreset,
    insightOnly,
  } = input;

  const lines: string[] = [];
  const refs: string[] = [];

  const title = visualization?.measure || card.title || question || "Answer";
  refs.push("hdr");
  const hdrArgs = [
    q(title),
    eyebrow ? q(eyebrow) : "null",
    visibility ? q(visibility) : "null",
  ];
  lines.push(`hdr = AnswerHeader(${hdrArgs.join(", ")})`);

  if (insightOnly) {
    refs.push("insight");
    const args = [
      q(insightOnly.headline),
      insightOnly.summary ? q(insightOnly.summary) : "null",
      insightOnly.bullets?.length ? JSON.stringify(insightOnly.bullets.slice(0, 3)) : "null",
      insightOnly.caveat ? q(insightOnly.caveat) : "null",
    ];
    lines.push(`insight = InsightBrief(${args.join(", ")})`);
  } else {
    if (!visualization) {
      card.blocks.forEach((block, index) => {
        if (block.kind === "image") {
          const id = `fig${index}`;
          refs.push(id);
          const sourceLabel = sources[0]?.location?.split(" · ")[0] ?? "source";
          lines.push(
            `${id} = FigureCrop(${q(block.url)}, ${q(block.alt ?? card.title)}, ${q(
              block.pageUrl || block.url,
            )}, ${q(sourceLabel)})`,
          );
        }
      });
    }

    const metrics = card.blocks.flatMap((b) => (b.kind === "metric_row" ? b.items : []));
    if (metrics.length > 0) {
      refs.push("metrics");
      const serialized = metrics.slice(0, 4).map((m) => ({
        label: m.label,
        value: m.value,
        ...(m.delta ? { delta: m.delta.value, direction: m.delta.direction } : {}),
        ...(m.emphasis ? { emphasis: true } : {}),
      }));
      lines.push(`metrics = MetricStrip(${JSON.stringify(serialized)})`);
    }

    if (geometryPreset) {
      refs.push("geo");
      lines.push(`geo = GeometrySketch(${q(geometryPreset)}, ${q(card.title)})`);
    }

    if (visualization) {
      refs.push("chart");
      const labels = visualization.series.map((p) => p.label);
      const values = visualization.series.map((p) => p.value);
      const args = [
        q(visualization.type),
        q(visualization.measure),
        visualization.unit ? q(visualization.unit) : "null",
        JSON.stringify(labels),
        JSON.stringify(values),
        visualization.composition ? "true" : "false",
        visualization.seriesGroups?.length
          ? JSON.stringify(visualization.seriesGroups)
          : "null",
        companion ? q(JSON.stringify(companion)) : "null",
      ];
      lines.push(`chart = ChartBlock(${args.join(", ")})`);

      if (visualization.insight) {
        refs.push("insight");
        const iArgs = [
          q(visualization.insight.headline),
          visualization.insight.summary ? q(visualization.insight.summary) : "null",
          visualization.insight.bullets?.length
            ? JSON.stringify(visualization.insight.bullets.slice(0, 3))
            : "null",
          visualization.insight.caveat ? q(visualization.insight.caveat) : "null",
        ];
        lines.push(`insight = InsightBrief(${iArgs.join(", ")})`);
      }
    } else {
      card.blocks.forEach((block, index) => {
        if (block.kind === "text" && block.paragraphs.length > 0) {
          const id = `txt${index}`;
          refs.push(id);
          lines.push(`${id} = TextBlock(${JSON.stringify(block.paragraphs)})`);
        } else if (block.kind === "bullets" && block.items.length > 0) {
          const id = `bul${index}`;
          refs.push(id);
          lines.push(`${id} = BulletList(${JSON.stringify(block.items)})`);
        } else if (block.kind === "status_list" && block.rows.length > 0) {
          const id = `stp${index}`;
          refs.push(id);
          lines.push(
            `${id} = StepFlow(${JSON.stringify(block.rows.map((r) => r.text))}, ${
              block.ordered !== false ? "true" : "false"
            })`,
          );
        } else if (block.kind === "bar_chart" || block.kind === "line_chart") {
          const id = `raw${index}`;
          refs.push(id);
          const labels = block.series.map((p) => p.label);
          const values = block.series.map((p) => p.value);
          lines.push(
            `${id} = ChartBlock(${q(block.kind === "line_chart" ? "line" : "bar")}, ${q(
              card.title,
            )}, ${block.unit ? q(block.unit) : "null"}, ${JSON.stringify(
              labels,
            )}, ${JSON.stringify(values)}, false, ${
              block.seriesGroups?.length ? JSON.stringify(block.seriesGroups) : "null"
            }, null)`,
          );
        }
      });
    }
  }

  if (sources.length > 0) {
    refs.push("cites");
    const serialized = sources.slice(0, 4).map((s) => ({
      label: s.label,
      location: s.location,
      ...(s.url ? { url: s.url } : {}),
    }));
    lines.push(`cites = SourceCitations(${JSON.stringify(serialized)})`);
  }

  if (followUps.length > 0) {
    refs.push("next");
    lines.push(`next = FollowUpChips(${JSON.stringify(followUps.slice(0, 3))})`);
  }

  return [`root = AnswerStack(${q(mode)}, [${refs.join(", ")}])`, ...lines].join("\n");
}

/** Suggest 2–3 contextual follow-ups from a vault answer without extra LLM cost. */
export function suggestFollowUps(
  card: CardSpec,
  visualization?: VaultChart,
): string[] {
  if (visualization && visualization.series.length >= 2) {
    const top = visualization.series.reduce((a, b) => (b.value > a.value ? b : a));
    const low = visualization.series.reduce((a, b) => (b.value < a.value ? b : a));
    const out = [
      `Why did ${top.label} lead?`,
      `Compare ${top.label} and ${low.label}`,
    ];
    if (visualization.type !== "line" && visualization.type !== "area") {
      out.push(`Show ${visualization.measure.toLowerCase()} as a trend`);
    }
    return out.slice(0, 3);
  }
  const title = (card.title || "").trim();
  if (title) {
    return [`Summarize key risks in ${title}`, "Cite the exact source page"];
  }
  return ["Give me the key numbers", "Which document mentions this?"];
}
