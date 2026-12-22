import type { ContextVaultDoc, MeetingSessionContext } from '../../context/session-context.js';
import type { DocCatalog } from '../artifacts.js';
import type { VaultCheatSheet } from '../doc-catalog.js';

export interface PriorMeetingMemory {
  title: string;
  endedAt: string;
  keyCards: string[];
  decisions: string[];
  openQuestions: string[];
  entities: string[];
}

export interface VaultDocSummary {
  id: string;
  name: string;
  status: string;
  title?: string;
  pageCount?: number;
  summary?: string;
  headings?: string[];
  figures?: string[];
  tables?: string[];
  effectiveDate?: string | null;
  sourcePriority?: number;
  catalog?: DocCatalog;
  factStatus?: string | null;
}

export interface ContextSheet {
  mode: 'meeting' | 'rehearsal' | 'vault_preview' | 'demo';
  speaker: { name: string; role: 'host' | 'guest' };
  participants: string[];
  vault?: {
    id: string;
    name: string;
    docs: VaultDocSummary[];
  };
  scopedDocumentIds?: string[];
  selectedText?: string;
  screenHint?: string;
  recentCards: Array<{
    sourceMode: string;
    question: string;
    title: string;
    keyFacts: string[];
    sources: string[];
    hasChart: boolean;
  }>;
  recentCaptions: Array<{ sourceId?: string; speaker: string; text: string }>;
  speechBrief?: {
    topics: string[];
    entities: string[];
    metrics: string[];
    decisions: string[];
    openQuestions: string[];
    digest: string;
  };
  vaultCheatSheet?: VaultCheatSheet;
  priorMeetings?: PriorMeetingMemory[];
}

export function buildContextSheet(input: {
  session?: MeetingSessionContext;
  vaultId?: string;
  vaultName?: string;
  docs?: Array<ContextVaultDoc & { docSummary?: string | null; catalog?: DocCatalog | null; factStatus?: string | null }>;
  scopedDocumentIds?: string[];
  selectedText?: string;
  screenHint?: string;
  vaultCheatSheet?: VaultCheatSheet;
  priorMeetings?: PriorMeetingMemory[];
}): ContextSheet {
  const session = input.session;
  const rawDocs = input.docs ?? session?.activeVault?.documents ?? [];
  const allowedIds = input.scopedDocumentIds ? new Set(input.scopedDocumentIds) : null;
  const docs: VaultDocSummary[] = rawDocs
    .filter((d) => d.status === 'ready' && (!allowedIds || allowedIds.has(d.id)))
    .slice(0, 20)
    .map((d) => {
      const extra = d as ContextVaultDoc & { docSummary?: string | null; catalog?: DocCatalog | null; factStatus?: string | null };
      return {
        id: d.id,
        name: d.name,
        status: d.status,
        ...(d.title ? { title: d.title.slice(0, 90) } : {}),
        ...(d.pageCount ? { pageCount: d.pageCount } : {}),
        ...((extra.docSummary || d.summary) ? { summary: (extra.docSummary || d.summary)!.replace(/\s+/g, ' ').trim().slice(0, 180) } : {}),
        ...(d.headings?.length ? { headings: d.headings.slice(0, 6) } : {}),
        ...(d.figures?.length ? { figures: d.figures.slice(0, 6) } : {}),
        ...(d.tables?.length ? { tables: d.tables.slice(0, 6) } : {}),
        effectiveDate: d.effective_date ?? null,
        sourcePriority: d.source_priority ?? 0,
        ...(extra.catalog ? { catalog: extra.catalog } : {}),
        ...(extra.factStatus ? { factStatus: extra.factStatus } : {}),
      };
    });

  return {
    mode: session?.mode ?? 'meeting',
    speaker: {
      name: session?.speaker.name ?? 'Participant',
      role: session?.speaker.role ?? 'host',
    },
    participants: (session?.participants ?? []).slice(0, 10).map((p) => `${p.name} (${p.role})`),
    ...(input.vaultId || session?.activeVault
      ? {
          vault: {
            id: input.vaultId ?? session!.activeVault!.id,
            name: input.vaultName ?? session!.activeVault!.name,
            docs,
          },
        }
      : {}),
    ...(input.scopedDocumentIds ? { scopedDocumentIds: [...input.scopedDocumentIds] } : {}),
    ...(input.selectedText?.trim() ? { selectedText: input.selectedText.trim().slice(0, 500) } : {}),
    ...(input.screenHint?.trim() ? { screenHint: input.screenHint.trim().slice(0, 400) } : {}),
    recentCards: (session?.cardLedger ?? []).slice(-5).map((c) => ({
      sourceMode: c.sourceMode,
      question: c.question.slice(0, 140),
      title: c.title.slice(0, 80),
      keyFacts: c.keyFacts.slice(0, 3).map((f) => f.slice(0, 140)),
      sources: c.sourceNames.slice(0, 4),
      hasChart: Boolean(c.chartSnapshot),
    })),
    recentCaptions: (session?.recentUtterances ?? []).slice(-8).map((u, idx) => ({
      sourceId: `caption_${idx + 1}`,
      speaker: u.speaker.slice(0, 40),
      text: u.text.slice(0, 180),
    })),
    ...(session?.speechBrief?.digest ? { speechBrief: session.speechBrief } : {}),
    ...(input.vaultCheatSheet ? { vaultCheatSheet: input.vaultCheatSheet } : {}),
    ...(input.priorMeetings?.length ? { priorMeetings: input.priorMeetings.slice(0, 3) } : {}),
  };
}

