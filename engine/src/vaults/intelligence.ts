import type { Source, VaultAnswerResult } from './answer.js';
import { tableUnit, parseArtifactPayload, parseArtifactType, parseNumericText, type FactRecord, type FigureArtifact, type TableSchema } from './artifacts.js';
import { buildChartFromFigure, wantsChart } from './data-engine.js';
import { searchTerms } from './search.js';
import type { VaultChartPreference } from '@stash/card-spec';

export const precision = /\b(?:exact(?:ly)?|precise|specific (?:amount|figure|number)|actual number|(?:want|need|give me) (?:a |the )?number)\b/i;
const format = /\b(?:chart|graph|plot|pie|line|bar|horizontal|vertical|visualize|draw|diagram|comparison|compare|breakdown|trend|number|exact|please|instead|want|need|more|show|tell|give|detail|across|much|many|no|yes|only|over|time|figure|table|total|data|value|percentage|percent|different|follow|up|exactly|instead|actually|versus|vs|break|down)\b/i;
export const terms = (s: string) => [...new Set(searchTerms(s).filter(t => !format.test(t)))];
export const originalRequested = (q: string) => /\b(original|screenshot|photo|picture|diagram|meme|map|image|full page|source page|logo)\b/i.test(q);
export const allowSeries = (q: string) => !precision.test(q) && !originalRequested(q) &&
  !/\b(text only|no chart|without a chart|just the (?:total|answer)|single number)\b/i.test(q);

