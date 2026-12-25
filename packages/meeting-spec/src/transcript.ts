/** Some recognizers append a second, identical subject or duplicate leading trigger after the question. */
export function cleanQuestionEcho(text: string) {
  return text
    .replace(/^(who\s+(?:is|was)\s+([^?]+)\?)\s*\2[.!?]*$/i, '$1')
    .replace(/^(?:ask\s+(?:orumi|vault)|hey\s+orumi[,:\s]+)+/i, '')
    .trim();
}

const ordinals: Record<string, number> = { one:1, first:1, two:2, second:2, three:3, third:3, tree:3, four:4, fourth:4 };
const COMMON_WORDS = new Set([
  'about', 'after', 'again', 'could', 'first', 'found', 'great', 'house', 'large', 'never',
  'other', 'place', 'plant', 'point', 'power', 'price', 'print', 'proof', 'prove', 'quick',
  'quite', 'right', 'round', 'shall', 'share', 'short', 'shown', 'since', 'small', 'sound',
  'speak', 'spend', 'start', 'state', 'still', 'story', 'study', 'table', 'thank', 'their',
  'there', 'these', 'thing', 'think', 'third', 'those', 'three', 'today', 'total', 'trade',
  'under', 'using', 'value', 'water', 'where', 'which', 'while', 'whole', 'world', 'would',
  'write', 'years', 'profit', 'report', 'growth', 'market', 'people', 'number', 'margin',
  'prefer', 'proper', 'buffer', 'offer', 'refer', 'buyer', 'better', 'server', 'owner', 'month',
  'quarter', 'sales', 'revenue', 'costs', 'deals', 'chart', 'graph', 'table', 'slide', 'brand',
]);

/** Conservative consonant skeleton for matching spoken brand/name typos (e.g. "prufer" <-> "Proofr"). */
function consonantSkeleton(word: string): string {
  const lower = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!lower) return '';
  const folded = lower
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/v/g, 'f');
  const first = folded[0];
  const rest = folded.slice(1).replace(/[aeiouyh]/g, '');
  return (first + rest).replace(/(.)\1+/g, '$1');
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

function applyVocabularyCorrections(text: string, vocabulary: string[]): string {
  if (!vocabulary.length) return text;
  // Collect unique single-word custom terms (>= 5 chars, non-common words)
  const candidates = [...new Set(
    vocabulary
      .flatMap((t) => t.trim().split(/\s+/))
      .map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, ''))
      .filter((w) => w.length >= 5 && w.length <= 28 && /^[A-Za-z]+$/.test(w) && !COMMON_WORDS.has(w.toLowerCase())),
  )].slice(0, 80);
  if (!candidates.length) return text;

  const exactMap = new Map(candidates.map((c) => [c.toLowerCase(), c]));
  const skeletonMap = new Map<string, string[]>();
  for (const c of candidates) {
    const sk = consonantSkeleton(c);
    if (sk.length >= 3) skeletonMap.set(sk, [...(skeletonMap.get(sk) ?? []), c]);
  }

  return text.replace(/\b[A-Za-z]{4,28}\b/g, (word) => {
    const wl = word.toLowerCase();
    if (COMMON_WORDS.has(wl)) return word;
    const exact = exactMap.get(wl);
    if (exact) return word;

    const sk = consonantSkeleton(wl);
    const skMatches = (skeletonMap.get(sk) ?? []).filter((c) => {
      const cl = c.toLowerCase();
      return Math.abs(cl.length - wl.length) <= 2 && editDistance(wl, cl) <= (sk.length >= 4 || cl.length >= 7 ? 3 : 2);
    });
    if (skMatches.length === 1) return skMatches[0];

    let best: string | undefined;
    let bestDist = 99;
    let tied = false;
    for (const c of candidates) {
      const cl = c.toLowerCase();
      if (cl[0] !== wl[0]) continue;
      const maxDist = cl.length >= 7 ? 2 : 1;
      const d = editDistance(wl, cl);
      if (d > maxDist) continue;
      if (d < bestDist) {
        best = c;
        bestDist = d;
        tied = false;
      } else if (d === bestDist) {
        tied = true;
      }
    }
    return best && !tied ? best : word;
  });
}

