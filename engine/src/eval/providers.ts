import type { GenerationProvider, StructuredResult } from '../generation/provider.js';
import { BedrockGenerationProvider } from '../generation/bedrock-provider.js';
import { providerFactory } from '../generation/provider-factory.js';
import { GeminiFlashGenerationProvider } from '../vaults/hosted.js';
import { OpenRouterVaultProvider } from '../vaults/openrouter.js';

/** Not a failure: the deterministic path cannot settle this case alone. */
export class EscalationRequired extends Error {
  constructor() {
    super('escalated to the planner — rerun this case with a real --provider');
    this.name = 'EscalationRequired';
  }
}

/**
 * Signals instead of answering, so the default run stays credential-free.
 * `id` must be an AiProviderId, so the scoreboard reports the CLI name
 * instead of this field — an offline run is never labelled bedrock.
 */
export const offlineProvider: GenerationProvider = {
  id: 'bedrock',
  model: 'offline',
  async generateStructured(): Promise<StructuredResult> {
    throw new EscalationRequired();
  },
};

/** A set-but-blank override must fall through to the default, not win. */
function envOr(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

/** A set-but-blank variable must not beat a real fallback. */
function firstKey(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return '';
}

interface Candidate {
  /** Any one of these env vars makes the candidate runnable. */
  requires?: string[];
  build(): GenerationProvider;
}

const PROVIDERS: Record<string, Candidate> = {
  offline: { build: () => offlineProvider },
  mock: { build: () => providerFactory({ provider: 'mock', apiKey: '', model: 'mock', origin: 'mock' }) },
  bedrock: {
    // No `requires`: BedrockGenerationProvider falls back to the AWS SDK
    // credential chain, which also covers ECS task roles and web identity.
    // Gating on env vars here would reject those before a request is made.
    //
    // Constructed directly rather than through providerFactory, which drops
    // key.apiKey for bedrock — the token has to arrive as `credentials` or a
    // whitespace-only AWS_BEARER_TOKEN_BEDROCK beats a valid alternate key.
    build: () => {
      const apiKey = firstKey('AWS_BEARER_TOKEN_BEDROCK', 'AWS_BEDROCK_API_KEY', 'BEDROCK_API_KEY');
      return new BedrockGenerationProvider(
        envOr('STASH_MANTLE_ANSWER_MODEL', envOr('STASH_VAULT_CHAT_MODEL', 'openai.gpt-oss-120b')),
        apiKey ? { apiKey } : undefined,
      );
    },
  },
  'bedrock-fast': {
    build: () => {
      const apiKey = firstKey('AWS_BEARER_TOKEN_BEDROCK', 'AWS_BEDROCK_API_KEY', 'BEDROCK_API_KEY');
      return new BedrockGenerationProvider(
        envOr('STASH_AGENT_ROUTER_MODEL', 'qwen.qwen3-32b'),
        apiKey ? { apiKey } : undefined,
      );
    },
  },
  'bedrock-vision': {
    build: () => {
      const apiKey = firstKey('AWS_BEARER_TOKEN_BEDROCK', 'AWS_BEDROCK_API_KEY', 'BEDROCK_API_KEY');
      return new BedrockGenerationProvider(
        envOr('STASH_MANTLE_VISION_MODEL', 'qwen.qwen3-vl-235b-a22b-instruct'),
        apiKey ? { apiKey } : undefined,
      );
    },
  },
  'bedrock-deepseek': {
    build: () => {
      const apiKey = firstKey('AWS_BEARER_TOKEN_BEDROCK', 'AWS_BEDROCK_API_KEY', 'BEDROCK_API_KEY');
      return new BedrockGenerationProvider('deepseek.v3.2', apiKey ? { apiKey } : undefined);
    },
  },
  gemini: {
    requires: ['STASH_GEMINI_EMBED_KEY', 'GEMINI_API_KEY'],
    build: () =>
      new GeminiFlashGenerationProvider(envOr('STASH_GEMINI_FAST_MODEL', 'gemini-3.5-flash-lite')),
  },
  anthropic: {
    requires: ['ANTHROPIC_API_KEY'],
    build: () =>
      providerFactory({
        provider: 'anthropic',
        apiKey: firstKey('ANTHROPIC_API_KEY'),
        model: envOr('STASH_ANTHROPIC_MODEL', 'claude-haiku-5-5'),
        origin: 'env',
      }),
  },
  // Reaches DEV-17's Qwen3 and DeepSeek candidates. Pick between them with
  // STASH_OPENROUTER_CHAT_MODEL; the OpenAI provider cannot stand in here
  // because it hardcodes api.openai.com.
  openrouter: {
    requires: ['OPENROUTER_API_KEY'],
    build: () => new OpenRouterVaultProvider(),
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
