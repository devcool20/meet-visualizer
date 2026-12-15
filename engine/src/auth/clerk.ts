import { createClerkClient, verifyToken, type ClerkClient } from '@clerk/backend';
import { LRUCache } from 'lru-cache';
import type { AuthProvider, AuthenticatedUser } from './supabase.js';

export interface ClerkAuthOptions {
  secretKey?: string;
  jwtKey?: string;
  authorizedParties?: string[];
}

/**
 * Verifies Clerk session JWTs passed as `Authorization: Bearer <token>`.
 *
 * Uses Clerk's networkless `jwtKey` verification when configured or JWKS via
 * `secretKey`. Basic identity (`email`, `name`) is resolved from session claims
 * first and enriched via Clerk's Users API (cached in a short-lived LRU).
 */
export class ClerkAuthProvider implements AuthProvider {
  private readonly clerk: ClerkClient | null;
  private readonly profileCache = new LRUCache<string, { email: string; name: string | null }>({
    max: 500,
    ttl: 5 * 60_000,
  });

  constructor(private readonly options: ClerkAuthOptions) {
    this.clerk = options.secretKey ? createClerkClient({ secretKey: options.secretKey }) : null;
  }

  async verifyAccessToken(jwt: string): Promise<AuthenticatedUser | null> {
    if (!jwt) return null;
    try {
      const payload = await verifyToken(jwt, {
        ...(this.options.secretKey ? { secretKey: this.options.secretKey } : {}),
        ...(this.options.jwtKey ? { jwtKey: this.options.jwtKey } : {}),
        ...(this.options.authorizedParties?.length
          ? { authorizedParties: this.options.authorizedParties }
          : {}),
      });
      const id = typeof payload.sub === 'string' ? payload.sub : '';
      if (!id) return null;

      const claimEmail = typeof payload.email === 'string' ? payload.email : '';
      const claimName =
        typeof payload.name === 'string'
          ? payload.name
          : typeof payload.full_name === 'string'
            ? payload.full_name
            : null;

      if (claimEmail) {
        return { id, email: claimEmail, name: claimName };
      }

      const cached = this.profileCache.get(id);
      if (cached) {
        return { id, email: cached.email, name: cached.name ?? claimName };
      }

      if (this.clerk) {
        try {
          const user = await this.clerk.users.getUser(id);
          const primaryEmail =
            user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
            user.emailAddresses[0]?.emailAddress ??
            '';
          const fullName =
            [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
            user.username ||
            claimName;
          const profile = { email: primaryEmail, name: fullName || null };
          this.profileCache.set(id, profile);
          return { id, ...profile };
        } catch {
          // Verified JWT remains authoritative even if profile enrichment fails transiently.
        }
      }

      return { id, email: '', name: claimName };
    } catch {
      return null;
    }
  }
}
