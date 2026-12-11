import { createClient } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseUrl } from './env';

let guestClient: ReturnType<typeof createClient> | undefined;
let opening: ReturnType<typeof getGuestVaultSession> | undefined;

async function getGuestVaultSession() {
  const url = supabaseUrl();
  const key = supabaseAnonKey();
  if (!url || !key) throw new Error('The vault workspace needs a Supabase connection.');
  guestClient ??= createClient(url, key, {
    auth: { storageKey: 'stash-guest-vault-v1', detectSessionInUrl: false },
  });

  const current = await guestClient.auth.getSession();
  if (current.error) throw current.error;
  if (current.data.session?.user.is_anonymous) return current.data.session;

  const result = await guestClient.auth.signInAnonymously();
  if (result.error) throw result.error;
  if (!result.data.session?.user.is_anonymous) throw new Error('Unable to open a guest vault workspace.');
  return result.data.session;
}

export function openGuestVaultSession() {
  if (opening) return opening;
  const run = () => getGuestVaultSession();
  opening = (typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('stash-guest-vault-open', run)
    : run()).finally(() => { opening = undefined; });
  return opening;
}

export async function getGuestVaultToken(owner: string): Promise<string | null> {
  const current = await guestClient?.auth.getSession();
  const session = current?.data.session;
  return session?.user.id === owner && session.user.is_anonymous ? session.access_token : null;
}
