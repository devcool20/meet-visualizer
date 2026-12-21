/** `npm run eval` — see engine/eval/README.md for flags and metrics. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerFromVault } from '../vaults/answer.js';
import { runAgentLoop } from '../vaults/agent/loop.js';
import { LocalCorpusAgentStore } from '../vaults/agent/store.js';
import { EVAL_DIR, loadCorpus, retrieve, type Corpus } from './corpus.js';
import { applyRate, meteredProvider } from './metering.js';
import { EscalationRequired, resolveProvider } from './providers.js';
import { judgeFaithfulness } from './judge.js';
import { isRefusal, scoreCase, scoreRecall } from './scorers.js';
import type { CaseResult, CaseScore, GoldenSet, Scoreboard } from './types.js';

const GOLDEN_DIR = path.join(EVAL_DIR, 'golden');
const BASELINE_DIR = path.join(EVAL_DIR, 'baseline');
const METRICS: Array<keyof CaseScore> = ['recall', 'numeric', 'text', 'citation', 'location', 'card', 'faithfulness', 'chart', 'refusal'];
/** DEV-17's stated p95 budget. Reported, and failed on, only for hosted runs. */
const P95_TARGET_MS = 3_000;

interface Args {
  set: string;
  provider: string;
  filter?: string;
  saveBaseline: boolean;
  json: boolean;
  rpm: number;
  judge: boolean;
  agent: boolean;
  /** Providers to bench side by side, in place of a single --provider run. */
  compare: string[];
}

export function parseArgs(argv: string[]): Args {
  const args: Args = { set: 'single-doc', provider: 'offline', saveBaseline: false, json: false, rpm: 0, judge: false, agent: false, compare: [] };
  let rpmGiven = false;
  const value = (i: number): string => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) throw new Error(`${argv[i]} needs a value`);
    return next;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--save-baseline') args.saveBaseline = true;
    else if (flag === '--judge') args.judge = true;
    else if (flag === '--agent') args.agent = true;
    else if (flag === '--json') args.json = true;
    else if (flag === '--set') args.set = value(i++);
    else if (flag === '--provider') args.provider = value(i++);
    else if (flag === '--filter') args.filter = value(i++);
    else if (flag === '--rpm') { args.rpm = Number(value(i++)); rpmGiven = true; }
    else if (flag === '--compare') args.compare = value(i++).split(',').map((n) => n.trim()).filter(Boolean);
    else throw new Error(`Unknown flag: ${flag}`);
  }
  if (!Number.isFinite(args.rpm) || args.rpm < 0) throw new Error('--rpm must be a non-negative number');
  // Google's free tier allows 5 generate requests per minute. Hammering past
  // it turns a bake-off into a wall of 429s, so pace hosted providers unless
  // the caller says otherwise.
  const running = args.compare.length ? args.compare : [args.provider];
  const anyHosted = running.some((name) => name !== 'offline' && name !== 'mock');
  if (!rpmGiven && anyHosted) args.rpm = 5;
  if (args.compare.length && args.saveBaseline) {
    throw new Error('--compare cannot be combined with --save-baseline: bench one provider at a time to record it.');
  }
  if (args.judge && running.some((name) => name === 'offline' || name === 'mock')) {
    throw new Error('--judge needs real providers: offline and mock cannot judge.');
  }
  if (args.filter && args.saveBaseline) {
    throw new Error('--save-baseline cannot be combined with --filter: it would overwrite the full baseline with a subset.');
  }
  return args;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A paced hosted run takes minutes; silence for that long is unusable. */
function progress(line: string): void {
  process.stderr.write(`${line}\n`);
}

function outcome(result: CaseResult): string {
  if (result.escalated) return 'escalated';
  if (result.error) return 'ERROR';
  return result.failures.length ? `failed (${result.failures.length})` : 'ok';
}

/**
 * Quota and overload answer to waiting; a model that hangs does not, so it
 * gets one short retry rather than four long ones. Without the split, a
 * single unresponsive model turns a 40-case run into hours of backoff.
 */
function retryAfterMs(message: string, attempt: number): number | null {
  if (/429|RESOURCE_EXHAUSTED|50[23]|UNAVAILABLE/i.test(message)) {
    const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
    return Math.min(90_000, Math.max(2_000, delay ? Number(delay[1]) * 1000 + 1_000 : 20_000));
  }
  if (/timed out|timeout|aborted/i.test(message)) return attempt === 0 ? 2_000 : null;
  return null;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 10) / 10;
}

