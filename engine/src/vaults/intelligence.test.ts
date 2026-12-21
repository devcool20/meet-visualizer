import { expect,it } from 'vitest';
import { answerEstimate, answerFromVault, type Source } from './answer.js';
import { factToEvidence, tableToEvidence } from './artifacts.js';
import { automaticChart, chartFromQuotes, documentRequest, explicitlyNamedDocuments, resolveTurn, supportedNumbers, rankEvidence } from './intelligence.js';

it('keeps standalone questions separate and recognizes explicitly named reports', () => {
  const question = 'Why did service interruptions affect the Coastal Reliability Report?';
  expect(resolveTurn(question, 'How does talent matching score skills?')).toBe(question);
  const docs = [{ id: 'coastal', name: 'Coastal Reliability Report.pdf' }, { id: 'talent', name: 'Talent Matching Notes.docx' }];
  expect(explicitlyNamedDocuments(question, docs)).toEqual(['coastal']);
  expect(explicitlyNamedDocuments('What happened to reliability across all documents?', docs)).toEqual([]);
  expect(resolveTurn('Why?', 'How did coastal service reliability change?')).toContain('coastal service reliability');
});
import { BM25Index,dedupeEvidence } from './search.js';
import { extractDocumentArtifacts } from './extract.js';

const fact = (entity:string,valueText:string,id:number):Source => ({
  name:'Operations', id, ...factToEvidence({metric:'Revenue',entity,valueText,pageNumber:1,
    sourceSpan:entity+' revenue was '+valueText+'.'}),
});

it('preserves the topic on a correction and refuses false precision',async ()=>{
  const question = resolveTurn('No. I want a number.', 'How much funding was required?');
  expect(question).toContain('funding');
  const result = await answerFromVault({question, evidence:[
    {id:1,name:'Plan',location:'Page 1',content:'Funding required: a few million dollars.'},
    fact('East','$9',2),fact('West','$12',3)],
    provider:{id:'bedrock',model:'fixture',async generateStructured(){
      return {json:{answerKind:'text',answerText:'$3 million',sourceIds:[1]},raw:'',model:'fixture',provider:'bedrock'};
    }}});
  expect(result.card.visibility).toBe('private');
  expect(result.visualization).toBeUndefined();
});

it('charts measured claims, rejects mixed units, conflicts, identifiers and invented amounts',()=>{
  const east=fact('East','$2 million',1);
  const west=fact('West','$3M',2);
  expect(automaticChart([east,west],'Revenue by region','auto')?.visualization?.series.map(p=>p.value)).toEqual([2000000,3000000]);
  expect(automaticChart([east,west,fact('West','$4M',3)],'Revenue','auto')).toBeUndefined();
  expect(automaticChart([east,fact('West','3%',2)],'Revenue','auto')).toBeUndefined();
  expect(supportedNumbers('2%',[east])).toBe(false);
  expect(supportedNumbers('7',[{...east,content:'7C43'}])).toBe(false);
});

it('requires verbatim label and amount in cited prose',()=>{
  const source={name:'Report',id:8,location:'Notes',content:'North sales hit $25. South sales hit $30.'};
  const plan=['North','South'].map((label,i)=>({label,metric:'sales',sourceId:8,raw:i?'$30':'$25',quote:source.content.split('. ')[i]}));
  expect(chartFromQuotes(plan,[source],'Sales by region','auto')?.visualization?.series).toEqual([{label:'North',value:25},{label:'South',value:30}]);
  plan[0].raw='$30';
  expect(chartFromQuotes(plan,[source],'Sales by region','auto')).toBeUndefined();
});

