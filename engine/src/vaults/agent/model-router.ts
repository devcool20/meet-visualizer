import { BedrockGenerationProvider } from '../../generation/bedrock-provider.js';
import type {
  AgentMessage,
  GenerationProvider,
  ToolCall,
  ToolDefinition,
  ToolTurnRequest,
  ToolTurnResult,
} from '../../generation/provider.js';
import { fastGeminiModel, geminiApiKey, GeminiFlashGenerationProvider, visionModel } from '../hosted.js';

export type AgentModelRole = 'router' | 'synthesizer' | 'vision';

const cooldownUntil = new Map<string, number>();

function hasBedrockCreds(): boolean {
  return Boolean(
    process.env.AWS_BEARER_TOKEN_BEDROCK?.trim() ||
      process.env.AWS_BEDROCK_API_KEY?.trim() ||
      process.env.BEDROCK_API_KEY?.trim() ||
      (process.env.AWS_ACCESS_KEY_ID?.trim() && process.env.AWS_SECRET_ACCESS_KEY?.trim()),
  );
}

function defaultRouterCandidates(): GenerationProvider[] {
  const override = process.env.STASH_AGENT_ROUTER_MODEL?.trim();
  const out: GenerationProvider[] = [];
  if (hasBedrockCreds()) {
    // Benchmarked live on DEV-17 multi-hop: qwen.qwen3-32b p50 3.82s / p95 5.35s, openai.gpt-oss-120b p50 3.83s / p95 5.79s
    out.push(new BedrockGenerationProvider(override || 'qwen.qwen3-32b'));
    if (!override || override !== 'openai.gpt-oss-120b') {
      out.push(new BedrockGenerationProvider('openai.gpt-oss-120b'));
    }
  }
  if (geminiApiKey()) {
    // Benchmarked live: gemini-3.5-flash-lite ~0.86s, gemini-2.5-flash-lite ~0.70s (free-tier 429 risk)
    out.push(new GeminiFlashGenerationProvider(fastGeminiModel()));
  }
  return out;
}

function defaultSynthesizerCandidates(): GenerationProvider[] {
  const override = process.env.STASH_AGENT_SYNTH_MODEL?.trim() || process.env.STASH_MANTLE_ANSWER_MODEL?.trim();
  const out: GenerationProvider[] = [];
  if (hasBedrockCreds()) {
    // Benchmarked live on DEV-17 multi-hop: openai.gpt-oss-120b p50 3.83s / p95 5.79s (deepseek.v3.2 timed out at 14.4s p50 / 20s p95)
    out.push(new BedrockGenerationProvider(override || 'openai.gpt-oss-120b'));
    if (!override || override !== 'qwen.qwen3-32b') {
      out.push(new BedrockGenerationProvider('qwen.qwen3-32b'));
    }
    if (!override || override !== 'deepseek.v3.2') {
      out.push(new BedrockGenerationProvider('deepseek.v3.2'));
    }
  }
  if (geminiApiKey()) {
    out.push(new GeminiFlashGenerationProvider(fastGeminiModel()));
  }
  return out;
}

function defaultVisionCandidates(): GenerationProvider[] {
  const out: GenerationProvider[] = [];
  if (geminiApiKey()) out.push(new GeminiFlashGenerationProvider(fastGeminiModel()));
  if (hasBedrockCreds()) out.push(new BedrockGenerationProvider(visionModel()));
  return out;
}

export function roleCandidates(role: AgentModelRole): GenerationProvider[] {
  const pool =
    role === 'router'
      ? defaultRouterCandidates()
      : role === 'synthesizer'
        ? defaultSynthesizerCandidates()
        : defaultVisionCandidates();
  const now = Date.now();
  const ready = pool.filter((p) => (cooldownUntil.get(`${p.id}:${p.model}`) ?? 0) <= now);
  return ready.length ? ready : pool;
}

/**
 * Adapter so mock or legacy providers lacking native `runToolTurn` still work
 * cleanly in unit tests and offline modes via structured JSON output.
 */
