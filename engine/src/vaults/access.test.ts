import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { expect, it, vi } from 'vitest';
import { pageExtractionSchema } from './visual.js';
import { marker } from './gemini.js';
import { config } from '../config.js';
import { createVaultService, indexingFailure } from './service.js';

const fixture = vi.hoisted(() => ({ vaults: [] as { id: string; owner_id: string; name: string }[],
  archives: [] as { id: string; owner_id: string; name: string }[],
  documents: [] as { id: string; name: string; status: string }[],
  evidence: [] as { id: number; document_id: string; location: string; content: string; artifact_type: string }[], vision: vi.fn(), search: vi.fn() }));
vi.mock('./hosted.js', async importOriginal => ({ ...await importOriginal<typeof import('./hosted.js')>(), extractVisionStructured: fixture.vision }));
vi.mock('./gemini.js', async importOriginal => ({ ...await importOriginal<typeof import('./gemini.js')>(), embed: vi.fn(async () => null) }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: fixture.search,
    auth: { async getUser(token: string) {
      const user = token === 'account-a' || token === 'account-b'
        ? { id: token, email_confirmed_at: '2026-01-01T00:00:00Z' } : token === 'guest-a' ? { id: token, is_anonymous: true }
          : token === 'unverified' ? { id: token, is_anonymous: false } : null;
      return { data: { user }, error: null };
    } },
    from(table: string) {
      if (table === 'vault_documents' || table === 'vault_evidence') {
        let rows: object[] = table === 'vault_documents' ? fixture.documents : fixture.evidence;
        function filter(field: string, values: unknown[]) {
          rows = rows.filter(row => !(field in row) || values.includes((row as Record<string, unknown>)[field]));
        }
        return {
          select() { return this; },
          eq(field: string, value: unknown) { filter(field, [value]); return this; },
          in(field: string, values: unknown[]) { filter(field, values); return this; },
          order() { return this; },
          async limit(take: number) { return { data: rows.slice(0, take), error: null }; },
          then(resolve: (result: object) => void) { resolve({ data: rows, error: null }); },
        };
      }
      if (table === 'meeting_archives') {
        let rows = fixture.archives;
        let name: string | undefined;
        let deleting = false;
        return {
          select() { return this; },
          eq(field: 'id' | 'owner_id', value: string) { rows = rows.filter(row => row[field] === value); return this; },
          update(value: { name: string }) { name = value.name; return this; },
          delete() { deleting = true; return this; },
          order() { return this; },
          async limit() { return { data: rows, error: null }; },
          async maybeSingle() {
            if (rows[0] && name) rows[0].name = name;
            return { data: rows[0] ?? null, error: null };
          },
          then(resolve: (result: object) => void) {
            if (deleting) fixture.archives = fixture.archives.filter(row => !rows.includes(row));
            resolve({ error: null });
          },
        };
      }
      if (table !== 'knowledge_vaults') throw new Error('Unexpected access to ' + table);
      let rows = fixture.vaults;
      let update: { name: string } | undefined;
      let deleting = false;
      return {
        select() { return this; },
        eq(field: 'id' | 'owner_id', value: string) { rows = rows.filter(row => row[field] === value); return this; },
        update(value: { name: string }) { update = value; return this; },
        delete() { deleting = true; return this; },
        then(resolve: (result: object) => void) {
          if (deleting) fixture.vaults = fixture.vaults.filter(v => !rows.includes(v));
          resolve({ error: null });
        },
        async single() {
          if (update) Object.assign(rows[0], update);
          return { data: rows[0], error: null };
        },
        async maybeSingle() { return { data: rows[0] ?? null, error: null }; },
        async order() { return { data: rows, error: null }; },
      };
    },
  }),
}));

