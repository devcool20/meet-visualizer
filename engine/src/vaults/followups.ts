import { randomUUID } from 'node:crypto';
import { chooseVaultChart, type CardBlock, type VaultChartPreference } from '@stash/card-spec';
import type { Source } from './answer.js';
import { normalizeVoiceTranscript } from '@stash/meeting-spec';

export function normalizeVaultQuestion(question: string) {
  return normalizeVoiceTranscript(question);
}

export function resolveVaultFollowup(question: string, history: string[]) {
  let normalized = normalizeVaultQuestion(question);
  const prior = history.find(turn => /\bQ[1-4]\b/i.test(turn)) ?? history[0] ?? '';
  const quarters = [...new Set(prior.match(/\bQ[1-4]\b/gi)?.map(value => value.toUpperCase()) ?? [])];
  if (/\bQT\b/i.test(normalized) && quarters.length === 1) normalized = normalized.replace(/\bQT\b/gi, quarters[0]);
  if (!prior || !/\b(?:instead|same|that|it|now|show|change|switch|make|loss|losses)\b|^Q[1-4](?:\s+\d{4})?[?.!]*$/i.test(normalized)) return normalized;
  const quarter = /\bQ[1-4]\b/i.test(normalized) || quarters.length !== 1 ? '' : quarters[0];
  const years = [...new Set(prior.match(/\b(?:19|20)\d{2}\b/g) ?? [])];
  const year = /\b(?:19|20)\d{2}\b|\b(?:this|last|next) year\b/i.test(normalized) || years.length !== 1 ? '' : years[0];
  const namedMeasure = /\b(?:revenue|income|profit|loss(?:es)?|expenses?|costs?|margin)\b/i.test(normalized);
  const measure = namedMeasure ? '' : /\b(?:gross profit|operating profit|operating loss|net income|earnings after tax|café income|revenue|total expenses|losses|loss)\b/i.exec(prior)?.[0] ?? (/performance|overview/i.test(prior) ? 'performance' : '');
  return [normalized, quarter, year, measure].filter(Boolean).join(' ');
}

export function clarifyFinancialQuestion(question: string, evidence: Source[]) {
  let title = '', text = '';
  if (/\bQT\b/i.test(question) && /performance|profit|loss|revenue|quarter/i.test(question)) {
    title = 'Which quarter?'; text = 'I heard “QT”. Do you mean Q1, Q2, Q3 or Q4?';
  } else if (/\bloss(?:es)?\b/i.test(question) && !/\bQ[1-4]\b|\b(?:19|20)\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(question) &&
    evidence.some(row => row.cells?.some(cell => /operating profit|loss/i.test(cell.heading) && (cell.value ?? 0) < 0))) {
    title = 'Losses for which period?'; text = 'I found operating losses in this report. Which month or quarter should I show?';
  }
  if (!text && /\b(?:this|last|next) year\b/i.test(question) && !/\b(?:19|20)\d{2}\b/.test(question)) {
    const years = [...new Set(evidence.flatMap(row => row.cells?.filter(cell => cell.heading === 'Year').map(cell => cell.text) ?? []))].sort();
    if (years.length && !years.includes(String(new Date().getUTCFullYear() + (/\blast year\b/i.test(question) ? -1 : /\bnext year\b/i.test(question) ? 1 : 0)))) {
      title = 'Which report year?'; text = 'The matching figures are for ' + years.join(', ') + '. Please name the report year to use.';
    }
  }
  if (!text) return null;
  return { card: { v: 1 as const, id: randomUUID(), revision: 1, title, blocks: [{ kind: 'text' as const, paragraphs: [text] }] }, sources: [] };
}

/** Only a narrow, unambiguous chart edit can bypass the model. Values retain
 * their signs and units; asking for losses never turns a profit into a loss. */
