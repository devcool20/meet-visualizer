import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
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

function HomeProbe() {
  const loc = useLocation();
  return createElement('div', { 'data-testid': 'home-probe' }, loc.pathname);
}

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
            createElement(
              Routes,
              null,
              createElement(Route, { path: '/', element: createElement(HomeProbe) }),
              createElement(Route, { path: '/login/*', element: createElement(EmailAccount, { mode }) }),
              createElement(Route, { path: '/signup/*', element: createElement(EmailAccount, { mode }) }),
            ),
          ),
        ),
      );
    });
  }

  it('places the Orumi elephant above headline on the left and Clerk SignIn on the right with only ThemeToggle in header right', () => {
    renderAuth('login');

    const main = container!.querySelector('main.entry-layout');
    expect(main).not.toBeNull();
    const children = Array.from(main!.children);
    expect(children).toHaveLength(2);
    expect(children[0].className).toContain('entry-intro');
    expect(children[0].querySelector('.flow-eyebrow')).toBeNull();
    expect(children[0].querySelector('.orumi-auth-stage')).toBeNull();
    const introTags = Array.from(children[0].children).map((el) => el.tagName.toLowerCase());
    expect(introTags[0]).toBe('span');
    expect(introTags[1]).toBe('h1');
    expect(children[0].querySelector('h1')?.textContent).toBe('Welcome back to Orumi.');
    expect(children[0].querySelector('.ell-art')).not.toBeNull();
    expect(children[1].className).toContain('entry-door');
    expect(children[1].querySelector('[data-testid="clerk-signin"]')?.textContent).toBe('Clerk SignIn');
    expect(container!.querySelector('footer.flow-bottom')).toBeNull();
    expect(container!.textContent).not.toContain('Loading');
    expect(container!.querySelector('header.flow-header a[href="/dashboard"]')).toBeNull();
    expect(container!.querySelector('header.flow-header button.theme-toggle')).not.toBeNull();
  });

  it('navigates to landing / when clicking the top-left Orumi brand link', () => {
    renderAuth('login');
    const brand = container!.querySelector('a.room-brand') as HTMLAnchorElement | null;
    expect(brand).not.toBeNull();
    expect(brand!.getAttribute('href')).toBe('/');
    act(() => {
      brand!.click();
    });
    expect(container!.querySelector('[data-testid="home-probe"]')?.textContent).toBe('/');
  });

  it('renders distinct signup headline and Clerk SignUp on /signup', () => {
    renderAuth('signup');
    expect(container!.querySelector('.entry-intro h1')?.textContent).toBe('Start with Orumi.');
    expect(container!.querySelector('[data-testid="clerk-signup"]')?.textContent).toBe('Clerk SignUp');
  });
});
