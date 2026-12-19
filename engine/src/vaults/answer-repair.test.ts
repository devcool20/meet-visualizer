import {it,expect} from 'vitest';
import {answerFromVault} from './answer.js';
import {tableToEvidence} from './artifacts.js';
import type {GenerationProvider} from '../generation/provider.js';

it('calculates the requested ratio from matched periods in two tables', async () => {
  const profits = { id: 8, name: 'Annual report', document_id: 'report', ...tableToEvidence({
    title: 'Profit', location: 'Page 4', headers: ['Quarter', 'Gross profit'], units: { 'Gross profit': 'USD' },
    rows: [{ Quarter: '2026 Q1', 'Gross profit': 30 }, { Quarter: '2026 Q2', 'Gross profit': 24 }, { Quarter: '2026 Q3', 'Gross profit': 28 }],
  }) };
  const revenues = { id: 9, name: 'Annual report', document_id: 'report', ...tableToEvidence({
    title: 'Revenue', location: 'Page 8', headers: ['Period', 'Revenue'], units: { Revenue: 'USD' },
    rows: [{ Period: '2026 Q2', Revenue: 80 }, { Period: '2026 Q1', Revenue: 120 }, { Period: '2026 Q4', Revenue: 100 }],
  }) };
  let calls = 0;
  const answer = await answerFromVault({ question: 'Chart gross margin by quarter', evidence: [profits, revenues],
    provider: { id: 'mock', model: 'test', async generateStructured() {
      if (++calls === 1) return { provider: 'mock', model: 'test', raw: '', json: {
        answerKind: 'table_chart', title: 'Gross margin', artifactId: 8,
        tablePlan: { orientation: 'rows', labelColumn: 'Quarter', valueColumns: ['Gross profit'] },
      } };
      return { provider: 'mock', model: 'test', raw: '', json: {
        answerKind: 'derived_percentage', title: 'Gross margin', percentagePlan: {
          numeratorId: 8, numeratorKey: 'Quarter', numeratorMeasure: 'Gross profit',
          denominatorId: 9, denominatorKey: 'Period', denominatorMeasure: 'Revenue',
        },
      } };
    } },
  });
  expect(calls).toBe(2);
  expect(answer.visualization).toMatchObject({ type: 'bar', unit: '%', series: [
    { label: '2026 Q1', value: 25 }, { label: '2026 Q2', value: 30 },
  ] });
  expect(answer.sources.map(source => source.location)).toEqual(['Page 4', 'Page 8']);
  expect(JSON.stringify(answer.card)).toContain('2 unmatched or incompatible rows omitted');
});

it('searches once for new evidence when the initial search finds nothing', async () => {
  let searches = 0;
  const answer = await answerFromVault({
    question: 'Why did the team review its process?',
    evidence: [],
    searchMoreEvidence: async () => {
      searches++;
      return [{ id: 7, name: 'Process notes', location: 'Page 2', content: 'The team reviewed its process to reduce delays.' }];
    },
    provider: { id: 'mock', model: 'test', async generateStructured() {
      return { provider: 'mock', model: 'test', raw: '', json: {
        answerKind: 'text', title: 'Review purpose', answerText: 'The team wanted to reduce delays.', sourceIds: [7],
      } };
    } },
  });
  expect(searches).toBe(1);
  expect(answer.sources[0]?.location).toBe('Page 2');
});

it('uses a second evidence batch when the first batch cannot answer', async () => {
  const initial = { id: 1, name: 'Project.docx', location: 'Page 1', content: 'The project scope changed.', cells: [] };
  const supporting = { id: 2, name: 'Project.docx', location: 'Page 8', content: 'The committee moved the review to accommodate fieldwork.', cells: [] };
  let calls = 0;
  const provider: GenerationProvider = {
    id: 'mock', model: 'test', async generateStructured(request) {
      calls++;
      const found = request.user.includes(supporting.content);
      return { provider: 'mock', model: 'test', raw: '', json: found ? {
        answerKind: 'text', title: 'Review timing', answerText: supporting.content, sourceIds: [2],
      } : { answerKind: 'missing' } };
    },
  };

  const answer = await answerFromVault({ provider, question: 'Why was the review moved?',
    evidence: [initial], candidates: [initial, supporting] });

  expect(calls).toBe(2);
  expect(answer.sources).toEqual([expect.objectContaining({ location: 'Page 8' })]);
});

it('repairs missing citations into a direct answer instead of returning excerpts',async()=>{
  let calls=0;
  const provider:GenerationProvider={id:'mock',model:'test',async generateStructured(req){
    calls++;
    if(calls===2)expect(req.user).toContain('no valid evidence IDs');
    return {provider:'mock',model:'test',raw:'',json:{
      answerKind:'text',title:'Purpose',answerText:'The platform organizes research for the team.',
      sourceIds:calls===1?[]:[17],bullets:[],artifactId:null
    }};
  }};
  const answer=await answerFromVault({provider,question:'Why was this platform built?',evidence:[{
    id:17,name:'Design.docx',location:'Paragraph 1',cells:[],
    content:'The team created a platform to organize research. They used a web application.'
  }]});
  expect(calls).toBe(2);
  expect(answer.card.kindHint).not.toBe('clarify');
  expect(answer.card.blocks).toContainEqual({kind:'text',paragraphs:['The platform organizes research for the team.']});
  expect(answer.sources[0].name).toBe('Design.docx');
});
it('bounds repairs and never substitutes excerpts when correction fails',async()=>{
  let calls=0;
  const answer=await answerFromVault({question:'Explain this document',evidence:[{id:1,name:'Doc',location:'Page 1',content:'Research methods.',cells:[]}],
    provider:{id:'mock',model:'test',async generateStructured(){calls++;return {json:{answerKind:'text',title:'Overview',answerText:'Research methods.',sourceIds:[]},raw:'',provider:'mock',model:'test'};}}});
  expect(calls).toBe(2);
  expect(answer.card.kindHint).toBe('clarify');
});
