import type { AiProviderState } from './ai-provider';
import type { ApiCard, ApiClient, ApiUser, NotionConnection } from './api';

type Entry<T> = {
  loaded: boolean;
  value: T;
};

interface OwnerDashboardCache {
  bootstrapped: boolean;
  me?: Entry<ApiUser>;
  notion?: Entry<NotionConnection | null>;
  aiProvider?: Entry<AiProviderState>;
  approvedCards?: Entry<ApiCard[]>;
}

const caches = new Map<string, OwnerDashboardCache>();
const bootstrapInFlight = new Map<string, Promise<ApiUser>>();
const meInFlight = new Map<string, Promise<ApiUser>>();
const notionInFlight = new Map<string, Promise<NotionConnection | null>>();
const aiProviderInFlight = new Map<string, Promise<AiProviderState>>();
const approvedCardsInFlight = new Map<string, Promise<ApiCard[]>>();

function ensureOwner(owner: string): OwnerDashboardCache {
  let entry = caches.get(owner);
  if (!entry) {
    entry = { bootstrapped: false };
    caches.set(owner, entry);
  }
  return entry;
}

export function isOwnerBootstrapped(owner: string): boolean {
  return caches.get(owner)?.bootstrapped ?? false;
}

export function markOwnerBootstrapped(owner: string): void {
  ensureOwner(owner).bootstrapped = true;
}

export function ensureOwnerBootstrapped(owner: string, api: ApiClient): Promise<ApiUser> {
  const entry = caches.get(owner);
  if (entry?.bootstrapped && entry.me?.loaded) {
    return Promise.resolve(entry.me.value);
  }
  const active = bootstrapInFlight.get(owner);
  if (active) return active;

  const promise = api
    .bootstrap()
    .then(({ user }) => {
      markOwnerBootstrapped(owner);
      setCachedMe(owner, user);
      return user;
    })
    .finally(() => {
      bootstrapInFlight.delete(owner);
    });
  bootstrapInFlight.set(owner, promise);
  return promise;
}

export function getCachedMe(owner: string): ApiUser | undefined {
  const entry = caches.get(owner)?.me;
  return entry?.loaded ? entry.value : undefined;
}

export function setCachedMe(owner: string, user: ApiUser): void {
  ensureOwner(owner).me = { loaded: true, value: user };
}

export function ensureMeLoaded(owner: string, api: ApiClient, force = false): Promise<ApiUser> {
  if (!force) {
    const cached = getCachedMe(owner);
    if (cached) return Promise.resolve(cached);
    const bootstrapPending = bootstrapInFlight.get(owner);
    if (bootstrapPending) return bootstrapPending;
    const active = meInFlight.get(owner);
    if (active) return active;
  }

  const promise = api
    .getMe()
    .then((user) => {
      setCachedMe(owner, user);
      return user;
    })
    .finally(() => {
      if (meInFlight.get(owner) === promise) {
        meInFlight.delete(owner);
      }
    });
  meInFlight.set(owner, promise);
  return promise;
}

export function getCachedNotionConnection(owner: string): { loaded: boolean; value: NotionConnection | null } | undefined {
  return caches.get(owner)?.notion;
}

export function setCachedNotionConnection(owner: string, connection: NotionConnection | null): void {
  ensureOwner(owner).notion = { loaded: true, value: connection };
}

export function invalidateNotionConnectionCache(owner: string): void {
  const entry = caches.get(owner);
  if (entry) delete entry.notion;
  notionInFlight.delete(owner);
}

export function ensureNotionLoaded(
  owner: string,
  api: ApiClient,
  force = false,
): Promise<NotionConnection | null> {
  if (!force) {
    const cached = getCachedNotionConnection(owner);
    if (cached?.loaded) return Promise.resolve(cached.value);
    const active = notionInFlight.get(owner);
    if (active) return active;
  }

  const promise = api
    .getNotionConnection()
    .then((connection) => {
      setCachedNotionConnection(owner, connection);
      return connection;
    })
    .finally(() => {
      if (notionInFlight.get(owner) === promise) {
        notionInFlight.delete(owner);
      }
    });
  notionInFlight.set(owner, promise);
  return promise;
}

export function getCachedAiProvider(owner: string): AiProviderState | undefined {
  const entry = caches.get(owner)?.aiProvider;
  return entry?.loaded ? entry.value : undefined;
}

export function setCachedAiProvider(owner: string, state: AiProviderState): void {
  ensureOwner(owner).aiProvider = { loaded: true, value: state };
}

export function invalidateAiProviderCache(owner: string): void {
  const entry = caches.get(owner);
  if (entry) delete entry.aiProvider;
  aiProviderInFlight.delete(owner);
}

export function ensureAiProviderLoaded(
  owner: string,
  api: ApiClient,
  force = false,
): Promise<AiProviderState> {
  if (!force) {
    const cached = getCachedAiProvider(owner);
    if (cached) return Promise.resolve(cached);
    const active = aiProviderInFlight.get(owner);
    if (active) return active;
  }

  const promise = api
    .getAiProvider()
    .then((state) => {
      setCachedAiProvider(owner, state);
      return state;
    })
    .finally(() => {
      if (aiProviderInFlight.get(owner) === promise) {
        aiProviderInFlight.delete(owner);
      }
    });
  aiProviderInFlight.set(owner, promise);
  return promise;
}

export function ensureApprovedCardsLoaded(
  owner: string,
  api: ApiClient,
  force = false,
): Promise<ApiCard[]> {
  if (!force) {
    const entry = caches.get(owner)?.approvedCards;
    if (entry?.loaded) return Promise.resolve(entry.value);
    const active = approvedCardsInFlight.get(owner);
    if (active) return active;
  }

  const promise = api
    .listCards({ status: 'approved' })
    .then((cards) => {
      ensureOwner(owner).approvedCards = { loaded: true, value: cards };
      return cards;
    })
    .finally(() => {
      if (approvedCardsInFlight.get(owner) === promise) {
        approvedCardsInFlight.delete(owner);
      }
    });
  approvedCardsInFlight.set(owner, promise);
  return promise;
}

export function clearDashboardCaches(owner?: string): void {
  if (owner) {
    caches.delete(owner);
    bootstrapInFlight.delete(owner);
    meInFlight.delete(owner);
    notionInFlight.delete(owner);
    aiProviderInFlight.delete(owner);
    approvedCardsInFlight.delete(owner);
    return;
  }
  caches.clear();
  bootstrapInFlight.clear();
  meInFlight.clear();
  notionInFlight.clear();
  aiProviderInFlight.clear();
  approvedCardsInFlight.clear();
}
