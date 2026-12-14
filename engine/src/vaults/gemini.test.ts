import { afterEach, expect, it, vi } from 'vitest';
import { embed, embedDocuments } from './gemini.js';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('uses matching Gemini vectors for indexing and retrieval', async () => {
  vi.stubEnv('STASH_GEMINI_EMBED_KEY', 'test');
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ embedding: { values: Array(512).fill(.1) } }) });
  vi.stubGlobal('fetch', request);
  await embed('sales', 1000);
  await embed('income', 1000, true);
  expect(request.mock.calls.map(([url, init]) => {
    expect(url).toContain('/gemini-embedding-2:embedContent');
    expect(init.headers['x-goog-api-key']).toBe('test');
    const body = JSON.parse(init.body);
    expect(body.outputDimensionality).toBe(512);
    return body.content.parts[0].text;
  })).toEqual(['title: none | text: sales', 'task: search result | query: income']);
  request.mockResolvedValue({ ok: true, json: async () => ({ embedding: { values: [1] } }) });
  await expect(embed('sales', 1000)).rejects.toThrow('Invalid Gemini vector');
  request.mockResolvedValue({ ok: false, status: 429 });
  await expect(embed('sales', 1000)).rejects.toThrow('Gemini HTTP 429');
});

it('preserves batch alignment and rejects incomplete batches', async () => {
  vi.stubEnv('STASH_GEMINI_EMBED_KEY', 'test');
  const embeddings = [1, 2].map(n => ({ values: Array(512).fill(n) }));
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ embeddings }) });
  vi.stubGlobal('fetch', request);
  expect((await embedDocuments(['one', 'two'])).map(v => v[0])).toEqual([1, 2]);
  expect(request.mock.calls[0][0]).toContain(':batchEmbedContents');
  await expect(embedDocuments(['one'])).rejects.toThrow('Incomplete');
});