export function documentRequest(question: string) {
  const subject = question
    .replace(/^(?:no[,.! ]+)?(?:i (?:asked|wanted)(?: you)? (?:about |to )?)[,: ]*/i, '')
    .replace(/[?.!,;\s]+(?:(?:and\s+)?please\s+)?(?:explain(?:\s+(?:it|this|that))?(?:\s+to)?(?:\s+me)?\s+)?(?:in\s+(?:simple|plain|easy)\s+(?:words|language|terms|english)|briefly|simply)[.!?\s]*$/i, '')
    .replace(/^(?:(?:please|can you|could you)\s+)+/i, '')
    .replace(/[?.!\s]+$/, '').trim();
  const document = '(?:(?:this|the|my|that|selected|current|uploaded|entire|whole|sales|pitch)\\s+)*(?:document|pdf|file|report|deck)';
  const metadata = new RegExp('^(?:what (?:is|was)|what\\x27s|tell me|give me|show me)\\s+(?:the\\s+)?(file\\s*name|name|title|page count)\\s+(?:of|for)\\s+' + document + '$', 'i').exec(subject);
  const kind = metadata?.[1].toLowerCase().replace(/\s/g, '');
  if (kind === 'title') return 'title';
  if (kind === 'pagecount' || new RegExp('^how many pages (?:are in|does) ' + document + '(?: have)?$', 'i').test(subject)) return 'pages';
  if (kind || /^(?:what(?: is|'s) (?:the )?file\s*name|file\s*name)$/i.test(subject)) return 'filename';
  const overview = new RegExp('^(?:(?:what (?:is|do you (?:understand|make) (?:by|of))|what\\x27s|summari[sz]e|describe|explain|tell me about|give me an overview of)\\s+' + document + '(?:\\s+about)?)$', 'i');
  if (overview.test(subject)) return 'overview';
  if (/^(?:explain|summari[sz]e|describe)(?:\s+(?:it|this|that))?$/i.test(subject)) return 'explain-reference';
}

export function dependsOnPrior(question: string) {
  const correction = /^(no\b|actually\b|instead\b|what about\b|how about\b|and\b|are you sure|make (it|that)|show (it|that)|what if)/i.test(question);
  const depends = documentRequest(question) === 'explain-reference' || correction || /^(?:why|where did (?:that|it) come from)\W*$/i.test(question) || /^(?:in |for )?(?:Q[1-4]|(?:FY)?20\d{2})[?.! ]*$/i.test(question) || /\b(it|those|same|previous|them|its|instead|these)\b|\b(?:that|this)\s+(?:chart|result|report|document|deck|pitch|platform|figure|number|table)\b|\b(?:this|that)\W*$/i.test(question) ||
    (!terms(question).length && (precision.test(question) || wantsChart(question)));
  return depends;
}

export function resolveTurn(question: string, prior?: string) {
  if (!prior || !dependsOnPrior(question)) return question;
  const parts = prior.split(' | Follow-up: ');
  const period = /\b(?:Q[1-4]|(?:FY)?(?:19|20)\d{2})\b/gi;
  // Replace the requested dimension while retaining other constraints.
  const next = question.match(period) ?? [];
  const comparison = /\b(compare|versus|vs|both|difference|also)\b/i.test(question);
  const history = [parts[0], ...parts.slice(1).filter(p => terms(p).length > 0).slice(-2)];
  const context = history.map(p => comparison ? p : p.replace(period, token =>
    next.some(n => /^Q/i.test(n) === /^Q/i.test(token)) ? '' : token))
    .map(p => p.replace(/\s+/g,' ').trim()).filter(Boolean);
  return [...context, question].filter(Boolean).join(' | Follow-up: ');
}

export function explicitlyNamedDocuments(question: string, documents: readonly { id: string; name: string }[]) {
  const normalize = (value: string) => ' ' + value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const query = normalize(question);
  return documents.filter(doc => {
    const title = doc.name.replace(/\.[a-z\d]{2,6}$/i, '');
    const phrase = normalize(title).trim();
    const namedWithExtension = title !== doc.name && query.includes(normalize(doc.name));
    const deckSubject = /^(.+?)[ _-]*(?:pitch|investor)[ _-]*deck(?:[ _-]*\d+)?$/i.exec(title)?.[1];
    const deckName = deckSubject ? normalize(deckSubject).trim() : '';
    return namedWithExtension || (phrase.length >= 7 && phrase.includes(' ') && query.includes(` ${phrase} `)) ||
      (deckName.length >= 3 && query.includes(` ${deckName} `));
  }).map(doc => doc.id);
}

export function overlap(query: string, text: string) {
  const words = new Set(searchTerms(text));
  return terms(query).filter(t => words.has(t)).length;
}

const nonMeasure = /\b(identifier|id|serial|phone|zip|postcode|page number|registration|license plate|invoice number|sku|reference number|account number)\b/i;
export function usableFigure(fig: FigureArtifact, question: string) {
  if (!allowSeries(question) || ['photo','meme','diagram'].includes(fig.kind) || fig.confidence === 'low') return false;
  if (nonMeasure.test(fig.title)) return false;
  const points = fig.series.flatMap(s => s.points);
  if (points.length && points.every(p => /^[\d., -]+$/.test(p.label) && Number(p.label) === p.value)) return false;
  const numbered = /\bfig(?:ure)?\.?\s*(\d+[a-z]?)\b/i.exec(question)?.[1];
  if (numbered) return new RegExp('\\b' + numbered + (/\d$/.test(numbered) ? '[a-z]?' : '') + '\\b','i').test(fig.figureId);
  return overlap(question, [fig.title, fig.caption, ...fig.series.map(s => s.name)].join(' ')) > 0;
}

export function rankEvidence(rows: Source[], q: string) {
  const ranked = rows.map((row, i) => {
    const kind = parseArtifactType(row.cells);
    const fact = kind === 'atomic_fact' ? parseArtifactPayload<FactRecord>(row.cells) : null;
    const score = overlap(q, row.content + ' ' + row.name) + 2 * overlap(q, row.name)
      + (fact ? overlap(q, fact.metric + ' ' + (fact.entity || '')) : 0)
      + (kind === 'structured_table' ? 0.5 : 0)
      - (kind === 'doc_overview' ? 1 : 0);
    return { row, score, i };
  }).sort((a,b) => b.score - a.score || a.i - b.i);
  return ranked.map(x => x.row);
}

// Same evidence contract for typed claims, spreadsheet rows and measured prose.
export interface Observation {
  metric: string; entity: string; period: string; unit: string; value: number; source: Source;
}
const clean = (s: string) => s.trim().replace(/\s+/g,' ').toLowerCase();
export const approx = /\b(roughly|about|approximately|estimated|nearly|few|around|at least|up to)\b/i;
const numeric = /(?<![\p{L}\d.])[+\-\u2212]?(?:[$\u20ac\u00a3])?\d+(?:,\d{3})*(?:\.\d+)?[KMB%]?(?![\p{L}\d])/giu;
// Keep the scale from the source, including amounts written out in prose.
function measured(raw: string, quote: string) {
  const match = /^([$\u20ac\u00a3\u20b9]?[+\-\u2212]?\d+(?:,\d{3})*(?:\.\d+)?)(?:\s*(thousand|million|billion|percent|%|K|M|B))?$/i.exec(raw);
  const start = quote.indexOf(raw);
  if (!match || start < 0 || /[\p{L}\d.,$\u20ac\u00a3\u20b9-]$/u.test(quote.slice(0,start)) ||
      /^(?:[\p{L}\d%]|[.,]\d|\s+(?:million|thousand|billion|percent)\b)/iu.test(quote.slice(start+raw.length))) return;
  const suffix = match[2]?.toLowerCase() || '';
  const scale: Record<string,string> = {million:'M',thousand:'K',billion:'B',percent:'%'};
  const normalized = match[1].replace(/^\+/,'') + (scale[suffix] ?? suffix.toUpperCase());
  const parsed = parseNumericText(normalized);
  return parsed.value === undefined ? undefined : {raw:normalized,...parsed};
}

export function observations(source: Source): Observation[] {
  const kind = parseArtifactType(source.cells);
  const out: Observation[] = [];
  const add = (metric: string, entity: string, period: string, raw: string, unit = '') => {
    const n = parseNumericText(raw);
    if (n.value === undefined || !Number.isFinite(n.value) || !metric || nonMeasure.test(metric) || approx.test(raw)) return;
    if (/^(year|quarter|month|period|date|page|index|code|rank id)$/i.test(metric)) return;
    const suffix = /^([$\u20ac\u00a3\u20b9])([KMB])$/i.exec(unit);
    const scale = suffix ? ({K:1e3,M:1e6,B:1e9} as Record<string,number>)[suffix[2].toUpperCase()] : 1;
    const value = n.value * (n.unit ? 1 : scale);
    if (!Number.isFinite(value)) return;
    out.push({metric:metric.replace(/\s*\([$%\u20ac\u00a3\u20b9][KMB]?\)$/i,''), entity, period,
      value, unit:n.unit || suffix?.[1] || unit, source});
  };
  if (kind === 'atomic_fact') {
    const f = parseArtifactPayload<FactRecord>(source.cells);
    if (!f?.sourceSpan || approx.test(f.sourceSpan)) return [];
    const parsed = measured(f.valueText, f.sourceSpan);
    if (parsed) add(f.metric,f.entity ?? '',f.period ?? '',parsed.raw,parsed.unit || f.unit);
  } else if (kind === 'structured_table') {
    const t = parseArtifactPayload<TableSchema>(source.cells);
    const nonActual = t?.basis
      ? !['actual', 'mixed', 'unspecified'].includes(t.basis)
      : Boolean(t?.qualification && !/\bactuals?\b/i.test(t.qualification));
    if (!t?.headers?.length || !t.rows?.length || nonActual) return [];
    const [key,...metrics] = t.headers;
    for (const row of t.rows) {
      const label = String(row[key] ?? '').trim();
      if (!label || /^(total|average|subtotal|grand total)$/i.test(label)) continue;
      for (const metric of metrics) {
        const date = /^(?:year|month|period|quarter|date|week)$/i.test(key);
        const wide = /^(?:Q[1-4]|20\d\d|19\d\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(metric);
        add(wide ? label : metric, wide || date ? '' : label, wide ? metric : date ? label : '', String(row[metric]), tableUnit(t,row,metric));
      }
    }
  } else if (kind === 'text_passage' && !source.cells?.length) {
    // Explicit, adjacent period/value pairs only. Richer prose is normalized at ingestion.
    const pattern = /\b(Q[1-4](?:\s+20\d\d)?|20\d\d)\s*(?:[:=]|was|of|at|to)\s*([$]?-?\d+(?:,\d{3})*(?:\.\d+)?[KMB%]?)(?![\w.]\d|\w)/gi;
    for (const line of source.content.split(/\n|[.!?]\s+/)) {
      if (approx.test(line)) continue;
      const pairs = Array.from(line.matchAll(pattern));
      if (pairs.length < 2) continue;
      const name = line.slice(0,pairs[0].index).replace(/[:\s-]+$/,'').trim();
      if (name.length > 64 || !/^[.\s]*$/.test(line.slice(pairs.at(-1)!.index! + pairs.at(-1)![0].length)) || pairs.some((p,i) => i && !/^[,;\s]*(?:and\s*)?$/i.test(line.slice(pairs[i-1].index! + pairs[i-1][0].length,p.index)))) continue;
      for (const p of pairs) add(name,'',p[1],p[2]);
    }
  }
  return out;
}

/** Pick one coherent indexed series for a document-wide visual. */
export function representativeChart(rows: Source[], preference: VaultChartPreference) {
  const series = new Map<string, Observation[]>();
  for (const row of rows) {
    for (const point of observations(row)) {
      const key = JSON.stringify([row.document_id ?? row.name, clean(point.metric), point.unit,
        Boolean(/\b(forecast|projected|budget|estimate)\b/i.test(row.content))]);
      const group = series.get(key) ?? [];
      group.push(point);
      series.set(key, group);
    }
  }
  const ranked = [...series.values()].sort((a, b) =>
    new Set(b.map(point => point.period + '/' + point.entity)).size -
    new Set(a.map(point => point.period + '/' + point.entity)).size);
  for (const points of ranked) {
    const candidate = compileChart(points, points[0].metric, preference);
    if (candidate?.visualization) return candidate;
  }
}

export function automaticChart(rows: Source[], question: string, pref: VaultChartPreference): VaultAnswerResult | undefined {
  if (!allowSeries(question)) return;
  const data = rows.flatMap(observations);
  const result = compileChart(data, question, pref);
  if (result) return result;
  // Calculate only on two explicitly selected periods with a known direction.
  const periods = [...question.matchAll(/\b(?:Q[1-4]|(?:19|20)\d\d)\b/gi)].map(m => m[0].toLowerCase());
  if (periods.length !== 2 || !/\b(change|difference|growth|increase|decrease)\b/i.test(question)) return;
  const simple = question.replace(/\b(change|difference|growth|increase|decrease|between|did|grow|by|much|many|how|percentage|percent|rate|in)\b/gi,' ');
  const chart = compileChart(data,simple,pref);
  const view = chart?.visualization;
  if (!chart || !view || view.series.length !== 2 || !view.chronological) return;
  const [start,end] = view.series;
  if (clean(start.label) !== periods[0] || clean(end.label) !== periods[1]) return;
  const relative = /\b(percent(?:age)?|growth rate)\b|%/i.test(question) && !/percentage points/i.test(question);
  if (relative && start.value <= 0) return;
  const delta = end.value - start.value;
  const change = relative ? delta / start.value * 100 : delta;
  if (!Number.isFinite(change)) return;
  const unit = relative ? '%' : view.unit === '%' ? ' percentage points' : view.unit || '';
  const currency = /^[$\u20ac\u00a3\u20b9]$/.test(unit);
  const value = (currency ? unit : '') + Math.abs(change).toLocaleString('en',{maximumSignificantDigits:6}) +
    (currency ? '' : unit);
  const headline = delta === 0 ? 'No change' : (delta > 0 ? 'Up ' : 'Down ') + value;
  const summary = headline + ' from ' + start.label + ' to ' + end.label + '.';
  view.insight = {headline,summary};
  chart.card.blocks = [...chart.card.blocks.filter(b => b.kind !== 'text'),{kind:'text',paragraphs:[summary]}];
  return chart;
}

// Only accept aliases explicitly defined by a heading, never guessed abbreviations.
function metricDimensions(metric:string, targets:Set<string>) {
  const match=/^(.+?)\s*\(([A-Z]{2,10})\)$/.exec(metric);
  if(match){
    const words=match[1].match(/[\p{L}\p{N}]+/gu) ?? [];
    const letters=words.join('').toUpperCase();
    let position=0;
    for(const letter of letters)if(letter===match[2][position])position++;
    if(words.length>1 && position===match[2].length){
      const alias=terms(match[2]);
      if(alias.length && alias.every(t=>targets.has(t)))return alias;
      return terms(match[1]);
    }
  }
  return terms(metric);
}

function compileChart(data: Observation[], question: string, pref: VaultChartPreference): VaultAnswerResult | undefined {
  if (!allowSeries(question) || pref === 'table' || /\b(total|average|mean|difference|change|growth|sum|top|bottom|highest|lowest|ratio|versus prior|why|how much|how many)\b/i.test(question)) return;
  const chartQuestion = question.replace(/\b(?:create|generate|render|build|make)\s+(?:an?\s+)?(?=(?:\w+\s+){0,2}(?:chart|graph)\b)/i, '');
  const queryTerms = new Set(terms(chartQuestion));
  const matchesGrain = (t:string) => t === 'monthly' && /\bquarter/i.test(question);
  const groups = new Map<string, Observation[]>();
  for (const obs of data) {
    const row = obs.source;
    const measureTerms = metricDimensions(obs.metric,queryTerms);
    if (!measureTerms.length || !measureTerms.every(t => queryTerms.has(t) || matchesGrain(t))) continue;
    const key = JSON.stringify([clean(obs.metric),obs.unit,/\b(forecast|projected|budget|estimate)\b/i.test(row.content)]);
    const group = groups.get(key) ?? [];
    group.push(obs);
    groups.set(key, group);
  }
  if (groups.size !== 1) return;
  let group = [...groups.values()][0];
  const named = group.filter(o => overlap(question, o.entity));
  if (named.length) group = named;
  const fileScore = (o: Observation) => overlap(question,o.source.name.replace(/\.[^.]+$/, ''));
  const best = Math.max(...group.map(fileScore));
  const scoped = group.filter(o => fileScore(o) === best);
  if (scoped.length) group = scoped;
  const grain = (period:string) => /^Q[1-4]\b/i.test(period) ? 'quarter' :
    /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(period) ? 'month' : 'other';
  if (new Set(group.map(o => grain(o.period))).size > 1) {
    const requested = /\b(quarters?|quarterly|Q[1-4])\b/i.test(question) ? 'quarter' :
      /\b(months?|monthly)\b/i.test(question) ? 'month' : undefined;
    if (!requested) return;
    group = group.filter(o => grain(o.period) === requested);
    if (!group.length) return;
  }
  const first = group[0];
  const time = group.every(o => o.entity === first.entity && o.period);
  if (time && !first.entity && new Set(group.map(o => o.source.document_id || o.source.name)).size > 1) return;
  if (!time && !group.every(o => o.period === first.period && o.entity)) return;
  const byLabel = new Map<string,Observation>();
  for (const o of group) {
    const label = time ? o.period : o.entity;
    if (label.length > 120 || !label.trim()) return;
    const previous = byLabel.get(clean(label));
    if (previous && previous.value !== o.value) return;
    byLabel.set(clean(label),o);
  }
  const ordered = [...byLabel.values()];
  if (ordered.length < 2 || ordered.length > 40) return;
  const label = (o: Observation) => time ? o.period : o.entity;
  const selected = ordered.filter(o => overlap(question,label(o)));
  if (selected.length === 1) return;
  const chosen = selected.length ? selected : ordered;
  const relevant = [first.metric, ...chosen.flatMap(o => [o.period,o.entity,o.source.name])].join(' ');
  if ([...queryTerms].some(t => !searchTerms(relevant).includes(t) && !/^(by|year|quarter|monthly|quarterly|annual|month|region|each|period|per|category|breakdown)$/.test(t))) return;
  const dateKey = (o: Observation) => Number(o.period.match(/\d{4}/)?.[0] ?? 0)*100 + Number(o.period.match(/Q(\d)/i)?.[1] ?? 0);
  const chronological = time && chosen.every(o => /^(?:Q[1-4](?:\s+\d{4})?|\d{4})(?:\s*\((?:fcst|forecast|est|projected|actual|e|a)\))?$/i.test(o.period));
  if (chronological) chosen.sort((a,b)=>dateKey(a)-dateKey(b));
  const points = chosen.map(o => ({label:label(o),value:o.value}));
  const title = [/\b(forecast|projected|budget|estimate)\b/i.exec(first.source.content)?.[0],first.metric,time ? first.entity : first.period].filter(Boolean).join(' - ');
  const shares = first.unit === '%' && !time && points.length <= 6 &&
    /\b(share|composition|breakdown|distribution|split)\b/i.test(question + ' ' + title) &&
    Math.abs(points.reduce((sum,p) => sum+p.value,0)-100) < 0.5;
  const chart = buildChartFromFigure({
    title, figureId:'Comparison', caption:'', pageKey:'', pageNumber:1, bbox:[0,0,1000,1000],
    confidence:'high', kind: chronological || (time && grain(first.period) === 'month') ? 'line' : shares ? 'donut' : 'horizontal_bar', unit:first.unit || undefined,
    series:[{name:first.metric,points}],
  },question,pref);
  if (!chart) return;
  chart.sources = [...new Set(chosen.map(o => o.source))].map(s => ({name:s.name,location:s.location,excerpt:s.content.slice(0,400)}));
  return chart;
}

export function supportedNumbers(text: string, sources: Source[]) {
  const values = (s:string) => (s.replace(/\b(thousand|million|billion)\b/gi, m => ({thousand:'K',million:'M',billion:'B'}[m.toLowerCase()]!))
    .replace(/(\d)\s+([KMB%])\b/g,'$1$2').match(numeric) ?? []).map(n => {
      const {value,unit} = parseNumericText(n.replace(/^\+/,''));
      return JSON.stringify([value,unit]);
    });
  const evidence = new Set(sources.flatMap(row => values(row.content)));
  return values(text).every(n => evidence.has(n));
}

// A planner can point at a sentence, but cannot supply the plotted numeric value.
export function chartFromQuotes(plan: unknown, sources: Source[], question: string, pref: VaultChartPreference) {
  if (!Array.isArray(plan) || plan.length < 2 || plan.length > 40) return;
  const data: Observation[] = [];
  for (const item of plan) {
    if (!item || typeof item !== 'object') return;
    const { sourceId, metric, label, raw, quote, period = '' } = item;
    const source = sources.find(s => s.id === sourceId);
    if (!source || parseArtifactType(source.cells) !== 'text_passage' ||
        ![metric, label, raw, quote].every(s => typeof s === 'string' && s.trim() && s.length <= 260) ||
        typeof period !== 'string' || period.length > 80 || !source.content.includes(quote) ||
        nonMeasure.test(metric + ' ' + label) || approx.test(quote) ||
        (/^\d+$/.test(label) && !/^(19|20)\d\d$/.test(label))) return;
    const time = !period && /^(?:Q[1-4](?:\s+\d{4})?|\d{4})$/i.test(label);
    const heading = source.section_path ?? /^Page\s+\d+\s+·\s+(.+)$/i.exec(source.location)?.[1] ?? '';
    const section = ' ' + clean(heading) + ' ';
    const labelInQuote = quote.includes(label);
    if (!labelInQuote && (time || !section.includes(' ' + clean(label) + ' '))) return;
    if (period && !quote.includes(period)) return;
    const quoteTerms = new Set(terms(quote));
    if (!terms(metric).every(term => quoteTerms.has(term))) return;
    const measure = measured(raw, quote);
    if (!measure || measure.value === undefined) return;
    const remainder = quote.replace(label, '').replace(period, '').replace(raw, '');
    if (/\d/.test(remainder)) return;
    data.push({ source, metric, entity: time ? '' : label, period: time ? label : period,
      value: measure.value, unit: measure.unit || '' });
  }
  return compileChart(data,question,pref);
}

export function exactObservation(rows: Source[], question: string) {
  if (originalRequested(question) || wantsChart(question) ||
      /\b(total|average|growth|change|sum|rank|compare|why|explain|difference|trend|ratio|increase|decrease|latest)\b/i.test(question)) return;
  const targets = terms(question);
  const matches = rows.flatMap(observations).filter(o => {
    const dimensions = [...metricDimensions(o.metric,new Set(targets)),...terms([o.entity,o.period].join(' '))];
    const scope = terms([o.metric,o.entity,o.period,o.source.name].join(' '));
    return overlap(question,o.metric) && dimensions.every(t => targets.includes(t)) &&
      targets.every(t => scope.includes(t)) && !/\b(forecast|projected|budget|estimate)\b/i.test(o.source.content);
  });
  if (matches.length !== 1) return;
  const hit = matches[0];
  if (rows.some(r => r !== hit.source && parseArtifactType(r.cells) === 'atomic_fact' &&
      overlap(hit.metric,r.content) === terms(hit.metric).length && !supportedNumbers(String(hit.value),[r]))) return;
  return hit;
}

// Join comparable claims only inside the authorized retrieval result.
// A newer or higher-priority source can resolve a conflict. Equal versions cannot.
export function resolveClaims(rows: Source[], question: string) {
  const buckets = new Map<string,Observation[]>();
  const named = rows.filter(row => {
    const filename = row.name.replace(/\.[^.]+$/, '').trim().toLowerCase();
    return filename.length >= 3 && question.toLowerCase().split(' | Follow-up: ').at(-1)!
      .replace(/^instead\s+/, '').replace(/[.?!]+$/, '') === filename;
  });
  if (named.length) rows = named;
  const skip = new Set<Source>();
  const conflicts: Observation[][] = [];
  if (/\b(compare|versions?|history|historical|changed|difference|disagree|conflict|versus|vs)\b/i.test(question))
    return {rows,conflicts};
  for (const row of rows) {
    if (parseArtifactType(row.cells) !== 'atomic_fact') continue;
    for (const o of observations(row)) {
      if (!o.entity || !o.period || !overlap(question,o.metric)) continue;
      const context = terms([o.metric,o.entity,o.period].join(' '));
      if (!terms(question).every(t => context.includes(t))) continue;
      const key = JSON.stringify([clean(o.entity),clean(o.period),clean(o.metric),o.unit,
        /\b(forecast|projected|estimated|budget)\b/i.test(row.content)]);
      const bucket = buckets.get(key) ?? [];
      bucket.push(o);
      buckets.set(key,bucket);
    }
  }
  for (const bucket of buckets.values()) {
    if (new Set(bucket.map(o => o.value)).size < 2) continue;
    const compare = (a: Observation,b: Observation) =>
      (b.source.source_priority ?? 0) - (a.source.source_priority ?? 0) ||
      (b.source.effective_date ?? '').localeCompare(a.source.effective_date ?? '');
    bucket.sort(compare);
    const tied = bucket.filter(o => !compare(bucket[0],o));
    if (new Set(tied.map(o => o.value)).size > 1) conflicts.push(tied);
    else for (const o of bucket.slice(1)) skip.add(o.source);
  }
  return {rows:rows.filter(row => !skip.has(row)),conflicts};
}

// Extractive answers keep ranges and qualifiers intact. Only use a single
// short matching sentence from the named document, never generated numbers.
export function estimateQuote(rows:Source[],question:string) {
  if (originalRequested(question) || /\b(compare|difference|why|explain|trend|chart|versus)\b/i.test(question)) return;
  const topic = question.split(' | Follow-up: ')[0];
  const normalize = (s:string) => s.toLowerCase()
    .replace(/\b(raise[ds]?|raising|funding|fundraise|fundraising|financing)\b/g,'funding')
    .replace(/\b(costs?|expenses?|spending)\b/g,'cost')
    .replace(/\b(revenues?|sales)\b/g,'sales');
  const targets = terms(normalize(topic)).filter(t => !/^(required|needed|amount|initially|initial|estimated|estimate|actual|approximate|planned|plan|did|does|require|need)$/.test(t));
  const matches = new Map<string,{quote:string;row:Source}>();
  for (const row of rows) {
    if (parseArtifactType(row.cells) !== 'text_passage') continue;
    const name = row.name.toLowerCase().replace(/\.[^.]*$/,'');
    const subject = targets.filter(t => t.length >= 3 && name.includes(t));
    const metric = targets.filter(t => !subject.includes(t));
    if (!subject.length || !metric.length) continue;
    for (const raw of row.content.split(/\n|[\u2022\u25cf\ufffd]|(?<=[.!?])\s+/)) {
      const clause = raw.trim();
      const amount = /\b(?:a few|several|about|around|roughly|approximately|nearly|at least|up to)\s+(?:[$\u20ac\u00a3]?\d[\d,.]*\s*)?(?:hundred|thousand|million|billion|trillion)\b(?:\s+(?:USD|EUR|dollars|pounds|euros))?/i.exec(clause);
      const quote = amount && (clause.length > 60 || clause.includes(',')) && metric.every(t => searchTerms(normalize(clause.slice(Math.max(0,amount.index-32),amount.index))).includes(t))
        ? clause.slice(Math.max(0,amount.index-32),amount.index+amount[0].length).replace(/^.*?(?=\b[\w-]+\s+(?:a few|several|about|around|roughly|approximately|nearly|at least|up to)\b)/i,'')
        : clause;
      if (!quote || quote.length > 180 || !metric.every(t => searchTerms(normalize(quote)).includes(t))) continue;
      if (!/\d|\b(thousand|million|billion|hundred)\b/i.test(quote)) continue;
      const key = row.name + quote.toLowerCase();
      if (!matches.has(key)) matches.set(key,{quote,row});
    }
  }
  if (matches.size !== 1) return;
  const match = [...matches.values()][0];
  if (approx.test(match.quote) || /\bseveral\b/i.test(match.quote)) return match;
}
