import {it,expect} from 'vitest';
import {answerFromVault} from './answer.js';
import type {GenerationProvider} from '../generation/provider.js';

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
