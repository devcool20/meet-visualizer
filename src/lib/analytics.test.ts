import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setTestEnv } from './env';

const phMocks = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn(),
  get_distinct_id: vi.fn(() => 'anon_dist_999'),
}));

vi.mock('posthog-js', () => ({
  default: phMocks,
}));

import {
  __resetClientAnalyticsForTest,
  getAnalyticsDistinctId,
  identifyAnalyticsUser,
  initAnalytics,
  resetAnalytics,
  trackEvent,
  trackPageView,
} from './analytics';

describe('analytics wrapper', () => {
  beforeEach(() => {
    __resetClientAnalyticsForTest();
    Object.values(phMocks).forEach((fn) => fn.mockClear());
  });

  afterEach(() => {
    __setTestEnv(null);
    __resetClientAnalyticsForTest();
  });

  it('stays a safe no-op when VITE_POSTHOG_KEY is unset', () => {
    __setTestEnv({});
    initAnalytics();
    trackPageView('/', '?utm_source=x');
    identifyAnalyticsUser({ id: 'user_1', email: 'a@b.com' });
    trackEvent('cta_clicked', { cta_name: 'open_room', location: 'hero' });
    resetAnalytics();

    expect(phMocks.init).not.toHaveBeenCalled();
    expect(phMocks.capture).not.toHaveBeenCalled();
    expect(getAnalyticsDistinctId()).toBeUndefined();
  });

  it('replays events received while the analytics chunk loads', async () => {
    __setTestEnv({ VITE_POSTHOG_KEY: 'phc_example' });
    const ready = initAnalytics();
    trackPageView('/');
    trackEvent('cta_clicked', { cta_name: 'open_room', location: 'hero' });
    await ready;
    expect(phMocks.capture.mock.calls.map(([name]) => name)).toEqual(['$pageview', 'cta_clicked']);
  });

  it('initializes once, tracks pageviews with UTM params, syncs Clerk identity, and resets on sign-out', async () => {
    __setTestEnv({ VITE_POSTHOG_KEY: 'phc_live_abc', VITE_POSTHOG_HOST: 'https://eu.i.posthog.com' });
    await initAnalytics();
    expect(phMocks.init).toHaveBeenCalledWith('phc_live_abc', {
      api_host: 'https://eu.i.posthog.com',
      capture_pageview: false,
      person_profiles: 'identified_only',
    });

    expect(getAnalyticsDistinctId()).toBe('anon_dist_999');
    trackPageView('/meet', '?utm_source=x&utm_medium=social&utm_campaign=launch');
    expect(phMocks.capture).toHaveBeenCalledWith('$pageview', {
      path: '/meet',
      utm_source: 'x',
      utm_medium: 'social',
      utm_campaign: 'launch',
    });

    identifyAnalyticsUser({ id: 'user_2clerk', email: 'mira@orumi.live', name: 'Mira', createdAt: '2026-12-15T00:00:00Z' });
    expect(phMocks.identify).toHaveBeenCalledWith('user_2clerk', {
      email: 'mira@orumi.live',
      name: 'Mira',
      createdAt: '2026-12-15T00:00:00Z',
    });

    trackEvent('room_joined', { role: 'host', room_code: 'abc-defg-hij' });
    expect(phMocks.capture).toHaveBeenCalledWith('room_joined', {
      role: 'host',
      room_code: 'abc-defg-hij',
    });

    resetAnalytics();
    expect(phMocks.reset).toHaveBeenCalledTimes(1);
  });
});
