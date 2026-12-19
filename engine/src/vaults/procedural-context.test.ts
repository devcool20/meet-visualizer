import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {extractEvidence} from './extract.js';
import {BM25Index} from './search.js';
import {dependsOnPrior,resolveTurn} from './intelligence.js';

it('retains the subject and retrieves build methods from a real document',async()=>{
  const file=process.env.PROCEDURE_TEST_DOC;
  if(!file)return;
  const rows=(await extractEvidence('docx',readFileSync(file))).map((r,id)=>({...r,id,name:'how i built proofr.docx'}));
  const question='What were the steps used to build this platform?';
  expect(dependsOnPrior(question)).toBe(true);
  const resolved=resolveTurn(question,'How did I build Proofr? how i built proofr.docx');
  expect(resolved).toContain('Proofr');
  const matches=new BM25Index(rows).search(resolved,14);
  const content=matches.map(r=>r.content).join(' ');
  expect(content).toMatch(/codex/i);
  expect(content).toMatch(/react/i);
  expect(content).toMatch(/data sourcing/i);
});

