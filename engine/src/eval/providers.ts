/**
 * Provider registry for the model bake-off (DEV-17).
 *
 * `answerFromVault` already takes `provider: GenerationProvider` as a plain
 * argument, so benchmarking a different model is a different object here —
 * no change to the answer pipeline. Add a row to `PROVIDERS` to add a
 * candidate to the bake-off.
 */
import type { GenerationProvider, StructuredResult } from '../generation/provider.js';
import { providerFactory } from '../generation/provider-factory.js';

/**
 * Raised by the offline provider when the pipeline escalates to the planner.
 * Not a failure: it marks a case the deterministic path cannot settle on its
 * own, which the runner reports separately from a genuine pipeline error.
 */
export class EscalationRequired extends Error {
  constructor() {
    super('escalated to the planner — rerun this case with a real --provider');
    this.name = 'EscalationRequired';
  }
}

/**
 * The deterministic path only. Signals rather than answers if the pipeline
 * reaches for the planner, which keeps `--provider offline` free, reproducible
 * and network-free — the default, so CI can run the harness with no
 * credentials at all.
 */
export const offlineProvider: GenerationProvider = {
  id: 'bedrock',
  model: 'offline',
  async generateStructured(): Promise<StructuredResult> {
    throw new EscalationRequired();
  },
};

interface Candidate {
  /** Env vars, any one of which makes this candidate runnable. */
  requires?: string[];
  build(): GenerationProvider;
}

const PROVIDERS: Record<string, Candidate> = {
  offline: { build: () => offlineProvider },
  mock: { build: () => providerFactory({ provider: 'mock', apiKey: '', model: 'mock', origin: 'mock' }) },
  bedrock: {
    requires: ['AWS_BEARER_TOKEN_BEDROCK'],
    build: () =>
      providerFactory({
        provider: 'bedrock',
        apiKey: process.env.AWS_BEARER_TOKEN_BEDROCK ?? '',
        model: process.env.STASH_VAULT_CHAT_MODEL || 'qwen.qwen3-32b-v1:0',
        origin: 'env',
      }),
  },
  gemini: {
    // Mirrors hosted.ts:6 — either key works.
    requires: ['STASH_GEMINI_EMBED_KEY', 'GEMINI_API_KEY'],
    build: () =>
      providerFactory({
        provider: 'gemini',
        apiKey: (process.env.STASH_GEMINI_EMBED_KEY || process.env.GEMINI_API_KEY) ?? '',
        // DEV-17 names gemini-2.5-flash-lite, but hosted.ts has since moved on.
        // Override with STASH_GEMINI_FAST_MODEL to benchmark a specific one.
        model: process.env.STASH_GEMINI_FAST_MODEL || 'gemini-3.8-flash',
        origin: 'env',
      }),
  },
  anthropic: {
    requires: ['ANTHROPIC_API_KEY'],
    build: () =>
      providerFactory({
        provider: 'anthropic',
        apiKey: process.env.ANTHROPIC_API_KEY ?? '',
        model: process.env.STASH_ANTHROPIC_MODEL || 'claude-haiku-5-5',
        origin: 'env',
      }),
  },
};

export function providerNames(): string[] {
  return Object.keys(PROVIDERS);
}

export function resolveProvider(name: string): GenerationProvider {
  const candidate = PROVIDERS[name];
  if (!candidate) {
    throw new Error(`Unknown provider "${name}". Try one of: ${providerNames().join(', ')}`);
  }
  if (candidate.requires && !candidate.requires.some((key) => process.env[key]?.trim())) {
    throw new Error(`Provider "${name}" needs one of ${candidate.requires.join(' or ')} in the environment.`);
  }
  return candidate.build();
}
