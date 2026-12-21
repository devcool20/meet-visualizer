import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  GenerationProvider,
  StructuredRequest,
  StructuredResult,
  ToolTurnRequest,
  ToolTurnResult,
} from '../generation/provider.js';
import { EVAL_DIR } from './corpus.js';

export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Null when no rate is configured for the model; never guessed. */
  cost: number | null;
  currency: string | null;
}

export interface Rate {
  inputPerMTok: number;
  outputPerMTok: number;
  currency: string;
}

/**
 * `answerFromVault` owns its provider calls, so the only way to see what a run
 * spent is to count on the way through. Wrapping also catches the judge, which
 * uses the same provider.
 */
export function meteredProvider(inner: GenerationProvider): { provider: GenerationProvider; usage: Usage } {
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, cost: null, currency: null };
  const provider: GenerationProvider = {
    id: inner.id,
    model: inner.model,
    async generateStructured(req: StructuredRequest): Promise<StructuredResult> {
      const result = await inner.generateStructured(req);
      usage.calls += 1;
      if (result.usage) {
        usage.inputTokens += result.usage.inputTokens;
        usage.outputTokens += result.usage.outputTokens;
      }
      return result;
    },
    ...(inner.runToolTurn
      ? {
          async runToolTurn(req: ToolTurnRequest): Promise<ToolTurnResult> {
            const result = await inner.runToolTurn!(req);
            usage.calls += 1;
            if (result.usage) {
              usage.inputTokens += result.usage.inputTokens;
              usage.outputTokens += result.usage.outputTokens;
            }
            return result;
          },
        }
      : {}),
  };
  return { provider, usage };
}

/**
 * Rates live in `engine/eval/rates.json` and ship empty: a wrong price is
 * worse than no price, so cost stays null until someone fills in the real one.
 */
export async function applyRate(usage: Usage, model: string, override?: Record<string, Rate>): Promise<void> {
  const rates =
    override ??
    (await readFile(path.join(EVAL_DIR, 'rates.json'), 'utf8').then(
      (text) => JSON.parse(text) as Record<string, Rate>,
      () => ({}) as Record<string, Rate>,
    ));
  const rate = rates[model];
  if (!rate || !usage.calls) return;
  usage.cost =
    (usage.inputTokens / 1_000_000) * rate.inputPerMTok + (usage.outputTokens / 1_000_000) * rate.outputPerMTok;
  usage.currency = rate.currency;
}
