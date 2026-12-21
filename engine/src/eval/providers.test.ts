import { afterEach, describe, expect, it, vi } from 'vitest';
import { EscalationRequired, offlineProvider, providerNames, resolveProvider } from './providers.js';

afterEach(() => vi.unstubAllEnvs());

describe('resolveProvider', () => {
  it('names the alternatives when asked for one that does not exist', () => {
    expect(() => resolveProvider('gpt5')).toThrow(/Unknown provider "gpt5"/);
    expect(() => resolveProvider('gpt5')).toThrow(/offline/);
  });

  it('accepts either key for gemini, and treats a blank one as absent', () => {
    vi.stubEnv('STASH_GEMINI_EMBED_KEY', '');
    vi.stubEnv('GEMINI_API_KEY', 'real-key');
    expect(resolveProvider('gemini').id).toBe('gemini');

    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('STASH_GEMINI_EMBED_KEY', '   ');
    expect(() => resolveProvider('gemini')).toThrow(/needs one of/);
  });

  it('does not gate bedrock on env vars, so IAM roles still work', () => {
    vi.stubEnv('AWS_BEARER_TOKEN_BEDROCK', '');
    vi.stubEnv('AWS_BEDROCK_API_KEY', '');
    expect(() => resolveProvider('bedrock')).not.toThrow();
  });

  it('falls back to the default model when an override is blank', () => {
    vi.stubEnv('STASH_GEMINI_FAST_MODEL', '   ');
    vi.stubEnv('STASH_GEMINI_EMBED_KEY', 'key');
    expect(resolveProvider('gemini').model).toBe('gemini-3.5-flash-lite');
  });

  it('lists every candidate DEV-17 asks about', () => {
    expect(providerNames()).toEqual(
      expect.arrayContaining(['offline', 'mock', 'bedrock', 'bedrock-fast', 'bedrock-vision', 'bedrock-deepseek', 'gemini', 'anthropic', 'openrouter']),
    );
  });
});

describe('offlineProvider', () => {
  it('signals escalation instead of answering, and never calls out', async () => {
    await expect(offlineProvider.generateStructured({} as never)).rejects.toBeInstanceOf(EscalationRequired);
  });
});