it('uses verified identities and isolates anonymous workspaces and rejects cross-account and expired host access', async () => {
  const owned = randomUUID();
  const privateOther = randomUUID();
  fixture.vaults = [{ id: owned, owner_id: 'account-a', name: 'Performance' },
    { id: privateOther, owner_id: 'account-b', name: 'Product' }];
  const prior = [config.supabaseUrl, config.supabaseServiceRoleKey];
  config.supabaseUrl = 'https://example.supabase.co';
  config.supabaseServiceRoleKey = 'test-secret';
  vi.stubEnv('STASH_VAULTS_ENABLED', '1');
  const host = randomUUID();
  let seated = true;
  const service = createVaultService(seat => seated && seat === host);
  const app = express();
  app.use(express.json());
  app.use('/api/vaults', service.router);
  const listener = app.listen(0, '127.0.0.1');
  try {
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const request = (path: string, token?: string, seat?: string, body?: object, method = body ? 'PUT' : 'GET') => fetch(
      'http://127.0.0.1:' + address.port + '/api/vaults' + path,
      { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(seat ? { 'x-stash-vault-seat': seat } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) },
    );
    expect((await request('')).status).toBe(401);
    expect((await request('', 'local-dev-token')).status).toBe(401);
    expect((await request('', 'unverified')).status).toBe(401);
    expect(await (await request('', 'guest-a')).json()).toEqual([]);
    expect((await request('/' + owned + '/documents', 'guest-a')).status).toBe(404);
    expect((await (await request('', 'account-b')).json()).map((row: { id: string }) => row.id)).toEqual([privateOther]);
    expect((await request('/meeting/selection', 'account-a', randomUUID(), { vaultId: owned })).status).toBe(403);
    expect((await request('/meeting/selection', 'account-a', host, { vaultId: privateOther })).status).toBe(404);
    expect((await request('/meeting/selection', 'account-a', host, { vaultId: owned })).status).toBe(200);
    expect((await request('/meeting/selection', 'account-b', host, { vaultId: privateOther })).status).toBe(403);
    expect((await request('/meeting/answer', 'account-a', host, { vaultId: privateOther, question: 'Q3?' }, 'POST')).status).toBe(409);
    expect((await request('/meeting/screen-answer', undefined, host, { image: '/9j/AA==' }, 'POST')).status).toBe(401);
    expect((await request('/meeting/screen-answer', 'account-a', host, { image: '/9j/AA==', vaultId: privateOther }, 'POST')).status).toBe(409);
    expect(fixture.vision).not.toHaveBeenCalled();
    fixture.vision.mockResolvedValueOnce({ json: { title: 'Revenue', answer: 'The chart shows revenue.', terms: 'quarterly revenue' } })
      .mockResolvedValueOnce({ json: { sourceIndex: 0, contextQuote: 'Q3 revenue is subscription revenue.' } });
    fixture.search.mockResolvedValueOnce({ error: null, data: [{ id: -8, name: 'Finance report', location: 'Page 2', content: 'Q3 revenue is subscription revenue.' }] });
    const screen = await request('/meeting/screen-answer', 'account-a', host, { image: '/9j/AA==', vaultId: owned }, 'POST');
    expect(screen.status).toBe(200);
    expect(await screen.json()).toMatchObject({ visibility: 'private', blocks: [{ kind: 'text', paragraphs: ['The chart shows revenue.', 'From Finance report, Page 2: Q3 revenue is subscription revenue.'] }] });
    expect(fixture.search).toHaveBeenCalledWith('search_vault_v2', expect.objectContaining({
      owner_key: 'account-a',
      vault_key: owned,
      question: 'quarterly revenue',
      expected_embed_model: 'gemini-embedding-2',
    }));
    expect(fixture.vision.mock.calls[1]?.[0].prompt).toContain('Q3 revenue is subscription revenue.');
    expect((await request('/' + privateOther, 'account-a', undefined, { name: 'Mine' }, 'PATCH')).status).toBe(404);
    expect((await request('/' + privateOther, 'account-a', undefined, undefined, 'DELETE')).status).toBe(404);
    expect((await request('/' + owned, 'account-a', undefined, { name: '  ' }, 'PATCH')).status).toBe(400);
    const renamed = await request('/' + owned, 'account-a', undefined, { name: '  Reports  ' }, 'PATCH');
    expect((await renamed.json()).name).toBe('Reports');
    expect((await request('/' + owned, 'account-a', undefined, undefined, 'DELETE')).status).toBe(204);
    expect(fixture.vaults.map(v => v.id)).toEqual([privateOther]);
    seated = false;
    expect((await request('/meeting/answer', 'account-a', host, { vaultId: owned, question: 'Q3?' }, 'POST')).status).toBe(403);
  } finally {
    listener.close();
    [config.supabaseUrl, config.supabaseServiceRoleKey] = prior;
    vi.unstubAllEnvs();
  }
});

it('identifies indexing failures without exposing provider messages or SQL details', () => {
  expect(indexingFailure(new Error('Gemini HTTP 429: private data'), 'embedding')).toContain('rate limit (429)');
  expect(indexingFailure({ code: '57014', message: 'private data' }, 'saving')).toBe('Saving the index timed out. Retry to resume.');
  expect(indexingFailure(new Error('Invalid vision extraction on page 4'), 'vision')).toContain('page 4');
  expect(indexingFailure(new Error('private data'), 'downloading')).not.toContain('private data');
});

it('preserves reported chart values while skipping gaps between actuals and forecasts', () => {
  const page = pageExtractionSchema.parse({ figures: [{ series: [
    { name: 'Actual', points: [{ label: 'Q3', value: '4.25' }, { label: 'Q4', value: null }] },
    { name: 'Forecast', points: [{ label: 'Q3' }, { label: 'Q4', value: 0 }] },
  ] }] });
  expect(page.figures[0].series.map(s => s.points)).toEqual([
    [{ label: 'Q3', value: 4.25 }], [{ label: 'Q4', value: 0 }],
  ]);
  expect(pageExtractionSchema.safeParse({ figures: [{ series: [
    { name: 'Actual', points: [{ label: 'Q3', value: 'unknown' }] },
  ] }] }).success).toBe(false);
});

