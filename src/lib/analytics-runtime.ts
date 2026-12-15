import { posthogKey } from './env';
import type { AnalyticsEvent } from './analytics';

type AnalyticsModule = typeof import('./analytics');

let scheduled = false;
let loadedModule: AnalyticsModule | null = null;
let loadPromise: Promise<AnalyticsModule | null> | null = null;
let pendingIdentify: Parameters<AnalyticsModule['identifyAnalyticsUser']>[0] | null = null;
let pendingReset = false;
const queuedPageViews: Array<[string, string]> = [];
const queuedEvents: Array<{ name: AnalyticsEvent['name']; properties: AnalyticsEvent['properties'] }> = [];

function canRun(): boolean {
  return Boolean(posthogKey() && typeof window !== 'undefined');
}

function flush(mod: AnalyticsModule): void {
  mod.initAnalytics();
  if (pendingReset) {
    pendingReset = false;
    mod.resetAnalytics();
  }
  if (pendingIdentify) {
    const user = pendingIdentify;
    pendingIdentify = null;
    mod.identifyAnalyticsUser(user);
  }
  while (queuedPageViews.length > 0) {
    const [pathname, search] = queuedPageViews.shift()!;
    mod.trackPageView(pathname, search);
  }
  while (queuedEvents.length > 0) {
    const evt = queuedEvents.shift()!;
    mod.trackEvent(evt.name, evt.properties as never);
  }
}

function loadAnalytics(): Promise<AnalyticsModule | null> {
  if (loadedModule) return Promise.resolve(loadedModule);
  if (!canRun()) return Promise.resolve(null);
  if (!loadPromise) {
    loadPromise = import('./analytics')
      .then((mod) => {
        loadedModule = mod;
        flush(mod);
        return mod;
      })
      .catch(() => null);
  }
  return loadPromise;
}

export function scheduleAnalyticsInit(): void {
  if (scheduled || !canRun()) return;
  scheduled = true;
  const start = () => {
    void loadAnalytics();
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(start, { timeout: 1500 });
  } else {
    window.setTimeout(start, 400);
  }
}

export function getAnalyticsDistinctId(): string | undefined {
  if (loadedModule) return loadedModule.getAnalyticsDistinctId();
  const key = posthogKey();
  if (!key || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(`ph_${key}_posthog`);
    if (raw) {
      const parsed = JSON.parse(raw) as { distinct_id?: unknown };
      if (typeof parsed.distinct_id === 'string' && parsed.distinct_id) {
        return parsed.distinct_id;
      }
    }
  } catch {
    // Ignore storage read errors.
  }
  return undefined;
}

export function trackPageView(pathname: string, search = ''): void {
  if (!canRun()) return;
  if (loadedModule) {
    loadedModule.trackPageView(pathname, search);
    return;
  }
  queuedPageViews.push([pathname, search]);
  if (queuedPageViews.length > 20) queuedPageViews.shift();
  scheduleAnalyticsInit();
}

export function identifyAnalyticsUser(user: {
  id: string;
  email?: string;
  name?: string | null;
  createdAt?: string | null;
}): void {
  if (!canRun() || !user.id) return;
  if (loadedModule) {
    loadedModule.identifyAnalyticsUser(user);
    return;
  }
  pendingReset = false;
  pendingIdentify = user;
  scheduleAnalyticsInit();
}

export function resetAnalytics(): void {
  if (!canRun()) return;
  if (loadedModule) {
    loadedModule.resetAnalytics();
    return;
  }
  pendingIdentify = null;
  pendingReset = true;
  scheduleAnalyticsInit();
}

export function trackEvent<K extends AnalyticsEvent['name']>(
  name: K,
  properties: Extract<AnalyticsEvent, { name: K }>['properties'],
): void {
  if (!canRun()) return;
  if (loadedModule) {
    loadedModule.trackEvent(name, properties as never);
    return;
  }
  queuedEvents.push({ name, properties } as AnalyticsEvent);
  if (queuedEvents.length > 40) queuedEvents.shift();
  void loadAnalytics();
}
