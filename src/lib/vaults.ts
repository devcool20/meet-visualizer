import { parseCardSpec, vaultChartSchema, type CardSpec, type VaultChart, type VaultChartPreference } from '@stash/card-spec';
import { getAnalyticsDistinctId } from './analytics';
import { apiBaseUrl } from './env';

export interface Vault { id: string; name: string }
export interface VaultDocument {
  id: string;
  name: string;
  status: 'queued' | 'indexing' | 'ready' | 'failed' | 'deleting';
  error: string | null;
}
export interface VaultAnswer {
  card: CardSpec;
  visualization?: VaultChart;
  companion?: VaultChart;
  sources: { name: string; location: string; excerpt: string }[];
  retrievalMs: number;
  answerMs: number;
}
export type AccessToken = () => Promise<string | null>;

export class VaultRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function vaultRequest<T>(token: AccessToken, path = '', init: RequestInit = {}): Promise<T> {
  const access = await token();
  if (!access) throw new Error('Log in to use private vaults.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + access);
  const distinctId = getAnalyticsDistinctId();
  if (distinctId) headers.set('X-PostHog-Distinct-Id', distinctId);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  const response = await fetch(apiBaseUrl() + '/api/vaults' + path, { ...init, headers, cache: 'no-store' });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new VaultRequestError(response.status, payload?.message || 'Vault request failed (' + response.status + '). Please retry.');
  return payload;
}

export async function askVault(token: AccessToken, vaultId: string, question: string, options: { signal?: AbortSignal; seat?: string; chartPreference?: VaultChartPreference; history?: string[] } = {}) {
  const result = await vaultRequest<VaultAnswer>(token, options.seat ? '/meeting/answer' : '/' + vaultId + '/answer', {
    method: 'POST', body: JSON.stringify({ question, vaultId, chartPreference: options.chartPreference, history: options.history }), signal: options.signal,
    ...(options.seat ? { headers: { 'x-stash-vault-seat': options.seat } } : {}),
  });
  const parsed = parseCardSpec(result.card);
  if (!parsed.ok) throw new Error('The private answer could not be displayed.');
  const visual = vaultChartSchema.safeParse(result.visualization);
  const companion = vaultChartSchema.safeParse(result.companion);
  const aligned = companion.success && visual.success && companion.data.series.length === visual.data.series.length &&
    companion.data.series.every((p,i) => p.label === visual.data.series[i].label);
  return { ...result, companion: aligned && companion.success ? companion.data : undefined, card: parsed.value, visualization: visual.success ? visual.data : undefined };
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
