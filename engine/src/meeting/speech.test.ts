import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { afterEach, expect, it } from 'vitest';
import { attachMeetingSpeech } from './speech.js';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const close of cleanup.splice(0).reverse()) close(); });

async function url(server: Server) {
  cleanup.push(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server port');
  return `ws://127.0.0.1:${address.port}`;
}

it('accepts only admitted seats and flushes the last binary chunk before forwarding the final transcript', async () => {
  const service = createServer();
  const fakeDeepgram = new WebSocketServer({ server: service });
  const providerUrl = await url(service);
  cleanup.push(() => {
    for (const socket of fakeDeepgram.clients) socket.terminate();
    fakeDeepgram.close();
  });
  const received: string[] = [];
  fakeDeepgram.on('connection', upstream => {
    upstream.on('message', (data, binary) => {
      received.push(binary ? 'audio' : JSON.parse(data.toString()).type);
      if (!binary) {
        upstream.send(JSON.stringify({ type: 'Results', is_final: true,
          channel: { alternatives: [{ transcript: 'Sara Ali Khan' }] } }));
        upstream.close(1000);
      }
    });
  });

  const relay = createServer();
  let providerConnections = 0;
  attachMeetingSpeech(relay, 'test-secret', token => token === 'admitted', (endpoint, options) => {
    providerConnections++;
    expect(options.headers?.Authorization).toBe('Token test-secret');
    const params = new URL(endpoint).searchParams;
    expect(params.get('model')).toBe('nova-3');
    expect(params.get('language')).toBe('en-IN');
    expect(params.getAll('keyterm')).toEqual(['Sara Ali Khan']);
    return new WebSocket(providerUrl);
  });
  const address = `${await url(relay)}/ws/meeting/speech`;
  const rejected = new WebSocket(address);
  cleanup.push(() => rejected.terminate());
  await once(rejected, 'open');
  rejected.send(JSON.stringify({ token: 'outsider' }));
  expect((await once(rejected, 'close'))[0]).toBe(1008);
  expect(providerConnections).toBe(0);

  const client = new WebSocket(address);
  cleanup.push(() => client.terminate());
  const frames: unknown[] = [];
  client.on('message', message => frames.push(JSON.parse(message.toString())));
  await once(client, 'open');
  client.send(JSON.stringify({ token: 'admitted', language: 'en-IN', terms: ['Sara Ali Khan'] }));
  expect(JSON.parse((await once(client, 'message'))[0].toString())).toEqual({ type: 'ready' });
  client.send(Buffer.from([1, 2, 3]));
  client.send('finish');
  await once(client, 'close');
  expect(received).toEqual(['audio', 'CloseStream']);
  expect(frames).toContainEqual({ type: 'Results', is_final: true,
    channel: { alternatives: [{ transcript: 'Sara Ali Khan' }] } });
  expect(frames.at(-1)).toEqual({ type: 'done' });
});
