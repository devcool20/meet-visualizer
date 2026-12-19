import { searchTerms } from './search.js';

// The caller supplies already authorized, indexed rows. Selection only narrows them.
export interface MeetingFocus {
  documentIds?: readonly string[];
  selectedText?: string;
}

export function inScope<T extends {document_id?: string}>(rows: T[], focus?: MeetingFocus) {
  if (!focus?.documentIds) return rows;
  const ids = new Set(focus.documentIds);
  return rows.filter(row => row.document_id && ids.has(row.document_id));
}

export function focusEvidence(question: string, selection = '') {
  const terms = new Set(searchTerms(question));
  const hints = new Set(searchTerms(selection));
  function indices<T>(items: T[], limit: number, describe: (item:T)=>string, budget = Infinity) {
    if (items.length <= limit && budget === Infinity) return items.map((_,i)=>i);
    const ranked = items.map((item,i)=>{
      const text = describe(item);
      let score = 0;
      for (const term of new Set(searchTerms(text))) {
        if (terms.has(term)) score += 4;
        else if (hints.has(term)) score++;
      }
      return {i,score,cost:text.length+1};
    });
    // Retain adjacent explanations and qualifications before unrelated material.
    const weights = ranked.map(({score},i)=>score + Math.min(.9,
      ((ranked[i-1]?.score ?? 0)+(ranked[i+1]?.score ?? 0)) / 10));
    ranked.sort((a,b)=>weights[b.i]-weights[a.i]);
    const result: number[] = [];
    for (const {i,cost} of ranked) {
      if (cost > budget) continue;
      result.push(i);
      budget -= cost;
      if (result.length === limit) break;
    }
    return result.sort((a,b)=>a-b);
  }
  function excerpt(text:string, budget=1400) {
    if (text.length <= budget) return text;
    const lines = text.split(/\n+|(?<=[.!?])\s+/u).flatMap(line =>
      line.trim().match(/.{1,300}(?:\s+|$)|\S+/gu) ?? []);
    const unique = [...new Set(lines.map(s=>s.trim()).filter(Boolean))];
    return indices(unique, unique.length, s=>s, budget).map(i=>unique[i]).join('\n') || text.slice(0,budget);
  }
  return {indices,excerpt};
}
