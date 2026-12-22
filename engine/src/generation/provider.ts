/**
 * Generation provider boundary (plan §3.2).
 *
 * Every external AI call sits behind this injectable interface so tests
 * never hit a real API (constraint: "tests must pass with no network access
 * and no real API keys"). The four implementations — Gemini, OpenAI,
 * Anthropic, Mock — follow the same interface+Real/Mock pattern as
 * `engine/src/matching/embedding-provider.ts`.
 */
export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'bedrock' | 'mock';

export interface StructuredRequest {
  system: string;
  user: string;
  /** JSON Schema (draft-07 subset: object/array/string/number/boolean/enum, additionalProperties:false). */
  schema: Record<string, unknown>;
  schemaName: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface StructuredResult {
  json: unknown; // parsed
  raw: string; // for the repair prompt
  provider: AiProviderId;
  model: string;
  /** Token counts when the provider reports them. Used by the eval bake-off
   *  to compare cost; nothing in the request path reads it. */
  usage?: { inputTokens: number; outputTokens: number };
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Opaque provider reasoning signature (e.g. Gemini 2.5/3.x thoughtSignature) required when replaying functionCall turns. */
  thoughtSignature?: string;
}

export type AgentMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content?: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ToolTurnRequest {
  messages: AgentMessage[];
  tools: ToolDefinition[];
  maxOutputTokens: number;
  timeoutMs: number;
  temperature?: number;
  toolChoice?: 'auto' | 'required' | 'none';
}

export interface ToolTurnResult {
  text?: string;
  toolCalls: ToolCall[];
  usage?: { inputTokens: number; outputTokens: number };
  provider: AiProviderId;
  model: string;
  stopReason: 'tool_calls' | 'stop' | 'max_tokens';
}

export interface GenerationProvider {
  readonly id: AiProviderId;
  readonly model: string;
  generateStructured(req: StructuredRequest): Promise<StructuredResult>;
  runToolTurn?(req: ToolTurnRequest): Promise<ToolTurnResult>;
}

export class GenerationTimeoutError extends Error {
  constructor() {
    super('Generation call exceeded the timeout budget');
    this.name = 'GenerationTimeoutError';
  }
}

export class GenerationProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'GenerationProviderError';
  }
}

/** Wraps any provider with a timeout. Mirrors `matching/embedding-provider.ts` `withTimeout`. */
export function withGenerationTimeout(
  provider: GenerationProvider,
  timeoutMs: number,
): GenerationProvider {
  return {
    get id() {
      return provider.id;
    },
    get model() {
      return provider.model;
    },
    async generateStructured(req: StructuredRequest): Promise<StructuredResult> {
      let timer: NodeJS.Timeout;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new GenerationTimeoutError()), timeoutMs);
      });
      try {
        return await Promise.race([provider.generateStructured(req), timeout]);
      } finally {
        clearTimeout(timer!);
      }
    },
  };
}
