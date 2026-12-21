import { describe, expect, it } from 'vitest';
import type { GenerationProvider, StructuredResult } from '../generation/provider.js';
import { applyRate, meteredProvider } from './metering.js';

const stub = (usage?: StructuredResult['usage']): GenerationProvider => ({
  id: 'gemini',
  model: 'test-model',
  async generateStructured() {
    return { json: {}, raw: '', provider: 'gemini', model: 'test-model', ...(usage ? { usage } : {}) };
  },
});

const req = { system: '', user: '', schema: {}, schemaName: 's', maxOutputTokens: 1, timeoutMs: 1 };

describe('meteredProvider', () => {
  it('accumulates tokens across calls', async () => {
    const { provider, usage } = meteredProvider(stub({ inputTokens: 10, outputTokens: 3 }));
    await provider.generateStructured(req);
    await provider.generateStructured(req);
    expect(usage).toMatchObject({ calls: 2, inputTokens: 20, outputTokens: 6 });
  });

  it('still counts calls when the provider reports no usage', async () => {
    const { provider, usage } = meteredProvider(stub());
    await provider.generateStructured(req);
    expect(usage).toMatchObject({ calls: 1, inputTokens: 0, outputTokens: 0 });
  });

  it('leaves cost null until a rate is configured', async () => {
    const { usage } = meteredProvider(stub({ inputTokens: 1, outputTokens: 1 }));
    expect(usage.cost).toBeNull();
    expect(usage.currency).toBeNull();
  });

  it('passes the inner id and model through', () => {
    const { provider } = meteredProvider(stub());
    expect(provider.id).toBe('gemini');
    expect(provider.model).toBe('test-model');
  });

  it('propagates provider errors without counting a success', async () => {
    const failing: GenerationProvider = {
      id: 'gemini',
      model: 'm',
      async generateStructured(): Promise<StructuredResult> {
        throw new Error('boom');
      },
    };
    const { provider, usage } = meteredProvider(failing);
    await expect(provider.generateStructured(req)).rejects.toThrow('boom');
    expect(usage.calls).toBe(0);
  });
});

describe('applyRate', () => {
  const usage = () => ({ calls: 2, inputTokens: 1_000_000, outputTokens: 500_000, cost: null, currency: null });

  it('costs a run from the configured per-million rates', async () => {
    const u = usage();
    await applyRate(u, 'm', { m: { inputPerMTok: 10, outputPerMTok: 40, currency: 'INR' } });
    expect(u.cost).toBeCloseTo(30);
    expect(u.currency).toBe('INR');
  });

  it('leaves cost null for a model with no rate, rather than guessing', async () => {
    const u = usage();
    await applyRate(u, 'unpriced', { m: { inputPerMTok: 10, outputPerMTok: 40, currency: 'INR' } });
    expect(u.cost).toBeNull();
  });

  it('leaves cost null when nothing was spent', async () => {
    const u = { calls: 0, inputTokens: 0, outputTokens: 0, cost: null, currency: null };
    await applyRate(u, 'm', { m: { inputPerMTok: 10, outputPerMTok: 40, currency: 'INR' } });
    expect(u.cost).toBeNull();
  });

  it('ships with no rates, so cost stays null out of the box', async () => {
    const u = usage();
    await applyRate(u, 'gemini-2.5-flash');
    expect(u.cost).toBeNull();
  });
});
