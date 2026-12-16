import { randomUUID } from 'node:crypto';
import {
  chooseVaultChart,
  parseCardSpec,
  type CardBlock,
  type CardSpec,
  type VaultChart,
  type VaultChartPreference,
} from '@stash/card-spec';
import { cleanQuestionEcho } from '@stash/meeting-spec';
import type { GenerationProvider } from '../generation/provider.js';
import {
  compactPromptContext,
  type ChartSnapshot,
  type MeetingSessionContext,
} from './session-context.js';

export type RoutedIntent =
  | { kind: 'greeting_or_social'; normalized: string }
  | { kind: 'assistant_meta'; topic: 'identity' | 'participants' | 'vault_contents' | 'session_recap'; normalized: string }
  | { kind: 'chart_transform'; targetType?: VaultChartPreference; sort?: 'asc' | 'desc'; topN?: number }
  | { kind: 'knowledge'; normalized: string; isClarificationReply: boolean };

const WAKE_NAME_RE = /(?:orumi|oromi|arumi|urumi|orummy|o\s*rummy|roomie|roomy|or\s+me|our\s+me|for\s+me|assistant)/;
const WAKE_PREFIX_RE = new RegExp(
  `^(?:(?:hey|hi|hello|yo|ok(?:ay)?|dear|please|tell\\s+me)[,\\s]+)*${WAKE_NAME_RE.source}[,:\\s]*`,
  'i',
);
const WAKE_SUFFIX_RE = new RegExp(`[,:\\s]+${WAKE_NAME_RE.source}[?!.\\s]*$`, 'i');

const SOCIAL_ONLY_RE =
  /^(?:hi|hello|hey|yo|hiya|greetings|good\s+(?:morning|afternoon|evening|night)(?:\s+(?:everyone|all|team))?|how\s+(?:are|r)\s+(?:you|u|things|we)(?:\s+(?:doing|all))?|how\s+you\s+doing|how(?:'s|\s+is)\s+(?:it\s+going|everything|your\s+day)|what(?:'s|\s+is)\s+up|sup|thanks?(?:\s+you)?(?:\s+so\s+much)?|thank\s+you|ty|nice(?:\s+job|\s+work)?|great(?:\s+job)?|awesome|cool|got\s+it|can\s+you\s+hear\s+me|are\s+you\s+(?:there|listening|ready|ok(?:ay)?|awake|alive)|hello\s+there|hi\s+there|hey\s+there|bye|goodbye|see\s+you)[?!.\s]*$/i;

