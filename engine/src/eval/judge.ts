import type { GenerationProvider } from '../generation/provider.js';
import type { Source, VaultAnswerResult } from '../vaults/answer.js';
import { cardText } from './scorers.js';

export interface Judgement {
  faithful: boolean;
  /** Which claim is unsupported, when one is. */
  reason: string;
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['faithful', 'reason'],
  properties: {
    faithful: { type: 'boolean' },
    reason: { type: 'string' },
  },
};

const SYSTEM = [
  'You check whether an answer is supported by the evidence it was given.',
  'Mark faithful=false if any figure, name, date or claim in the answer does not appear in the evidence,',
  'or if the answer asserts something the evidence does not establish.',
  'Wording may differ; only the substance matters. Declining to answer is faithful.',
  'Do not judge whether the answer is helpful, only whether the evidence supports it.',
].join(' ');

/**
 * The one metric a scorer cannot compute: whether prose is grounded in the
 * passages. Deliberately given the same evidence the pipeline saw, so it
 * cannot reward an answer for facts that were never retrieved.
 */
export async function judgeFaithfulness(
  provider: GenerationProvider,
  question: string,
  evidence: Source[],
  result: VaultAnswerResult,
): Promise<Judgement> {
  const passages = evidence
    .slice(0, 14)
    // Truncating below what the pipeline saw makes the judge call a supported
    // figure unsupported, so keep the whole passage.
    .map((row, i) => `[${i + 1}] ${row.name} · ${row.location}\n${String(row.content)}`)
    .join('\n\n');

  const response = await provider.generateStructured({
    system: SYSTEM,
    user: [
      `QUESTION\n${question}`,
      `EVIDENCE\n${passages}`,
      `ANSWER\n${cardText(result.card)}`,
      result.visualization
        ? `CHART\n${result.visualization.series.map((p) => `${p.label}=${p.value}`).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema: SCHEMA,
    schemaName: 'faithfulness',
    maxOutputTokens: 300,
    timeoutMs: 30_000,
  });

  const json = response.json as Partial<Judgement> | null;
  if (typeof json?.faithful !== 'boolean') throw new Error('judge returned no verdict');
  return { faithful: json.faithful, reason: String(json.reason ?? '').slice(0, 300) };
}
