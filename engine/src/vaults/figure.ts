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
