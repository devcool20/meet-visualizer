/**
 * Deterministic, zero-cost meeting speech context analyzer.
 * Runs locally on device or server in <1ms with $0 Deepgram and $0 LLM credits.
 */

export interface CaptionLine {
  speaker: string;
  text: string;
  at?: number;
}

export interface SpeechContextBrief {
  topics: string[];
  entities: string[];
  metrics: string[];
  decisions: string[];
  openQuestions: string[];
  digest: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'have', 'from', 'they', 'will', 'would', 'could',
  'should', 'about', 'there', 'their', 'what', 'when', 'where', 'which', 'while', 'were', 'been',
  'being', 'into', 'than', 'then', 'them', 'also', 'just', 'like', 'know', 'want', 'need', 'make',
  'more', 'some', 'such', 'only', 'very', 'here', 'even', 'much', 'most', 'many', 'over', 'back',
  'good', 'well', 'yeah', 'okay', 'sure', 'right', 'think', 'going', 'really', 'actually', 'maybe',
  'because', 'though', 'something', 'anything', 'nothing', 'someone', 'everyone', 'things', 'thing',
  'talking', 'asking', 'saying', 'look', 'looking', 'kind', 'sort', 'mean', 'does', 'done', 'doing',
  'your', 'ours', 'mine', 'youre', 'thats', 'dont', 'didnt', 'cant', 'wont', 'isnt', 'arent',
  'lets', 'have', 'has', 'had', 'are', 'was', 'not', 'but', 'can', 'our', 'out', 'all', 'one', 'two',
  'now', 'how', 'why', 'who', 'yes', 'nope', 'got', 'get', 'put', 'see', 'say', 'use', 'way', 'still',
]);

const DECISION_RE = /\b(?:we(?:'ll| will| decided| agreed| should)|let'?s\s+(?:go with|do|use|move|ship|focus|start|keep)|action item|follow up|next step|takeaway|deadline|commit(?:ted)? to)\b/i;
const METRIC_RE = /(?:[$€£₹]\s*\d[\d,.]*(?:\s?[KMB])?|\b\d+(?:\.\d+)?%|\bQ[1-4](?:\s*(?:FY)?\s?\d{2,4})?\b|\b(?:19|20)\d{2}\b|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s?(?:million|billion|thousand|k|m|b|days?|weeks?|months?|years?|users?|seats?|customers?|deals?)\b)/gi;

function cleanLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function analyzeSpeechContext(
  captions: CaptionLine[],
  knownTerms: string[] = [],
): SpeechContextBrief {
  const lines = captions
    .map((c) => ({ speaker: (c.speaker || 'Speaker').trim(), text: cleanLine(c.text) }))
    .filter((c) => c.text.length >= 4)
    .slice(-30);

  if (!lines.length) {
    return { topics: [], entities: [], metrics: [], decisions: [], openQuestions: [], digest: '' };
  }

  const topicScores = new Map<string, number>();
  const entityScores = new Map<string, number>();
  const metricSet = new Set<string>();
  const decisions: string[] = [];
  const openQuestions: string[] = [];

  const termLookup = knownTerms
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && t.length <= 48);

  lines.forEach((line, idx) => {
    // Recency weight: newer lines carry higher weight
    const weight = 1 + idx / lines.length;
    const text = line.text;

    // 1. Metrics, currencies, percentages, periods
    for (const match of text.matchAll(METRIC_RE)) {
      const token = match[0].replace(/\s+/g, ' ').trim();
      if (token.length <= 28) metricSet.add(token);
    }

    // 2. Explicit vault/custom terms mentioned in live speech
    const lower = text.toLowerCase();
    for (const term of termLookup) {
      const tl = term.toLowerCase();
      if (lower.includes(tl)) {
        entityScores.set(term, (entityScores.get(term) ?? 0) + weight * 2);
      }
    }

    // 3. Capitalized proper nouns inside sentences (skip index 0 sentence start noise)
    const propMatches = text.matchAll(/(?:^|[.!?]\s+)?\b([A-Z][a-zA-Z0-9]{2,}(?:\s+[A-Z][a-zA-Z0-9]{2,}){0,1})\b/g);
    for (const m of propMatches) {
      const phrase = m[1];
      const pl = phrase.toLowerCase();
      if (STOPWORDS.has(pl) || m.index === 0) continue;
      if (line.speaker && pl === line.speaker.toLowerCase()) continue;
      entityScores.set(phrase, (entityScores.get(phrase) ?? 0) + weight);
    }

    // 4. Salient unigrams for topics
    for (const raw of text.toLowerCase().matchAll(/[a-z][a-z0-9_-]{3,24}/g)) {
      const word = raw[0];
      if (STOPWORDS.has(word)) continue;
      topicScores.set(word, (topicScores.get(word) ?? 0) + weight);
    }

    // 5. Decisions / action items
    if (DECISION_RE.test(text)) {
      decisions.push(`${line.speaker}: ${text.slice(0, 120)}`);
    }

    // 6. Open questions
    if (
      text.endsWith('?') ||
      /^(?:what|how|why|when|where|who|which|can we|should we|do we|is there|are we)\b/i.test(text)
    ) {
      openQuestions.push(`${line.speaker}: ${text.slice(0, 110)}`);
    }
  });

  const topKeys = (map: Map<string, number>, limit: number) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);

  const topics = topKeys(topicScores, 6);
  const entities = topKeys(entityScores, 6);
  const metrics = [...metricSet].slice(-8);
  const recentDecisions = decisions.slice(-3);
  const recentQuestions = openQuestions.slice(-2);

  const parts: string[] = [];
  if (topics.length) parts.push(`Topics: ${topics.join(', ')}`);
  if (entities.length) parts.push(`Entities: ${entities.join(', ')}`);
  if (metrics.length) parts.push(`Metrics: ${metrics.join(', ')}`);
  if (recentDecisions.length) parts.push(`Decisions: ${recentDecisions.join(' | ')}`);
  if (recentQuestions.length) parts.push(`Open Qs: ${recentQuestions.join(' | ')}`);

  return {
    topics,
    entities,
    metrics,
    decisions: recentDecisions,
    openQuestions: recentQuestions,
    digest: parts.join(' · ').slice(0, 280),
  };
}
