/**
 * `npm run eval` — the vault answer scoreboard (DEV-17).
 *
 * Offline tier: fixtures on disk -> real extraction -> real BM25 retrieval ->
 * real `answerFromVault` -> scored against a golden set. Runs with no
 * credentials and no network on the default `offline` provider, so CI can
 * gate on it.
 *
 *   npm run eval                          # single-doc set, offline provider
 *   npm run eval -- --set multi-doc       # another golden set
 *   npm run eval -- --provider gemini     # model bake-off
 *   npm run eval -- --save-baseline       # record the current scoreboard
 *   npm run eval -- --filter revenue      # one case while debugging
 *
 * With a baseline on disk the run fails on regression, which is the gate
 * DEV-23's fix loop needs before a patch can be proposed for review.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { answerFromVault } from '../vaults/answer.js';
import { EVAL_DIR, loadCorpus, retrieve } from './corpus.js';
import { EscalationRequired, resolveProvider } from './providers.js';
import { scoreCase, scoreRecall } from './scorers.js';
import type { CaseResult, CaseScore, GoldenSet, Scoreboard } from './types.js';

const GOLDEN_DIR = path.join(EVAL_DIR, 'golden');
const BASELINE_DIR = path.join(EVAL_DIR, 'baseline');
const METRICS: Array<keyof CaseScore> = ['recall', 'numeric', 'text', 'citation', 'chart', 'refusal'];

interface Args {
  set: string;
  provider: string;
  filter?: string;
  saveBaseline: boolean;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { set: 'single-doc', provider: 'offline', saveBaseline: false, json: false };
  const value = (i: number): string => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) throw new Error(`${argv[i]} needs a value`);
    return next;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--save-baseline') args.saveBaseline = true;
    else if (flag === '--json') args.json = true;
    else if (flag === '--set') args.set = value(i++);
    else if (flag === '--provider') args.provider = value(i++);
    else if (flag === '--filter') args.filter = value(i++);
    else throw new Error(`Unknown flag: ${flag}`);
  }
  // A filtered run scores a subset, so its scoreboard is not comparable with a
  // full one. Saving it would clobber the real baseline for this set/provider.
  if (args.filter && args.saveBaseline) {
    throw new Error('--save-baseline cannot be combined with --filter: it would overwrite the full baseline with a subset.');
  }
  return args;
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 10) / 10;
}

function mean(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
}

function pct(value: number | null): string {
  return value === null ? '   n/a' : `${(value * 100).toFixed(1).padStart(5)}%`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const set: GoldenSet = JSON.parse(await readFile(path.join(GOLDEN_DIR, `${args.set}.json`), 'utf8'));
  const provider = resolveProvider(args.provider);
  const corpus = await loadCorpus(set.fixtures);

  const cases = args.filter
    ? set.cases.filter((c) => c.id.includes(args.filter!) || c.question.toLowerCase().includes(args.filter!.toLowerCase()))
    : set.cases;
  if (!cases.length) throw new Error(`No cases matched --filter ${args.filter}`);

  const results: CaseResult[] = [];
  for (const testCase of cases) {
    const retrieved = retrieve(corpus, testCase.question);
    const started = performance.now();
    try {
      const result = await answerFromVault({ question: testCase.question, evidence: retrieved, provider });
      const latencyMs = performance.now() - started;
      const { score, failures } = scoreCase(testCase, retrieved, result);
      results.push({ id: testCase.id, kind: testCase.kind, question: testCase.question, latencyMs, score, failures });
    } catch (error) {
      const escalated = error instanceof EscalationRequired;
      results.push({
        id: testCase.id,
        kind: testCase.kind,
        question: testCase.question,
        latencyMs: performance.now() - started,
        score: { recall: scoreRecall(testCase, retrieved), numeric: null, text: null, citation: null, chart: null, refusal: null },
        failures: escalated ? [] : ['pipeline_error'],
        ...(escalated ? { escalated: true } : {}),
        ...(escalated ? {} : { error: error instanceof Error ? error.message : String(error) }),
      });
    }
  }

  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const board: Scoreboard = {
    set: set.name,
    provider: provider.id,
    model: provider.model,
    cases: results.length,
    metrics: Object.fromEntries(
      METRICS.map((metric) => [metric, mean(results.map((r) => r.score[metric]))]),
    ) as Scoreboard['metrics'],
    passed: results.filter((r) => !r.failures.length && !r.escalated).length,
    escalated: results.filter((r) => r.escalated).length,
    errors: results.filter((r) => r.error).length,
    latency: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), max: percentile(latencies, 100) },
    results,
  };

  if (args.json) {
    console.log(JSON.stringify(board, null, 2));
  } else {
    report(board);
  }

  const baselinePath = path.join(BASELINE_DIR, `${args.set}.${args.provider}.json`);
  if (args.saveBaseline) {
    await mkdir(BASELINE_DIR, { recursive: true });
    const { results: _drop, ...summary } = board;
    await writeFile(baselinePath, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`\nbaseline saved -> ${path.relative(process.cwd(), baselinePath)}`);
    return;
  }

  if (args.filter) {
    console.log('\nfiltered run — not compared against the baseline');
    if (board.errors) process.exitCode = 1;
    return;
  }

  const regressions = await compareBaseline(baselinePath, board);
  if (regressions.length) {
    console.error(`\nREGRESSION vs baseline:\n  ${regressions.join('\n  ')}`);
    process.exitCode = 1;
  } else if (board.errors) {
    process.exitCode = 1;
  }
}

function report(board: Scoreboard): void {
  console.log(`\n${board.set}  ·  ${board.provider}/${board.model}  ·  ${board.cases} cases\n`);
  for (const metric of METRICS) console.log(`  ${metric.padEnd(10)} ${pct(board.metrics[metric])}`);
  console.log(
    `\n  passed     ${String(board.passed).padStart(4)}/${board.cases}` +
      (board.escalated ? `   escalated ${board.escalated}` : '') +
      (board.errors ? `   errors ${board.errors}` : ''),
  );
  console.log(`  latency    p50 ${board.latency.p50}ms · p95 ${board.latency.p95}ms · max ${board.latency.max}ms`);

  const escalated = board.results.filter((r) => r.escalated);
  if (escalated.length) {
    console.log('\nescalated (needs a real --provider to score):');
    for (const result of escalated) console.log(`  ${result.id} — ${result.question}`);
  }

  const failed = board.results.filter((r) => r.failures.length);
  if (failed.length) {
    console.log('\nfailures:');
    for (const result of failed) {
      console.log(`  ${result.id} — ${result.question}`);
      for (const failure of result.failures) console.log(`      ${failure}`);
      if (result.error) console.log(`      ${result.error}`);
    }
  }
}

async function compareBaseline(file: string, board: Scoreboard): Promise<string[]> {
  const previous = await readFile(file, 'utf8').then(
    (text) => JSON.parse(text) as Omit<Scoreboard, 'results'>,
    () => null,
  );
  if (!previous) {
    console.log('\nno baseline yet — run with --save-baseline to record this scoreboard');
    return [];
  }

  const regressions: string[] = [];
  for (const metric of METRICS) {
    const before = previous.metrics[metric];
    const after = board.metrics[metric];
    if (before === null) continue;
    if (after === null) {
      // The metric stopped being scoreable at all — usually because the cases
      // that exercised it now escalate or throw. Silence here would let a
      // total regression through the gate.
      regressions.push(`${metric}: ${pct(before).trim()} -> no longer scored`);
    } else if (after < before - 1e-9) {
      regressions.push(`${metric}: ${pct(before).trim()} -> ${pct(after).trim()}`);
    }
  }

  // Metric means say nothing about cases that stopped producing an answer, so
  // compare the counts too.
  if (board.cases !== previous.cases) {
    regressions.push(`case count: ${previous.cases} -> ${board.cases} (re-save the baseline)`);
  }
  if (board.passed < previous.passed) {
    regressions.push(`passed: ${previous.passed} -> ${board.passed}`);
  }
  if (board.escalated > previous.escalated) {
    regressions.push(`escalated: ${previous.escalated} -> ${board.escalated}`);
  }
  if (board.errors > previous.errors) {
    regressions.push(`errors: ${previous.errors} -> ${board.errors}`);
  }

  // Ratio alone is noise at fixture timescales: back-to-back runs of identical
  // code swing tens of percent on a few dozen ms. Require a meaningful absolute
  // jump as well, so the gate only speaks when something real got slower.
  const latencyCeiling = Math.max(previous.latency.p95 * 1.25, previous.latency.p95 + 50);
  if (board.latency.p95 > latencyCeiling) {
    regressions.push(`p95 latency: ${previous.latency.p95}ms -> ${board.latency.p95}ms`);
  }
  return regressions;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
