import { randomUUID } from 'node:crypto';
import { LRUCache } from 'lru-cache';

type Provider = 'drive' | 'notion';
type Item = { id:string; name:string; mime?:string };
type Session = {
  owner:string; provider:Provider; token?:string; failed?:boolean;
  items:Map<string,Item>; cursor?:string; loaded?:boolean; query?:string;
};
const sessions = new LRUCache<string,Session>({max:250,ttl:20*60_000,ttlAutopurge:true});
const states = new LRUCache<string,string>({max:250,ttl:5*60_000});
const drive = 'https://www.googleapis.com/drive/v3/files';
const notion = 'https://api.notion.com/v1';
const types:Record<string,[string,string?]> = {
  'application/pdf':['pdf'],
  'text/csv':['csv'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['xlsx'],
  'application/vnd.google-apps.document':['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  'application/vnd.google-apps.spreadsheet':['xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  'application/vnd.google-apps.presentation':['pdf','application/pdf'],
};
export class ImportError extends Error {}
function config(provider:Provider) {
  const prefix = provider==='drive'?'DRIVE':'NOTION';
  const id = process.env[prefix+'_CLIENT_ID'];
  const secret = process.env[prefix+'_CLIENT_SECRET'];
  const redirect = process.env[prefix+'_IMPORT_REDIRECT_URI'];
  if (!id || !secret || !redirect) throw new ImportError('Account connection is not configured on this server.');
  return {id,secret,redirect};
}
export function availability(){
  const ready=(provider:Provider)=>{try{config(provider);return true;}catch{return false;}};
  return {drive:ready('drive'),notion:ready('notion')};
}
export function connect(owner:string,provider:unknown) {
  if(provider!=='drive' && provider!=='notion') throw new ImportError('Choose a source.');
  const {id,redirect}=config(provider);
  const session=randomUUID(), state=randomUUID();
  sessions.set(session,{owner,provider,items:new Map()});
  states.set(state,session);
  const url=new URL(provider==='drive'?'https://accounts.google.com/o/oauth2/v2/auth':'https://api.notion.com/v1/oauth/authorize');
  url.search=new URLSearchParams({client_id:id,redirect_uri:redirect,response_type:'code',state,
    ...(provider==='drive'?{scope:'https://www.googleapis.com/auth/drive.file',include_granted_scopes:'false'}:{owner:'user'})}).toString();
  return {session,url:url.href};
}
export async function authorize(state:string,code:string) {
  const key=states.get(state);
  states.delete(state);
  const s=key && sessions.get(key);
  if(!s) return false;
  try {
    if(!code) throw new Error();
    const {id,secret,redirect}=config(s.provider);
    const payload={code,redirect_uri:redirect,grant_type:'authorization_code'};
    const google=s.provider==='drive';
    const response=await fetch(google?'https://oauth2.googleapis.com/token':notion+'/oauth/token',{
      method:'POST',signal:AbortSignal.timeout(12000),
      headers:google?{'Content-Type':'application/x-www-form-urlencoded'}:
        {'Content-Type':'application/json',Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64')},
      body:google?new URLSearchParams({...payload,client_id:id,client_secret:secret}):JSON.stringify(payload)
    });
    if(!response.ok) throw new Error();
    const result=await response.json();
    if(!result.access_token) throw new Error();
    s.token=result.access_token;
    return true;
  } catch {s.failed=true;return false;}
}
function sessionFor(owner:string,key:string) {
  const s=sessions.get(key);
  if(!s || s.owner!==owner || s.failed) throw new ImportError('Connection expired or declined. Connect again.');
  return s;
}
export function disconnect(owner:string,key:string) {
  sessionFor(owner,key);
  sessions.delete(key);
}
async function request(s:Session,url:string,body?:unknown) {
  const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{
    Authorization:'Bearer '+s.token,...(s.provider==='notion'?{'Notion-Version':'2025-09-03','Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  if(!r.ok) throw new ImportError(r.status===429?'Source is busy. Retry shortly.':'Could not read this source. Check access and reconnect.');
  return r;
}
type Rich = {plain_text:string}[];
function plain(parts?:Rich){return parts?.map(t=>t.plain_text).join('')||'';}
export async function browse(owner:string,key:string,query='',more=false) {
  const s=sessionFor(owner,key);
  if(!s.token)return {pending:true};
  if(s.loaded && query===s.query && (!more || !s.cursor)) return {items:[...s.items.values()],more:!!s.cursor};
  const cursor=more && query===s.query?s.cursor:undefined;
  const items:Item[]=[];
  let next:string|undefined;
  if(s.provider==='drive'){
    const match=query?" and name contains '"+query.replace(/['\\]/g,"\\$&")+"'":'';
    const params=new URLSearchParams({q:"trashed = false and ("+Object.keys(types).map(t=>"mimeType = '"+t+"'").join(' or ')+")"+match,
      fields:'nextPageToken,files(id,name,mimeType)',pageSize:'100',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(cursor?{pageToken:cursor}:{})});
    const data=await (await request(s,drive+'?'+params)).json();
    for(const f of data.files) if(Object.hasOwn(types,f.mimeType)) items.push({id:f.id,name:f.name,mime:f.mimeType});
    next=data.nextPageToken;
  }else{
    const data=await (await request(s,notion+'/search',{filter:{property:'object',value:'page'},query:query||undefined,start_cursor:cursor})).json();
    for(const page of data.results){
      const title=Object.values(page.properties??{}).find((p:any)=>p.type==='title') as {title:Rich}|undefined;
      items.push({id:page.id,name:plain(title?.title)||'Untitled page'});
    }
    next=data.next_cursor;
  }
  if(!cursor)s.items.clear();
  for(const item of items)s.items.set(item.id,item);
  s.cursor=next;s.loaded=true;s.query=query;
  return {items:[...s.items.values()],more:!!next};
}
export async function download(owner:string,key:string,id:string,limit:number){
  const s=sessionFor(owner,key);
  const item=s.items.get(id);
  if(!s.token || !item)throw new ImportError('Select a listed document first.');
  const name=item.name.replace(/[\\/\x00-\x1f]/g,' ').trim().slice(0,160)||'Document';
  if(s.provider==='drive'){
    const [ext,exportAs]=types[item.mime!];
    const response=await request(s,drive+'/'+encodeURIComponent(id)+(exportAs?'/export?mimeType='+encodeURIComponent(exportAs):'?alt=media&supportsAllDrives=true'));
    const chunks:Buffer[]=[];
    let size=0;
    if(!response.body)throw new ImportError('Empty document.');
    const reader=response.body.getReader();
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if((size+=value.length)>limit){await reader.cancel();throw new ImportError('File exceeds the upload limit.');}
      chunks.push(Buffer.from(value));
    }
    return {name:name.toLowerCase().endsWith('.'+ext)?name:name+'.'+ext,bytes:Buffer.concat(chunks)};
  }
  const blocks:(string|string[][])[]=[];
  let calls=0;
  async function children(parent:string,table?:string[][]){
    let cursor='';
    do {
      if(++calls>60)throw new ImportError('Page too complex. Import smaller pages separately.');
      if(calls>1)await new Promise(resolve=>setTimeout(resolve,350));
      const result=await (await request(s,notion+'/blocks/'+encodeURIComponent(parent)+'/children?page_size=100'+(cursor?'&start_cursor='+encodeURIComponent(cursor):''))).json();
      for(const b of result.results){
        if(['child_page','child_database','link_to_page'].includes(b.type))continue;
        const data=b[b.type];
        if(b.type==='table_row'){table?.push(data.cells.map(plain));continue;}
        const text=plain(data?.rich_text);
        if(text)blocks.push(text);
        if(b.has_children){
          const rows:string[][]=[];
          await children(b.id,rows);
          if(rows.length)blocks.push(rows);
        }
      }
      cursor=result.next_cursor;
    }while(cursor);
  }
  await children(id);
  if(!blocks.length)throw new ImportError('No readable text or tables on this page. Select child pages separately.');
  return {name:name+'.notion',bytes:Buffer.from(JSON.stringify(blocks))};
}
