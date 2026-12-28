import { parseCardSpec, vaultChartSchema, type CardSpec, type VaultChart, type VaultChartPreference } from '@stash/card-spec';
import { getAnalyticsDistinctId } from './analytics';
import { DASHBOARD_PREVIEW_TOKEN } from './dashboard-preview-token';
import { apiBaseUrl, isDashboardPreview } from './env';

export interface Vault { id: string; name: string }
export interface VaultDocument {
  id: string;
  name: string;
  status: 'queued' | 'indexing' | 'ready' | 'failed' | 'deleting';
  error: string | null;
  progress?: { stage: string; done: number; total: number } | null;
}
export interface VaultClientContext {
  roomCode?: string;
  mode?: 'meeting' | 'rehearsal' | 'vault_preview' | 'demo';
  speakerName?: string;
  speakerRole?: 'host' | 'guest';
  participants?: Array<{ name: string; role: 'host' | 'guest' }>;
  recentCaptions?: Array<{ speaker: string; text: string; at: number }>;
  speechBrief?: {
    topics: string[];
    entities: string[];
    metrics: string[];
    decisions: string[];
    openQuestions: string[];
    digest: string;
  };
}
export interface VaultAnswer {
  card: CardSpec;
  visualization?: VaultChart;
  companion?: VaultChart;
  sources: { name: string; location: string; excerpt: string }[];
  retrievalMs: number;
  answerMs: number;
}
export interface VaultPartial {
  title: string;
  summary: string;
}
export interface PriorMeetingSummary {
  title: string;
  endedAt: string;
  keyCards: string[];
  decisions: string[];
  openQuestions: string[];
  entities: string[];
}
export type AccessToken = () => Promise<string | null>;
export type VaultProgress =
  | 'searching'
  | 'checking'
  | 'recovering'
  | 'mapping'
  | 'reading_table'
  | 'checking_figure'
  | 'computing'
  | 'verifying';
export const vaultProgressLabel: Record<VaultProgress, string> = {
  searching: 'Searching the vault',
  checking: 'Checking the evidence',
  recovering: 'Looking for more evidence',
  mapping: 'Checking document map',
  reading_table: 'Reading full table',
  checking_figure: 'Inspecting chart figure',
  computing: 'Running verified calculation',
  verifying: 'Verifying citations & numbers',
};

