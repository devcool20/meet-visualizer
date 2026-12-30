import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useAuth as useClerkAuth, useClerk, useUser } from '@clerk/react';
import type { AuthSession } from '@/lib/auth';
import { clearDashboardCaches } from '@/lib/dashboard-cache';
import { clearVaultSessionCaches } from '@/lib/vaults';
import { AuthContext, writeSignedInHint, type AuthContextValue, type AuthStatus } from './AuthContext';

export function ClerkAuthBridge({ children }: { children: ReactNode }) {
  const clerkAuth = useClerkAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const clerk = useClerk();
  const prevUserIdRef = useRef<string | null>(null);

  const authRef = useRef({
    isSignedIn: clerkAuth.isSignedIn,
    getToken: clerkAuth.getToken,
    clerk,
  });
  authRef.current = {
    isSignedIn: clerkAuth.isSignedIn,
    getToken: clerkAuth.getToken,
    clerk,
  };

  const loaded = clerkAuth.isLoaded && (clerkAuth.isSignedIn === false || userLoaded);
  const signedIn = Boolean(loaded && clerkAuth.isSignedIn && user);

  useEffect(() => {
    const currentId = signedIn && user ? user.id : null;
    if (prevUserIdRef.current && prevUserIdRef.current !== currentId) {
      clearDashboardCaches(prevUserIdRef.current);
      clearVaultSessionCaches(prevUserIdRef.current);
    }
    prevUserIdRef.current = currentId;
  }, [signedIn, user?.id]);

  // Keep getAccessToken identity stable across renders so downstream data hooks
  // never re-trigger fetches when Clerk refreshes internal hook references.
  const getAccessToken = useCallback(async () => {
    const current = authRef.current;
    if (!current.isSignedIn) return null;
    try {
      return await current.getToken();
    } catch {
      return null;
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await authRef.current.clerk.redirectToSignIn();
  }, []);

  const signOut = useCallback(async () => {
    writeSignedInHint(false);
    clearDashboardCaches();
    clearVaultSessionCaches();
    await authRef.current.clerk.signOut();
  }, []);

  const primaryEmail =
    user?.primaryEmailAddress?.emailAddress ??
    user?.emailAddresses[0]?.emailAddress ??
    '';
  const fullName =
    user?.fullName ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.username ||
    null;
  const externalProvider = user?.externalAccounts?.[0]?.provider;
  const provider = externalProvider
    ? String(externalProvider).replace(/^oauth_/, '')
    : primaryEmail
      ? 'email'
      : 'clerk';
  const createdAt = user?.createdAt ? new Date(user.createdAt).toISOString() : null;
  const userId = user?.id ?? '';

  const session = useMemo<AuthSession | null>(() => {
    if (!signedIn || !userId) return null;
    return {
      accessToken: 'clerk-session',
      user: {
        id: userId,
        email: primaryEmail,
        name: fullName,
        createdAt,
        provider,
      },
    };
  }, [signedIn, userId, primaryEmail, fullName, createdAt, provider]);

  const status: AuthStatus = !loaded ? 'loading' : session ? 'signed-in' : 'signed-out';

  useEffect(() => {
    if (loaded) writeSignedInHint(Boolean(session));
  }, [loaded, session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      signInWithGoogle,
      signOut,
      getAccessToken,
    }),
    [status, session, signInWithGoogle, signOut, getAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
