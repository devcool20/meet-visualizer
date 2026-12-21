import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { compareBaseline, mean, parseArgs, percentile } from './run.js';
import type { Scoreboard } from './types.js';

const board = (over: Partial<Scoreboard> = {}): Scoreboard => ({
  set: 's', provider: 'offline', model: 'offline', cases: 10,
  metrics: { recall: 1, numeric: 1, text: null, citation: 1, location: null, card: 1, faithfulness: null, chart: 1, refusal: 1 },
  counts: { recall: 10, numeric: 10, text: 0, citation: 10, location: 0, card: 10, faithfulness: 0, chart: 10, refusal: 5 },
  passed: 10, escalated: 0, errors: 0,
  latency: { p50: 10, p95: 20, max: 30 },
  usage: { calls: 0, inputTokens: 0, outputTokens: 0, cost: null, currency: null },
  results: [], ...over,
});

async function baselineFile(content: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'eval-'));
  const file = path.join(dir, 'b.json');
  await writeFile(file, content);
  return file;
}

describe('parseArgs', () => {
  it('defaults to the single-doc set on the offline provider, unpaced', () => {
    expect(parseArgs([])).toMatchObject({ set: 'single-doc', provider: 'offline', rpm: 0, judge: false });
  });

  it('paces hosted providers at the free-tier limit unless told otherwise', () => {
    expect(parseArgs(['--provider', 'gemini']).rpm).toBe(5);
    expect(parseArgs(['--provider', 'gemini', '--rpm', '0']).rpm).toBe(0);
    expect(parseArgs(['--provider', 'gemini', '--rpm', '30']).rpm).toBe(30);
    expect(parseArgs(['--compare', 'gemini,anthropic']).rpm).toBe(5);
  });

  it('rejects a flag whose value is missing or is another flag', () => {
    expect(() => parseArgs(['--set'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--set', '--json'])).toThrow(/needs a value/);
    expect(() => parseArgs(['--nope'])).toThrow(/Unknown flag/);
    expect(() => parseArgs(['--rpm', '-1'])).toThrow(/non-negative/);
  });

  it('refuses combinations that would corrupt or skip a baseline', () => {
    expect(() => parseArgs(['--filter', 'x', '--save-baseline'])).toThrow(/overwrite the full baseline/);
    expect(() => parseArgs(['--compare', 'a,b', '--save-baseline'])).toThrow(/one provider at a time/);
    expect(() => parseArgs(['--judge'])).toThrow(/cannot judge/);
    expect(() => parseArgs(['--compare', 'gemini,offline', '--judge'])).toThrow(/cannot judge/);
  });
});

describe('percentile and mean', () => {
  it('reads percentiles off a sorted list', () => {
    const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(xs, 50)).toBe(5);
    expect(percentile(xs, 95)).toBe(10);
    expect(percentile(xs, 100)).toBe(10);
    expect(percentile([], 50)).toBe(0);
  });

  it('averages only the cases where the metric applied', () => {
    expect(mean([1, null, 0])).toBe(0.5);
    expect(mean([null, null])).toBeNull();
  });
});

describe('compareBaseline', () => {
  const note = vi.fn();

  it('says nothing when there is no baseline yet', async () => {
    expect(await compareBaseline(path.join(tmpdir(), 'absent.json'), board(), note)).toEqual([]);
  });

  it('throws on a corrupt baseline rather than silently passing', async () => {
    const file = await baselineFile('not json');
    await expect(compareBaseline(file, board(), note)).rejects.toThrow();
  });

  it('flags a metric that dropped, naming both denominators', async () => {
    const file = await baselineFile(JSON.stringify(board()));
    const now = board({ metrics: { ...board().metrics, citation: 0.5 } });
    const out = await compareBaseline(file, now, note);
    expect(out.join()).toMatch(/citation.*100\.0%.*50\.0%/);
  });

  it('flags a metric that stopped being scored at all', async () => {
    const file = await baselineFile(JSON.stringify(board()));
    const now = board({ metrics: { ...board().metrics, refusal: null } });
    expect((await compareBaseline(file, now, note)).join()).toMatch(/refusal.*no longer scored/);
  });

  it('ignores a metric that did not exist in the baseline', async () => {
    const stale = board();
    delete (stale.metrics as Record<string, unknown>).location;
    const file = await baselineFile(JSON.stringify(stale));
    expect(await compareBaseline(file, board(), note)).toEqual([]);
  });

  it('flags fewer passes, more escalations and more errors', async () => {
    const file = await baselineFile(JSON.stringify(board()));
    const now = board({ passed: 8, escalated: 2, errors: 1 });
    const out = (await compareBaseline(file, now, note)).join();
    expect(out).toMatch(/passed: 10 -> 8/);
    expect(out).toMatch(/escalated: 0 -> 2/);
    expect(out).toMatch(/errors: 0 -> 1/);
  });

  it('needs both a ratio and an absolute jump before calling latency a regression', async () => {
    const file = await baselineFile(JSON.stringify(board()));
    const noise = board({ latency: { p50: 10, p95: 40, max: 50 } });
    expect(await compareBaseline(file, noise, note)).toEqual([]);
    const real = board({ latency: { p50: 10, p95: 200, max: 300 } });
    expect((await compareBaseline(file, real, note)).join()).toMatch(/p95 latency/);
  });
});
