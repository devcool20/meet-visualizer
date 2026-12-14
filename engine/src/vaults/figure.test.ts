import { it, expect } from 'vitest';
import { namedFigure } from './answer.js';

it('resolves a spoken figure title only to an unambiguous visual', () => {
  const row = { id: 1, name: 'paper.pdf', location: 'Page 12 · Visual',
    cells: [{heading: '__vault_image', text: 'private'}],
    content: 'A figure titled “Figure 2: Differences in Multimodal Use and Expertise by Gemini Interactions Scientific Domain.”' };
  const question = 'Can you show me differences in multimodal use and expertise? By Gemini interactions scientific domain?';
  expect(namedFigure(question, [row])?.row).toBe(row);
  expect(namedFigure(question, [row, {...row, id: 2}])).toBeUndefined();
  expect(namedFigure('Show Figure 3', [row])).toBeUndefined();
  expect(namedFigure('Show Figure 2', [{...row, cells: []}])).toBeUndefined();
});
