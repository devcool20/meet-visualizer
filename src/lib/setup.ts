/**
 * Setup funnel state machine.
 *
 * Orumi is one product: a meeting room at `/meet`. There is no browser
 * extension, no virtual camera and no rehearsal mode, so setup is only
 * account -> data source -> room. Older deployments persisted `extension`
 * and `rehearse` steps; `LEGACY_STEP_MAP` migrates those forward instead of
 * resurrecting them.
 */

export type SetupStep = 'welcome' | 'data' | 'meet';

export const SETUP_STEPS: SetupStep[] = ['welcome', 'data', 'meet'];

export const SETUP_STEP_ROUTES: Record<SetupStep, string> = {
  welcome: '/welcome',
  data: '/setup/data',
  meet: '/meet',
};

export interface SetupSignals {
  aiProviderAvailable: boolean;
  notionConnected: boolean;
}

export interface SetupItemStatus {
  step: SetupStep;
  done: boolean;
  required: boolean;
}

export function nextSetupStep(step: SetupStep): SetupStep | null {
  const idx = SETUP_STEPS.indexOf(step);
  if (idx === -1 || idx === SETUP_STEPS.length - 1) return null;
  return SETUP_STEPS[idx + 1];
}

export function setupItems(signals: SetupSignals): SetupItemStatus[] {
  return [
    { step: 'welcome', done: true, required: true },
    { step: 'data', done: signals.aiProviderAvailable || signals.notionConnected, required: true },
    { step: 'meet', done: false, required: false },
  ];
}

export function firstIncompleteStep(signals: SetupSignals): SetupStep | null {
  for (const item of setupItems(signals)) {
    if (item.required && !item.done) return item.step;
  }
  return null;
}

export function isSetupComplete(signals: SetupSignals): boolean {
  return firstIncompleteStep(signals) === null;
}

const SETUP_STEP_KEY = 'stash_setup_step_v1';
const LEGACY_KEY = 'stash_onboarding_step';

/** Maps removed and legacy step values onto the steps that still exist. */
export const LEGACY_STEP_MAP: Record<string, SetupStep> = {
  welcome: 'welcome',
  extension: 'data',
  notion: 'data',
  rehearse: 'meet',
  meet: 'meet',
};

function normalizeStep(value: string): SetupStep | null {
  if ((SETUP_STEPS as string[]).includes(value)) return value as SetupStep;
  return LEGACY_STEP_MAP[value] ?? null;
}

export function saveSetupStep(step: SetupStep): void {
  try {
    window.localStorage.setItem(SETUP_STEP_KEY, step);
  } catch {
    // localStorage unavailable — setup still works, just not resumable.
  }
}

export function loadSetupStep(): SetupStep | null {
  try {
    const raw = window.localStorage.getItem(SETUP_STEP_KEY);
    if (raw) {
      const mapped = normalizeStep(raw);
      if (mapped) {
        if (mapped !== raw) saveSetupStep(mapped);
        try {
          window.localStorage.removeItem(LEGACY_KEY);
        } catch {
          // Non-critical.
        }
        return mapped;
      }
    }
  } catch {
    // Ignore and try legacy.
  }

  // One-way migration from the legacy key.
  try {
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const mapped = normalizeStep(legacy);
      if (mapped) {
        saveSetupStep(mapped);
        try {
          window.localStorage.removeItem(LEGACY_KEY);
        } catch {
          // Non-critical cleanup.
        }
        return mapped;
      }
    }
  } catch {
    // Ignore.
  }

  return null;
}
