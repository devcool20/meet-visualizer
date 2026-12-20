export type CaseKind = 'numeric' | 'chart' | 'text' | 'unanswerable';

export interface GoldenCase {
  id: string;
  question: string;
  kind: CaseKind;
  docs: string[];
  expectNumbers?: number[];
  expectLabels?: string[];
  expectChart?: boolean;
  /** The chart must be this exact type, not merely carry the right labels. */
  expectChartType?: string;
  expectText?: string[];
  /** Substrings the cited locations must contain, e.g. "Row 3" or "Page 2". */
  expectLocations?: string[];
  note?: string;
}

/** A bare name, or one carrying the document metadata conflict rules use. */
export type FixtureSpec = string | { name: string; effective_date?: string; source_priority?: number };

export interface GoldenSet {
  name: string;
  fixtures: FixtureSpec[];
  cases: GoldenCase[];
}

/** `null` means the metric does not apply to the case. */
export interface CaseScore {
  recall: number | null;
  numeric: number | null;
  text: number | null;
  citation: number | null;
  /** Cited location accuracy — the page or row, not just the document. */
  location: number | null;
  card: number | null;
  /** LLM-as-judge: is every claim supported by the evidence? Needs --judge. */
  faithfulness: number | null;
  chart: number | null;
  refusal: number | null;
}

export interface CaseResult {
  id: string;
  kind: CaseKind;
  question: string;
  latencyMs: number;
  score: CaseScore;
  failures: string[];
  /** Deterministic path handed off to the planner; unscoreable offline. */
  escalated?: boolean;
  error?: string;
}

export interface Scoreboard {
  set: string;
  provider: string;
  model: string;
  cases: number;
  metrics: Record<keyof CaseScore, number | null>;
  /** How many cases each mean is computed from. A mean over one case is noise. */
  counts: Record<keyof CaseScore, number>;
  passed: number;
  escalated: number;
  errors: number;
  latency: { p50: number; p95: number; max: number };
  /** What the run spent. Cost is null unless eval/rates.json has the model. */
  usage: { calls: number; inputTokens: number; outputTokens: number; cost: number | null; currency: string | null };
  results: CaseResult[];
}
