import { expect, it } from 'vitest';
import { focusEvidence, inScope } from './focus.js';

it('keeps distant facts and later matching records',()=>{
  const {indices,excerpt}=focusEvidence('What changed for freight and customs?');
  const lines=Array.from({length:80},(_,i)=>'Other unrelated information '+i+'.');
  lines[26]='Freight rose 2%.';
  lines[78]='Customs fell 5%.';
  expect(indices(lines,2,x=>x)).toEqual([26,78]);
  expect(excerpt(lines.join(' '),160)).toMatch(/Freight rose 2%[\s\S]*Customs fell 5%/);
});
it('restricts connector evidence to selected indexed documents',()=>{
  const rows=[{document_id:'a'},{document_id:'b'},{}];
  expect(inScope(rows,{documentIds:[]})).toEqual([]);
  expect(inScope(rows,{documentIds:['b','unknown']})).toEqual([rows[1]]);
});