it('restricts saved meeting reads, rename and deletion to the archive owner', async () => {
  const id = '1a2b3c4d5e6f7890';
  fixture.archives = [{ id, owner_id: 'account-a', name: '2026-12-20 · Product' }];
  const prior = [config.supabaseUrl, config.supabaseServiceRoleKey] as const;
  config.supabaseUrl = 'https://example.supabase.co';
  config.supabaseServiceRoleKey = 'test-secret';
  vi.stubEnv('STASH_VAULTS_ENABLED', '1');
  const router = createVaultService(() => false).router;
  const listener = express().use(express.json()).use(router).listen(0, '127.0.0.1');
  try {
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const request = (owner: string, method = 'GET', path = '/' + id) =>
      fetch('http://127.0.0.1:' + address.port + '/archives' + path, {
        method,
        headers: { authorization: 'Bearer ' + owner, 'content-type': 'application/json' },
        body: method === 'PATCH' ? JSON.stringify({ name: 'Renamed meeting' }) : undefined,
      });
    expect(await (await request('account-b', 'GET', '')).json()).toEqual([]);
    expect((await request('account-b')).status).toBe(404);
    expect((await request('account-b', 'PATCH')).status).toBe(404);
    await request('account-b', 'DELETE');
    expect((await request('account-a')).status).toBe(200);
    expect(await (await request('account-a', 'PATCH')).json()).toMatchObject({ name: 'Renamed meeting' });
    await request('account-a', 'DELETE');
    expect((await request('account-a')).status).toBe(404);
  } finally {
    listener.close();
    [config.supabaseUrl, config.supabaseServiceRoleKey] = prior;
    vi.unstubAllEnvs();
  }
});

it('uses the selected vault and remembers document focus through fast answers and subject switches', async () => {
  const vault = randomUUID(), seat = randomUUID(), deck = randomUUID(), other = randomUUID();
  fixture.vaults = [{ id: vault, owner_id: 'account-a', name: 'Sales materials' }];
  fixture.documents = [{ id: deck, name: 'harborpitchdeck-12345.pdf', status: 'ready' },
    { id: other, name: 'Training guide.pdf', status: 'ready' }];
  fixture.evidence = [
    ['Problem', 'Small ports lose scheduling time when arrivals change.'],
    ['Solution', 'A shared booking tool coordinates cargo arrivals and departures.'],
    ['Rollout', 'Two regional ports will pilot the booking system before expansion.'],
  ].map(([heading, content], i) => ({ id: i + 1, document_id: deck, artifact_type: 'text_passage',
    location: `Page ${i + 1} · ${heading}` + marker, content }));
  const prior = [config.supabaseUrl, config.supabaseServiceRoleKey] as const;
  config.supabaseUrl = 'https://example.supabase.co';
  config.supabaseServiceRoleKey = 'test-secret';
  vi.stubEnv('STASH_VAULTS_ENABLED', '1');
  const listener = express().use(express.json()).use(createVaultService(key => key === seat).router).listen(0, '127.0.0.1');
  try {
    await once(listener, 'listening');
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    const ask = async (question: string, documentIds?: string[]) => {
      const response = await fetch('http://127.0.0.1:' + address.port + '/meeting/answer', {
        method: 'POST',
        headers: { authorization: 'Bearer account-a', 'content-type': 'application/json', 'x-stash-vault-seat': seat },
        body: JSON.stringify({ question, vaultId: vault, documentIds }),
      });
      expect(response.status).toBe(200);
      return response.json();
    };
    expect((await ask('Explain this vault.')).card.title).toBe('Sales materials');
    const filename = await ask('What is the name of the document?', [other]);
    expect(filename.card.blocks[0]).toEqual({ kind: 'text', paragraphs: ['Training guide.pdf'] });
    expect((await ask('Explain it.')).card.title).toBe('Training guide.pdf');
    expect((await ask('What is this document about? Please explain me in simple words.')).card.title).toBe('Training guide.pdf');
    const otherFilename = await ask('What is the filename?', [deck]);
    expect(otherFilename.card.blocks[0]).toEqual({ kind: 'text', paragraphs: ['harborpitchdeck-12345.pdf'] });
    expect((await ask('Explain.')).sources[0].name).toBe('harborpitchdeck-12345.pdf');
    expect((await ask('Explain the Harbor pitch deck.')).sources[0].name).toBe('harborpitchdeck-12345.pdf');
    expect((await ask('What is this document about?')).sources[0].name).toBe('harborpitchdeck-12345.pdf');
    expect((await ask('What is this document about?', [other])).card.title).toBe('Training guide.pdf');
    expect((await ask('No. I asked you about what is this sales document about.', [other])).card.title).toBe('Training guide.pdf');
    expect((await ask('What is this document about?')).card.title).toBe('Training guide.pdf');
    expect((await ask('Explain the Harbor pitch deck.')).sources[0].name).toBe('harborpitchdeck-12345.pdf');
    expect((await ask('What is this document about?')).sources[0].name).toBe('harborpitchdeck-12345.pdf');
  } finally {
    listener.close();
    fixture.documents = [];
    fixture.evidence = [];
    [config.supabaseUrl, config.supabaseServiceRoleKey] = prior;
    vi.unstubAllEnvs();
  }
});
