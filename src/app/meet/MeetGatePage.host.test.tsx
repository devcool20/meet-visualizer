import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/app/auth/AuthContext';
import { __setTestEnv } from '@/lib/env';
import MeetGatePage from './MeetGatePage';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function LocationProbe() {
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? '';
  return createElement('div', { 'data-testid': 'route' }, `${loc.pathname}${loc.search}|from=${from}`);
}

describe('MeetGatePage host vs guest flow with Clerk enabled', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    __setTestEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_123' });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    __setTestEnv(null);
  });

  function renderGate(authValue: AuthContextValue) {
    act(() => {
      root!.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/meet'] },
          createElement(
            AuthContext.Provider,
            { value: authValue },
            createElement(
              Routes,
              null,
              createElement(Route, { path: '/meet', element: createElement(MeetGatePage) }),
              createElement(Route, { path: '/login', element: createElement(LocationProbe) }),
              createElement(Route, { path: '/meet/:code', element: createElement(LocationProbe) }),
            ),
          ),
        ),
      );
    });
  }

  it('redirects signed-out users to /login before hosting a meeting, while letting guests join by code', () => {
    renderGate({
      status: 'signed-out',
      session: null,
      signInWithGoogle: async () => {},
      signOut: async () => {},
      getAccessToken: async () => null,
    });

    const hostBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sign in to start a meeting'),
    );
    expect(hostBtn).toBeTruthy();
    expect(container!.querySelector('header.flow-header a[href="/dashboard"]')).toBeNull();
    expect(container!.querySelector('header.flow-header button.theme-toggle')).not.toBeNull();

    act(() => {
      hostBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container!.textContent).toMatch(/^\/login\|from=\/meet\/[a-z0-9-]+\?host=1$/);
  });

  it('allows a signed-in Clerk user to create a meeting directly as host', () => {
    renderGate({
      status: 'signed-in',
      session: {
        accessToken: 'jwt',
        user: { id: 'user_2host', email: 'host@orumi.live', name: 'Host' },
      },
      signInWithGoogle: async () => {},
      signOut: async () => {},
      getAccessToken: async () => 'jwt',
    });

    const hostBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('New meeting'),
    );
    expect(hostBtn).toBeTruthy();
    expect(container!.querySelector('header.flow-header a[href="/dashboard"]')?.textContent).toContain('Dashboard');

    act(() => {
      hostBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container!.textContent).toMatch(/^\/meet\/[a-z0-9-]+\?host=1\|from=$/);
  });

  it('keeps New meeting interactive during auth loading when signed-in hint is set', () => {
    localStorage.setItem('orumi:signed-in', '1');
    try {
      renderGate({
        status: 'loading',
        session: null,
        signInWithGoogle: async () => {},
        signOut: async () => {},
        getAccessToken: async () => null,
      });

      const hostBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('New meeting'),
      );
      expect(hostBtn).toBeTruthy();
      expect(hostBtn!.disabled).toBe(false);
    } finally {
      localStorage.removeItem('orumi:signed-in');
    }
  });

  it('blocks signed-out users from joining a non-existent 11-letter code', async () => {
    __setTestEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_123', VITE_STASH_API_URL: 'https://engine.example', VITE_STASH_MOCK: '0' });
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 404,
      text: async () => '{"code":"abc-efgj-pqrt","exists":false}',
    } as unknown as Response)));

    try {
      renderGate({
        status: 'signed-out',
        session: null,
        signInWithGoogle: async () => {},
        signOut: async () => {},
        getAccessToken: async () => null,
      });

      const input = container!.querySelector<HTMLInputElement>('#room-code')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      act(() => {
        setter.call(input, 'abc-efgj-pqrt');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const form = container!.querySelector('form')!;
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });

      expect(container!.querySelector('[role="alert"]')?.textContent).toMatch(/No active meeting found/i);
      expect(container!.querySelector('[data-testid="route"]')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
