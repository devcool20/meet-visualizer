import { it, expect, vi } from 'vitest';
import { BedrockGenerationProvider } from '../generation/bedrock-provider.js';
it('uses the Mantle model name for both structured requests and the format fallback', async () => {
 const fetchImpl = vi.fn().mockResolvedValueOnce(new Response('response_format is unsupported', {status:400})).mockResolvedValueOnce(new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'}}]}),{status:200}));
 const provider = new BedrockGenerationProvider('qwen.qwen3-32b-v1:0',{apiKey:'test-token'},{fetchImpl});
 const result=await provider.generateStructured({system:'Return JSON',user:'Hello',schema:{type:'object'},schemaName:'test',maxOutputTokens:20,timeoutMs:1000});
 expect(result.json).toEqual({ok:true});
 for(const call of fetchImpl.mock.calls) expect(JSON.parse(call[1].body).model).toBe('qwen.qwen3-32b');
});


it('does not retry an authorization denial with a different request format', async () => {
  const fetchImpl = vi.fn().mockResolvedValue(new Response('permission denied', { status: 403 }));
  const provider = new BedrockGenerationProvider('qwen.fixture', { apiKey: 'test-token' }, { fetchImpl });
  await expect(provider.generateStructured({
    system: 'Return JSON', user: 'Example', schema: {}, schemaName: 'test', maxOutputTokens: 20, timeoutMs: 1000,
  })).rejects.toMatchObject({ status: 403 });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});
