import { afterEach, expect, it, vi } from 'vitest';
import { vaultRequest } from './vaults';

const token = async () => 'fixture-token';

function streamResponse(chunks: string[]) {
  return new Response(new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'application/x-ndjson' } });
}

afterEach(() => vi.unstubAllGlobals());

it('reads partial progress frames and exposes the answer only from the final frame', async () => {
  const progress = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
    '{"stage":"search', 'ing"}\n{"stage":"checking"}\n',
    '{"stage":"recovering"}\n{"result":{"answer":"Verified"}}\n',
  ])));
  await expect(vaultRequest(token, '/test', {}, progress)).resolves.toEqual({ answer: 'Verified' });
  expect(progress.mock.calls).toEqual([['searching'], ['checking'], ['recovering']]);
});

it('keeps the application error status when a request fails after progress', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
    '{"stage":"searching"}\n{"error":{"status":409,"message":"Selection changed"}}\n',
  ])));
  await expect(vaultRequest(token, '/test', {}, vi.fn())).rejects.toMatchObject({ status: 409, message: 'Selection changed' });
});
