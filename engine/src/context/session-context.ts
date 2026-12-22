import type { CardSpec, VaultChart } from '@stash/card-spec';
import { analyzeSpeechContext, type SpeechContextBrief } from '@stash/meeting-spec';
import type { ICache } from '../services/cache.js';
import { userKey } from '../services/cache.js';
import type { DocCatalog } from '../vaults/artifacts.js';

export interface ContextParticipant {
  name: string;
  role: 'host' | 'guest';
}

export interface ContextVaultDoc {
  pageCount?: number;
  updated_at?: string;
  effective_date?: string | null;
  source_priority?: number;
  id: string;
  name: string;
  status: string;
  summary?: string;
  title?: string;
  headings?: string[];
  figures?: string[];
  tables?: string[];
  factStatus?: string | null;
  catalog?: DocCatalog;
}

export interface ChartSnapshot {
  measure: string;
  unit?: string;
  type: VaultChart['type'];
  series: Array<{ label: string; value: number }>;
  seriesGroups?: VaultChart['seriesGroups'];
  chronological: boolean;
  composition: boolean;
}

export interface CardLedgerEntry {
  cardId: string;
  at: number;
  sourceMode: 'vault' | 'web' | 'conversation' | 'geometry' | 'calc';
  question: string;
  title: string;
  keyFacts: string[];
  chartSnapshot?: ChartSnapshot;
  sourceNames: string[];
}

export interface EphemeralUtterance {
  speaker: string;
  text: string;
  at: number;
}

export interface MeetingSessionContext {
  scopeKey: string;
  roomCode?: string;
  mode: 'meeting' | 'rehearsal' | 'vault_preview' | 'demo';
  identity: {
    name: 'Orumi';
    role: string;
  };
  speaker: {
    userId: string;
    name: string;
    role: 'host' | 'guest';
  };
  participants: ContextParticipant[];
  activeVault?: {
    id: string;
    name: string;
    documents: ContextVaultDoc[];
  };
  cardLedger: CardLedgerEntry[];
  runningSummary: string;
  recentUtterances: EphemeralUtterance[];
  speechBrief?: SpeechContextBrief;
  clarificationPending?: {
    originalQuestion: string;
    prompt: string;
    at: number;
  };
  updatedAt: number;
}

export interface ClientContextInput {
  roomCode?: string;
  mode?: 'meeting' | 'rehearsal' | 'vault_preview' | 'demo';
  speakerName?: string;
  speakerRole?: 'host' | 'guest';
  participants?: Array<{ name?: unknown; role?: unknown }>;
  recentCaptions?: Array<{ speaker?: unknown; text?: unknown; at?: unknown }>;
  speechBrief?: SpeechContextBrief;
  vaultId?: string;
  vaultName?: string;
  vaultDocuments?: ContextVaultDoc[];
}

const CONTEXT_TTL_SECONDS = 4 * 3600;
const MAX_LEDGER = 100;
const MAX_UTTERANCES = 10;

function createEmptyContext(userId: string, scopeKey: string): MeetingSessionContext {
  return {
    scopeKey,
    mode: 'meeting',
    identity: {
      name: 'Orumi',
      role: 'Live visual meeting copilot and conversational assistant inside Orumi Live',
    },
    speaker: {
      userId,
      name: 'Participant',
      role: 'host',
    },
    participants: [],
    cardLedger: [],
    runningSummary: '',
    recentUtterances: [],
    updatedAt: Date.now(),
  };
}