it('plots quoted figures under different section headings even when the draft selects a table', async () => {
  const evidence: Source[] = [
    { id: 1, name: 'Report', location: 'Page 1 · North distribution',
      content: 'January shipped units: 120. February shipped units: 180.' },
    { id: 2, name: 'Report', location: 'Page 2 · South distribution',
      content: 'January shipped units: 90. February shipped units: 120.' },
  ];
  const measurements = [
    { sourceId: 1, metric: 'shipped units', label: 'North', raw: '180', quote: 'February shipped units: 180', period: 'February' },
    { sourceId: 2, metric: 'shipped units', label: 'South', raw: '120', quote: 'February shipped units: 120', period: 'February' },
  ];
  const question = 'Create a bar chart of February shipped units by region.';
  const result = await answerFromVault({ question, evidence, provider: {
    id: 'bedrock', model: 'fixture', async generateStructured() {
      return { provider: 'bedrock', model: 'fixture', raw: '',
        json: { answerKind: 'table_chart', artifactId: null, sourceIds: [1, 2], measurements } };
    },
  } });
  expect(result.visualization?.series).toEqual([{ label: 'North', value: 180 }, { label: 'South', value: 120 }]);
  expect(result.sources.map(source => source.location)).toEqual(evidence.map(source => source.location));
  expect(chartFromQuotes([{ ...measurements[0], period: 'January' }, measurements[1]], evidence, question, 'bar')).toBeUndefined();
  const called: string[] = [];
  const recovered = await answerFromVault({ question, evidence, provider: {
    id: 'bedrock', model: 'fixture', async generateStructured(req) {
      called.push(req.schemaName);
      const json = req.schemaName === 'vault_chart_measurements' ? { measurements } :
        { answerKind: 'text', sourceIds: [1, 2], answerText: 'The values are 180 and 120.' };
      return { provider: 'bedrock', model: 'fixture', raw: '', json };
    },
  } });
  expect(called).toEqual(['universal_vault_answer', 'vault_chart_measurements']);
  expect(recovered.visualization?.series).toEqual(result.visualization?.series);
});

it('scores the offline CSV retrieval and answer path across 50 overlapping documents', async ()=>{
  const metrics='Sales Costs Orders Revenue Losses Visitors Registrations Returns Tickets Deliveries Defects Imports Exports Downloads Trials Signups Rentals Payments Shipments Bookings'.split(' ');
  const rows:Source[]=[];
  const value=(doc:number,m:number,r:number)=>doc*1000+10*m+r;
  const regions=['North','South','East'];
  for(let d=0;d<50;d++){
    const name='Branch'+d+'.csv';
    const csv=['Region,'+metrics.join(','),...regions.map((region,r)=>region+','+metrics.map((_,m)=>value(d,m,r)).join(','))].join('\n');
    const {entries}=await extractDocumentArtifacts('csv',Buffer.from(csv),name);
    for(const entry of entries) rows.push({...entry,id:rows.length+1,name,document_id:String(d)});
  }
  const index=new BM25Index(rows);
  const times:number[]=[];
  const failed:string[]=[];
  for(let d=0;d<50;d++) for(const [m,metric] of metrics.entries()){
    const question=metric+' by region for Branch'+d;
    const start=performance.now();
    const evidence=dedupeEvidence(rankEvidence(index.search(question,48),question));
    const result=await answerFromVault({question,evidence,provider:{id:'bedrock',model:'offline',async generateStructured(){
      throw new Error('Unexpected planner call: '+question);
    }}});
    const elapsed=performance.now()-start;
    times.push(elapsed);
    const points=result.visualization?.series;
    if(elapsed>=2000 || points?.length!==3 || !regions.every((label,r)=>points.some(p=>p.label===label && p.value===value(d,m,r))) ||
      result.sources.length!==1 || result.sources[0].name!=='Branch'+d+'.csv') failed.push(question);
  }
  times.sort((a,b)=>a-b);
  console.info({offlineCsvQuestions:times.length,failed:failed.length,p95Ms:times[949],maxMs:times.at(-1)});
  expect(failed.slice(0,5)).toEqual([]);
},30000);

it('keeps monthly observations apart from quarterly totals and respects the row unit',()=>{
  const source={id:12,name:'Results',...tableToEvidence({
    title:'Schedule',location:'Page 1',headers:['Metric','Jan','Feb','Mar','Q1','Q2'],
    rows:[{Metric:'Income ($)',Jan:10,Feb:20,Mar:30,Q1:60,Q2:0}],
    units:{Jan:'%',Feb:'%',Mar:'%',Q1:'%',Q2:'%'},
  })};
  const chart=(q:string)=>automaticChart([source],q,'auto')?.visualization;
  expect(chart('Monthly income')?.series.map(p=>p.value)).toEqual([10,20,30]);
  expect(chart('Quarterly income')?.series.map(p=>p.value)).toEqual([60,0]);
  expect(chart('Monthly income')?.unit).toBe('$');
  expect(chart('Income')).toBeUndefined();
  expect(chart('Income percent change from Q1 to Q2')?.insight?.headline).toBe('Down 100%');
});

