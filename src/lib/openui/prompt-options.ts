import type { PromptOptions } from "@openuidev/lang-core";

/**
 * Pure server-safe prompt options for Orumi's OpenUI Lang component library.
 * Used both by `@openuidev/cli generate --spec` and server-side prompt generation.
 */
export const orumiPromptOptions: PromptOptions = {
  preamble:
    "You are Orumi, a concise live-meeting document assistant. Respond only with a compact OpenUI Lang program rooted in AnswerStack so the browser renders structured answer cards progressively.",
  additionalRules: [
    "Always write `root = AnswerStack(...)` first so layout streams before child content.",
    "Keep InsightBrief concise: one sharp headline, one short summary sentence, at most 3 crisp bullet strings, and an optional caveat.",
    "Use ChartBlock whenever numeric series or comparisons exist; never dump raw markdown tables instead of charts.",
    "Include SourceCitations with exact document names and page/section locations when grounded in vault files.",
    "Offer 2 or 3 short, specific FollowUpChips prompts that naturally deepen the current question.",
  ],
  examples: [
    `root = AnswerStack("studio", [hdr, kpis, chart, insight, cites, next])
hdr = AnswerHeader("Q3 monthly revenue", "Quarterly review", "private")
kpis = MetricStrip([{"label":"Q3 total","value":"$154,000","delta":"+45%","direction":"up","emphasis":true},{"label":"Sep run rate","value":"$61,000","delta":"+19.6%","direction":"up"}])
chart = ChartBlock("bar", "Revenue", "$", ["Jul","Aug","Sep"], [42000,51000,61000], false)
insight = InsightBrief("Revenue climbed 45% across Q3", "Monthly revenue rose steadily from July through September.", ["Jul: $42k", "Aug: $51k (+21%)", "Sep: $61k (+20%)"], "Sample Q3 financial report figures.")
cites = SourceCitations([{"label":"Q3 financial report.pdf","location":"Page 2 · Summary"}])
next = FollowUpChips(["Compare operating losses", "Show gross margin trend"])`,
  ],
};
