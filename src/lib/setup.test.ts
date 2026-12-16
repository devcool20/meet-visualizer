import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  SETUP_STEPS,
  nextSetupStep,
  firstIncompleteStep,
  isSetupComplete,
  saveSetupStep,
  loadSetupStep,
  LEGACY_STEP_MAP,
  type SetupSignals,
} from './setup';

describe('setup state machine', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('has the correct step order', () => {
    expect(SETUP_STEPS).toEqual(['welcome', 'data', 'meet']);
  });

  it('advances through each step in order', () => {
    expect(nextSetupStep('welcome')).toBe('data');
    expect(nextSetupStep('data')).toBe('meet');
  });

  it('returns null after the last step', () => {
    expect(nextSetupStep('meet')).toBeNull();
  });

  it('returns null for an unrecognized step', () => {
    expect(nextSetupStep('garbage' as any)).toBeNull();
  });

  describe('firstIncompleteStep', () => {
    const allDone: SetupSignals = {
      aiProviderAvailable: true,
      notionConnected: false,
    };

    it('returns null when all required steps are done', () => {
      expect(firstIncompleteStep(allDone)).toBeNull();
    });

    it('returns data when no AI provider and no notion', () => {
      expect(firstIncompleteStep({ ...allDone, aiProviderAvailable: false })).toBe('data');
    });

    it('treats a Notion connection as a data source', () => {
      expect(firstIncompleteStep({ ...allDone, aiProviderAvailable: false, notionConnected: true })).toBeNull();
    });
  });

  describe('isSetupComplete', () => {
    it('returns true when all required done', () => {
      expect(isSetupComplete({ aiProviderAvailable: true, notionConnected: false })).toBe(true);
    });

    it('returns false when the data step is not done', () => {
      expect(isSetupComplete({ aiProviderAvailable: false, notionConnected: false })).toBe(false);
    });
  });

  describe('persistence', () => {
    it('saves and loads a step', () => {
      expect(loadSetupStep()).toBeNull();
      saveSetupStep('data');
      expect(loadSetupStep()).toBe('data');
    });

    it('ignores garbage under the new key', () => {
      window.localStorage.setItem('stash_setup_step_v1', 'garbage');
      expect(loadSetupStep()).toBeNull();
    });

    it('does not throw when localStorage access fails', () => {
      const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
        throw new Error('locked down');
      });
      expect(() => saveSetupStep('meet')).not.toThrow();
      spy.mockRestore();
    });
  });

  describe('legacy migration', () => {
    it('maps removed steps onto the steps that still exist', () => {
      expect(LEGACY_STEP_MAP).toEqual({
        welcome: 'welcome',
        extension: 'data',
        notion: 'data',
        rehearse: 'meet',
        meet: 'meet',
      });
    });

    it('migrates a legacy stash_onboarding_step value on first load', () => {
      window.localStorage.setItem('stash_onboarding_step', 'notion');
      expect(loadSetupStep()).toBe('data');
      // New key is set; legacy is removed.
      expect(window.localStorage.getItem('stash_onboarding_step')).toBeNull();
      expect(window.localStorage.getItem('stash_setup_step_v1')).toBe('data');
    });

    it('rewrites a removed step already stored under the new key', () => {
      window.localStorage.setItem('stash_setup_step_v1', 'rehearse');
      expect(loadSetupStep()).toBe('meet');
      expect(window.localStorage.getItem('stash_setup_step_v1')).toBe('meet');
    });

    it('prefers the new key over legacy', () => {
      window.localStorage.setItem('stash_setup_step_v1', 'data');
      window.localStorage.setItem('stash_onboarding_step', 'meet');
      expect(loadSetupStep()).toBe('data');
      // Legacy should still be removed.
      expect(window.localStorage.getItem('stash_onboarding_step')).toBeNull();
    });

    it('returns null when neither key exists', () => {
      expect(loadSetupStep()).toBeNull();
    });
  });
});