export function sanitizeScopeKey(raw?: string): string {
  const clean = (raw ?? 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || 'default';
}

export async function loadSessionContext(
  cache: ICache,
  userId: string,
  scopeKey: string,
): Promise<MeetingSessionContext> {
  const key = userKey(userId, 'session-ctx-v1', sanitizeScopeKey(scopeKey));
  try {
    const raw = await cache.get(key);
    if (raw) {
      const parsed = JSON.parse(raw) as MeetingSessionContext;
      if (parsed && Array.isArray(parsed.cardLedger)) return parsed;
    }
  } catch {
    /* Corrupted cache resets safely */
  }
  return createEmptyContext(userId, scopeKey);
}

export async function saveSessionContext(
  cache: ICache,
  userId: string,
  ctx: MeetingSessionContext,
): Promise<void> {
  ctx.updatedAt = Date.now();
  const key = userKey(userId, 'session-ctx-v1', sanitizeScopeKey(ctx.scopeKey));
  await cache.set(key, JSON.stringify(ctx), CONTEXT_TTL_SECONDS).catch(() => {});
}

export function mergeClientContext(
  ctx: MeetingSessionContext,
  userId: string,
  input?: ClientContextInput,
): MeetingSessionContext {
  if (!input) return ctx;
  const next: MeetingSessionContext = {
    ...ctx,
    roomCode: input.roomCode?.trim().slice(0, 32) || ctx.roomCode,
    mode: input.mode ?? ctx.mode,
    speaker: {
      userId,
      name: input.speakerName?.trim().slice(0, 60) || ctx.speaker.name,
      role: input.speakerRole ?? ctx.speaker.role,
    },
  };

  if (Array.isArray(input.participants)) {
    next.participants = input.participants
      .filter((p) => typeof p?.name === 'string' && p.name.trim())
      .slice(0, 12)
      .map((p) => ({
        name: String(p.name).trim().slice(0, 60),
        role: p.role === 'host' ? 'host' : 'guest',
      }));
  }

  if (Array.isArray(input.recentCaptions)) {
    const clean = input.recentCaptions
      .filter((c) => typeof c?.text === 'string' && c.text.trim())
      .slice(-MAX_UTTERANCES)
      .map((c) => ({
        speaker:
          typeof c.speaker === 'string' && c.speaker.trim()
            ? c.speaker.trim().slice(0, 48)
            : 'Speaker',
        text: String(c.text).trim().slice(0, 240),
        at: typeof c.at === 'number' ? c.at : Date.now(),
      }));
    if (clean.length) next.recentUtterances = clean;
  }

  if (input.speechBrief && typeof input.speechBrief.digest === 'string' && input.speechBrief.digest.trim()) {
    next.speechBrief = {
      topics: (input.speechBrief.topics ?? []).slice(0, 6).map(String),
      entities: (input.speechBrief.entities ?? []).slice(0, 6).map(String),
      metrics: (input.speechBrief.metrics ?? []).slice(0, 8).map(String),
      decisions: (input.speechBrief.decisions ?? []).slice(0, 3).map(String),
      openQuestions: (input.speechBrief.openQuestions ?? []).slice(0, 2).map(String),
      digest: input.speechBrief.digest.slice(0, 280),
    };
  } else if (next.recentUtterances.length) {
    const terms = [
      next.speaker.name,
      ...next.participants.map((p) => p.name),
      ...(next.activeVault?.documents.map((d) => d.name.replace(/\.[a-z0-9]{2,5}$/i, '')) ?? []),
    ];
    const computed = analyzeSpeechContext(next.recentUtterances, terms);
    if (computed.digest) next.speechBrief = computed;
  }

  if (input.vaultId) {
    next.activeVault = {
      id: input.vaultId,
      name: input.vaultName || ctx.activeVault?.name || 'Active Vault',
      documents: input.vaultDocuments ?? ctx.activeVault?.documents ?? [],
    };
  } else if (input.vaultId === '') {
    next.activeVault = undefined;
  }

  return next;
}

export function extractCardFacts(card: CardSpec, visualization?: VaultChart): string[] {
  const facts: string[] = [];
  for (const b of card.blocks) {
    if (b.kind === 'metric_row') {
      facts.push(...b.items.map((m) => `${m.label}: ${m.value}`));
    } else if (b.kind === 'text') {
      facts.push(...b.paragraphs.map((p) => p.slice(0, 180)));
    } else if (b.kind === 'bullets') {
      facts.push(...b.items.slice(0, 4));
    }
  }
  if (visualization) {
    facts.push(
      `Chart (${visualization.type}) ${visualization.measure}: ` +
        visualization.series
          .slice(0, 8)
          .map((p) => `${p.label}=${p.value}${visualization.unit ?? ''}`)
          .join(', '),
    );
  }
  return facts.filter(Boolean).slice(0, 6);
}

export function appendCardToContext(
  ctx: MeetingSessionContext,
  entry: Omit<CardLedgerEntry, 'at'>,
): MeetingSessionContext {
  const item: CardLedgerEntry = { ...entry, at: Date.now() };
  const ledger = [...ctx.cardLedger.filter((c) => c.cardId !== entry.cardId), item].slice(
    -MAX_LEDGER,
  );

  // Build concise rolling summary across cards
  const topics = ledger
    .filter((c) => c.sourceMode !== 'conversation')
    .slice(-6)
    .map((c) => `${c.title} (${c.question.slice(0, 48)})`);
  const runningSummary = topics.length
    ? `Cards discussed: ${topics.join(' → ')}`.slice(0, 600)
    : ctx.runningSummary;

  return {
    ...ctx,
    cardLedger: ledger,
    runningSummary,
    clarificationPending: undefined,
  };
}

export function compactPromptContext(ctx: MeetingSessionContext, sources: string[] = [], vaultGrounding?: { followUp: boolean }) {
  const rank = (name:string) => sources.includes(name) ? sources.indexOf(name) : sources.length;
  return {
    assistant: ctx.identity.name,
    speaker: `${ctx.speaker.name} (${ctx.speaker.role})`,
    participants: ctx.participants.map((p) => `${p.name} (${p.role})`),
    mode: ctx.mode,
    activeVault: ctx.activeVault
      ? {
          name: ctx.activeVault.name,
          documents: ctx.activeVault.documents.filter(doc => !vaultGrounding || sources.includes(doc.name))
            .sort((a,b) => rank(a.name)-rank(b.name)).slice(0, 10).map((d) => ({
            name: d.name,
            status: d.status,
            title: d.title,
            headings: d.headings?.slice(0, 6),
            summary: d.summary?.slice(0, 200),
            figures: d.figures?.slice(0, 8),
          })),
        }
      : null,
    recentCards: ctx.cardLedger.filter(card => !vaultGrounding ||
      (vaultGrounding.followUp && card.sourceNames.some(source => sources.includes(source)))).slice(-5).map((c) => ({
      mode: c.sourceMode,
      question: c.question,
      title: c.title,
      keyFacts: c.keyFacts.slice(0, 3),
      sources: c.sourceNames,
    })),
    recentSpokenContext: ctx.recentUtterances.slice(-5).map((u) => `${u.speaker}: ${u.text}`),
    runningSummary: vaultGrounding ? undefined : ctx.runningSummary || undefined,
  };
}

export function legacyHistoryFromContext(ctx: MeetingSessionContext): string[] {
  return ctx.cardLedger
    .slice(-6)
    .reverse()
    .map((c) => [c.question, c.title, ...c.keyFacts.slice(0, 2)].filter(Boolean).join(' | ').slice(0, 320));
}
