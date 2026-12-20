import { describe, expect, it, vi } from 'vitest';
import type { CardSpec } from '@stash/card-spec';
import type { GenerationProvider, StructuredRequest } from '../generation/provider.js';
import type { Source, VaultAnswerResult } from '../vaults/answer.js';
import { judgeFaithfulness } from './judge.js';

const card = (title: string, text: string): CardSpec =>
  ({ v: 1, id: 'c', revision: 1, title, blocks: [{ kind: 'text', paragraphs: [text] }] }) as CardSpec;

const result: VaultAnswerResult = {
  card: card('Revenue', 'Revenue was 154,000 in Q3.'),
  sources: [{ name: 'a.csv', location: 'Row 4', excerpt: 'x' }],
};

const evidence: Source[] = [
  { id: 1, name: 'a.csv', location: 'Row 4', content: 'Quarter: Q3 2026 | Revenue: 154000' },
];

function provider(json: unknown, capture?: (req: StructuredRequest) => void): GenerationProvider {
  return {
    id: 'gemini',
    model: 'm',
    async generateStructured(req) {
      capture?.(req);
      return { json, raw: JSON.stringify(json), provider: 'gemini', model: 'm' };
    },
  };
}

describe('judgeFaithfulness', () => {
  it('returns the verdict and reason the model gives', async () => {
    const verdict = await judgeFaithfulness(
      provider({ faithful: false, reason: 'answers a different period' }),
      'What was revenue in 2024?',
      evidence,
      result,
    );
    expect(verdict).toEqual({ faithful: false, reason: 'answers a different period' });
  });

  it('accepts a faithful verdict with no reason', async () => {
    const verdict = await judgeFaithfulness(provider({ faithful: true }), 'q', evidence, result);
    expect(verdict.faithful).toBe(true);
    expect(verdict.reason).toBe('');
  });

  it('rejects a response with no boolean verdict', async () => {
    await expect(judgeFaithfulness(provider({ reason: 'maybe' }), 'q', evidence, result)).rejects.toThrow(
      'no verdict',
    );
    await expect(judgeFaithfulness(provider(null), 'q', evidence, result)).rejects.toThrow('no verdict');
  });

  it('shows the judge the whole passage, not a truncated one', async () => {
    const long = 'x'.repeat(900) + ' NEEDLE';
    const seen = vi.fn();
    await judgeFaithfulness(
      provider({ faithful: true, reason: '' }, seen),
      'q',
      [{ id: 1, name: 'a.csv', location: 'Row 1', content: long }],
      result,
    );
    expect(seen.mock.calls[0][0].user).toContain('NEEDLE');
  });

  it('sends the question, evidence and answer', async () => {
    const seen = vi.fn();
    await judgeFaithfulness(provider({ faithful: true, reason: '' }, seen), 'Why?', evidence, result);
    const { user } = seen.mock.calls[0][0];
    expect(user).toContain('Why?');
    expect(user).toContain('154000');
    expect(user).toContain('Revenue was 154,000 in Q3.');
  });
});