/** Only explicit phonetic forms are normalized. QT has no unique quarter. */
export function normalizeVoiceTranscript(text: string, vocabulary: string[] = []) {
  const digit = (word:string) => ["zero","one","two","three","four","five","six","seven","eight","nine"].indexOf(word.toLowerCase());
  let result = cleanQuestionEcho(text.trim().replace(/\s+/g, ' '))
    .replace(/\b(what|who|where|when|why|how|which|can|could|would|should|show|give|tell|please|explain|compare|summarize|the|a|an|is|are|do|does)(?:\s+\1)+\b/gi, '$1')
    .replace(/\b(?:oromi|arumi|urumi|orume|orummy|harumi)\b/gi, 'Orumi')
    .replace(/(?:^|[,:\s])(?:o(?:h)?\s*(?:rummy|roomy|roomie)|or\s+me|our\s+me|roomie|roomy)(?=[,:\s?!.]|$)/gi, (m, offset, str) => {
      const rest = str.slice(offset + m.length);
      return /^(?:\s*(?:how|who|what|can|are|hi|hello|hey|please|tell|show|summarize|give))/i.test(rest) || offset === 0
        ? (m.startsWith(' ') ? ' Orumi' : 'Orumi')
        : m;
    })
    .replace(/\bg[ .-]*p[ .-]*t[ -]*(\d+|one|two|three|four|five|six|seven|eight|nine)(?:\s*(?:point|dot|\.)\s*(\d+|zero|one|two|three|four|five|six|seven|eight|nine))?\b/gi,
      (_,major:string,minor?:string) => "GPT-"+(digit(major)<0?major:digit(major))+(minor?"."+(digit(minor)<0?minor:digit(minor)):""))
    .replace(/\b(?:q|cue|queue|quarter)\s*[-:]?\s*(one|two|three|tree|four|first|second|third|fourth|[1-4])\b/gi,
      (_, value: string) => 'Q' + (ordinals[value.toLowerCase()] ?? value))
    .replace(/\b(first|second|third|fourth)\s+quarter\b/gi, (_, value: string) => 'Q' + ordinals[value.toLowerCase()])
    .replace(/\bfy\s*((?:19|20)\d{2})\s*([efap])\b/gi, (_, yr: string, sfx: string) => `FY${yr}${sfx.toUpperCase()}`)
    .replace(/\bfy\s+((?:19|20)\d{2})\b/gi, (_, yr: string) => `FY${yr}`)
    .replace(/^[^.?!]{4,60}\.{3}\s+(?=(?:show|give|graph|chart|plot|draw|compare|explain|what|how|when|where|who|why)\b)/i, '')
    .replace(/\bq[ .-]+t\b/gi, 'QT')
    .replace(/\be[ .-]*b[ .-]*i[ .-]*t\b/gi, 'EBIT');
  if (vocabulary.some(term => /gross profit/i.test(term))) result = result.replace(/\bcross profit\b/gi, 'gross profit');
  result = applyVocabularyCorrections(result, vocabulary);
  return result.trim();
}

export function chooseVoiceAlternative(alternatives: string[], vocabulary: string[] = []) {
  const primary = normalizeVoiceTranscript(alternatives[0] ?? '', vocabulary);
  if (/\bQT\b/i.test(primary)) {
    const explicit = alternatives.slice(1).map(text => normalizeVoiceTranscript(text, vocabulary)).find(text => /\bQ[1-4]\b/i.test(text));
    if (explicit) return explicit;
  }
  const gpt = primary.match(/\bGPT-(\d+)\b(?!\.\d)/);
  if (gpt) {
    const explicit = alternatives.slice(1).map(text => normalizeVoiceTranscript(text, vocabulary))
      .find(text => text.includes(gpt[0]+".") && text.replace(/(GPT-\d+)\.\d+/, "$1").toLowerCase() === primary.toLowerCase());
    if (explicit) return explicit;
  }
  return primary;
}