export function mean(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
}

export function pct(value: number | null): string {
  return value === null ? '   n/a' : `${(value * 100).toFixed(1).padStart(5)}%`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const set: GoldenSet = JSON.parse(await readFile(path.join(GOLDEN_DIR, `${args.set}.json`), 'utf8'));
  const corpus = await loadCorpus(set.fixtures);

  if (args.compare.length) {
    const boards: Scoreboard[] = [];
    for (const name of args.compare) {
      progress(`\n=== ${name} ===`);
      boards.push(await runSet(args, set, corpus, name));
    }
    compareReport(boards);
    if (boards.some((b) => b.errors)) process.exitCode = 1;
    return;
  }

  const board = await runSet(args, set, corpus, args.provider);
  if (args.json) console.log(JSON.stringify(board, null, 2));
  else report(board);
  await finish(args, board);
}

async function runSet(args: Args, set: GoldenSet, corpus: Corpus, providerName: string): Promise<Scoreboard> {
  const { provider, usage } = meteredProvider(resolveProvider(providerName));
  const hosted = providerName !== 'offline' && providerName !== 'mock';

  const cases = args.filter
    ? set.cases.filter((c) => {
        const needle = args.filter!.toLowerCase();
        return c.id.toLowerCase().includes(needle) || c.question.toLowerCase().includes(needle);
      })
    : set.cases;
  if (!cases.length) throw new Error(`No cases matched --filter ${args.filter}`);

  const spacingMs = args.rpm ? Math.ceil(60_000 / args.rpm) : 0;
  const results: CaseResult[] = [];
  let nextSlot = 0;
  const agentStore = args.agent ? new LocalCorpusAgentStore(corpus.docs, corpus.rows, corpus.pagesByDoc, corpus.tables) : undefined;
  for (const testCase of cases) {
    const retrieveStart = performance.now();
    const { candidates, evidence } = retrieve(corpus, testCase.question);
    const retrieveMs = performance.now() - retrieveStart;
    let error: unknown;
    let latencyMs = 0;
    let scored: ReturnType<typeof scoreCase> | undefined;
    let answer: Awaited<ReturnType<typeof answerFromVault>> | undefined;
    // Retries do not count towards the case's latency; only the attempt that
    // produced the answer plus retrieval does, or the scoreboard hides ranking regressions.
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = nextSlot - Date.now();
      if (wait > 0) await sleep(wait);
      nextSlot = Date.now() + spacingMs;
      const started = performance.now();
      try {
        const result = args.agent && agentStore
          ? await runAgentLoop({
              question: testCase.question,
              store: agentStore,
              docs: corpus.docs,
              vaultId: 'eval-vault',
              vaultName: set.name,
              budgetMs: 20_000,
              routerProviders: [provider],
              synthProviders: [provider],
            })
          : await answerFromVault({ question: testCase.question, evidence, candidates, provider });
        latencyMs = args.agent ? (performance.now() - started) : retrieveMs + (performance.now() - started);
        scored = scoreCase(testCase, candidates, result);
        answer = result;
        error = undefined;
        break;
      } catch (thrown) {
        error = thrown;
        latencyMs = args.agent ? (performance.now() - started) : retrieveMs + (performance.now() - started);
        if (thrown instanceof EscalationRequired) break;
        const backoff = attempt < 3 ? retryAfterMs(thrown instanceof Error ? thrown.message : String(thrown), attempt) : null;
        if (backoff === null) break;
        // The retry still owes the rate limiter its spacing; a 3s backoff
        // must not jump the queue ahead of a 12s slot.
        const wait = Math.max(backoff, spacingMs);
        progress(`  ${testCase.id}: retrying in ${Math.round(wait / 1000)}s`);
        nextSlot = Date.now() + wait;
      }
    }
    if (scored && answer) {
      // Judged after the answer is scored, outside its retry loop: a judge
      // failure must not re-send the answer request and spend quota twice.
      // Anything that asserted something is judged, including an unanswerable
      // the pipeline answered anyway — the case most worth judging.
      if (args.judge && !isRefusal(answer)) {
        const wait = nextSlot - Date.now();
        if (wait > 0) await sleep(wait);
        nextSlot = Date.now() + spacingMs;
        try {
          const verdict = await judgeFaithfulness(provider, testCase.question, evidence, answer);
          scored.score.faithfulness = verdict.faithful ? 1 : 0;
          if (!verdict.faithful) scored.failures.push(`unfaithful: ${verdict.reason}`);
        } catch (thrown) {
          scored.failures.push(`judge_unavailable: ${thrown instanceof Error ? thrown.message : String(thrown)}`);
        }
      }
      results.push({
        id: testCase.id,
        kind: testCase.kind,
        question: testCase.question,
        latencyMs,
        score: scored.score,
        failures: scored.failures,
      });
    }
    if (error !== undefined) {
      const escalated = error instanceof EscalationRequired;
      results.push({
        id: testCase.id,
        kind: testCase.kind,
        question: testCase.question,
        latencyMs,
        score: { recall: scoreRecall(testCase, candidates), numeric: null, text: null, citation: null, location: null, card: null, faithfulness: null, chart: null, refusal: null },
        failures: escalated ? [] : ['pipeline_error'],
        ...(escalated ? { escalated: true } : {}),
        ...(escalated ? {} : { error: error instanceof Error ? error.message : String(error) }),
      });
    }
    const done = results[results.length - 1];
    progress(
      `[${String(results.length).padStart(2)}/${cases.length}] ${done.id.padEnd(30)} ` +
        `${outcome(done).padEnd(12)} ${Math.round(done.latencyMs)}ms`,
    );
  }

  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const board: Scoreboard = {
    set: set.name,
    provider: providerName,
    model: provider.model,
    cases: results.length,
    metrics: Object.fromEntries(
      METRICS.map((metric) => [metric, mean(results.map((r) => r.score[metric]))]),
    ) as Scoreboard['metrics'],
    counts: Object.fromEntries(
      METRICS.map((metric) => [metric, results.filter((r) => r.score[metric] !== null).length]),
    ) as Scoreboard['counts'],
    passed: results.filter((r) => !r.failures.length && !r.escalated).length,
    escalated: results.filter((r) => r.escalated).length,
    errors: results.filter((r) => r.error).length,
    latency: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), max: percentile(latencies, 100) },
    usage,
    results,
  };
  await applyRate(usage, provider.model);

  return board;
}