export function renderContextSheetForPrompt(sheet: ContextSheet): string {
  const payload = {
    mode: sheet.mode,
    speaker: sheet.speaker,
    participants: sheet.participants,
    vault: sheet.vault
      ? {
          name: sheet.vault.name,
          scoped: Boolean(sheet.scopedDocumentIds?.length),
          documents: sheet.vault.docs.map((d) => ({
            id: d.id,
            name: d.name,
            ...(d.title && d.title !== d.name ? { title: d.title } : {}),
            ...(d.pageCount ? { pages: d.pageCount } : {}),
            ...(d.summary ? { summary: d.summary } : {}),
            ...(d.catalog?.metrics?.length ? { metrics: d.catalog.metrics.slice(0, 8) } : {}),
            ...(d.catalog?.periods?.length ? { periods: d.catalog.periods.slice(0, 6) } : {}),
            ...(d.tables?.length ? { tables: d.tables } : {}),
            ...(d.figures?.length ? { figures: d.figures } : {}),
            ...(d.effectiveDate ? { effectiveDate: d.effectiveDate } : {}),
            ...(d.sourcePriority ? { priority: d.sourcePriority } : {}),
          })),
          ...(sheet.vaultCheatSheet?.overlaps.length
            ? { metricOverlaps: sheet.vaultCheatSheet.overlaps.slice(0, 6) }
            : {}),
        }
      : null,
    selectedText: sheet.selectedText,
    screenHint: sheet.screenHint,
    recentCards: sheet.recentCards,
    recentCaptions: sheet.recentCaptions,
    ...(sheet.speechBrief ? { speechBrief: sheet.speechBrief.digest } : {}),
    ...(sheet.priorMeetings?.length
      ? {
          priorMeetings: sheet.priorMeetings.map((m, idx) => ({
            sourceId: `memory_${idx + 1}`,
            title: m.title,
            endedAt: m.endedAt,
            ...(m.decisions.length ? { decisions: m.decisions.slice(0, 2) } : {}),
            ...(m.openQuestions.length ? { openQuestions: m.openQuestions.slice(0, 2) } : {}),
          })),
        }
      : {}),
  };
  return JSON.stringify(payload);
}
