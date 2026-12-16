import { describe, expect, it } from 'vitest';
import type { ICache } from '../services/cache.js';
import {
  appendCardToContext,
  loadSessionContext,
  mergeClientContext,
  saveSessionContext,
} from './session-context.js';
import { applyChartTransform, buildConversationalResponse, classifyIntent } from './intent-router.js';

function memoryCache(): ICache {
  const store = new Map<string, string>();
  return {
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, value);
    },
    async del(key) {
      store.delete(key);
    },
  };
}

describe('Orumi context & intent router', () => {
  it('routes greetings and social pleasantries cleanly without echoing the question', async () => {
    const cache = memoryCache();
    let ctx = await loadSessionContext(cache, 'user-1', 'room-abc');
    ctx = mergeClientContext(ctx, 'user-1', {
      speakerName: 'Aarav',
      speakerRole: 'host',
      participants: [
        { name: 'Aarav', role: 'host' },
        { name: 'Maya', role: 'guest' },
      ],
      vaultId: 'v-1',
      vaultName: 'Q3 Financial Review',
    });

    const intent = classifyIntent('How are you, Orumi?', ctx);
    expect(intent.kind).toBe('greeting_or_social');
    expect(classifyIntent('or me, how are you?', ctx).kind).toBe('greeting_or_social');
    expect(classifyIntent('arumi how are you doing', ctx).kind).toBe('greeting_or_social');

    if (intent.kind !== 'greeting_or_social') throw new Error('Expected greeting_or_social');
    const card = await buildConversationalResponse('How are you, Orumi?', intent, ctx);
    expect(card.visibility).toBe('private');
    expect(card.kindHint).toBe('conversation');
    expect(card.title).toBe('Orumi');
    const paragraph = card.blocks.find((b) => b.kind === 'text')?.paragraphs.join(' ') ?? '';
    expect(paragraph.toLowerCase()).toContain('aarav');
    expect(paragraph.toLowerCase()).not.toContain('how are you');
  });

  it('answers vault inventory, participant roster, and cumulative session recap deterministically', async () => {
    const cache = memoryCache();
    let ctx = await loadSessionContext(cache, 'user-1', 'room-xyz');
    ctx = mergeClientContext(ctx, 'user-1', {
      speakerName: 'Priya',
      speakerRole: 'host',
      participants: [
        { name: 'Priya', role: 'host' },
        { name: 'Sam', role: 'guest' },
      ],
      vaultId: 'v-2',
      vaultName: 'Research Pack',
      vaultDocuments: [{ id: 'd1', name: 'AI-in-Science.pdf', status: 'ready', summary: '42-page study' }],
    });

    ctx = appendCardToContext(ctx, {
      cardId: 'card-1',
      sourceMode: 'vault',
      question: 'Show Q3 revenue',
      title: 'Q3 Revenue',
      keyFacts: ['Jul=100$', 'Sep=180$'],
      sourceNames: ['Report.pdf'],
      chartSnapshot: {
        measure: 'Q3 Revenue',
        unit: '$',
        type: 'bar',
        chronological: true,
        composition: false,
        series: [
          { label: 'Jul', value: 100 },
          { label: 'Aug', value: 140 },
          { label: 'Sep', value: 180 },
        ],
      },
    });
    await saveSessionContext(cache, 'user-1', ctx);
    const reloaded = await loadSessionContext(cache, 'user-1', 'room-xyz');

    const docsIntent = classifyIntent("What's in this vault?", reloaded);
    expect(docsIntent).toMatchObject({ kind: 'assistant_meta', topic: 'vault_contents' });
    if (docsIntent.kind === 'assistant_meta') {
      const docsCard = await buildConversationalResponse("What's in this vault?", docsIntent, reloaded);
      expect(docsCard.visibility).toBe('private');
      expect(JSON.stringify(docsCard.blocks)).toContain('AI-in-Science.pdf');
    }

    const recapIntent = classifyIntent('Summarize what we have discussed so far', reloaded);
    expect(recapIntent).toMatchObject({ kind: 'assistant_meta', topic: 'session_recap' });
    if (recapIntent.kind === 'assistant_meta') {
      const recapCard = await buildConversationalResponse('Summarize what we have discussed so far', recapIntent, reloaded);
      expect(JSON.stringify(recapCard.blocks)).toContain('Q3 Revenue');
    }

    const transformIntent = classifyIntent('make it a horizontal chart sorted descending', reloaded);
    expect(transformIntent).toMatchObject({ kind: 'chart_transform', targetType: 'horizontal', sort: 'desc' });
    if (transformIntent.kind === 'chart_transform') {
      const transformed = applyChartTransform(reloaded.cardLedger.at(-1)!.chartSnapshot!, transformIntent);
      expect(transformed?.visualization.type).toBe('horizontal');
      expect(transformed?.visualization.series[0].label).toBe('Sep');
      expect(transformed?.card.visibility).toBe('private');
    }

    const graphicalFollowup = classifyIntent('I wanted to be in a graphical form.', reloaded);
    expect(graphicalFollowup.kind).toBe('chart_transform');
    if (graphicalFollowup.kind === 'chart_transform') {
      expect(graphicalFollowup.targetType).toBe('line');
    }
  });
});
