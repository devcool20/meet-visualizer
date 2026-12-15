import { afterEach, describe, expect, it, vi } from 'vitest';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { config } from '../config.js';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import type { AuthProvider } from '../auth/supabase.js';
import { createVaultService } from '../vaults/service.js';
import { createCardsRouter } from '../routes/cards.js';
import { createUserRouter } from '../routes/user.js';
import { createDriveRouter } from '../routes/drive.js';
import { createAiKeysRouter } from '../routes/ai-keys.js';
import { createGenerateCardRouter } from '../routes/generate-card.js';
import type { Store } from '../db/types.js';
import type { DriveDocsAggregator } from '../drive/aggregator.js';
import type { Encryptor } from '../util/encryption.js';
import type { CardGenerator } from '../generation/card-generator.js';

const capturedEvents = vi.hoisted(() => [] as { distinctId: string; event: string; properties?: Record<string, unknown> }[]);
const clerkMocks = vi.hoisted(() => ({
  verifyToken: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('@clerk/backend', () => ({
  verifyToken: clerkMocks.verifyToken,
  createClerkClient: () => ({ users: { getUser: clerkMocks.getUser } }),
}));

vi.mock('posthog-node', () => ({
  PostHog: class MockPostHog {
    capture(payload: { distinctId: string; event: string; properties?: Record<string, unknown> }) {
      capturedEvents.push(payload);
    }
    async shutdown() {}
  },
}));

const vaultFixture = vi.hoisted(() => ({ vaults: [] as { id: string; owner_id: string; name: string }[] }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      async getUser() {
        return { data: { user: null }, error: new Error('supabase auth unused when Clerk is active') };
      },
    },
    from(table: string) {
      if (table !== 'knowledge_vaults') throw new Error('Unexpected table: ' + table);
      let rows = vaultFixture.vaults;
      return {
        select() { return this; },
        eq(field: 'id' | 'owner_id', value: string) { rows = rows.filter((r) => r[field] === value); return this; },
        async maybeSingle() { const r = rows[0]; return { data: r ? { id: r.id, name: r.name } : null, error: null }; },
        async order() { return { data: rows.map((r) => ({ id: r.id, name: r.name })), error: null }; },
      };
    },
  }),
}));

