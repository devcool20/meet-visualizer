import { useCallback, useEffect, useState } from 'react';
import { isDemoSession } from '@/lib/auth';
import { isGuestVaultEnabled } from '@/lib/env';
import { getGuestVaultToken, openGuestVaultSession } from '@/lib/guest-vault-auth';
import { useAuth } from './AuthContext';

export function useVaultIdentity(active: boolean) {
  const { session, status, getAccessToken } = useAuth();
  const guest = isGuestVaultEnabled();
  const [guestId, setGuestId] = useState<string>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active || !guest) return;
    let cancelled = false;
    void openGuestVaultSession().then(current => {
      if (!cancelled) setGuestId(current.user.id);
    }).catch(cause => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not open your vault workspace.');
    });
    return () => { cancelled = true; };
  }, [active, guest, attempt]);

  const token = useCallback(async () => {
    if (!guest) return getAccessToken();
    return guestId ? getGuestVaultToken(guestId) : null;
  }, [guest, guestId, getAccessToken]);

  return {
    token,
    owner: guest ? guestId : isDemoSession(session) ? undefined : session?.user.id,
    error: guest ? error : status !== 'loading' && (!session || isDemoSession(session))
      ? 'Vaults need a Supabase session.' : undefined,
    retry: () => { setError(undefined); setAttempt(value => value + 1); },
  };
}
