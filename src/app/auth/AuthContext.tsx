/**
 * React auth context wrapping `src/lib/auth.ts`'s `AuthClient`.
 *
 * Exposes `useAuth()` for consumers and `ProtectedRoute` for gating
 * `/dashboard/*`, `/rehearse`, `/welcome` behind a session. Kept separate
 * from `src/lib/auth.ts` (pure, framework-agnostic) so the state machine
 * around "loading vs signed-in vs signed-out" is unit-testable without
 * mounting a router.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { AuthSession } from '@/lib/auth';
import { clearDashboardCaches } from '@/lib/dashboard-cache';
import { clearVaultSessionCaches } from '@/lib/vaults';
import { isAccountAuthEnabled } from '@/lib/env';

const SESSION_HINT_KEY = 'orumi:signed-in';

export function readSignedInHint(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSignedInHint(signedIn: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (signedIn) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* ignore storage errors in restricted environments */
  }
}

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

export interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<AuthStatus>(isAccountAuthEnabled() ? 'loading' : 'signed-out');

  useEffect(() => {
    if (!isAccountAuthEnabled()) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void import('@/lib/auth').then(({getAuthClient}) => {
    if (cancelled) return;
    const client = getAuthClient();
    client.getSession().then((s) => {
      if (cancelled) return;
      setSession(s);
      setStatus(s ? 'signed-in' : 'signed-out');
      writeSignedInHint(Boolean(s));
    });
    unsubscribe = client.onChange((s) => {
      if (cancelled) return;
      setSession(s);
      setStatus(s ? 'signed-in' : 'signed-out');
      writeSignedInHint(Boolean(s));
    });
    }).catch(() => { if (!cancelled) setStatus('signed-out'); });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      signInWithGoogle: async () => {
        if (isAccountAuthEnabled()) await (await import("@/lib/auth")).getAuthClient().signInWithGoogle();
      },
      signOut: async () => {
        writeSignedInHint(false);
        clearDashboardCaches();
        clearVaultSessionCaches();
        if (isAccountAuthEnabled()) await (await import("@/lib/auth")).getAuthClient().signOut();
      },
      getAccessToken: async () => isAccountAuthEnabled() ? (await (await import("@/lib/auth")).getAuthClient().getSession())?.accessToken ?? null : null,
    }),
    [status, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

/**
 * Gates a route behind a signed-in session. Redirects to `/login`,
 * preserving the attempted location in router state so sign-in can return
 * the user to where they meant to go.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="route-loading" role="status" aria-label="Loading">
        <span className="route-loading-label">Loading</span>
      </div>
    );
  }
  if (status === 'signed-out') {
    const target = location.pathname + location.search;
    return <Navigate to="/login" state={{ from: target }} replace />;
  }
  return <>{children}</>;
}
