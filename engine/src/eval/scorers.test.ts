import { describe, expect, it } from 'vitest';
import type { CardSpec, VaultChart } from '@stash/card-spec';
import { noEvidence, type Source, type VaultAnswerResult } from '../vaults/answer.js';
import { cardText, isRefusal, scoreChart, scoreCitation, scoreNumeric, scoreRecall, scoreRefusal } from './scorers.js';
import type { GoldenCase } from './types.js';

const card = (title: string, blocks: CardSpec['blocks'] = []): CardSpec =>
  ({ v: 1, id: 'c1', revision: 1, title, blocks }) as CardSpec;

const answer = (over: Partial<VaultAnswerResult> = {}): VaultAnswerResult => ({
  card: card('Answer', [{ kind: 'text', paragraphs: ['Revenue was 154,000.'] }]),
  sources: [{ name: 'a.csv', location: 'Row 1', excerpt: '…' }],
  ...over,
});

const testCase = (over: Partial<GoldenCase> = {}): GoldenCase => ({
  id: 'c', question: 'q', kind: 'numeric', docs: ['a.csv'], ...over,
});

const chart = (over: Partial<VaultChart> = {}): VaultChart => ({
  type: 'bar',
  measure: 'Revenue',
  series: [{ label: 'North', value: 1 }, { label: 'South', value: 2 }],
  chronological: false,
  composition: false,
  ...over,
});

const row = (name: string): Source => ({ id: 1, name, location: 'Row 1', content: 'x' });

describe('cardText', () => {
  it('reads values out of every block kind that carries them', () => {
    const text = cardText(
      card('Title', [
        { kind: 'text', paragraphs: ['para'] },
        { kind: 'bullets', items: ['bullet'] },
        { kind: 'metric_row', items: [{ label: 'Revenue', value: '154,000' }] },
        { kind: 'status_list', rows: [{ text: 'status', state: 'ok' }] },
      ]),
    );
    for (const want of ['Title', 'para', 'bullet', 'Revenue', '154,000', 'status']) {
      expect(text).toContain(want);
    }
  });

  it('reads grouped chart blocks, not just the primary series', () => {
    const text = cardText(
      card('Grouped', [
        {
          kind: 'bar_chart',
          series: [{ label: 'North', value: 10 }],
          seriesGroups: [{ name: 'Costs', points: [{ label: 'North', value: 84 }] }],
        },
      ]),
    );
    expect(text).toContain('84');
  });
});

describe('scoreRecall', () => {
  it('is null when the case expects no document', () => {
    expect(scoreRecall(testCase({ docs: [] }), [])).toBeNull();
  });

  it('is the fraction of expected documents retrieval surfaced', () => {
    const c = testCase({ docs: ['a.csv', 'b.csv'] });
    expect(scoreRecall(c, [row('a.csv')])).toBe(0.5);
    expect(scoreRecall(c, [row('a.csv'), row('b.csv')])).toBe(1);
    expect(scoreRecall(c, [row('z.csv')])).toBe(0);
  });
});

describe('scoreNumeric', () => {
  it('finds expected figures in prose, commas and all', () => {
    expect(scoreNumeric(testCase({ expectNumbers: [154000] }), answer())).toBe(1);
  });

  it('finds figures that live only in a secondary chart group', () => {
    // Regression guard: `series` carries the primary group only, so reading it
    // alone false-negatives every multi-measure chart.
    const result = answer({
      card: card('Grouped'),
      visualization: chart({ seriesGroups: [{ name: 'Costs', points: [{ label: 'North', value: 84000 }] }] }),
    });
    expect(scoreNumeric(testCase({ expectNumbers: [84000] }), result)).toBe(1);
  });

  it('is null when the case expects no figures', () => {
    expect(scoreNumeric(testCase(), answer())).toBeNull();
  });
});

describe('scoreCitation', () => {
  it('is 1 only when the cited set matches the expected set', () => {
    expect(scoreCitation(testCase(), answer())).toBe(1);
  });

  it('penalises citing extra documents as well as missing them', () => {
    const over = answer({
      sources: [
        { name: 'a.csv', location: 'r', excerpt: 'x' },
        { name: 'b.csv', location: 'r', excerpt: 'x' },
      ],
    });
    expect(scoreCitation(testCase(), over)).toBeCloseTo(2 / 3);
    expect(scoreCitation(testCase({ docs: ['z.csv'] }), answer())).toBe(0);
  });

  it('is 0 when nothing is cited', () => {
    expect(scoreCitation(testCase(), answer({ sources: [] }))).toBe(0);
  });
});

describe('scoreChart', () => {
  it('is null when no chart was expected and none appeared', () => {
    expect(scoreChart(testCase(), answer())).toBeNull();
  });

  it('is 0 when a chart was expected and none appeared', () => {
    expect(scoreChart(testCase({ expectChart: true }), answer())).toBe(0);
  });

  it('rejects a chart that violates vaultChartSchema', () => {
    const bad = answer({ visualization: chart({ series: [{ label: 'Only one', value: 1 }] }) });
    expect(scoreChart(testCase({ expectChart: true }), bad)).toBe(0);
  });

  it('scores the fraction of expected labels present', () => {
    const result = answer({ visualization: chart() });
    const c = testCase({ expectChart: true, expectLabels: ['North', 'South', 'East', 'West'] });
    expect(scoreChart(c, result)).toBe(0.5);
  });
});

describe('refusal', () => {
  it('recognises the card noEvidence() actually builds', () => {
    // Pins the REFUSAL_TITLE copy in scorers.ts against answer.ts drifting.
    expect(isRefusal(noEvidence())).toBe(true);
    expect(noEvidence().card.title).toBe('No supporting source found');
  });

  it('scores an unanswerable 1 only when the answer refuses', () => {
    const c = testCase({ kind: 'unanswerable', docs: [] });
    expect(scoreRefusal(c, noEvidence())).toBe(1);
    expect(scoreRefusal(c, answer())).toBe(0);
  });

  it('penalises refusing a question the vault can answer', () => {
    expect(scoreRefusal(testCase(), noEvidence())).toBe(0);
    expect(scoreRefusal(testCase(), answer())).toBeNull();
  });
});