describe('Clerk auth + vault binding + PostHog engine tracking', () => {
  const prevSecret = config.clerkSecretKey;
  const prevJwt = config.clerkJwtKey;
  const prevLocal = config.isLocal;
  const prevSupaUrl = config.supabaseUrl;
  const prevSupaKey = config.supabaseServiceRoleKey;
  const prevPhKey = config.posthogKey;

  afterEach(() => {
    config.clerkSecretKey = prevSecret;
    config.clerkJwtKey = prevJwt;
    config.isLocal = prevLocal;
    config.supabaseUrl = prevSupaUrl;
    config.supabaseServiceRoleKey = prevSupaKey;
    config.posthogKey = prevPhKey;
    capturedEvents.length = 0;
    clerkMocks.verifyToken.mockReset();
    clerkMocks.getUser.mockReset();
    vi.unstubAllEnvs();
  });

  it('ClerkAuthProvider verifies token and enriches email/name via Clerk user lookup', async () => {
    const { ClerkAuthProvider } = await import('../auth/clerk.js');
    clerkMocks.verifyToken.mockResolvedValueOnce({ sub: 'user_2clerkHost' });
    clerkMocks.getUser.mockResolvedValueOnce({
      primaryEmailAddressId: 'email_1',
      emailAddresses: [{ id: 'email_1', emailAddress: 'host@orumi.live' }],
      firstName: 'Mira',
      lastName: 'Sharma',
      username: null,
    });

    const provider = new ClerkAuthProvider({ secretKey: 'sk_test_123' });
    const user = await provider.verifyAccessToken('jwt.token.here');
    expect(user).toEqual({ id: 'user_2clerkHost', email: 'host@orumi.live', name: 'Mira Sharma' });
  });

  it('requireAuth enforces Clerk tokens even when STASH_LOCAL=1 is active', async () => {
    config.isLocal = true;
    config.clerkSecretKey = 'sk_test_123';
    const provider: AuthProvider = {
      async verifyAccessToken(jwt) {
        return jwt === 'valid-clerk-jwt' ? { id: 'user_2abc', email: 'a@orumi.live', name: 'A' } : null;
      },
    };
    const app = express();
    app.get('/protected', requireAuth(provider), (req: AuthedRequest, res) => {
      res.json({ user: req.user });
    });
    const listener = app.listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const port = (listener.address() as { port: number }).port;
      const missing = await fetch(`http://127.0.0.1:${port}/protected`);
      expect(missing.status).toBe(401);

      const bad = await fetch(`http://127.0.0.1:${port}/protected`, {
        headers: { Authorization: 'Bearer bad-jwt' },
      });
      expect(bad.status).toBe(401);

      const good = await fetch(`http://127.0.0.1:${port}/protected`, {
        headers: { Authorization: 'Bearer valid-clerk-jwt' },
      });
      expect(good.status).toBe(200);
      expect(await good.json()).toEqual({ user: { id: 'user_2abc', email: 'a@orumi.live', name: 'A' } });
    } finally {
      listener.close();
    }
  });

  it('vault service scopes vaults to verified Clerk host IDs', async () => {
    config.clerkSecretKey = 'sk_test_123';
    config.supabaseUrl = 'https://example.supabase.co';
    config.supabaseServiceRoleKey = 'test-secret';
    vi.stubEnv('STASH_VAULTS_ENABLED', '1');

    const hostVault = randomUUID();
    const otherVault = randomUUID();
    vaultFixture.vaults = [
      { id: hostVault, owner_id: 'user_2host', name: 'Board Deck' },
      { id: otherVault, owner_id: 'user_2other', name: 'Private' },
    ];

    const authProvider: AuthProvider = {
      async verifyAccessToken(jwt) {
        if (jwt === 'host-jwt') return { id: 'user_2host', email: 'host@orumi.live', name: 'Host' };
        if (jwt === 'other-jwt') return { id: 'user_2other', email: 'other@orumi.live', name: 'Other' };
        return null;
      },
    };

    const seat = randomUUID();
    const service = createVaultService((s) => s === seat, authProvider);
    const app = express();
    app.use(express.json());
    app.use('/api/vaults', service.router);
    const listener = app.listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const port = (listener.address() as { port: number }).port;
      const base = `http://127.0.0.1:${port}/api/vaults`;

      const listRes = await fetch(base, { headers: { Authorization: 'Bearer host-jwt' } });
      expect(listRes.status).toBe(200);
      expect(await listRes.json()).toEqual([{ id: hostVault, name: 'Board Deck' }]);

      const crossRes = await fetch(`${base}/meeting/selection`, {
        method: 'PUT',
        headers: { Authorization: 'Bearer host-jwt', 'x-stash-vault-seat': seat, 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaultId: otherVault }),
      });
      expect(crossRes.status).toBe(404);

      const bindRes = await fetch(`${base}/meeting/selection`, {
        method: 'PUT',
        headers: { Authorization: 'Bearer host-jwt', 'x-stash-vault-seat': seat, 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaultId: hostVault }),
      });
      expect(bindRes.status).toBe(200);
    } finally {
      listener.close();
    }
  });

  it('generate-card captures PostHog card_generated with forwarded X-PostHog-Distinct-Id or Clerk user id', async () => {
    const { __resetAnalyticsForTest } = await import('../analytics/posthog.js');
    __resetAnalyticsForTest();
    config.posthogKey = 'phc_test_key';
    config.clerkSecretKey = 'sk_test_123';

    const fakeGenerator = {
      async generate() {
        return {
          kind: 'ok' as const,
          card: {
            v: 1 as const,
            id: 'c1',
            revision: 1,
            title: 'Revenue',
            blocks: [{ kind: 'bar_chart' as const, series: [{ label: 'Q3', value: 154 }] }],
          },
          provider: 'bedrock' as const,
          model: 'qwen',
          fromCache: false,
          grounded: true,
        };
      },
    } as unknown as CardGenerator;

    const authProvider: AuthProvider = {
      async verifyAccessToken(jwt) {
        return jwt === 'clerk-jwt' ? { id: 'user_2ph', email: 'u@orumi.live', name: 'U' } : null;
      },
    };

    const app = express();
    app.use(express.json());
    app.use(createGenerateCardRouter(authProvider, fakeGenerator));
    const listener = app.listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const port = (listener.address() as { port: number }).port;

      const demoRes = await fetch(`http://127.0.0.1:${port}/api/demo/generate-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-PostHog-Distinct-Id': 'anon_utm_123' },
        body: JSON.stringify({ transcript: 'What was Q3 revenue?' }),
      });
      expect(demoRes.status).toBe(200);

      const roomRes = await fetch(`http://127.0.0.1:${port}/api/ai/generate-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer clerk-jwt' },
        body: JSON.stringify({ transcript: 'What was Q3 revenue?', context: 'meeting' }),
      });
      expect(roomRes.status).toBe(200);

      expect(capturedEvents).toHaveLength(2);
      expect(capturedEvents[0]).toMatchObject({
        distinctId: 'anon_utm_123',
        event: 'card_generated',
        properties: { mode: 'demo', has_chart: true, source_used: 'bedrock' },
      });
      expect(capturedEvents[1]).toMatchObject({
        distinctId: 'user_2ph',
        event: 'card_generated',
        properties: { mode: 'room', has_chart: true, source_used: 'grounded' },
      });
    } finally {
      listener.close();
      __resetAnalyticsForTest();
    }
  });

  it('path-scoped routers never leak requireAuth onto public /api/demo/generate-card', async () => {
    const { __resetAnalyticsForTest } = await import('../analytics/posthog.js');
    __resetAnalyticsForTest();
    config.clerkSecretKey = 'sk_test_123';
    config.posthogKey = 'phc_test_key';

    const fakeGenerator = {
      async generate() {
        return {
          kind: 'ok' as const,
          card: { v: 1 as const, id: 'demo1', revision: 1, title: 'Hexagon', blocks: [] },
          provider: 'bedrock' as const,
          model: 'qwen',
          fromCache: false,
          grounded: false,
        };
      },
    } as unknown as CardGenerator;

    const authProvider: AuthProvider = {
      async verifyAccessToken() {
        return null;
      },
    };
    const fakeStore = {} as Store;
    const fakeDrive = {} as DriveDocsAggregator;
    const fakeEncryptor = {} as Encryptor;

    const app = express();
    app.use(express.json());
    app.use(createCardsRouter(fakeStore, authProvider));
    app.use(createUserRouter(fakeStore, authProvider));
    app.use(createDriveRouter(fakeDrive, authProvider));
    app.use(createAiKeysRouter(fakeStore, authProvider, fakeEncryptor));
    app.use(createGenerateCardRouter(authProvider, fakeGenerator));

    const listener = app.listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const port = (listener.address() as { port: number }).port;

      const cardsRes = await fetch(`http://127.0.0.1:${port}/api/cards`);
      expect(cardsRes.status).toBe(401);

      const demoRes = await fetch(`http://127.0.0.1:${port}/api/demo/generate-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-PostHog-Distinct-Id': 'anon_utm_456' },
        body: JSON.stringify({ transcript: 'Draw a hexagon' }),
      });
      expect(demoRes.status).toBe(200);
      expect(capturedEvents).toHaveLength(1);
      expect(capturedEvents[0]).toMatchObject({ distinctId: 'anon_utm_456', event: 'card_generated' });
    } finally {
      listener.close();
      __resetAnalyticsForTest();
    }
  });
});
