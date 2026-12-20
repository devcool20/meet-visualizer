import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { expect, it, vi } from 'vitest';
import { pageExtractionSchema } from './visual.js';
import { config } from '../config.js';
import { createVaultService, indexingFailure } from './service.js';

const fixture = vi.hoisted(() => ({ vaults: [] as { id: string; owner_id: string; name: string }[], vision: vi.fn(), search: vi.fn() }));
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
      if (table === 'vault_documents') return {
        select() { return this; }, eq() { return this; }, in() { return this; },
        async limit() { return { data: [], error: null }; },
      };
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
    expect(fixture.search).toHaveBeenCalledWith('search_vault', expect.objectContaining({ owner_key: 'account-a', vault_key: owned, question: 'quarterly revenue' }));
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
