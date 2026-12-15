import { PostHog } from 'posthog-node';
import { config } from '../config.js';

let client: PostHog | null = null;
let initialized = false;

function getClient(): PostHog | null {
  if (initialized) return client;
  initialized = true;
  if (!config.posthogKey) return null;
  client = new PostHog(config.posthogKey, {
    host: config.posthogHost,
    flushAt: 1,
    flushInterval: 0,
  });
  return client;
}

export function captureServerEvent(params: {
  distinctId: string;
  event: string;
  properties?: Record<string, unknown>;
}): void {
  try {
    const ph = getClient();
    if (!ph || !params.distinctId) return;
    ph.capture({
      distinctId: params.distinctId,
      event: params.event,
      properties: params.properties,
    });
  } catch {
    // Analytics must never interrupt product requests.
  }
}

export async function shutdownAnalytics(): Promise<void> {
  if (!client) return;
  try {
    await client.shutdown();
  } catch {
    // Best-effort flush on process exit.
  } finally {
    client = null;
    initialized = false;
  }
}

/** Test-only reset for unit tests that stub env vars. */
export function __resetAnalyticsForTest(): void {
  client = null;
  initialized = false;
}
