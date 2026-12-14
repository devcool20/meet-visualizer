import { vaultChartSchema, type VaultChart } from '@stash/card-spec';

// Read only labelled values in the visual transcript, never estimate bar lengths.
// Reject partial panels and conflicting categories rather than mixing datasets.
export function figurePanels(content: string): VaultChart[] {
  if ((content.match(/\bFigure\s+\d+[a-z]?\s*:/gi) ?? []).length > 1) return [];
  const lines = content.replace(/[−–]/g, '-').replace(/\*\*/g, '').split(/\r?\n/);
  const charts: VaultChart[] = [];
  let current: VaultChart | undefined;
  for (const line of lines) {
    const header = line.match(/^\s*(?:[-•]\s*)?Panel\s+[A-Z0-9]\s*[:.]\s*["“]?([^"”\n—:]+)/i);
    if (header) {
      current = { type: 'horizontal', measure: header[1].trim(), unit: '%',
        series: [], chronological: false, composition: false };
      charts.push(current);
      continue;
    }
    if (/^\s*(?:Below\b|Notes?:|[-•]\s+Footnote\b)/i.test(line)) current = undefined;
    if (!current || !/^\s*[-•]\s+/.test(line)) continue;
    const pair = line.match(/^\s*[-•]\s+([^:]+):\s*([+-]?\d+(?:\.\d+)?)\s*%\s*\.?\s*$/);
    if (!pair) return [];
    const label = pair[1].trim().replace(/\s+\(CS\)$/, '').replace(/\s+Sciences(?= \(excl\.)/, ' sci.');
    if (current.series.some(p => p.label === label)) return [];
    current.series.push({ label, value: Number(pair[2]) });
  }
  if (!charts.length || charts.length > 2 || charts.some(c => !vaultChartSchema.safeParse(c).success)) return [];
  const [a, b] = charts;
  if (b && (a.series.length !== b.series.length || b.series.some((p,i) => p.label !== a.series[i].label))) return [];
  return charts;
}

// Legacy vision transcripts often describe each panel inline. A breakdown
// and a ranked subset have different denominators and cannot share axes.
export function distributionPanel(content: string, question: string, preference: string) {
  const pie = /\b(pie|donut|doughnut)\b/i.test(question) || ['pie','donut'].includes(preference);
  const bars = !pie && (/\b(bars?|horizontal|fields?|panel b)\b/i.test(question) || ['horizontal','bar'].includes(preference));
  const sections = content.split(/\bPanel\s+[A-Z]\s+(?:is|shows|contains|presents)\s+/i).slice(1);
  const matches = sections.filter(s => bars ? /^(?:an? )?(?:horizontal )?bar chart/i.test(s) : /^(?:a )?(?:pie|donut) chart/i.test(s));
  if (matches.length !== 1) return;
  const section = matches[0];
  const title = section.match(/(?:titled|called)\s+["“]([^"”]+)["”]/i)?.[1];
  const list = section.split(/(?:showing|values|breakdown|shares|categories)\s*:\s*/i)[1]?.split(/%\s*\.(?:\s|$)/)[0];
  if (!title || !list || /unreadable|approximate|estimate/i.test(list)) return;
  const series = list.trim().replace(/%[.]?$/,'').split(/%\s*[,;]\s*/).map(item => {
    const match = item.trim().match(/^(.+?)[:\s]+(\d+(?:\.\d+)?)$/);
    const label = match?.[1].replace(/^and /i,'').replace('Political Science, Sociology & Anthropology','Politics, Soc. & Anthro.').replace('Agricultural and Biological Sciences','Agriculture & Biology');
    return {label, value:Number(match?.[2])};
  });
  const total = series.reduce((sum,p)=>sum+p.value,0);
  if (!Number.isFinite(total) || total <= 0 || new Set(series.map(p=>p.label)).size !== series.length || total > 100.5 || (!bars && total < 99.5)) return;
  const chart = vaultChartSchema.safeParse({type:bars?'horizontal':/donut|doughnut/i.test(question+preference)?'donut':'pie',
    measure:title, series, unit:'%', composition:!bars, chronological:false});
  return chart.success ? chart.data : undefined;
}
