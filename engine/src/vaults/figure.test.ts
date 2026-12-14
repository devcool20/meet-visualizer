import { distributionPanel } from './figure.js';
import { figurePanels } from './figure.js';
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

it('retains signed percentages, ignores footnotes and rejects incomplete comparisons', () => {
  const text = `- Panel A: “Usage (%)”
  - One: +32.7%
  - Two: −51.0%
- Panel B: “Expertise (1-3)”
  - One: +25.7%
  - Two: +31.6%
- Footnote 1: Context`;
  expect(figurePanels(text).map(c => c.series.map(p=>p.value))).toEqual([[32.7,-51],[25.7,31.6]]);
  expect(figurePanels(text.replace('+31.6%', 'unreadable'))).toEqual([]);
  expect(figurePanels(text.replace('One:', 'Other:'))).toEqual([]);
});

it('prefers a complete caption and selects the requested panel without treating a subset as a pie', () => {
  const content = 'Figure 1: Scientific Domain Representation in Gemini Interactions\nPanel A is a pie chart titled “Domains” showing: North 55%, South 45%. Panel B is a horizontal bar chart titled “Fields” showing: Alpha 23%, Beta 17%.';
  const row = { id:1, name:'test', location:'Page 1', cells:[{heading:'__vault_image',text:'private'}], content };
  const q = 'Can you draw draw the pie chart of scientific domain representation in Gemini interactions?';
  expect(namedFigure(q,[{...row,id:2,content:'Figure 2: Scientific Domain in Gemini Interactions'},row])?.row.id).toBe(1);
  expect(distributionPanel(content,q,'auto')?.type).toBe('pie');
  expect(distributionPanel(content,'horizontal bar chart','auto')?.series[1].value).toBe(17);
  expect(distributionPanel(content.replace('45%','20%'),q,'auto')).toBeUndefined();
});
