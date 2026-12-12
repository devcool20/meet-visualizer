const ordinals: Record<string, number> = { one:1, first:1, two:2, second:2, three:3, third:3, tree:3, four:4, fourth:4 };
/** Only explicit phonetic forms are normalized. QT has no unique quarter. */
export function normalizeVoiceTranscript(text: string, vocabulary: string[] = []) {
  let result = text.trim().replace(/\s+/g, ' ')
    .replace(/\b(?:q|cue|queue|quarter)\s*[-:]?\s*(one|two|three|tree|four|first|second|third|fourth|[1-4])\b/gi,
      (_, value: string) => 'Q' + (ordinals[value.toLowerCase()] ?? value))
    .replace(/\b(first|second|third|fourth)\s+quarter\b/gi, (_, value: string) => 'Q' + ordinals[value.toLowerCase()])
    .replace(/\bq[ .-]+t\b/gi, 'QT')
    .replace(/\be[ .-]*b[ .-]*i[ .-]*t\b/gi, 'EBIT');
  if (vocabulary.some(term => /gross profit/i.test(term))) result = result.replace(/\bcross profit\b/gi, 'gross profit');
  return result;
}

export function chooseVoiceAlternative(alternatives: string[], vocabulary: string[] = []) {
  const primary = normalizeVoiceTranscript(alternatives[0] ?? '', vocabulary);
  if (/\bQT\b/i.test(primary)) {
    const explicit = alternatives.slice(1).map(text => normalizeVoiceTranscript(text, vocabulary)).find(text => /\bQ[1-4]\b/i.test(text));
    if (explicit) return explicit;
  }
  return primary;
}
