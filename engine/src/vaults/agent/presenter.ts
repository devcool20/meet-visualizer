import { randomUUID } from 'node:crypto';
import { parseCardSpec, type CardBlock, type CardSpec, type VaultChart } from '@stash/card-spec';
import type { VaultAnswerResult, VaultAnswerSource } from '../answer.js';
import type { AgentStore } from './store.js';
import { stripInlineSourceRefs, type AgentDraft, type ComputationReceipt } from './verifier.js';
import type { Source } from '../answer.js';

function clipTitle(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return 'Orumi answer';
  return clean.length <= 64 ? clean : clean.slice(0, 64).replace(/\s+\S*$/, '').trimEnd() || clean.slice(0, 64);
}

function cleanBullet(raw: string, citationIds: Array<string | number>): string {
  return stripInlineSourceRefs(raw, citationIds).trim().replace(/^\d+[.)]\s+/, '').replace(/\s+/g, ' ').slice(0, 260);
}

function makeSpec(
  title: string,
  blocks: CardBlock[],
  kindHint: CardSpec['kindHint'],
  visibility: 'private' | 'room',
): CardSpec {
  const parsed = parseCardSpec({
    v: 1,
    id: randomUUID(),
    revision: 1,
    title: clipTitle(title),
    blocks: blocks.length ? blocks : [{ kind: 'text', paragraphs: ['No details available.'] }],
    visibility,
    kindHint,
  });
  if (!parsed.ok) {
    return {
      v: 1,
      id: randomUUID(),
      revision: 1,
      title: clipTitle(title),
      blocks: [{ kind: 'text', paragraphs: ['Unable to format this card.'] }],
      visibility: 'private',
      kindHint: 'clarify',
    };
  }
  return parsed.value;
}

export async function presentVerifiedDraft(input: {
  draft: AgentDraft;
  citedSources: Source[];
  computations: Map<string, ComputationReceipt>;
  figures: Map<string, { row: Source; figure: import('../artifacts.js').FigureArtifact }>;
  store?: AgentStore;
  webSources?: Map<string, { title: string; url: string; excerpt: string }>;
  conflictNotes?: string[];
}): Promise<VaultAnswerResult> {
  const { draft, citedSources, computations, figures, store, webSources, conflictNotes } = input;

  if (draft.answerKind === 'refuse') {
    const msg = draft.refusalReason || draft.summary || 'I could not find enough evidence in this vault for that question.';
    return {
      card: makeSpec('No supporting source found', [{ kind: 'text', paragraphs: [msg.slice(0, 400)] }], 'answer', 'private'),
      sources: [],
      evidenceOutcome: 'missing',
    };
  }

  if (draft.answerKind === 'clarify') {
    return {
      card: makeSpec(draft.title || 'Quick clarification', [{ kind: 'text', paragraphs: [(draft.summary || draft.title).slice(0, 400)] }], 'clarify', 'private'),
      sources: [],
    };
  }

  const usedReceipts = draft.computationIds
    .map((id) => computations.get(id))
    .filter((r): r is ComputationReceipt => Boolean(r));

  const sources: VaultAnswerSource[] = [];
  const seenKey = new Set<string>();
  const pushSource = (src: VaultAnswerSource) => {
    const k = `${src.name}|${src.location}`;
    if (seenKey.has(k)) return;
    seenKey.add(k);
    sources.push(src);
  };
  for (const s of citedSources) {
    pushSource({
      name: s.name,
      location: s.effective_date ? `${s.location} (${s.effective_date})` : s.location,
      excerpt: s.content.slice(0, 500),
    });
  }
  for (const r of usedReceipts) {
    pushSource({ name: r.documentName, location: r.location, excerpt: r.summary.slice(0, 500) });
  }
  if (webSources) {
    for (const rawId of draft.sourceIds) {
      const w = webSources.get(String(rawId));
      if (w) pushSource({ name: w.title, location: w.url, excerpt: w.excerpt.slice(0, 400) });
    }
  }

  const blocks: CardBlock[] = [];
  let visualization: VaultChart | undefined = draft.chart;

  if (draft.answerKind === 'cropped_figure' && draft.image?.figureId && store?.signUrl) {
    const entry = figures.get(draft.image.figureId);
    if (entry) {
      const key = entry.figure.cropKey || entry.figure.pageKey;
      const [primaryUrl, pageUrl] = await Promise.all([
        store.signUrl(key).catch(() => null),
        entry.figure.pageKey !== key ? store.signUrl(entry.figure.pageKey).catch(() => null) : Promise.resolve(null),
      ]);
      if (primaryUrl) {
        blocks.push({
          kind: 'image',
          url: primaryUrl,
          alt: `${entry.figure.figureId}: ${entry.figure.title}`.slice(0, 150),
          ...(entry.figure.cropKey ? { cropUrl: primaryUrl } : {}),
          ...(pageUrl || primaryUrl ? { pageUrl: pageUrl || primaryUrl } : {}),
        });
      }
    }
  }

  if (draft.answerKind === 'flow' && draft.flowSteps?.length) {
    blocks.push({
      kind: 'status_list',
      ordered: true,
      rows: draft.flowSteps.slice(0, 8).map((step) => ({ state: 'info', text: step.slice(0, 120) })),
    });
  }

  const citationIds = [...draft.sourceIds, ...draft.computationIds];
  if (visualization) {
    if (draft.insight) {
      visualization = {
        ...visualization,
        insight: {
          headline: stripInlineSourceRefs(draft.insight.headline, citationIds).slice(0, 80),
          summary: stripInlineSourceRefs(draft.insight.summary, citationIds).slice(0, 200),
          ...(draft.insight.bullets?.length ? { bullets: draft.insight.bullets.slice(0, 3).map((b) => stripInlineSourceRefs(b, citationIds)).filter(Boolean) } : {}),
          ...(draft.insight.caveat ? { caveat: draft.insight.caveat.slice(0, 120) } : {}),
        },
      };
    }
    blocks.push(
      visualization.type === 'line' || visualization.type === 'area'
        ? {
            kind: 'line_chart',
            series: visualization.series,
            ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
            ...(visualization.type === 'area' ? { area: true } : {}),
            ...(visualization.unit ? { unit: visualization.unit } : {}),
          }
        : {
            kind: 'bar_chart',
            series: visualization.series,
            ...(visualization.seriesGroups ? { seriesGroups: visualization.seriesGroups } : {}),
            ...(visualization.unit ? { unit: visualization.unit } : {}),
          },
    );
  }

  const cleanSummary = stripInlineSourceRefs(draft.summary, citationIds);
  if (cleanSummary) {
    blocks.push({ kind: 'text', paragraphs: [cleanSummary.slice(0, 460)] });
  }
  const cleanBullets = draft.bullets.map((b) => cleanBullet(b, citationIds)).filter(Boolean).slice(0, visualization ? 3 : 6);
  if (cleanBullets.length) {
    blocks.push({ kind: 'bullets', items: cleanBullets });
  }
  const allConflicts = [
    ...(draft.conflictNote?.trim() ? [draft.conflictNote.trim()] : []),
    ...(conflictNotes ?? []),
  ].slice(0, 2);
  if (allConflicts.length) {
    blocks.push({
      kind: 'status_list',
      rows: allConflicts.map((text) => ({ state: 'warn', text: text.slice(0, 140) })),
    });
  }

  return {
    card: makeSpec(draft.title, blocks, 'answer', 'room'),
    ...(visualization ? { visualization } : {}),
    sources: sources.slice(0, 8),
  };
}