export function financialChart(question: string, evidence: Source[], preference: VaultChartPreference) {
  if (/\b(?:why|growth|difference|percent|total|sum|average|fiscal|versus|vs|compare)\b/i.test(question)) return null;
  const quarter = /\bQ([1-4])\b/i.exec(question);
  if (!quarter) return null;
  const known = /^(?:show|me|the|a|an|our|company|business|what|was|were|how|did|is|are|please|for|in|during|instead|now|same|that|it|change|switch|to|from|make|chart|graph|line|area|bar|bars|horizontal|vertical|table|of|revenue|income|sales|café|cafe|gross|operating|net|profit|profits|loss|losses|expenses|earnings|after|tax|q[1-4]|(?:19|20)\d{2})$/i;
  if ((question.match(/[\p{L}\p{N}]+/gu) ?? []).some(word => !known.test(word))) return null;
  const measure = /\bloss(?:es)?\b/i.test(question) ? /^(?:operating profit|operating loss)$/i
    : /\bgross\s+profit\b/i.test(question) ? /^gross profit$/i
    : /\boperating\s+profit\b/i.test(question) ? /^operating profit$/i
    : /\bnet\s+(?:income|profit)\b|earnings after tax/i.test(question) ? /^(?:net income|earnings after tax)$/i
    : /\bexpenses\b/i.test(question) ? /^total expenses$/i
    : /\brevenue\b|\bsales\b|\bcaf[eé] income\b/i.test(question) ? /^(?:(?:total )?revenue|caf[eé] income|sales)$/i : null;
  if (!measure) return null;
  const requestedYears = [...new Set(question.match(/\b(?:19|20)\d{2}\b/g) ?? [])];
  if (requestedYears.length > 1) return null;
  const requestedYear = requestedYears[0];
  const groups = new Map<string, Source[]>();
  for (const row of evidence) {
    const cells = row.cells;
    const metric = cells?.find(cell => cell.heading === 'Metric')?.text;
    if (!metric || !measure.test(metric) || !cells?.some(cell => cell.heading === 'Quarter' && cell.text === 'Q' + quarter[1])) continue;
    if (requestedYear && !cells.some(cell => cell.heading === 'Year' && cell.text === requestedYear)) continue;
    const key = JSON.stringify([row.name, row.location.split(' · ')[0], metric]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const sets = [...groups.values()].filter(rows => rows.length === 3);
  // Prefer actual primary revenue over a duplicate forecast/baseline table.
  if (sets.length !== 1) return null;
  const rows = sets[0];
  const metric = rows[0].cells!.find(cell => cell.heading === 'Metric')!.text;
  const points = rows.map(row => ({ row, cell: row.cells!.find(cell => cell.heading === metric),
    label: row.cells!.find(cell => cell.heading === 'Period')?.text ?? '' }));
  const expected = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].slice((Number(quarter[1]) - 1) * 3, Number(quarter[1]) * 3);
  const years = [...new Set(rows.flatMap(row => row.cells!.filter(cell => cell.heading === 'Year').map(cell => cell.text)))];
  if (years.length !== 1 || !expected.every(month => points.some(point => point.label === month + ' ' + years[0])) ||
      points.some(point => !point.cell || !Number.isFinite(point.cell.value)) || new Set(points.map(point => point.cell!.unit)).size !== 1) return null;
  if (/\bloss(?:es)?\b/i.test(question) && points.some(point => point.cell!.value! >= 0)) return null;
  const requested = /horizontal/i.test(question) ? 'horizontal' : /\bbars?\b/i.test(question) ? 'bar' : /\barea\b/i.test(question) ? 'area' : /\bline\b/i.test(question) ? 'line' : /\btable\b/i.test(question) ? 'table' : preference;
  const visualization = chooseVaultChart(points.map(point => ({ label: point.label, value: point.cell!.value! })), metric, points[0].cell!.unit, requested, 'line', false);
  const title = 'Q' + quarter[1] + ' ' + (/\bloss(?:es)?\b/i.test(question) ? 'Operating loss' : metric) + ' · ' + years[0];
  const blocks: CardBlock[] = [{ kind: visualization.type === 'line' || visualization.type === 'area' ? 'line_chart' : 'bar_chart', series: visualization.series, unit: visualization.unit }];
  const heading = rows[0].content.split(' | ')[0];
  if (/forecast|budget|target/i.test(heading)) blocks.push({ kind: 'text', paragraphs: ['Figures from the report’s ' + heading + ' table.'] });
  return { card: { v: 1 as const, id: randomUUID(), revision: 1, title: title.slice(0, 60), blocks }, visualization,
    sources: rows.map(row => ({ name: row.name, location: row.location, excerpt: row.content.slice(0, 1500) })) };
}
