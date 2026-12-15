import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/app/auth/AuthContext';
import { __setTestEnv } from '@/lib/env';
import { clearDashboardCaches } from '@/lib/dashboard-cache';
import {
  clearVaultSessionCaches,
  preloadVaultsAndFirstDocs,
  renameVaultInCache,
} from '@/lib/vaults';
import VaultsPage from './VaultsPage';
import { DashboardShell } from './DashboardShell';
import SettingsPage from './SettingsPage';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

async function flush() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe('VaultsPage caching and DashboardShell setup cleanup', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  let fetchSpy: ReturnType<typeof vi.fn>;

  const authValue: AuthContextValue = {
    status: 'signed-in',
    session: {
      accessToken: 'clerk-jwt',
      user: { id: 'user_cache_test', email: 'host@orumi.live', name: 'Host' },
    },
    signInWithGoogle: async () => {},
    signOut: async () => {},
    getAccessToken: async () => 'clerk-jwt',
  };

  beforeEach(() => {
    window.sessionStorage.clear();
    clearDashboardCaches();
    clearVaultSessionCaches();
    __setTestEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_cache' });

    fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/me/bootstrap')) {
        return new Response(
          JSON.stringify({
            user: {
              id: 'user_cache_test',
              email: 'host@orumi.live',
              name: 'Host',
              createdAt: '',
              settings: {
                sensitivity: 'balanced',
                position: 'auto',
                reducedMotion: false,
                storeSnippets: false,
                triggerMode: 'hold-to-talk',
              },
            },
            seeded: false,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/me/ai-provider')) {
        return new Response(
          JSON.stringify({ provider: { source: 'none', provider: null, serverKeyAvailable: false } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/vaults') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify([{ id: 'vault-1', name: 'Research' }]), { status: 200 });
      }
      if (url.endsWith('/api/vaults') && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body || '{}')) as { name?: string };
        return new Response(JSON.stringify({ id: 'vault-2', name: parsed.name || 'Created' }), { status: 201 });
      }
      if (url.endsWith('/api/vaults/vault-1/documents')) {
        return new Response(JSON.stringify([{ id: 'doc-1', name: 'Q3.pdf', status: 'ready', error: null }]), { status: 200 });
      }
      if (url.endsWith('/api/vaults/vault-2/documents')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    clearDashboardCaches();
    clearVaultSessionCaches();
    __setTestEnv(null);
  });

  function renderVaults() {
    act(() => {
      root!.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard'] },
          createElement(
            AuthContext.Provider,
            { value: authValue },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/dashboard',
                element: createElement(DashboardShell, null, createElement(VaultsPage)),
              }),
            ),
          ),
        ),
      );
    });
  }

  it('loads vaults and documents only once per owner session and updates cleanly when state changes', async () => {
    renderVaults();
    await flush();

    expect(container!.textContent).toContain('Research');
    expect(container!.textContent).toContain('Q3.pdf');
    expect(container!.textContent).not.toContain('Finish setting up');
    expect(container!.textContent).not.toContain('Install the extension');
    expect(container!.querySelector('[data-testid="extension-status-chip"]')).toBeNull();

    const directoryCallsAfterFirstLoad = fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/api/vaults') && (!i?.method || i.method === 'GET')).length;
    const docCallsAfterFirstLoad = fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/vaults/vault-1/documents')).length;
    expect(directoryCallsAfterFirstLoad).toBe(1);
    expect(docCallsAfterFirstLoad).toBe(1);

    // Unmount and revisit Vaults (e.g. after switching tabs to Integrations and back)
    act(() => {
      root!.unmount();
    });
    root = createRoot(container!);
    renderVaults();
    await flush();

    // Must render cached state immediately with ZERO repeated network fetches
    expect(container!.textContent).toContain('Research');
    expect(container!.textContent).toContain('Q3.pdf');
    expect(container!.textContent).not.toContain('Loading vaults');

    const directoryCallsAfterRevisit = fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/api/vaults') && (!i?.method || i.method === 'GET')).length;
    const docCallsAfterRevisit = fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/vaults/vault-1/documents')).length;
    expect(directoryCallsAfterRevisit).toBe(1);
    expect(docCallsAfterRevisit).toBe(1);

    // Renaming updates cache without re-fetching on next mount
    renameVaultInCache('user_cache_test', 'vault-1', 'Board Deck');
    act(() => {
      root!.unmount();
    });
    root = createRoot(container!);
    renderVaults();
    await flush();
    expect(container!.textContent).toContain('Board Deck');
    expect(fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/api/vaults') && (!i?.method || i.method === 'GET')).length).toBe(1);
  });

  it('uses background-preloaded vaults immediately and skips redundant GET /api/me on Settings', async () => {
    preloadVaultsAndFirstDocs('user_cache_test', authValue.getAccessToken);
    await flush();

    renderVaults();
    await flush();

    // Background preload already populated vaults + first vault docs before mount.
    expect(container!.textContent).toContain('Research');
    expect(container!.textContent).toContain('Q3.pdf');
    expect(fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/api/vaults') && (!i?.method || i.method === 'GET')).length).toBe(1);
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/vaults/vault-1/documents')).length).toBe(1);

    // SettingsPage reuses user seeded from bootstrap() without firing an extra GET /api/me.
    act(() => {
      root!.unmount();
    });
    root = createRoot(container!);
    act(() => {
      root!.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard/settings'] },
          createElement(
            AuthContext.Provider,
            { value: authValue },
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/dashboard/settings',
                element: createElement(SettingsPage),
              }),
            ),
          ),
        ),
      );
    });
    await flush();
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/me')).length).toBe(0);
  });
});