const IDENTITY_RE =
  /^(?:who\s+(?:are|r)\s+(?:you|u)|what\s+(?:are|r)\s+(?:you|u)|what(?:'s|\s+is)\s+your\s+name|introduce\s+yourself|what\s+can\s+you\s+do|how\s+do\s+you\s+work|help\s+me|say\s+hi|tell\s+(?:me|us)\s+about\s+yourself)[?!.\s]*$/i;

const PARTICIPANTS_RE =
  /^(?:who(?:'s|\s+is)\s+(?:in|on)\s+(?:this|the)\s+(?:call|meeting|room)|who\s+am\s+i\s+(?:talking|chatting|speaking)\s+(?:to|with)|list\s+participants)[?!.\s]*$/i;

const VAULT_CONTENTS_RE =
  /^(?:what(?:'s|\s+is)\s+in\s+(?:this|the|my)\s+vault|what\s+(?:documents?|files?|pdfs?|reports?)\s+(?:are|do\s+we\s+have)\s*(?:loaded|uploaded|here|in\s+(?:this|the)\s+vault)?|list\s+(?:documents?|files?|pdfs?)|which\s+(?:documents?|files?|pdfs?)\s+do\s+we\s+have)[?!.\s]*$/i;

const SESSION_RECAP_RE =
  /^(?:summarize\s+(?:what\s+we(?:'ve|\s+have)?\s+(?:discussed|covered)(?:\s+so\s+far)?|this\s+(?:meeting|call)|the\s+cards|so\s+far)|what\s+have\s+we\s+(?:covered|discussed|looked\s+at)(?:\s+so\s+far)?|recap(?:\s+the\s+(?:meeting|call|cards))?|what\s+cards\s+(?:did\s+we|have\s+we)\s+(?:generate|see|look\s+at))[?!.\s]*$/i;

const CHART_TRANSFORM_RE =
  /^(?:(?:now|please|can\s+you|could\s+you)\s+)*(?:(?:make|turn|convert|switch|change|show|render|display|plot|draw)\s+(?:it|that|this|the\s+(?:chart|graph|data|table|last\s+one))(?:\s+(?:to|into|as|in))?\s+(?:a\s+)?(?:vertical\s+bars?|horizontal(?:\s+(?:bars?|chart|graph|plot))?|bar(?:\s+(?:chart|graph|plot|form|format))?|bars?|pie(?:\s+(?:chart|graph|plot))?|donut(?:\s+(?:chart|graph|plot))?|doughnut(?:\s+(?:chart|graph|plot))?|line(?:\s+(?:chart|graph|plot))?|area(?:\s+(?:chart|graph|plot))?|graphical(?:\s+(?:form|format|view))?|visual(?:\s+(?:form|format|view))?|graph|chart|table)(?:\s+(?:sorted|sort(?:ed)?\s+by)?\s*(?:descending|ascending|desc|asc|highest|lowest))?|(?:i\s+want(?:ed)?(?:\s+(?:it|this|that))?(?:\s+to\s+be)?(?:\s+(?:in|as))?\s+(?:a\s+)?(?:graphical|graphic|visual|bar|pie|donut|line|chart|graph)\s*(?:form|format|view|way)?)|(?:in\s+)?(?:a\s+)?(?:graphical|graphic|visual)\s+(?:form|format|view)|(?:sort\s+(?:it|that|this)?\s*(?:descending|ascending|desc|asc|highest|lowest|top\s+\d+))|show\s+top\s+\d+)[?!.\s]*$/i;

export function classifyIntent(
  rawText: string,
  ctx: MeetingSessionContext,
): RoutedIntent {
  const cleaned = cleanQuestionEcho(rawText).replace(/\s+/g, ' ').trim();
  const stripped = cleaned
    .replace(WAKE_PREFIX_RE, '')
    .replace(WAKE_SUFFIX_RE, '')
    .trim();

  if (SOCIAL_ONLY_RE.test(stripped) || SOCIAL_ONLY_RE.test(cleaned)) {
    return { kind: 'greeting_or_social', normalized: cleaned };
  }
  if (IDENTITY_RE.test(stripped)) {
    return { kind: 'assistant_meta', topic: 'identity', normalized: cleaned };
  }
  if (PARTICIPANTS_RE.test(stripped)) {
    return { kind: 'assistant_meta', topic: 'participants', normalized: cleaned };
  }
  if (VAULT_CONTENTS_RE.test(stripped)) {
    return { kind: 'assistant_meta', topic: 'vault_contents', normalized: cleaned };
  }
  if (SESSION_RECAP_RE.test(stripped)) {
    return { kind: 'assistant_meta', topic: 'session_recap', normalized: cleaned };
  }

  const lastChartCard = [...ctx.cardLedger].reverse().find((c) => c.chartSnapshot);
  if (lastChartCard?.chartSnapshot && CHART_TRANSFORM_RE.test(cleaned)) {
    const targetType: VaultChartPreference | undefined = /\bpie\b/i.test(cleaned)
      ? 'pie'
      : /\b(donut|doughnut)\b/i.test(cleaned)
        ? 'donut'
        : /\bhorizontal\b/i.test(cleaned)
          ? 'horizontal'
          : /\barea\b/i.test(cleaned)
            ? 'area'
            : /\bline\b/i.test(cleaned)
              ? 'line'
              : /\btable\b/i.test(cleaned)
                ? 'table'
                : /\bbars?\b/i.test(cleaned)
                  ? 'bar'
                  : /\b(graphical|graphic|visual|graph|chart|plot)\b/i.test(cleaned)
                    ? (lastChartCard.chartSnapshot.chronological
                        ? 'line'
                        : lastChartCard.chartSnapshot.composition
                          ? 'donut'
                          : lastChartCard.chartSnapshot.series.length > 5 ||
                              lastChartCard.chartSnapshot.series.some((p) => p.label.length > 14)
                            ? 'horizontal'
                            : 'bar')
                    : undefined;
    const sort = /\b(asc|ascending|lowest|smallest)\b/i.test(cleaned)
      ? 'asc'
      : /\b(desc|descending|highest|largest|top)\b/i.test(cleaned)
        ? 'desc'
        : undefined;
    const topMatch = /\btop\s+(\d+)\b/i.exec(cleaned);
    const topN = topMatch ? Math.max(2, Math.min(20, Number(topMatch[1]))) : undefined;
    return { kind: 'chart_transform', targetType, sort, topN };
  }

  const isClarificationReply =
    !!ctx.clarificationPending &&
    Date.now() - ctx.clarificationPending.at < 120_000 &&
    cleaned.length <= 70 &&
    !/\?|^(?:what|where|which|how|who|why|when|show|draw|plot|compare|summarize)\b/i.test(
      cleaned,
    );

  return { kind: 'knowledge', normalized: cleaned, isClarificationReply };
}

export function applyChartTransform(
  snapshot: ChartSnapshot,
  transform: Extract<RoutedIntent, { kind: 'chart_transform' }>,
): { card: CardSpec; visualization: VaultChart } | null {
  let series = [...snapshot.series];
  if (transform.sort === 'desc') series.sort((a, b) => b.value - a.value);
  else if (transform.sort === 'asc') series.sort((a, b) => a.value - b.value);
  if (transform.topN && series.length > transform.topN) {
    series = series.slice(0, transform.topN);
  }
  if (series.length < 2) return null;

  const pref = transform.targetType ?? snapshot.type;
  const visualization = chooseVaultChart(
    series,
    snapshot.measure,
    snapshot.unit,
    pref,
    snapshot.type,
    snapshot.composition,
  );
  if (transform.sort === 'desc') {
    visualization.series = [...visualization.series].sort((a, b) => b.value - a.value);
  } else if (transform.sort === 'asc') {
    visualization.series = [...visualization.series].sort((a, b) => a.value - b.value);
  }
  if (snapshot.seriesGroups?.length && visualization.type !== 'pie' && visualization.type !== 'donut') {
    visualization.seriesGroups = snapshot.seriesGroups;
  }

  const block: CardBlock =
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
        };

  const parsed = parseCardSpec({
    v: 1,
    id: randomUUID(),
    revision: 1,
    title: snapshot.measure.slice(0, 60),
    blocks: [block],
    visibility: 'private',
    kindHint: 'answer',
  });
  if (!parsed.ok) return null;
  return { card: parsed.value, visualization };
}

export async function buildConversationalResponse(
  utterance: string,
  intent: Extract<RoutedIntent, { kind: 'greeting_or_social' | 'assistant_meta' }>,
  ctx: MeetingSessionContext,
  provider?: GenerationProvider,
): Promise<CardSpec> {
  const name = ctx.speaker.name !== 'Participant' ? ctx.speaker.name : '';
  const greet = name ? `Hey ${name}` : 'Hi there';
  const others = ctx.participants
    .map((p) => p.name)
    .filter((n) => n && n !== ctx.speaker.name);

  // Instant, zero-echo deterministic path for structural meta queries
  if (intent.kind === 'assistant_meta') {
    if (intent.topic === 'participants') {
      const list = ctx.participants.length
        ? ctx.participants.map((p) => `${p.name} (${p.role})`)
        : [`${ctx.speaker.name} (${ctx.speaker.role})`];
      const spec = parseCardSpec({
        v: 1,
        id: randomUUID(),
        revision: 1,
        title: 'In this meeting',
        blocks: [{ kind: 'bullets', items: list.slice(0, 6) }],
        visibility: 'private',
        kindHint: 'conversation',
      });
      if (spec.ok) return spec.value;
    }
    if (intent.topic === 'vault_contents') {
      const docs = ctx.activeVault?.documents ?? [];
      const items = docs.length
        ? docs.slice(0, 6).map((d) => `${d.name}${d.summary ? ` — ${d.summary.slice(0, 100)}` : ''}`)
        : ['No active vault selected yet. Open Vault to pick or upload documents.'];
      const spec = parseCardSpec({
        v: 1,
        id: randomUUID(),
        revision: 1,
        title: ctx.activeVault ? `Vault: ${ctx.activeVault.name}`.slice(0, 60) : 'Active vault',
        blocks: [{ kind: 'bullets', items }],
        visibility: 'private',
        kindHint: 'conversation',
      });
      if (spec.ok) return spec.value;
    }
  }

  // Use fast Gemini Flash-Lite / provider for genuine natural dialogue when available
  if (provider && provider.id !== 'mock') {
    try {
      const res = await provider.generateStructured({
        schemaName: 'orumi_conversation',
        maxOutputTokens: 220,
        timeoutMs: 3500,
        system: [
          'You are Orumi, a warm, sharp live visual meeting assistant sitting beside the user during a call.',
          'Respond naturally and conversationally in 1-2 short sentences (under 220 chars total) or up to 3 concise bullets.',
          'NEVER repeat or echo the user question back as your answer.',
          'Use only facts from the provided session context (speaker name, participants, active vault documents, cards already discussed).',
          'Return JSON {"title":"short friendly header (not the question)","reply":"warm direct response","bullets":["optional short bullets"]}.',
        ].join(' '),
        user: JSON.stringify({
          utterance,
          intent: intent.kind,
          context: compactPromptContext(ctx),
        }),
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            title: { type: 'string' },
            reply: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'reply', 'bullets'],
        },
      });
      const json = res.json as { title?: unknown; reply?: unknown; bullets?: unknown };
      const reply = typeof json?.reply === 'string' ? json.reply.trim() : '';
      const rawTitle = typeof json?.title === 'string' ? json.title.trim() : 'Orumi';
      const sameAsQuestion =
        reply.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') ===
        utterance.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      if (reply && !sameAsQuestion) {
        const bullets = Array.isArray(json.bullets)
          ? json.bullets.filter((b): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 4)
          : [];
        const blocks: CardBlock[] = [{ kind: 'text', paragraphs: [reply.slice(0, 320)] }];
        if (bullets.length) blocks.push({ kind: 'bullets', items: bullets.map((b) => b.slice(0, 160)) });
        const parsed = parseCardSpec({
          v: 1,
          id: randomUUID(),
          revision: 1,
          title: rawTitle.slice(0, 60) || 'Orumi',
          blocks,
          visibility: 'private',
          kindHint: 'conversation',
        });
        if (parsed.ok) return parsed.value;
      }
    } catch {
      /* Fall back cleanly to contextual local response below */
    }
  }

  // Deterministic contextual fallback (used in offline/mock/timeout modes)
  let title = 'Orumi';
  let reply = `${greet}! I'm doing great and ready whenever you need a chart, doc lookup, or quick answer.`;
  const extraBullets: string[] = [];

  if (intent.kind === 'assistant_meta' && intent.topic === 'session_recap') {
    title = 'Meeting recap so far';
    if (ctx.cardLedger.length) {
      reply = `We've generated ${ctx.cardLedger.filter((c) => c.sourceMode !== 'conversation').length} visual/answer cards so far.`;
      extraBullets.push(
        ...ctx.cardLedger
          .filter((c) => c.sourceMode !== 'conversation')
          .slice(-5)
          .map((c) => `${c.title}: ${c.keyFacts[0] ?? c.question}`.slice(0, 160)),
      );
    } else {
      reply = 'No data cards have been generated in this session yet. Press Shift or click Ask to pull up your first card.';
    }
  } else if (intent.kind === 'assistant_meta' && intent.topic === 'identity') {
    title = 'Meet Orumi';
    reply = 'I am Orumi, your live meeting copilot. I pull charts, figures, and facts from your Vault or the web mid-call.';
    if (ctx.activeVault) extraBullets.push(`Active vault: ${ctx.activeVault.name}`);
  } else {
    if (ctx.activeVault && others.length) {
      reply = `${greet}! Doing well — ready to pull answers from "${ctx.activeVault.name}" for your call with ${others.slice(0, 3).join(', ')}.`;
    } else if (ctx.activeVault) {
      reply = `${greet}! Doing great and keeping "${ctx.activeVault.name}" ready for your next question.`;
    } else if (others.length) {
      reply = `${greet}! Ready in your call with ${others.slice(0, 3).join(', ')}. Ask anything or pick a vault anytime.`;
    }
  }

  const blocks: CardBlock[] = [{ kind: 'text', paragraphs: [reply] }];
  if (extraBullets.length) blocks.push({ kind: 'bullets', items: extraBullets });
  const parsed = parseCardSpec({
    v: 1,
    id: randomUUID(),
    revision: 1,
    title,
    blocks,
    visibility: 'private',
    kindHint: 'conversation',
  });
  return parsed.ok
    ? parsed.value
    : {
        v: 1,
        id: randomUUID(),
        revision: 1,
        title: 'Orumi',
        blocks: [{ kind: 'text', paragraphs: [reply] }],
        visibility: 'private',
        kindHint: 'conversation',
      };
}
