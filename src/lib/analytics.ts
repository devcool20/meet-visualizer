let posthog: typeof import('posthog-js').default;
let pending: Array<() => void> | undefined;
import { posthogHost, posthogKey } from './env';

export type AnalyticsEvent =
  | { name: 'cta_clicked'; properties: { cta_name: string; location: 'header' | 'hero' | 'footer' | string } }
  | { name: 'demo_card_requested'; properties: { input_mode: 'voice' | 'text' } }
  | { name: 'signup_completed'; properties: { provider: string } }
  | { name: 'room_joined'; properties: { role: 'host' | 'guest'; room_code?: string | null } };

let initialized = false;
let enabled = false;

export async function initAnalytics(): Promise<void> {
  if (initialized) return;
  initialized = true;
  const key = posthogKey();
  if (!key || typeof window === 'undefined') return;
  try {
    pending = [];
    posthog = (await import('posthog-js')).default;
    posthog.init(key, {
      api_host: posthogHost(),
      capture_pageview: false,
      person_profiles: 'identified_only',
    });
    enabled = true;
    const queue = pending;
    pending = undefined;
    queue.forEach(event => event());
  } catch {
    pending = undefined;
    enabled = false;
  }
}

export function getAnalyticsDistinctId(): string | undefined {
  if (!enabled) return undefined;
  try {
    const id = posthog.get_distinct_id();
    return typeof id === 'string' && id ? id : undefined;
  } catch {
    return undefined;
  }
}

export function trackPageView(pathname: string, search = ''): void {
  if (pending) { pending.push(() => trackPageView(pathname, search)); return; }
  if (!enabled) return;
  try {
    const params = new URLSearchParams(search);
    const utmSource = params.get('utm_source');
    const utmMedium = params.get('utm_medium');
    const utmCampaign = params.get('utm_campaign');
    posthog.capture('$pageview', {
      path: pathname,
      ...(utmSource ? { utm_source: utmSource } : {}),
      ...(utmMedium ? { utm_medium: utmMedium } : {}),
      ...(utmCampaign ? { utm_campaign: utmCampaign } : {}),
    });
  } catch {
    // Never break UI navigation for analytics.
  }
}

export function identifyAnalyticsUser(user: {
  id: string;
  email?: string;
  name?: string | null;
  createdAt?: string | null;
}): void {
  if (pending) { pending.push(() => identifyAnalyticsUser(user)); return; }
  if (!enabled || !user.id) return;
  try {
    posthog.identify(user.id, {
      ...(user.email ? { email: user.email } : {}),
      ...(user.name ? { name: user.name } : {}),
      ...(user.createdAt ? { createdAt: user.createdAt } : {}),
    });
  } catch {
    // Ignore client analytics failures.
  }
}

export function resetAnalytics(): void {
  if (pending) { pending.push(resetAnalytics); return; }
  if (!enabled) return;
  try {
    posthog.reset();
  } catch {
    // Ignore reset failures.
  }
}

export function trackEvent<K extends AnalyticsEvent['name']>(
  name: K,
  properties: Extract<AnalyticsEvent, { name: K }>['properties'],
): void {
  if (pending) { pending.push(() => trackEvent(name, properties)); return; }
  if (!enabled) return;
  try {
    posthog.capture(name, properties);
  } catch {
    // Ignore tracking failures.
  }
}

/** Test-only helper. */
export function __resetClientAnalyticsForTest(): void {
  initialized = false;
  enabled = false;
}
