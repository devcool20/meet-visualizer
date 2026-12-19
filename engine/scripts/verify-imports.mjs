// From root with NODE_ENV=production and TSX_TSCONFIG_PATH pointing to root tsconfig.json: node --import tsx engine/scripts/verify-imports.mjs <dossier.pdf> [additional PDFs...]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {extractEvidence} from '../src/vaults/extract.ts';
import {automaticChart,rankEvidence} from '../src/vaults/intelligence.ts';
import {BM25Index} from '../src/vaults/search.ts';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {VaultMiniChart} from '../../src/app/dashboard/VaultMiniChart.tsx';
const rows=[];
for (const file of process.argv.slice(2)){
  const name=path.basename(file);
  for(const entry of await extractEvidence('pdf',fs.readFileSync(file)))
    rows.push({...entry,id:rows.length+1,document_id:name,name});
}
const index=new BM25Index(rows);
const checks=[
 ['Quarterly customer acquisition cost',[18400,17900,16800,15900]],
 ['Quarterly CAC',[18400,17900,16800,15900]],
 ['Quarterly customer lifetime value',[148000,169000,194000,218000]],
 ['Quarterly LTV',[148000,169000,194000,218000]],
 ['Quarterly enterprise win rate',[24.5,27.8,31.2,33]],
 ['Monthly churn',[1.4,1.3,1.2,1.1,1,.9,.9,.8,.8]],
 ['Quarterly free cash flow',[-174000,204000,607000]],
 ['Monthly EBITDA margin',[-4.1,-1.2,3.8,8.4,12.1,15.2,17.8,20.4,23.9]],
 ['Quarterly EBITDA margin',[-.5,11.9,20.7]],
 ['Quarterly free cash flow for an unrelated entity',undefined],
 ['No chart for monthly churn',undefined]
];
const durations=[];
const charts=[];
let failures=0;
for(let round=0;round<10;round++)for(const [question,expected] of checks){
  const start=performance.now();
  const candidates=rankEvidence(index.search(question,48),question);
  const chart=automaticChart(candidates,question,'auto')?.visualization;
  const html=chart?renderToStaticMarkup(createElement(VaultMiniChart,{chart})):'';
  durations.push(performance.now()-start);
  try{
    assert.deepEqual(chart?.series.map(p=>p.value),expected);
    if(chart){assert.match(html,/<figure/);assert.doesNotMatch(html,/NaN|Infinity/);}
    if(!round && chart)charts.push(chart);
  }catch{
    failures++;
    if(!round)console.log('Failed',question,chart?.series.map(p=>p.value));
  }
}
durations.sort((a,b)=>a-b);
console.log({files:process.argv.length-2,rows:rows.length,questions:checks.length,runs:durations.length,failures,
  p95Ms:durations[Math.floor(durations.length*.95)],maxMs:durations.at(-1)});
if(process.env.CHART_OUTPUT)fs.writeFileSync(process.env.CHART_OUTPUT,JSON.stringify(charts));
if(failures)process.exitCode=1;
