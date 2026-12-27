/**
 * Generate card route (plan §4b).
 *
 * POST /api/ai/generate-card — auth required.
 * Body: { transcript: string, context?: string }
 * Calls CardGenerator.generate(), returns the card spec, and pushes the card
 * as a {t:'show', origin:'generated'} frame over the user's existing WS
 * session (if they have one connected).
 */
import { shapeSvg } from '../generation/shapes.js';
import { Router } from 'express';
import type { CardSpec } from '@stash/card-spec';
import type { AuthProvider } from '../auth/supabase.js';
import { requireAuth, type AuthedRequest } from '../auth/middleware.js';
import type { CardGenerator, GenerateOutcome } from '../generation/card-generator.js';
import type { ClientContextInput } from '../context/session-context.js';
import { findSessionByUserId } from '../ws/session-registry.js';
import { captureServerEvent } from '../analytics/posthog.js';

function cardHasChart(card: CardSpec): boolean {
  return card.blocks.some((b) => b.kind === 'bar_chart' || b.kind === 'line_chart');
}

function readHistory(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).filter((entry): entry is string => typeof entry === 'string')
    .map(entry => entry.trim().slice(0, 320)).filter(Boolean);
}

export function createGenerateCardRouter(
  authProvider: AuthProvider,
  generator: CardGenerator,
): Router {
  const router = Router();
  router.get('/api/shapes/:key.svg', (req, res) => {
    const svg = shapeSvg(req.params.key);
    if (!svg) { res.sendStatus(404); return; }
    res.set('Cross-Origin-Resource-Policy', 'cross-origin')
      .set('Cache-Control', 'public, max-age=86400').type('image/svg+xml').send(svg);
  });
  // A bounded public demonstration uses server credentials, never a visitor's
  // private library or stored provider key. Limits are shared per process.
  const visitors = new Map<string, { start: number; count: number }>();
  let hourStart = Date.now(), hourCount = 0;
  router.post('/api/demo/generate-card', async (req, res) => {
    const transcript = req.body?.transcript;
    if (typeof transcript !== 'string' || transcript.trim().length < 2 || transcript.length > 220) {
      res.status(400).json({ message: 'Ask a question between 2 and 220 characters.' }); return;
    }
    const now = Date.now(), address = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (now - hourStart >= 3_600_000) { hourStart = now; hourCount = 0; }
    for (const [key, value] of visitors) if (now - value.start >= 60_000) visitors.delete(key);
    const visitor = visitors.get(address) ?? { start: now, count: 0 };
    if (visitor.count >= 6 || hourCount >= 30 || visitors.size >= 1000) {
      res.status(429).json({ message: 'The live demo is busy. Please try again in a little while.' }); return;
    }
    visitors.set(address, { ...visitor, count: visitor.count + 1 }); hourCount++;
    const startedAt = performance.now();
    const guestCtx = (req.body?.sessionContext as ClientContextInput | undefined) ?? undefined;
    const outcome = await generator.generate('public-landing-demo', transcript.trim(), {
      web: true,
      autoDismissMs: 0,
      history: readHistory(req.body?.history),
      context: guestCtx ? { ...guestCtx, mode: 'meeting' } : { mode: 'meeting' },
    });
    if (outcome.kind === 'failed') {
      res.status(503).json({ message: 'The instrument could not find an answer. Please try again.' }); return;
    }
    const headerDistinctId = req.get('x-posthog-distinct-id')?.trim();
    captureServerEvent({
      distinctId: headerDistinctId || `demo:${address}`,
      event: 'card_generated',
      properties: {
        mode: 'demo',
        has_chart: cardHasChart(outcome.card),
        source_used: outcome.provider,
        from_cache: outcome.fromCache,
        latency_ms: Math.round(performance.now() - startedAt),
      },
    });
    res.json({ card: outcome.card, provider: outcome.provider, fromCache: outcome.fromCache });
  });

  router.post('/api/ai/generate-card', requireAuth(authProvider), async (req: AuthedRequest, res) => {
    const { transcript, context: _context } = req.body as {
      transcript?: string;
      context?: string;
    };

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length === 0) {
      res.status(400).json({ error: 'missing_transcript', message: 'transcript is required' });
      return;
    }

    const startedAt = performance.now();
    const clientCtx = (req.body?.sessionContext as ClientContextInput | undefined) ?? undefined;
    const outcome: GenerateOutcome = await generator.generate(req.user!.id, transcript, {
      web: _context === "meeting",
      history: _context === 'meeting' ? readHistory(req.body?.history) : [],
      context: {
        ...clientCtx,
        mode: _context === 'rehearsal' ? 'rehearsal' : 'meeting',
      },
      autoDismissMs: 12_000, // default; the WS path uses the user's actual setting
    });

    if (outcome.kind === 'failed') {
      // Don't send generate_failed via HTTP — the WS session handles that
      res.status(400).json({ error: outcome.code, message: outcome.message });
      return;
    }

    captureServerEvent({
      distinctId: req.user!.id,
      event: 'card_generated',
      properties: {
        mode: _context === 'rehearsal' ? 'rehearsal' : 'room',
        has_chart: cardHasChart(outcome.card),
        source_used: outcome.grounded ? 'grounded' : outcome.provider,
        provider: outcome.provider,
        grounded: outcome.grounded,
        from_cache: outcome.fromCache,
        latency_ms: Math.round(performance.now() - startedAt),
      },
    });

    // Native meetings publish only through the role-checked meeting socket.
    const session = _context === 'meeting' || outcome.card.visibility === 'private' ? null : findSessionByUserId(req.user!.id);
    if (session) {
      session.send({
        t: 'show',
        card: outcome.card,
        matchedPhrase: transcript.slice(0, 120),
        score: 1,
        origin: 'generated',
      });
    }

    res.json({
      card: outcome.card,
      fromCache: outcome.fromCache,
      provider: outcome.provider,
      model: outcome.model,
      grounded: outcome.grounded,
    });
  });

  return router;
}
