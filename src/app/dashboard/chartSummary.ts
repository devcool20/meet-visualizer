import { chooseVaultChart, type CardSpec, type VaultChart } from '@stash/card-spec';

export function chartFor(card: CardSpec, visualization?: VaultChart) {
  if (visualization) return visualization;
  const block = card.blocks.find(b => b.kind === 'bar_chart' || b.kind === 'line_chart');
  if (block && block.series.length >= 2) {
    return chooseVaultChart(block.series, card.title, block.unit, 'auto',
      block.kind === 'line_chart' ? 'line' : 'bar', false);
  }
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function amount(value: number, unit = '') {
  const n = Math.abs(value);
  const text = n && n < .01 ? n.toPrecision(2) : number.format(n);
  const sign = value < 0 ? '−' : '';
  return sign + (/^[$€£¥₹]$/.test(unit) ? unit + text : text + (unit === '%' ? '%' : unit ? ' ' + unit : ''));
}

// Use only plotted observations. A categorical spread is not growth, and
// percentages have a point difference even when the baseline is zero.
export function chartInsight({ measure, unit, series, chronological, composition }: VaultChart) {
  const percent = unit === '%';
  const delta = (v: number) => percent ? amount(v) + (v === 1 ? ' point' : ' points') : amount(v, unit);
  const [first] = series;
  const last = series[series.length - 1];
  const sorted = [...series].sort((a, b) => a.value - b.value);
  const low = sorted[0], high = sorted[sorted.length - 1];
  if (low.value === high.value) return {
    measure, headline: 'No difference', detail: 'All ' + series.length + ' values are ' + amount(low.value, unit) + '.',
  };
  if (!chronological) {
    const total = series.reduce((sum, p) => sum + p.value, 0);
    if (composition && total > 0) return {
      measure, headline: amount(high.value / total * 100, '%') + ' share',
      detail: high.label + ' accounts for ' + amount(high.value, unit) + ' of ' + amount(total, unit) + '.',
    };
    return { measure, headline: delta(high.value - low.value) + ' gap',
      detail: high.label + ' (' + amount(high.value, unit) + ') exceeds ' + low.label + ' (' + amount(low.value, unit) + ').' };
  }
  const allNegative = series.every(p => p.value <= 0);
  const signedLoss = allNegative && /\b(profit|loss|losses|net income|earnings|ebit)\b/i.test(measure);
  const label = signedLoss ? measure.replace(/\b(profit|net income|earnings|ebit)\b/i, 'loss') : measure;
  const start = signedLoss ? Math.abs(first.value) : first.value;
  const end = signedLoss ? Math.abs(last.value) : last.value;
  const change = Math.abs(end - start);
  if (!change) return {
    measure: label, headline: 'No net change',
    detail: first.label + ' and ' + last.label + ' both recorded ' + amount(start, unit) + '. The range was ' + delta(high.value - low.value) + '.',
  };
  const relative = !percent && start > 0 && end >= 0;
  const direction = end > start ? 'increase' : 'decrease';
  return {
    measure: label,
    headline: percent ? (end > start ? 'Up ' : 'Down ') + delta(change)
      : (relative ? amount(change / start * 100, '%') : delta(change)) + ' ' + direction,
    detail: 'From ' + amount(start, unit) + ' in ' + first.label + ' to ' + amount(end, unit) + ' in ' + last.label +
      (relative ? ', ' + amount(change, unit) + (end > start ? ' more' : ' less') : '') + '.',
  };
}
