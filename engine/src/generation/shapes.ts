import { createHash } from 'node:crypto';
import type { CardSpec } from '@stash/card-spec';
import { config } from '../config.js';

// Only fixed geometry goes into the SVG. Never interpolate a transcript.
const paths = new Map([
  ['circle', '<circle cx="60" cy="60" r="48"/>'],
  ['rectangle', '<rect x="6" y="26" width="108" height="68"/>'],
  ['square', '<rect x="15" y="15" width="90" height="90"/>'],
  ['triangle', '<polygon points="60,12 112,102 8,102"/>'],
  ['oval', '<ellipse cx="60" cy="60" rx="54" ry="34"/>'],
  ['diamond', '<polygon points="60,6 104,60 60,114 16,60"/>'],
  ['pentagon', '<polygon points="60,7 110,44 91,103 29,103 10,44"/>'],
  ['hexagon', '<polygon points="8,60 34,15 86,15 112,60 86,105 34,105"/>'],
  ['octagon', '<polygon points="40,12 80,12 108,40 108,80 80,108 40,108 12,80 12,40"/>'],
]);

export function shapeSvg(key: string) {
  const names = key.split('-');
  if (names.length > 3 || !names.every(name => paths.has(name))) return null;
  const width = names.length * 120;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="120" viewBox="0 0 ' + width +
    ' 120" fill="#e8dbfa" stroke="#69449d" stroke-width="3" stroke-linejoin="round">' +
    names.map((name, i) => '<g transform="translate(' + i * 120 + ' 0)">' + paths.get(name) + '</g>').join('') + '</svg>';
}

export function shapeCard(text: string, ttl: number): CardSpec | undefined {
  const query = text.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ')
    .replace(/\bcricle\b/g, 'circle').replace(/\bviusallize\b/g, 'visualize')
    .replace(/^(?:(?:can|could|would) you )?(?:please )?(?:visuali[sz]e|draw|show|display|sketch|render|make)(?: me)? /, '')
    .replace(/^(?:a |an )?(?:picture|image|diagram|drawing) of /, '')
    .replace(/ (?:please|visuali[sz]e)$/, '');
  const names = query.split(/\s*(?:,|\band\b|&|\bversus\b|\bvs\.?)\s*/).map(s => s.replace(/^(?:a|an|the) /, ''));
  if (names.length > 3 || !names.every(name => paths.has(name))) return;
  const key = names.join('-');
  const title = names.join(' and ');
  return { v: 1, id: 'gen_' + createHash('sha256').update(text).digest('hex').slice(0, 12),
    revision: 1, title: title[0].toUpperCase() + title.slice(1),
    blocks: [{ kind: 'image', url: config.imageProxyPublicOrigin.replace(/\/$/, '') + '/api/shapes/' + key + '.svg',
      alt: title, aspect: names.length }],
    ttlMs: Math.max(1000, Math.min(120000, ttl)) };
}
