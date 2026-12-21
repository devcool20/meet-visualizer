import type { Server } from 'node:http';
import { WebSocket, WebSocketServer, type ClientOptions } from 'ws';
import { RateLimiter } from '../util/rate-limiter.js';

const PATH = '/ws/meeting/speech';
const MAX_BUFFER = 256 * 1024;
const MAX_AUDIO = 2 * 1024 * 1024;

export function attachMeetingSpeech(
  server: Server,
  key: string,
  admitted: (token: string) => boolean,
  connect = (url: string, options: ClientOptions) => new WebSocket(url, options),
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const active = new Set<string>();
  const perParticipant = new RateLimiter(12, 60_000);
  const total = new RateLimiter(60, 60_000);

  server.on('upgrade', (request, socket, head) => {
    if (request.url?.split('?')[0] !== PATH) return;
    if (sockets.clients.size >= 32) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
    sockets.handleUpgrade(request, socket, head, client => sockets.emit('connection', client));
  });

  sockets.on('connection', (client: WebSocket) => {
    let upstream: WebSocket | undefined;
    let token: string | undefined;
    let finishing = false;
    let audioBytes = 0;
    const readyBy = setTimeout(() => fail('Speech connection timed out.'), 5000);
    const maximum = setTimeout(() => fail('Speech capture reached its time limit.'), 60_000);
    const membership = setInterval(() => {
      if (token && !admitted(token)) client.close(1008);
    }, 1000);

    function send(message: object) {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message));
    }
    function fail(message: string) {
      send({ type: 'error', message });
      client.close(1011);
    }
    client.on('error', () => client.terminate());
    client.on('close', () => {
      clearTimeout(readyBy);
      clearTimeout(maximum);
      clearInterval(membership);
      if (token) active.delete(token);
      upstream?.terminate();
    });
    client.on('message', (data, binary) => {
      if (upstream) {
        if (!token || !admitted(token)) { client.close(1008); return; }
        if (upstream.readyState !== WebSocket.OPEN || finishing) return;
        if (binary) {
          const audio = data as Buffer;
          audioBytes += audio.byteLength;
          if (audioBytes > MAX_AUDIO || upstream.bufferedAmount > MAX_BUFFER) {
            fail('Speech connection could not keep up.');
            return;
          }
          upstream.send(audio);
        } else if (data.toString() === 'finish') {
          finishing = true;
          upstream.send(JSON.stringify({ type: 'CloseStream' }));
        }
        return;
      }

      if (binary || data.toString().length > 6000) { client.close(1008); return; }
      let request: { token?: unknown; language?: unknown; terms?: unknown } | null;
      try { request = JSON.parse(data.toString()); } catch { client.close(1008); return; }
      const ticket = request?.token;
      if (typeof ticket !== 'string' || !admitted(ticket) || active.has(ticket) || active.size >= 12 ||
          !perParticipant.tryConsume(ticket, Date.now()) || !total.tryConsume('speech', Date.now())) {
        client.close(1008);
        return;
      }
      token = ticket;
      active.add(ticket);
      const language = typeof request?.language === 'string' && /^(en(?:-[A-Z]{2})?|hi)$/.test(request.language)
        ? request.language : 'en-IN';
      // Lower endpointing (450ms vs 850ms) shaves 400ms off voice submit latency while keeping full sentences intact.
      const params = new URLSearchParams({ model: 'nova-3', language, smart_format: 'true', interim_results: 'true', endpointing: '450', vad_events: 'true' });
      if (Array.isArray(request?.terms)) {
        const seen = new Set<string>();
        for (const term of request.terms) {
          if (typeof term !== 'string') continue;
          const clean = term.trim().slice(0, 48);
          const key = clean.toLowerCase();
          if (!clean || seen.has(key)) continue;
          seen.add(key);
          params.append('keyterm', clean);
          if (seen.size >= 80) break;
        }
      }
      upstream = connect('wss://api.deepgram.com/v1/listen?' + params, {
        headers: { Authorization: 'Token ' + key }, handshakeTimeout: 4500, maxPayload: MAX_BUFFER,
      });
      upstream.on('open', () => { clearTimeout(readyBy); send({ type: 'ready' }); });
      upstream.on('message', (payload, isBinary) => {
        if (isBinary || client.readyState !== WebSocket.OPEN) return;
        if (client.bufferedAmount > MAX_BUFFER) { client.terminate(); return; }
        client.send(payload.toString());
      });
      upstream.on('error', () => fail('Could not connect to Deepgram.'));
      upstream.on('close', (code) => {
        if (client.readyState !== WebSocket.OPEN) return;
        if (finishing && code === 1000) { send({ type: 'done' }); client.close(1000); }
        else fail('Deepgram disconnected.');
      });
    });
  });
  return { release: (token: string) => perParticipant.reset(token) };
}