export class VaultRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function vaultRequest<T>(
  token: AccessToken,
  path = '',
  init: RequestInit = {},
  onProgress?: (stage: VaultProgress) => void,
  onPartial?: (partial: VaultPartial) => void,
): Promise<T> {
  const access = await token();
  if (!access) throw new Error('Log in to use private vaults.');
  if (access === DASHBOARD_PREVIEW_TOKEN) {
    if (!isDashboardPreview()) throw new Error('Log in to use private vaults.');
    const { dashboardPreviewRequest } = await import('./dashboard-preview');
    return dashboardPreviewRequest<T>(path, init);
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + access);
  const distinctId = getAnalyticsDistinctId();
  if (distinctId) headers.set('X-PostHog-Distinct-Id', distinctId);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (onProgress || onPartial) headers.set('Accept', 'application/x-ndjson, application/json');
  const response = await fetch(apiBaseUrl() + '/api/vaults' + path, { ...init, headers, cache: 'no-store' });
  if (response.status === 204) return undefined as T;
  if (response.ok && response.body && response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        if (done && buffer.trim()) lines.push(buffer);
        for (const line of lines) {
          if (!line.trim()) continue;
          const frame = JSON.parse(line);
          if (frame.error) throw new VaultRequestError(frame.error.status, frame.error.message);
          if ('result' in frame) return frame.result;
          if (frame.partial && typeof frame.partial.title === 'string') {
            onPartial?.({ title: frame.partial.title, summary: String(frame.partial.summary ?? '') });
          } else if (Object.hasOwn(vaultProgressLabel, frame.stage)) {
            onProgress?.(frame.stage);
          }
        }
        if (done) throw new VaultRequestError(502, 'The vault connection ended before the answer arrived.');
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new VaultRequestError(response.status, payload?.message || 'Vault request failed (' + response.status + '). Please retry.');
  return payload;
}

export async function askVault(
  token: AccessToken,
  vaultId: string,
  question: string,
  options: {
    signal?: AbortSignal;
    seat?: string;
    chartPreference?: VaultChartPreference;
    history?: string[];
    context?: VaultClientContext;
    documentIds?: string[];
    onProgress?: (stage: VaultProgress) => void;
    onPartial?: (partial: VaultPartial) => void;
  } = {},
) {
  const result = await vaultRequest<VaultAnswer>(token, options.seat ? '/meeting/answer' : '/' + vaultId + '/answer', {
    method: 'POST',
    body: JSON.stringify({
      question,
      vaultId,
      chartPreference: options.chartPreference,
      history: options.history,
      context: options.context,
      documentIds: options.documentIds,
    }),
    signal: options.signal,
    ...(options.seat ? { headers: { 'x-stash-vault-seat': options.seat } } : {}),
  }, options.onProgress, options.onPartial);
  const parsed = parseCardSpec(result.card);
  if (!parsed.ok) throw new Error('The private answer could not be displayed.');
  const visual = vaultChartSchema.safeParse(result.visualization);
  const companion = vaultChartSchema.safeParse(result.companion);
  const aligned = companion.success && visual.success && companion.data.series.length === visual.data.series.length &&
    companion.data.series.every((p,i) => p.label === visual.data.series[i].label);
  return { ...result, companion: aligned && companion.success ? companion.data : undefined, card: parsed.value, visualization: visual.success ? visual.data : undefined };
}

interface OwnerVaultSessionCache {
  vaultsLoaded: boolean;
  vaults: Vault[];
  selectedId?: string;
  docsByVault: Map<string, VaultDocument[]>;
}

const vaultSessionCaches = new Map<string, OwnerVaultSessionCache>();
const directoryInFlight = new Map<string, Promise<Vault[]>>();
const docsInFlight = new Map<string, Promise<VaultDocument[]>>();
const preloadedOwners = new Set<string>();

function docsFlightKey(owner: string, vaultId: string): string {
  return `${owner}:${vaultId}`;
}

export async function ensureVaultsLoaded(owner: string, token: AccessToken): Promise<Vault[]> {
  const existing = vaultSessionCaches.get(owner);
  if (existing?.vaultsLoaded) {
    return existing.vaults;
  }
  const active = directoryInFlight.get(owner);
  if (active) return active;

  const promise = vaultRequest<Vault[]>(token, '')
    .then((rows) => {
      setVaultDirectoryCache(owner, rows);
      return rows;
    })
    .finally(() => {
      directoryInFlight.delete(owner);
    });
  directoryInFlight.set(owner, promise);
  return promise;
}

export async function ensureVaultDocumentsLoaded(
  owner: string,
  vaultId: string,
  token: AccessToken,
  force = false,
): Promise<VaultDocument[]> {
  if (!force) {
    const cached = getCachedVaultDocuments(owner, vaultId);
    if (cached !== undefined && !hasPendingVaultDocuments(cached)) {
      return cached;
    }
  }
  const key = docsFlightKey(owner, vaultId);
  if (!force) {
    const active = docsInFlight.get(key);
    if (active) return active;
  }

  const promise = vaultRequest<VaultDocument[]>(token, '/' + vaultId + '/documents')
    .then((rows) => {
      setCachedVaultDocuments(owner, vaultId, rows);
      return rows;
    })
    .finally(() => {
      if (docsInFlight.get(key) === promise) {
        docsInFlight.delete(key);
      }
    });
  docsInFlight.set(key, promise);
  return promise;
}

export function preloadVaultsAndFirstDocs(owner: string, token: AccessToken): void {
  if (!owner || preloadedOwners.has(owner)) return;
  preloadedOwners.add(owner);
  void ensureVaultsLoaded(owner, token)
    .then((rows) => {
      const targetId = getVaultDirectoryCache(owner).selectedId ?? rows[0]?.id;
      if (targetId && preloadedOwners.has(owner)) {
        return ensureVaultDocumentsLoaded(owner, targetId, token);
      }
    })
    .catch(() => {
      // Allow subsequent direct mount on Vaults to retry if background preload failed.
      preloadedOwners.delete(owner);
    });
}

function ensureVaultSession(owner: string): OwnerVaultSessionCache {
  let entry = vaultSessionCaches.get(owner);
  if (!entry) {
    entry = {
      vaultsLoaded: false,
      vaults: recentVaults(owner) ?? [],
      docsByVault: new Map(),
    };
    vaultSessionCaches.set(owner, entry);
  }
  return entry;
}

export function getVaultDirectoryCache(owner: string): {
  loaded: boolean;
  vaults: Vault[];
  selectedId?: string;
} {
  const entry = vaultSessionCaches.get(owner);
  if (entry) {
    return {
      loaded: entry.vaultsLoaded,
      vaults: entry.vaults,
      selectedId: entry.selectedId,
    };
  }
  const persisted = recentVaults(owner) ?? [];
  return {
    loaded: false,
    vaults: persisted,
    selectedId: persisted[0]?.id,
  };
}

export function setVaultDirectoryCache(owner: string, items: Vault[], selectedId?: string): void {
  const entry = ensureVaultSession(owner);
  entry.vaultsLoaded = true;
  entry.vaults = items;
  if (selectedId !== undefined) {
    entry.selectedId = items.some((v) => v.id === selectedId) ? selectedId : items[0]?.id;
  } else if (!entry.selectedId || !items.some((v) => v.id === entry.selectedId)) {
    entry.selectedId = items[0]?.id;
  }
  rememberVaults(owner, items);
}

export function setSelectedVaultInCache(owner: string, vaultId: string | undefined): void {
  const entry = ensureVaultSession(owner);
  entry.selectedId = vaultId;
}

export function addVaultToCache(owner: string, vault: Vault): void {
  const entry = ensureVaultSession(owner);
  entry.vaultsLoaded = true;
  entry.vaults = [vault, ...entry.vaults.filter((item) => item.id !== vault.id)];
  entry.selectedId = vault.id;
  entry.docsByVault.set(vault.id, []);
  rememberVaults(owner, entry.vaults);
}

export function renameVaultInCache(owner: string, vaultId: string, name: string): void {
  const entry = ensureVaultSession(owner);
  entry.vaults = entry.vaults.map((item) => (item.id === vaultId ? { ...item, name } : item));
  rememberVaults(owner, entry.vaults);
}

export function invalidateVaultDirectoryCache(owner: string): void {
  const entry = vaultSessionCaches.get(owner);
  if (entry) entry.vaultsLoaded = false;
  directoryInFlight.delete(owner);
  preloadedOwners.delete(owner);
}

export function getCachedVaultDocuments(owner: string, vaultId: string): VaultDocument[] | undefined {
  return vaultSessionCaches.get(owner)?.docsByVault.get(vaultId);
}

export function setCachedVaultDocuments(owner: string, vaultId: string, docs: VaultDocument[]): void {
  ensureVaultSession(owner).docsByVault.set(vaultId, docs);
}

export function invalidateVaultDocumentsCache(owner: string, vaultId?: string): void {
  const entry = vaultSessionCaches.get(owner);
  if (entry) {
    if (vaultId) entry.docsByVault.delete(vaultId);
    else entry.docsByVault.clear();
  }
  if (vaultId) {
    docsInFlight.delete(docsFlightKey(owner, vaultId));
  } else {
    const prefix = `${owner}:`;
    for (const key of docsInFlight.keys()) {
      if (key.startsWith(prefix)) docsInFlight.delete(key);
    }
  }
}

export function clearVaultSessionCaches(owner?: string): void {
  if (owner) {
    vaultSessionCaches.delete(owner);
    directoryInFlight.delete(owner);
    preloadedOwners.delete(owner);
    const prefix = `${owner}:`;
    for (const key of docsInFlight.keys()) {
      if (key.startsWith(prefix)) docsInFlight.delete(key);
    }
    return;
  }
  vaultSessionCaches.clear();
  directoryInFlight.clear();
  docsInFlight.clear();
  preloadedOwners.clear();
}

export function hasPendingVaultDocuments(docs: VaultDocument[]): boolean {
  return docs.some((row) => ['queued', 'indexing', 'deleting'].includes(row.status));
}

// Only directory metadata, scoped to the current owner and browser tab.
// Always revalidate before relying on the server's private selection.
export function recentVaults(owner: string) {
  try {
    const snapshot = JSON.parse(sessionStorage.getItem('orumi.directory') || 'null');
    if (snapshot?.owner === owner && Date.now()-snapshot.at < 300000 && Array.isArray(snapshot.items))
      return snapshot.items as Vault[];
  } catch { /* Storage can be disabled. */ }
}
export function rememberVaults(owner: string, items: Vault[]) {
  try { sessionStorage.setItem('orumi.directory', JSON.stringify({owner,items,at:Date.now()})); }
  catch { /* The directory still works in memory. */ }
}