/**
 * With --json, stdout carries the scoreboard and nothing else; every advisory
 * line goes to stderr so the output stays pipeable.
 */
async function finish(args: Args, board: Scoreboard): Promise<void> {
  const note = args.json ? console.error : console.log;
  const hosted = board.provider !== 'offline' && board.provider !== 'mock';
  const slug = board.model.replace(/[^a-z0-9.-]+/gi, '-').toLowerCase();
  const baselinePath = path.join(
    BASELINE_DIR,
    hosted ? `${args.set}.${args.provider}-${slug}.json` : `${args.set}.${args.provider}.json`,
  );
  if (args.saveBaseline) {
    if (board.errors) {
      console.error(`\nrefusing to save a baseline: ${board.errors} case(s) errored`);
      process.exitCode = 1;
      return;
    }
    await mkdir(BASELINE_DIR, { recursive: true });
    const { results: _drop, ...summary } = board;
    await writeFile(baselinePath, `${JSON.stringify(summary, null, 2)}\n`);
    note(`\nbaseline saved -> ${path.relative(process.cwd(), baselinePath)}`);
    return;
  }

  if (args.filter) {
    note('\nfiltered run — not compared against the baseline');
    if (board.errors) process.exitCode = 1;
    return;
  }

  if (hosted && board.latency.p95 > P95_TARGET_MS) {
    note(`\np95 ${board.latency.p95}ms exceeds the ${P95_TARGET_MS}ms target`);
  }

  const regressions = await compareBaseline(baselinePath, board, note);
  if (regressions.length) {
    console.error(`\nREGRESSION vs baseline:\n  ${regressions.join('\n  ')}`);
    process.exitCode = 1;
  } else if (board.errors) {
    process.exitCode = 1;
  }
}

