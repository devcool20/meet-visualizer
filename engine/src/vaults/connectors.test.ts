import {afterEach,expect,it,vi} from 'vitest';
import {authorize,browse,connect,disconnect,download} from './connectors.js';
import {extractEvidence} from './extract.js';
import {automaticChart} from './intelligence.js';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
async function open(provider:'drive'|'notion',responses:Response[]){
  for(const field of ['CLIENT_ID','CLIENT_SECRET','IMPORT_REDIRECT_URI'])
    vi.stubEnv(provider.toUpperCase()+'_'+field,'fixture');
  const http=vi.fn(async()=>responses.shift()!);
  responses.unshift(Response.json({access_token:'fixture'}));
  vi.stubGlobal('fetch',http);
  const {session,url}=connect('owner',provider);
  const params=new URL(url).searchParams;
  if(provider==='drive'){
    expect(params.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(params.get('include_granted_scopes')).toBe('false');
  }
  const state=params.get('state')!;
  expect(await authorize(state,'test')).toBe(true);
  expect(await authorize(state,'test')).toBe(false);
  await expect(browse('other',session)).rejects.toThrow();
  await expect(download('owner',session,'unlisted',100)).rejects.toThrow();
  return {session,http};
}
it('imports selected Drive CSV, respects pagination and exports native Docs',async()=>{
  const {session,http}=await open('drive',[
    Response.json({files:[{id:'1',name:'sales.csv',mimeType:'text/csv'}],nextPageToken:'more'}),
    Response.json({files:[{id:'2',name:'report',mimeType:'application/vnd.google-apps.document'}]}),
    new Response('Region,Orders\nEast,10\nWest,25'),new Response('fixture'),
    new Response('too large')
  ]);
  expect((await browse('owner',session)).more).toBe(true);
  expect((await browse('owner',session,'',true)).items).toHaveLength(2);
  const file=await download('owner',session,'1',100);
  const rows=(await extractEvidence('csv',file.bytes)).map((r,id)=>({...r,id,name:file.name}));
  expect(automaticChart(rows,'Orders by region','auto')?.visualization?.series.map(p=>p.value)).toEqual([10,25]);
  expect((await download('owner',session,'2',100)).name).toBe('report.docx');
  expect(http).toHaveBeenLastCalledWith(expect.stringContaining('/export?mimeType='),expect.anything());
  await expect(download('owner',session,'1',2)).rejects.toThrow(/limit/);
  disconnect('owner',session);
  await expect(browse('owner',session)).rejects.toThrow();
});
it('indexes Notion text and table rows without reading unselected subpages',async()=>{
  const cell=(plain_text:string)=>[{plain_text}];
  const {session,http}=await open('notion',[
    Response.json({results:[{id:'p',properties:{Title:{type:'title',title:cell('Logistics')}}}]}),
    Response.json({results:[{id:'secret',type:'child_page',has_children:true},
      {type:'paragraph',paragraph:{rich_text:cell('The dispatch team handles regional deliveries.')}}],next_cursor:'cursor'}),
    Response.json({results:[{id:'t',type:'table',has_children:true}]}),
    Response.json({results:[['Region','Deliveries'],['North','42'],['South','31']].map(row=>({type:'table_row',table_row:{cells:row.map(cell)}}))})
  ]);
  await browse('owner',session);
  const file=await download('owner',session,'p',5000);
  expect(http).toHaveBeenCalledTimes(5);
  const rows=(await extractEvidence('notion',file.bytes)).map((r,id)=>({...r,id,name:file.name}));
  expect(rows.some(r=>r.content.includes('dispatch team'))).toBe(true);
  expect(automaticChart(rows,'Deliveries by region','auto')?.visualization?.series.map(p=>p.value)).toEqual([42,31]);
});
