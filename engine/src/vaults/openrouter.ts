import type { GenerationProvider, StructuredRequest } from '../generation/provider.js';

export async function routerRequest(path: string, body: object, timeout = 30000) {
  const response = await fetch('https://openrouter.ai/api/v1/' + path, {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error('OpenRouter request failed: HTTP ' + response.status);
  return response.json();
}

export async function routerEmbedding(text: string, timeout: number): Promise<number[]> {
  const result = await routerRequest('embeddings', { model: process.env.STASH_OPENROUTER_EMBED_MODEL || 'qwen/qwen3-embedding-8b',
    input: text, dimensions: 512 }, timeout);
  const vector = result.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.length !== 512 || vector.some(value => typeof value !== 'number' || !Number.isFinite(value))) throw new Error('Invalid OpenRouter embedding');
  return vector;
}

export class OpenRouterVaultProvider implements GenerationProvider {
  readonly id = 'openai' as const;
  readonly model = process.env.STASH_OPENROUTER_CHAT_MODEL || 'qwen/qwen3-32b';
  async generateStructured(req: StructuredRequest) {
    const result = await routerRequest('chat/completions', { model: this.model, temperature: .1, max_tokens: req.maxOutputTokens,
      response_format: { type: 'json_object' }, messages: [{ role: 'system', content: req.system + '\nReturn JSON matching: ' + JSON.stringify(req.schema) },
        { role: 'user', content: req.user }] }, req.timeoutMs);
    const raw = result.choices?.[0]?.message?.content ?? '';
    return { json: JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')), raw, provider: this.id, model: this.model };
  }
}
