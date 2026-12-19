import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router';
import {useVaultIdentity} from '@/app/auth/useVaultIdentity';
import {vaultRequest, invalidateVaultDocumentsCache,setSelectedVaultInCache,type Vault,type AccessToken} from '@/lib/vaults';
import {PageHeader} from './PageHeader';
import {Button} from '@/app/components/ui/button';

type Listing={pending?:boolean;items:{id:string;name:string}[];more:boolean};
export default function ImportDocuments(){
  const {owner,token,error}=useVaultIdentity(true);
  if(!owner)return <p role="status">{error||'Opening workspace…'}</p>;
  return <Picker key={owner} token={token} owner={owner}/>;
}
function Picker({token,owner}:{token:AccessToken;owner:string}){
  const [vaults,setVaults]=useState<Vault[]>([]);
  const [vault,setVault]=useState('');
  const [key,setKey]=useState('');
  const [provider,setProvider]=useState('');
  const [list,setList]=useState<Listing>();
  const [selected,setSelected]=useState<string[]>([]);
  const [query,setQuery]=useState('');
  const [searched,setSearched]=useState('');
  const [busy,setBusy]=useState('');
  const [message,setMessage]=useState('');
  const generation=useRef(0);
  const request=<T,>(path:string,body:unknown)=>vaultRequest<T>(token,'/imports/'+path,{method:'POST',body:JSON.stringify(body)});
  useEffect(()=>{
    let active=true;
    vaultRequest<Vault[]>(token).then(rows=>{
      if(active){setVaults(rows);setVault(current=>current||rows[0]?.id||'');}
    }).catch(e=>{if(active)setMessage(e.message)});
    return ()=>{active=false};
  },[token]);
  useEffect(()=>()=>{generation.current++},[]);
  async function connect(source:string){
    const popup=window.open('about:blank','_blank','popup,width=540,height=720');
    if(!popup){setMessage('Allow pop-ups to connect your account.');return;}
    popup.opener=null;
    const run=++generation.current;
    setMessage('');setBusy('Waiting for authorization…');
    try{
      const result=await request<{session:string;url:string}>('connect',{provider:source});
      popup.location.replace(result.url);
      for(let i=0;i<150 && generation.current===run;i++){
        await new Promise(resolve=>setTimeout(resolve,2000));
        const data=await request<Listing>('list',{session:result.session});
        if(generation.current!==run)return;
        if(!data.pending){
          setProvider(source);setKey(result.session);setList(data);return;
        }
        if(popup.closed)throw new Error('Connection cancelled.');
      }
      throw new Error('Authorization expired. Try again.');
    }catch(e){if(generation.current===run)setMessage((e as Error).message);}
    finally{popup.close();if(generation.current===run)setBusy('');}
  }
  async function search(more=false){
    setBusy('Reading documents…');setMessage('');
    try{
      const term=more?searched:query;
      setList(await request<Listing>('list',{session:key,query:term,more}));
      if(!more)setSelected([]);
      setSearched(term);
    }catch(e){setMessage((e as Error).message);}
    finally{setBusy('');}
  }
  async function start(){
    const failed:string[]=[];
    const errors:string[]=[];
    for(const id of selected){
      setBusy('Importing '+(selected.indexOf(id)+1)+' of '+selected.length+'…');
      try{await vaultRequest(token,'/'+vault+'/documents',{method:'POST',body:JSON.stringify({id,session:key})});}
      catch(e){failed.push(id);errors.push(list?.items.find(x=>x.id===id)?.name+' · '+(e as Error).message);}
    }
    invalidateVaultDocumentsCache(owner,vault);setSelectedVaultInCache(owner,vault);
    setMessage((selected.length-failed.length)+' queued for indexing. '+errors.join(' '));
    setSelected(failed);setBusy('');
  }
  return <div className="space-y-6">
    <PageHeader eyebrow="Integrations" title="Bring documents into a vault" description="Choose the files you want for meetings. Orumi indexes a copy of each selection. Changes in the original require a new import."/>
    <section className="rounded-3xl bg-card p-6 space-y-5 shadow-sm">
      <label className="grid gap-2 text-sm font-medium">Destination vault
        <select disabled={!!busy} className="rounded-xl bg-secondary p-3" value={vault} onChange={e=>setVault(e.target.value)}>
          {vaults.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </label>
      {!vault && <Link className="underline" to="/dashboard">Create a vault first</Link>}
      {!key ? <div className="flex flex-wrap gap-3">
        <Button disabled={!!busy||!vault} onClick={()=>connect('drive')}>Connect Google Drive</Button>
        <Button disabled={!!busy||!vault} onClick={()=>connect('notion')}>Connect Notion</Button>
      </div>:<>
        <div className="flex justify-between items-center"><strong>{provider==='drive'?'Google Drive':'Notion'}</strong>
        <Button variant="ghost" disabled={!!busy} onClick={async()=>{
          try{await request('disconnect',{session:key});setMessage('Import session ended.');}
          catch(e){setMessage((e as Error).message);}
          setList(undefined);setSelected([]);setKey('');setQuery('');setSearched('');
        }}>End session</Button></div>
        <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void search()}}>
          <input className="min-w-0 flex-1 rounded-xl bg-secondary px-3" aria-label="Search by name" placeholder="Search by name" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120}/>
          <Button disabled={!!busy}>Search</Button>
        </form>
        <p className="text-sm">{provider==='drive'?'Docs, Sheets, Slides, PDF, DOCX, CSV and XLSX':'Shared pages with text and tables. Select nested pages separately. Images are excluded.'}</p>
        <div className="max-h-80 overflow-auto">
          {list?.items.map(item=><label key={item.id} className="flex items-center gap-3 p-2 text-sm hover:bg-secondary rounded-lg">
            <input type="checkbox" disabled={!!busy} checked={selected.includes(item.id)} onChange={e=>setSelected(e.target.checked?[...selected,item.id]:selected.filter(id=>id!==item.id))}/>
            <span className="break-all">{item.name}</span>
          </label>)}
          {!list?.items.length && <p>No matching documents. Check account permissions or search again.</p>}
          {list?.more && <Button variant="ghost" disabled={!!busy} onClick={()=>search(true)}>Show more</Button>}
        </div>
        <Button disabled={!!busy||!selected.length} onClick={start}>Import selected ({selected.length})</Button>
      </>}
      <p className="text-sm" role="status">{busy||message}</p>
      <Link to="/dashboard" className="text-sm underline">View vault and indexing progress</Link>
    </section>
  </div>;
}
