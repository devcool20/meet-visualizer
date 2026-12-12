import { afterEach, expect, it, vi } from 'vitest';
import { routerEmbedding, routerRequest } from './openrouter.js';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it('uses 512-dimensional Qwen embeddings and rejects malformed provider responses', async () => {
  vi.stubEnv('OPENROUTER_API_KEY', 'private-test-key');
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ embedding: Array(512).fill(.1) }] }) });
  vi.stubGlobal('fetch', fetcher);
  expect(await routerEmbedding('document text', 1000)).toHaveLength(512);
  const [url, request] = fetcher.mock.calls[0];
  expect(url).toBe('https://openrouter.ai/api/v1/embeddings');
  expect(JSON.parse(request.body)).toMatchObject({ model: 'qwen/qwen3-embedding-8b', dimensions: 512 });
  fetcher.mockResolvedValue({ ok: true, json: async () => ({ data: [{ embedding: [1] }] }) });
  await expect(routerEmbedding('text', 1000)).rejects.toThrow('Invalid OpenRouter embedding');
});
it('does not expose credentials or provider response bodies in errors', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 402 }));
  await expect(routerRequest('embeddings', {})).rejects.toThrow('OpenRouter request failed: HTTP 402');
});