it('retains the selected quarter across corrections and replaces obsolete periods',()=>{
  const q=resolveTurn('What about Q3?', 'Revenue for Q2 2025');
  const corrected=resolveTurn('No, I want a number.',q);
  expect(corrected).toContain('Q3');
  expect(corrected).toContain('2025');
  expect(corrected).not.toContain('Q2');
});

it('calculates signed changes and does not divide by zero',()=>{
  const source={id:15,name:'Results',...tableToEvidence({title:'Sales',location:'Page 2',
    headers:['Quarter','Sales'],rows:[{Quarter:'Q1',Sales:80},{Quarter:'Q2',Sales:60},{Quarter:'Q3',Sales:0},{Quarter:'Q4',Sales:100}]})};
  expect(automaticChart([source],'Sales percent change from Q1 to Q2','auto')?.visualization?.insight?.headline).toBe('Down 25%');
  expect(automaticChart([source],'Sales percent change from Q3 to Q4','auto')).toBeUndefined();
});

it('keeps conflicting figures private even when the second claim is outside the prompt',async()=>{
  const claim=(id:number,valueText:string)=>({id,name:'Report '+id,...factToEvidence({
    metric:'Profit',entity:'North',period:'2025',valueText,pageNumber:2,sourceSpan:'North profit 2025 was '+valueText,
  })});
  const a=claim(1,'$40'),b=claim(2,'$55');
  const result=await answerFromVault({question:'North profit 2025',evidence:[a],candidates:[a,b],
    provider:{id:'bedrock',model:'offline',async generateStructured(){throw new Error('ambiguous');}}});
  expect(result.card.visibility).toBe('private');
  expect(result.sources).toHaveLength(2);
});

it('distinguishes implicit row multipliers from values already scaled during extraction',()=>{
  const table={title:'Operations',location:'Page 3',headers:['Item','Q1','Q2'],
    rows:[{Item:'Expenses ($K)',Q1:-5,Q2:10}]};
  const result=(data:Parameters<typeof tableToEvidence>[0])=>automaticChart([
    {id:1,name:'Ledger',...tableToEvidence(data)}],'Quarterly expenses','auto')?.visualization?.series.map(p=>p.value);
  expect(result(table)).toEqual([-5000,10000]);
  expect(result({...table,cellUnits:[{Q1:'$',Q2:'$'}]})).toEqual([-5,10]);
});

it('quotes approximate amounts without pretending to know a precise value',()=>{
  const row={id:4,name:'Atlas Plan.pdf',location:'Page 3',content:'Estimated costs around $2 million.'};
  expect(answerEstimate([row],'What was Atlas spending?')?.sources[0].excerpt).toBe(row.content);
  expect(answerEstimate([row],'What was Atlas revenue?')).toBeUndefined();
  expect(answerEstimate([row,{...row,content:'Costs were $4 million.'}],'Atlas costs')).toBeUndefined();
});

it('merges repeated estimate clauses from captions and body text',()=>{
  const a={id:1,name:'CargoPlan.pdf',location:'Slide 3',content:'Buy equipment, hire engineers Raise a few million, launch trials'};
  const b={...a,id:2,content:'Next steps: hire staff, raise a few million, test the product.'};
  expect(answerEstimate([a,b],'What funding did Cargo require?')?.sources[0].excerpt).toBe('Raise a few million');
});

it('targets a compressed deck filename when a user returns to its subject by name', () => {
  const docs = [{ id: 'uber', name: 'uberpitchdeck-170823132244.pdf' }, { id: 'other', name: 'Quarterly plan.pdf' }];
  expect(explicitlyNamedDocuments('Why did Uber pick its first market?', docs)).toEqual(['uber']);
  expect(explicitlyNamedDocuments('Show me the Quarterly plan', docs)).toEqual(['other']);
  expect(resolveTurn('More on this?', 'Why did Uber pick its first market?')).toContain('Uber');
});

it('separates presentation instructions from document intent and preserves substantive questions', () => {
  expect(documentRequest('What is this document about? Please explain me in simple words.')).toBe('overview');
  expect(documentRequest('Explain this report in plain English.')).toBe('overview');
  expect(documentRequest('Explain it.')).toBe('explain-reference');
  expect(documentRequest('What is the title of the PDF?')).toBe('title');
  expect(documentRequest('What is the name of the document?')).toBe('filename');
  expect(documentRequest('How many pages does this report have?')).toBe('pages');
  expect(documentRequest('Explain why the forecast changes in Q3, in simple words.')).toBeUndefined();
  expect(documentRequest('What is this document about, and what does it predict for Q3?')).toBeUndefined();
});
