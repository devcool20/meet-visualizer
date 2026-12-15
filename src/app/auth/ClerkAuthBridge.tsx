import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth as useClerkAuth, useClerk, useUser } from '@clerk/react';
import type { AuthSession } from '@/lib/auth';
import { AuthContext, type AuthContextValue, type AuthStatus } from './AuthContext';

export function ClerkAuthBridge({ children }: { children: ReactNode }) {
  const clerkAuth = useClerkAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const clerk = useClerk();
  const [cachedToken, setCachedToken] = useState<string>('');

  const loaded = clerkAuth.isLoaded && userLoaded;
  const signedIn = Boolean(loaded && clerkAuth.isSignedIn && user);

  useEffect(() => {
    if (!signedIn) {
      setCachedToken('');
      return;
    }
    let cancelled = false;
    void clerkAuth.getToken().then((token) => {
      if (!cancelled && token) setCachedToken(token);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [signedIn, user?.id, clerkAuth.getToken]);

  const getAccessToken = useCallback(async () => {
    if (!clerkAuth.isSignedIn) return null;
    try {
      const fresh = await clerkAuth.getToken();
      if (fresh) setCachedToken(fresh);
      return fresh;
    } catch {
      return null;
    }
  }, [clerkAuth]);

  const session = useMemo<AuthSession | null>(() => {
    if (!signedIn || !user) return null;
    const primaryEmail =
      user.primaryEmailAddress?.emailAddress ??
      user.emailAddresses[0]?.emailAddress ??
      '';
    const fullName =
      user.fullName ||
      [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
      user.username ||
      null;
    const externalProvider = user.externalAccounts?.[0]?.provider;
    const provider = externalProvider
      ? String(externalProvider).replace(/^oauth_/, '')
      : primaryEmail
        ? 'email'
        : 'clerk';

    return {
      accessToken: cachedToken || 'clerk-session',
      user: {
        id: user.id,
        email: primaryEmail,
        name: fullName,
        createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
        provider,
      },
    };
  }, [signedIn, user, cachedToken]);

  const status: AuthStatus = !loaded ? 'loading' : session ? 'signed-in' : 'signed-out';

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      signInWithGoogle: async () => {
        await clerk.redirectToSignIn();
      },
      signOut: async () => {
        await clerk.signOut();
      },
      getAccessToken,
    }),
    [status, session, clerk, getAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
