// A spoken correction can follow a failed turn that never produced a card.
export function correctedQuestion(text: string, history: string[]): string | null {
  // Some speech providers omit the pause between two names sharing a surname.
  text = text.replace(/^not\s+(\p{L}+\s+(\p{L}+))\s+(\p{L}+\s+\2)[.!?]*$/iu, 'Not $1, $3');
  const match = /^(?:no[,.]?\s+)?not\s+(.{1,70}?)(?:[.,;!?]+\s*|\s+(?:but|i meant|i mean)\s+)(?:(?:i meant|i mean|but)\s+)?([\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){0,4})[.!?]*$/iu.exec(text.trim());
  if (!match) return null;
  if (/^(?:only|just|sure|really|necessarily)\b/i.test(match[1])) return null;
  const wrong = match[1].trim().toLowerCase();
  const replacement = match[2].replace(/[.]+$/, '');
  for (const entry of history) {
    const prompt = entry.split(' | ')[0].trim();
    const index = prompt.toLowerCase().indexOf(wrong);
    if (index < 0 || /^not\b/i.test(prompt)) continue;
    if (/\p{L}/u.test(prompt[index-1] ?? '') || /\p{L}/u.test(prompt[index+wrong.length] ?? '')) continue;
    if (/^(who|what|when|where|which|how|why|show|tell|describe|give|find|explain)\b/i.test(prompt)) {
      return prompt.slice(0,index) + replacement + prompt.slice(index+wrong.length);
    }
  }
  return 'Who is ' + replacement + '?';
}
