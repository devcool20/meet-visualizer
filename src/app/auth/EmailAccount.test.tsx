import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { __setTestEnv } from '@/lib/env';
import { AuthContext, type AuthContextValue } from './AuthContext';
import EmailAccount from './EmailAccount';

vi.mock('@clerk/react', () => ({
  ClerkLoading: ({ children }: { children: ReactNode }) => children,
  ClerkLoaded: ({ children }: { children: ReactNode }) => children,
  ClerkFailed: () => null,
  SignIn: () => createElement('div', { 'data-testid': 'clerk-signin' }, 'Clerk SignIn'),
  SignUp: () => createElement('div', { 'data-testid': 'clerk-signup' }, 'Clerk SignUp'),
}));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

describe('EmailAccount split Orumi login & signup UI', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    __setTestEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_orumi' });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    __setTestEnv(null);
  });

  function renderAuth(mode: 'login' | 'signup') {
    const value: AuthContextValue = {
      status: 'signed-out',
      session: null,
      signInWithGoogle: async () => {},
      signOut: async () => {},
      getAccessToken: async () => null,
    };
    act(() => {
      root!.render(
        createElement(
          MemoryRouter,
          { initialEntries: [mode === 'signup' ? '/signup' : '/login'] },
          createElement(
            AuthContext.Provider,
            { value },
            createElement(EmailAccount, { mode }),
          ),
        ),
      );
    });
  }

  it('places the Orumi elephant on the left and the Clerk SignIn card on the right without a wrapper box or eyebrow', () => {
    renderAuth('login');

    const main = container!.querySelector('main.entry-layout');
    expect(main).not.toBeNull();
    const children = Array.from(main!.children);
    expect(children).toHaveLength(2);
    expect(children[0].className).toContain('entry-intro');
    expect(children[0].querySelector('.flow-eyebrow')).toBeNull();
    expect(children[0].querySelector('.orumi-auth-stage')).toBeNull();
    expect(children[0].querySelector('h1')?.textContent).toBe('Welcome back to Orumi.');
    expect(children[0].querySelector('.ell-art')).not.toBeNull();
    expect(children[1].className).toContain('entry-door');
    expect(children[1].querySelector('[data-testid="clerk-signin"]')?.textContent).toBe('Clerk SignIn');
  });

  it('renders distinct signup headline and Clerk SignUp on /signup', () => {
    renderAuth('signup');
    expect(container!.querySelector('.entry-intro h1')?.textContent).toBe('Start with Orumi.');
    expect(container!.querySelector('[data-testid="clerk-signup"]')?.textContent).toBe('Clerk SignUp');
  });
});
