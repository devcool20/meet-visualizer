import { expect, it } from 'vitest';
import { extractTextTables } from './extract.js';
import { profitSummary, profitRequest, financialChart, normalizeVaultQuestion, resolveVaultFollowup, clarifyFinancialQuestion } from './followups.js';

const sources = (values: string) => extractTextTables(`Forecasted Financials
Period Jul 2021 Aug 2021 Sep 2021
Operating Profit ${values}
Gross Profit $10 $20 $30`, 'Page 13').map((row, index) => ({ ...row, id: index + 1, name: 'Performance.pdf' }));

it('resolves a spoken quarter and retains the previous period on a loss edit', () => {
  expect(normalizeVaultQuestion('How was our qthree performance?')).toContain('Q3');
  const question = resolveVaultFollowup('Show the loss instead', ['Q3 revenue | Q3 Jul-Sep 2021 | Café Income']);
  expect(question).toBe('Show the loss instead Q3 2021');
  const answer = financialChart(question, sources('-$39,276 -$17,931 -$457'), 'auto');
  expect(answer?.visualization.series.map(point => point.value)).toEqual([-39276, -17931, -457]);
  expect(answer?.card.title).toContain('Operating loss');
  expect(answer?.card.blocks.at(-1)).toMatchObject({ kind: 'text' });
});

it('clarifies ambiguous speech and real loss evidence instead of claiming no source exists', () => {
  const evidence = sources('-$30 -$20 -$10');
  expect(clarifyFinancialQuestion('Show losses', evidence)?.card.title).toBe('Losses for which period?');
  expect(clarifyFinancialQuestion('How was QT performance in this year?', evidence)?.card.title).toBe('Which quarter?');
  expect(resolveVaultFollowup('Show QT performance', ['Q3 performance · 2021'])).toContain('Q3');
  expect(clarifyFinancialQuestion('Show Q3 performance in this year', evidence)?.card.title).toBe('Which report year?');
});

it('changes chart format while retaining the last named measure', () => {
  const question = resolveVaultFollowup('Make it bars', ['Q3 operating profit · 2021']);
  expect(financialChart(question, sources('-$30 -$20 -$10'), 'auto')?.visualization.type).toBe('bar');
});

it('does not turn positive profits into losses, invent partial quarters or ignore qualifiers', () => {
  expect(financialChart('Show Q3 2021 loss', sources('$30 $20 $10'), 'auto')).toBeNull();
  expect(financialChart('Show Q3 2021 operating profit for London', sources('-$30 -$20 -$10'), 'auto')).toBeNull();
  expect(financialChart('Show Q3 2021 2022 operating profit', sources('-$30 -$20 -$10'), 'auto')).toBeNull();
  const partial = sources('-$30 -$20 -$10').slice(0, 2);
  expect(financialChart('Show Q3 2021 operating profit', partial, 'auto')).toBeNull();
  expect(resolveVaultFollowup('Show loss instead', ['Compare Q3 2021 and 2022 revenue'])).not.toContain('2021');
});

it('uses the requested year and labels partial periods without counting duplicate net income', () => {
  const q = resolveVaultFollowup('Show our profits in 2021', ['Q1 revenue 2022']);
  const request = profitRequest(q)!;
  const rows = extractTextTables(`Forecasted Financials
Period Jul 2021 Aug 2021 Sep 2021
Gross Profit $100 $200 $300
Operating Profit -$50 $10 $20
Earnings After Tax $1 $2 $3
Net Income $1 $2 $3`, 'Page 13').map((row,id)=>({...row,id,name:'Report.pdf'}));
  const answer = profitSummary(request,rows.reverse(),'auto');
  expect(answer?.card.title).toBe('Forecast · Jul–Sep 2021');
  expect(answer?.visualization.series.map(p=>p.value).sort((a,b)=>a-b)).toEqual([-20,6,600]);
  expect(profitSummary(request,[...rows,...rows],'auto')).toBeNull();
  expect(profitRequest('profits in 2021 for London')).toBeNull();
  expect(profitRequest('compare profits in 2021 and 2022')).toBeNull();
});