/** The bake-off table: one column per candidate, best per row in bold terms. */
function compareReport(boards: Scoreboard[]): void {
  const width = Math.max(...boards.map((b) => `${b.provider}/${b.model}`.length), 12);
  const header = boards.map((b) => `${b.provider}/${b.model}`.padStart(width)).join('  ');
  console.log(`\n${boards[0].set}  ·  ${boards[0].cases} cases\n`);
  console.log(`  ${''.padEnd(12)}  ${header}`);
  for (const metric of METRICS) {
    const row = boards.map((b) => `${pct(b.metrics[metric])} (${b.counts[metric]})`.padStart(width)).join('  ');
    console.log(`  ${metric.padEnd(12)}  ${row}`);
  }
  for (const [label, read] of [
    ['passed', (b: Scoreboard) => `${b.passed}/${b.cases}`],
    ['escalated', (b: Scoreboard) => String(b.escalated)],
    ['errors', (b: Scoreboard) => String(b.errors)],
    ['p50 ms', (b: Scoreboard) => String(b.latency.p50)],
    ['p95 ms', (b: Scoreboard) => String(b.latency.p95)],
    ['tokens', (b: Scoreboard) => String(b.usage.inputTokens + b.usage.outputTokens)],
    ['cost', (b: Scoreboard) => (b.usage.cost === null ? '—' : `${b.usage.currency} ${b.usage.cost.toFixed(4)}`)],
  ] as Array<[string, (b: Scoreboard) => string]>) {
    console.log(`  ${label.padEnd(12)}  ${boards.map((b) => read(b).padStart(width)).join('  ')}`);
  }
}

function report(board: Scoreboard): void {
  console.log(`\n${board.set}  ·  ${board.provider}/${board.model}  ·  ${board.cases} cases\n`);
  // Without the denominator, a mean over one case reads like a mean over forty.
  for (const metric of METRICS) {
    const n = board.counts[metric];
    console.log(`  ${metric.padEnd(12)} ${pct(board.metrics[metric])}  ${n ? `(${n}/${board.cases})` : '(none scored)'}`);
  }
  console.log(
    `\n  passed     ${String(board.passed).padStart(4)}/${board.cases}` +
      (board.escalated ? `   escalated ${board.escalated}` : '') +
      (board.errors ? `   errors ${board.errors}` : ''),
  );
  console.log(`  latency    p50 ${board.latency.p50}ms · p95 ${board.latency.p95}ms · max ${board.latency.max}ms`);
  if (board.usage.calls) {
    const { calls, inputTokens, outputTokens, cost, currency } = board.usage;
    const spend = cost === null ? 'no rate configured' : `${currency} ${cost.toFixed(4)}`;
    console.log(`  spend      ${calls} calls · ${inputTokens} in / ${outputTokens} out tokens · ${spend}`);
  }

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

export async function compareBaseline(
  file: string,
  board: Scoreboard,
  note: (message: string) => void,
): Promise<string[]> {
  const raw = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  const previous = raw === null ? null : (JSON.parse(raw) as Omit<Scoreboard, 'results'>);
  if (!previous) {
    note('\nno baseline yet — run with --save-baseline to record this scoreboard');
    return [];
  }

  const regressions: string[] = [];
  for (const metric of METRICS) {
    const before = previous.metrics[metric];
    const after = board.metrics[metric];
    // A metric added since the baseline was recorded is not a regression.
    if (before === null || before === undefined) continue;
    if (after === null) {
      // Silence here would let a metric vanish when its cases start escalating.
      regressions.push(`${metric}: ${pct(before).trim()} -> no longer scored`);
    } else if (after < before - 1e-9) {
      // Report both denominators: a mean can fall simply because more cases
      // now score the metric, which is better coverage rather than a
      // regression, and the reader needs to be able to tell.
      const was = previous.counts?.[metric] ?? '?';
      regressions.push(`${metric}: ${pct(before).trim()} (${was} cases) -> ${pct(after).trim()} (${board.counts[metric]} cases)`);
    }
  }

  // Metric means say nothing about cases that stopped producing an answer.
  if (board.cases !== previous.cases) {
    regressions.push(`case count: ${previous.cases} -> ${board.cases} (re-save the baseline)`);
  }
  if (board.passed < previous.passed) regressions.push(`passed: ${previous.passed} -> ${board.passed}`);
  if (board.escalated > previous.escalated) regressions.push(`escalated: ${previous.escalated} -> ${board.escalated}`);
  if (board.errors > previous.errors) regressions.push(`errors: ${previous.errors} -> ${board.errors}`);

  // Ratio alone is noise at fixture timescales, where identical code swings
  // tens of percent across a few dozen milliseconds.
  const latencyCeiling = Math.max(previous.latency.p95 * 1.25, previous.latency.p95 + 50);
  if (board.latency.p95 > latencyCeiling) {
    regressions.push(`p95 latency: ${previous.latency.p95}ms -> ${board.latency.p95}ms`);
  }
  return regressions;
}

// Only run when invoked as the CLI; importing for tests must not start an eval.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