export async function invokeToolTurn(
  provider: GenerationProvider,
  req: ToolTurnRequest,
): Promise<ToolTurnResult> {
  if (typeof provider.runToolTurn === 'function') {
    return provider.runToolTurn(req);
  }
  const system = [
    req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n'),
    'You must choose one or more tool calls OR provide a direct reply.',
    'Return JSON ONLY: {"text":"optional","toolCalls":[{"id":"c1","name":"tool_name","args":{}}]}.',
    'Available tools:',
    JSON.stringify(req.tools),
  ].join('\n\n');
  const user = JSON.stringify(req.messages.filter((m) => m.role !== 'system'));
  const res = await provider.generateStructured({
    schemaName: 'agent_tool_turn_fallback',
    system,
    user,
    maxOutputTokens: req.maxOutputTokens,
    timeoutMs: req.timeoutMs,
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        toolCalls: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              args: { type: 'object' },
            },
            required: ['name', 'args'],
          },
        },
      },
      required: ['toolCalls'],
    },
  });
  const payload = (res.json ?? {}) as { text?: unknown; toolCalls?: unknown };
  const calls: ToolCall[] = Array.isArray(payload.toolCalls)
    ? payload.toolCalls.flatMap((tc, i) => {
        if (!tc || typeof tc !== 'object') return [];
        const obj = tc as Record<string, unknown>;
        if (typeof obj.name !== 'string' || !obj.name) return [];
        const args = obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)
          ? (obj.args as Record<string, unknown>)
          : {};
        return [{ id: typeof obj.id === 'string' && obj.id ? obj.id : `call_${i}`, name: obj.name, args }];
      })
    : [];
  return {
    text: typeof payload.text === 'string' ? payload.text : undefined,
    toolCalls: calls,
    usage: res.usage,
    provider: res.provider,
    model: res.model,
    stopReason: calls.length ? 'tool_calls' : 'stop',
  };
}

export async function runRoleToolTurn(
  role: AgentModelRole,
  req: ToolTurnRequest,
  explicitPool?: GenerationProvider[],
): Promise<ToolTurnResult> {
  const pool = explicitPool?.length ? explicitPool : roleCandidates(role);
  if (!pool.length) {
    throw new Error(`No AI provider configured for agent role "${role}"`);
  }
  const deadline = performance.now() + req.timeoutMs;
  let lastError: unknown;
  for (let i = 0; i < pool.length; i++) {
    const provider = pool[i];
    const remaining = Math.floor(deadline - performance.now());
    if (remaining < 400) break;
    const isLast = i === pool.length - 1;
    const attemptBudget = isLast ? remaining : Math.max(1200, Math.min(remaining, Math.floor(remaining * 0.65)));
    try {
      return await invokeToolTurn(provider, { ...req, timeoutMs: attemptBudget });
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (/429|503|timed? out|TimeoutError|AbortError/i.test(msg)) {
        cooldownUntil.set(`${provider.id}:${provider.model}`, Date.now() + 60_000);
      }
      // Continue to next failover model within remaining deadline
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Agent role "${role}" failed`);
}

export function resetModelCooldowns(): void {
  cooldownUntil.clear();
}

export function compactMessagesForTurn(messages: AgentMessage[], maxToolChars = 9000): AgentMessage[] {
  let toolBudget = maxToolChars;
  const reversed = [...messages].reverse();
  const out: AgentMessage[] = [];
  for (const msg of reversed) {
    if (msg.role !== 'tool') {
      out.push(msg);
      continue;
    }
    if (msg.content.length <= toolBudget) {
      toolBudget -= msg.content.length;
      out.push(msg);
    } else if (toolBudget > 250) {
      out.push({ ...msg, content: msg.content.slice(0, toolBudget - 30) + '…[truncated]' });
      toolBudget = 0;
    } else {
      out.push({ ...msg, content: '{"note":"earlier tool output trimmed to fit budget"}' });
    }
  }
  return out.reverse();
}

export type { ToolDefinition };
