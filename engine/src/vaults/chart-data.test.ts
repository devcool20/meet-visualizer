import { expect, it, vi } from 'vitest';
import { answerFromVault } from './answer.js';
import { labelledSeries, validateSeries } from './chart-data.js';
import { vaultGenerator } from './hosted.js';

const source = { name:'fleet.pdf',id:1,location:'Page 5',cells:[{heading:'__vault_image',text:'private'}],
  content:'Figure 9: Depot capacity by city\nA horizontal bar graph of active vehicles.\n\n- North harbour and surrounding districts: 1,200\n- South: 800\n\nTable 2: Maintenance' };

it('plots counts from legacy OCR with long category names and a nearby table',async()=>{
  const answer = await answerFromVault(vaultGenerator(),'Draw the bar graph of depot capacity by city',[source],[]);
  expect(answer).toMatchObject({visualization:{series:[{label:'North harbour and surrounding districts',value:1200},{label:'South',value:800}]}});
  expect(answer.card.blocks.some(b=>b.kind==='image')).toBe(false);
});

it('rereads an unnumbered graph when only its title survived indexing',async()=>{
  const read = vi.fn(async()=>validateSeries({type:'line',count:2,measure:'Water temperature',unit:'°C',
    series:[{label:'January',value:-2},{label:'March',value:4}]},'line graph','auto'));
  const answer=await answerFromVault(vaultGenerator(),'Plot water temperature',[{...source,content:'Water temperature line graph'}],[],'auto',read);
  expect(read).toHaveBeenCalledOnce();
  expect(answer).toMatchObject({visualization:{type:'line',unit:'°C'}});
});

it('does not convert unreadable labels, mixed units or partial shares into a chart',()=>{
  for(const value of ['unreadable','20 kg','3%']) {
    expect(labelledSeries('A bar chart\n\nBus: 45%\nTaxi: '+value,'Transport','pie','auto')).toBeUndefined();
  }
});

it('does not send the page as an answer if extraction fails',async()=>{
  const answer=await answerFromVault(vaultGenerator(),'Draw Figure 9 bar chart',[{...source,content:source.content.replace('800','unreadable')}],[],'auto',async()=>undefined);
  expect(answer.sources).toEqual([]);
  expect(answer.card.blocks[0].kind).toBe('text');
});
