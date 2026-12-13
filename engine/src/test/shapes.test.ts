import { expect, it } from 'vitest';
import { parseCardSpec } from '@stash/card-spec';
import { shapeCard, shapeSvg } from '../generation/shapes.js';

it.each([
  ['Visualize a circle.', 'circle', '<circle'],
  ['Visualize a rectangle.', 'rectangle', '<rect'],
  ['Show me a circle and a rectangle', 'circle-rectangle', '<rect'],
  ['cricle and rectangle viusallize', 'circle-rectangle', '<circle'],
])('draws %s', (text, key, element) => {
  const card = shapeCard(text, 12000)!;
  expect(parseCardSpec(card).ok).toBe(true);
  expect(card.blocks).toEqual([expect.objectContaining({ kind: 'image', url: expect.stringContaining('/'+key+'.svg') })]);
  expect(shapeSvg(key)).toContain(element);
});

it('leaves other subjects and calculations alone', () => {
  for (const text of ['Show me a circle of friends', 'Area of a rectangle', 'Draw a red car', 'Times Square'])
    expect(shapeCard(text, 0)).toBeUndefined();
  expect(shapeSvg('<script>')).toBeNull();
});
