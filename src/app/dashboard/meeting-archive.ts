import type { CardBlock, CardSpec, Point, VaultChart } from '@stash/card-spec';
import type { VaultAnswer } from '@/lib/vaults';

export interface SavedMeeting {
  id: string;
  name: string;
  started_at: string;
  ended_at: string;
}

export interface MeetingArchive extends SavedMeeting {
  context: {
    cards: { at: number; askedAt?: number; byName: string; topic?: string; card: CardSpec; visualization?: VaultChart;
      companion?: VaultChart; sources?: VaultAnswer['sources'] }[];
    chat: { at: number; name: string; text: string }[];
    captions: { at: number; name: string; text: string }[];
  };
}

export function meetingTime(at: number, start: number) {
  const seconds = Math.max(0, Math.floor((at - start) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
}

const escape = (value: string | number) => String(value).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const list = (items: string[], ordered = false) => {
  const tag = ordered ? 'ol' : 'ul';
  return '<' + tag + '>' + items.map(item => '<li>' + escape(item) + '</li>').join('') + '</' + tag + '>';
};
const text = (value: string) => '<p>' + escape(value) + '</p>';
const values = (series: Point[], unit = '') => '<table><tbody>' + series.map(point =>
  '<tr><th scope="row">' + escape(point.label) + '</th><td>' + escape(point.value) +
  (unit ? ' ' + escape(unit) : '') + '</td></tr>').join('') + '</tbody></table>';
const image = (url: string, alt: string) => {
  if (!/^https:\/\//i.test(url)) return text(alt);
  return '<img loading="lazy" src="' + escape(url) + '" alt="' + escape(alt) + '">';
};

function plot(type: string, groups: { points: Point[] }[]): string {
  if (type === 'table' || !groups.length || !groups[0].points.length) return '';
  const colors = ['#6243b1', '#31829a', '#973a80', '#426fbb', '#6b723c', '#bc7135'];
  if (type === 'pie' || type === 'donut') {
    const positive = groups[0].points.filter(point => point.value > 0);
    const total = positive.reduce((sum, point) => sum + point.value, 0);
    let offset = 0;
    const segments = positive.map((point, index) => {
      const share = point.value / total * 100;
      const radius = type === 'donut' ? 67 : 50;
      const segment = '<circle cx="100" cy="100" r="' + radius + '" pathLength="100" fill="none" stroke="' +
        colors[index % colors.length] + '" stroke-width="' + (type === 'donut' ? 25 : 100) +
        '" stroke-dasharray="' + share + ' ' + (100 - share) + '" stroke-dashoffset="' + -offset +
        '" transform="rotate(-90 100 100)"><title>' + escape(point.label) + '</title></circle>';
      offset += share;
      return segment;
    }).join('');
    return '<svg class="pie" role="img" aria-label="' + type + ' chart" viewBox="0 0 200 200">' + segments + '</svg>';
  }

  const points = groups.flatMap(group => group.points);
  const min = Math.min(0, ...points.map(point => point.value));
  const max = Math.max(0, ...points.map(point => point.value));
  const count = Math.max(...groups.map(group => group.points.length));
  const horizontal = type === 'horizontal';
  const band = horizontal ? 16 : 576 / count;
  const height = horizontal ? 24 + count * band : 175;
  const ratio = (value: number) => (value - min) / (max - min || 1);
  const y = (value: number) => 157 - ratio(value) * 140;
  const x = (value: number) => 12 + ratio(value) * 576;
  const zero = horizontal ? x(0) : y(0);
  const baseline = horizontal ? 'M ' + zero + ' 12 V ' + (height - 12) : 'M 12 ' + zero + ' H 588';
  const marks = groups.map((group, g) => {
    const color = colors[g % colors.length];
    const line = group.points.map((point, index) => (12 + band * (index + .5)) + ',' + y(point.value)).join(' ');
    if ((type === 'line' || type === 'area') && group.points.length > 1) {
      const fill = type === 'area' ? '<polygon points="' + (12 + band * .5) + ',' + zero + ' ' + line +
        ' ' + (12 + band * (group.points.length - .5)) + ',' + zero + '" fill="' + color + '" opacity=".2"/>' : '';
      return fill + '<polyline fill="none" stroke="' + color + '" stroke-width="2.5" points="' + line + '"/>';
    }
    const width = band * .76 / groups.length;
    return group.points.map((point, index) => {
      const slot = 12 + band * (index + .12) + width * g;
      const magnitude = horizontal ? x(point.value) : y(point.value);
      const bounds = horizontal
        ? [Math.min(zero, magnitude), slot, Math.abs(magnitude - zero), width]
        : [slot, Math.min(zero, magnitude), width, Math.abs(magnitude - zero)];
      return '<rect x="' + bounds[0] + '" y="' + bounds[1] + '" width="' + bounds[2] +
        '" height="' + bounds[3] + '" fill="' + color + '"><title>' + escape(point.label) + '</title></rect>';
    }).join('');
  }).join('');
  return '<svg role="img" aria-label="' + escape(type) + ' chart" viewBox="0 0 600 ' + height +
    '"><path d="' + baseline + '" stroke="#bfb6d5"/>' + marks + '</svg>';
}

function blockHtml(block: CardBlock): string {
  switch (block.kind) {
    case 'text': return block.paragraphs.map(text).join('');
    case 'bullets': return list(block.items);
    case 'status_list': return list(block.rows.map(row => row.text), block.ordered !== false);
    case 'avatar_grid': return list(block.people.map(person => person.name + ' · ' + person.status));
    case 'metric_row': return list(block.items.map(item => item.label + '  ' + item.value +
      (item.delta ? ' (' + item.delta.value + ')' : '')));
    case 'image': return image(block.cropUrl ?? block.url, block.alt ?? 'Card image');
    case 'line_chart':
    case 'bar_chart': {
      const groups = block.seriesGroups?.length ? block.seriesGroups : [{ name: '', points: block.series, unit: block.unit }];
      return plot(block.kind === 'line_chart' ? (block.area ? 'area' : 'line') : 'bar', groups) +
        groups.map(group => (group.name ? text(group.name) : '') + values(group.points, group.unit ?? block.unit)).join('');
    }
  }
}

function chartHtml(chart: VaultChart): string {
  const insight = chart.insight;
  const data = chart.seriesGroups?.length
    ? chart.seriesGroups.map(group => text(group.name) + values(group.points, group.unit ?? chart.unit)).join('')
    : values(chart.series, chart.unit);
  return '<section><h4>' + escape(chart.measure) + '</h4>' +
    plot(chart.type, chart.seriesGroups ?? [{ points: chart.series }]) + data + (insight
    ? '<h4>' + escape(insight.headline) + '</h4>' + text(insight.summary) +
      (insight.bullets?.length ? list(insight.bullets) : '') + (insight.caveat ? text(insight.caveat) : '') : '') + '</section>';
}

export function downloadMeeting(archive: MeetingArchive) {
  const start = Date.parse(archive.started_at);
  const { cards, chat, captions } = archive.context;
  const cardEntries = cards.map(entry => '<article><header><span>' + meetingTime(entry.at, start) +
    '</span>' + (entry.askedAt ? '<span>Asked ' + meetingTime(entry.askedAt, start) + '</span>' : '') +
    '<span>' + escape(entry.byName) + '</span></header>' +
    (entry.topic ? '<p class="question">' + escape(entry.topic) + '</p>' : '') +
    '<h3>' + escape(entry.card.title) + '</h3>' + (entry.card.subtitle ? text(entry.card.subtitle) : '') +
    entry.card.blocks.map(block => entry.visualization && (block.kind === 'bar_chart' || block.kind === 'line_chart')
      ? '' : blockHtml(block)).join('') +
    (entry.visualization ? chartHtml(entry.visualization) : '') + (entry.companion ? chartHtml(entry.companion) : '') +
    (entry.sources?.length ? '<details><summary>Sources</summary>' +
      entry.sources.map(source => text([source.name, source.location, source.excerpt].filter(Boolean).join(' · '))).join('') +
      '</details>' : '') + '</article>').join('');
  const messages = (lines: typeof chat) => lines.map(line => '<p><time>' + meetingTime(line.at, start) +
    '</time><strong>' + escape(line.name) + '</strong> ' + escape(line.text) + '</p>').join('');
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; img-src https: data:; style-src &apos;unsafe-inline&apos;">' +
    '<title>' + escape(archive.name) + '</title><style>' +
    '*{box-sizing:border-box}body{background:#f6f4fc;color:#211b32;font:16px/1.55 -apple-system, BlinkMacSystemFont, "SF Pro", "SF Pro Text", "SF Pro Display", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;margin:0}main{max-width:800px;margin:auto;padding:48px 20px 80px}h1{line-height:1.12;margin:.3em 0}h2{margin-top:42px}h3,h4{margin:8px 0}.brand,header,time{color:#6243b1;font-weight:600}.meta,.question{color:#5c536e}article{margin:16px 0;padding:20px 24px;background:white;border:1px solid #e3ddf2;border-radius:16px;break-inside:avoid}header{display:flex;gap:14px;font-size:.88em}time{margin-right:12px}svg,img{max-width:100%;height:auto}svg{width:100%;display:block}.pie{width:220px;margin:0 auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #eee9f7}td{text-align:right;font-variant-numeric:tabular-nums}@media print{body{background:white}main{padding:0}article{box-shadow:none}}' +
    '</style><main><div class="brand">Orumi · Saved meeting</div><h1>' + escape(archive.name) +
    '</h1><p class="meta">' + escape(new Date(start).toLocaleString()) + ' · ' +
    meetingTime(Date.parse(archive.ended_at), start) + '</p><h2>Cards</h2>' +
    (cardEntries || text('No cards were shown.')) + (chat.length ? '<h2>Chat</h2>' + messages(chat) : '') +
    (captions.length ? '<h2>Captions</h2>' + messages(captions) : '') + '</main></html>';
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (archive.name.replace(/[^\p{L}\p{N} -]+/gu, ' ').trim() || 'Orumi meeting') + '.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
