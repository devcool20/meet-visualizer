import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { expect, it, vi } from 'vitest';
import { config } from '../config.js';
import { createVaultService } from './service.js';

const fixture = vi.hoisted(() => ({ vaults: [] as { id: string; owner_id: string; name: string }[] }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { async getUser(token: string) {
      const user = token === 'account-a' || token === 'account-b'
        ? { id: token, email_confirmed_at: '2026-01-01T00:00:00Z' } : token === 'guest-a' ? { id: token, is_anonymous: true }
          : token === 'unverified' ? { id: token, is_anonymous: false } : null;
      return { data: { user }, error: null };
    } },
    from(table: string) {
      if (table !== 'knowledge_vaults') throw new Error('Unexpected access to ' + table);
      let rows = fixture.vaults;
      return {
        select() { return this; },
        eq(field: 'id' | 'owner_id', value: string) { rows = rows.filter(row => row[field] === value); return this; },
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
    seated = false;
    expect((await request('/meeting/answer', 'account-a', host, { vaultId: owned, question: 'Q3?' }, 'POST')).status).toBe(403);
  } finally {
    listener.close();
    [config.supabaseUrl, config.supabaseServiceRoleKey] = prior;
    vi.unstubAllEnvs();
  }
});
