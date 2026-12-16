/** Some recognizers append a second, identical subject or duplicate leading trigger after the question. */
export function cleanQuestionEcho(text: string) {
  return text
    .replace(/^(who\s+(?:is|was)\s+([^?]+)\?)\s*\2[.!?]*$/i, '$1')
    .replace(/^(?:ask\s+(?:orumi|vault)|hey\s+orumi[,:\s]+)+/i, '')
    .trim();
}

const ordinals: Record<string, number> = { one:1, first:1, two:2, second:2, three:3, third:3, tree:3, four:4, fourth:4 };
/** Only explicit phonetic forms are normalized. QT has no unique quarter. */
export function normalizeVoiceTranscript(text: string, vocabulary: string[] = []) {
  const digit = (word:string) => ["zero","one","two","three","four","five","six","seven","eight","nine"].indexOf(word.toLowerCase());
  let result = cleanQuestionEcho(text.trim().replace(/\s+/g, ' '))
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
    .replace(/\bq[ .-]+t\b/gi, 'QT')
    .replace(/\be[ .-]*b[ .-]*i[ .-]*t\b/gi, 'EBIT');
  if (vocabulary.some(term => /gross profit/i.test(term))) result = result.replace(/\bcross profit\b/gi, 'gross profit');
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
