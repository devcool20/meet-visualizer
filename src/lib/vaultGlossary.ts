export const glossaryKey = (owner: string, vault: string) => JSON.stringify(['orumi.glossary',owner,vault]);

export function glossaryTerms(owner: string | undefined, vault: string | undefined): string[] {
  if (!owner || !vault) return [];
  try {
    const out: string[] = [];
    for (const line of (localStorage.getItem(glossaryKey(owner, vault)) || '').split('\n').slice(0, 30)) {
      const [alias, meaning] = line.split('=').map(part => part.trim());
      if (alias) out.push(alias);
      if (meaning) out.push(meaning);
    }
    return [...new Set(out.filter(t => t.length >= 2 && t.length <= 48))];
  } catch { return []; }
}

export function expandQuestion(owner: string | undefined, vault: string, question: string) {
  if (!owner) return question;
  try {
    const entries = new Map<string,string>();
    for (const line of (localStorage.getItem(glossaryKey(owner,vault)) || '').split('\n').slice(0,30)) {
      const [alias,meaning] = line.split('=').map(part => part.trim());
      if (alias && meaning) entries.set(alias.toLowerCase(),meaning);
    }
    const expanded = question.replace(/[\p{L}\p{N}_-]+/gu, word => entries.get(word.toLowerCase()) ?? word);
    return expanded.length <= 320 ? expanded : question;
  } catch { return question; }
}
