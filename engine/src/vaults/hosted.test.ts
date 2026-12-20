import { afterEach, expect, it, vi } from 'vitest';
import { describePage, expandQuery, fastVaultGenerator, vaultGenerator, visionModel } from './hosted.js';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('uses the lighter Gemini model after a primary timeout', async () => {
  vi.stubEnv('STASH_GEMINI_EMBED_KEY', 'fixture');
  vi.stubEnv('STASH_GEMINI_FAST_MODEL', 'gemini-3.8-flash');
  const fetcher = vi.fn()
    .mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"answer":"Ready"}' }] } }] }) });
  vi.stubGlobal('fetch', fetcher);
  const result = await fastVaultGenerator().generateStructured({ schemaName: 'fixture', schema: {}, system: 'Return JSON', user: 'Test', timeoutMs: 7000 });
  expect(result.model).toBe('gemini-2.5-flash-lite');
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    expect.stringContaining('/gemini-3.8-flash:'), expect.stringContaining('/gemini-2.5-flash-lite:'),
  ]);
});

it('runs text and page requests on Mantle even when an OpenRouter key is present', async () => {
  vi.stubEnv('AWS_BEARER_TOKEN_BEDROCK','test-aws');
  vi.stubEnv('AWS_REGION','us-east-1');
  vi.stubEnv('OPENROUTER_API_KEY','test-router');
  const fetcher = vi.fn().mockResolvedValue({ok:true,json:async()=>({
    choices:[{message:{content:'{"terms":["income","2024","earnings"]}'}}]
  })});
  vi.stubGlobal('fetch',fetcher);
  expect(await expandQuery('what did we earn?',vaultGenerator())).toBe('income earnings');
  await describePage({model:visionModel(),messages:[],temperature:0,max_tokens:120});
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [url,init] of fetcher.mock.calls) {
    expect(url).toBe('https://bedrock-mantle.us-east-1.api.aws/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer test-aws');
  }
});

it('keeps keyword search usable without a model', async () => {
  vi.stubEnv('AWS_BEARER_TOKEN_BEDROCK','test-aws');
  vi.stubEnv('OPENROUTER_API_KEY','test-router');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:402,text:async()=>''}));
  expect(await expandQuery('earnings',vaultGenerator())).toBe('');
});
