/**
 * Eval harness types (DEV-17).
 *
 * A golden case is pure data: the question, which fixture documents are
 * expected to answer it, and what a correct answer must contain. Keeping the
 * cases as JSON (see `engine/eval/golden/`) rather than inline fixtures is
 * what lets DEV-23 append regression cases from live failure clusters without
 * touching this code.
 */

/** What the case is testing. Drives which scorers apply. */
export type CaseKind = 'numeric' | 'chart' | 'text' | 'unanswerable';

export interface GoldenCase {
  id: string;
  question: string;
  kind: CaseKind;
  /** Fixture file names that genuinely contain the answer. Empty for `unanswerable`. */
  docs: string[];
  /** Numbers that must appear in the answer text or the chart series. */
  expectNumbers?: number[];
  /** Series labels the chart must carry, when `expectChart` is set. */
  expectLabels?: string[];
  /** The answer must carry a `VaultChart`. */
  expectChart?: boolean;
  /** Substrings the answer text must contain, case-insensitive. */
  expectText?: string[];
  /** Optional note for whoever reads a failure. */
  note?: string;
}

export interface GoldenSet {
  name: string;
  /** Fixture file names, relative to `engine/eval/fixtures/`. */
  fixtures: string[];
  cases: GoldenCase[];
}

/** Per-metric outcome for a single case. `null` means the metric does not apply. */
export interface CaseScore {
  recall: number | null;
  numeric: number | null;
  text: number | null;
  citation: number | null;
  chart: number | null;
  refusal: number | null;
}

export interface CaseResult {
  id: string;
  kind: CaseKind;
  question: string;
  latencyMs: number;
  score: CaseScore;
  /** Why each failing metric failed, for the triage summary DEV-23 consumes. */
  failures: string[];
  /** The deterministic path handed off to the planner; unscoreable offline. */
  escalated?: boolean;
  /** Thrown error, if the pipeline blew up rather than answering badly. */
  error?: string;
}

export interface Scoreboard {
  set: string;
  provider: string;
  model: string;
  cases: number;
  /** Mean of each metric over the cases where it applies, 0..1. */
  metrics: Record<keyof CaseScore, number | null>;
  /** Cases where every applicable metric scored 1. */
  passed: number;
  /** Cases the deterministic path could not settle without a model. */
  escalated: number;
  errors: number;
  latency: { p50: number; p95: number; max: number };
  results: CaseResult[];
}
