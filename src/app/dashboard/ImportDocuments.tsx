import { Choice } from '@/app/components/Choice';
import {authorizeDrive,loadDrive} from './googleDrive';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router';
import {useVaultIdentity} from '@/app/auth/useVaultIdentity';
import {vaultRequest, recentVaults, rememberVaults, invalidateVaultDocumentsCache,setSelectedVaultInCache,type Vault,type AccessToken} from '@/lib/vaults';
import {PageHeader} from './PageHeader';
import {Button} from '@/app/components/ui/button';

let activeDrive: { owner: string; reader: Awaited<ReturnType<typeof authorizeDrive>> } | undefined;

type Listing={pending?:boolean;items:{id:string;name:string}[];more:boolean};
export default function ImportDocuments(){
  const {owner,token,error}=useVaultIdentity(true);
  if(!owner)return <p role="status">{error||'Opening workspaceâ€¦'}</p>;
  return <Picker key={owner} token={token} owner={owner}/>;
}
function Picker({token,owner}:{token:AccessToken;owner:string}){
  const [configured,configure]=useState<{drive:boolean;notion:boolean}>();
  const [vaults,setVaults]=useState(() => recentVaults(owner));
  const [vault,setVault]=useState(() => recentVaults(owner)?.[0]?.id ?? '');
  const [vaultError,setVaultError]=useState('');
  const [key,setKey]=useState('');
  const [provider,setProvider]=useState('');
  const [list,setList]=useState<Listing>();
  const [selected,setSelected]=useState<string[]>([]);
  const [query,setQuery]=useState('');
  const [searched,setSearched]=useState('');
  const [busy,setBusy]=useState('');
  const [message,setMessage]=useState('');
  const imported=useRef<Record<string,string>>({});
  const generation=useRef(0);
  const browserDrive=location.origin==='https://orumi.live';
  const drive=useRef<Awaited<ReturnType<typeof authorizeDrive>>>();
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    if(browserDrive && activeDrive?.owner===owner){
      const reader=activeDrive.reader;
      drive.current=reader;
      setKey('browser');setProvider('drive');
      setList(reader.selection());
    } else if(activeDrive?.owner!==owner){
      activeDrive=undefined;
    }
    if(browserDrive)void loadDrive().then(()=>setReady(true)).catch(e=>setMessage(e.message));
  },[browserDrive,owner]);
  useEffect(()=>{
    if(!ready || !browserDrive || drive.current || localStorage.getItem('orumi-drive:'+owner)!=='connected')return;
    let active=true;
    void authorizeDrive(true).then(async reader=>{
      const listing=await reader.browse();
      if(!active)return;
      activeDrive={owner,reader};
      drive.current=reader;
      setProvider('drive');setKey('browser');setList(listing);
    }).catch(()=>{});
    return ()=>{active=false};
  },[browserDrive,owner,ready]);
  const request=<T,>(path:string,body:unknown)=>vaultRequest<T>(token,'/imports/'+path,{method:'POST',body:JSON.stringify(body)});
  useEffect(()=>{
    let active=true;
    vaultRequest<{drive:boolean;notion:boolean}>(token,'/imports/status').then(status=>{
      if(active)configure({...status,drive:browserDrive||status.drive});
    }).catch(()=>{});
    vaultRequest<Vault[]>(token).then(rows=>{
      if(active){rememberVaults(owner,rows);setVaults(rows);setVault(current=>rows.some(row=>row.id===current)?current:rows[0]?.id??'');setVaultError('');}
    }).catch(e=>{if(active)setVaultError(e.message)});
    return ()=>{active=false};
  },[token,browserDrive,owner]);
  useEffect(()=>()=>{generation.current++},[]);
  async function connect(source:string){
    if(source==='drive' && browserDrive){
      setBusy('Waiting for Googleâ€¦');setMessage('');
      try{
        const reader=await authorizeDrive();
        setBusy('Reading Drive documentsâ€¦');
        const listing=await reader.pick();
        localStorage.setItem('orumi-drive:'+owner,'connected');activeDrive={owner,reader};drive.current=reader;setList(listing);setKey('browser');setProvider(source);
      }catch(e){setMessage((e as Error).message);}
      finally{setBusy('');}
      return;
    }
    const popup=window.open('about:blank','_blank','popup,width=540,height=720');
    if(!popup){setMessage('Allow pop-ups to connect your account.');return;}
    popup.opener=null;
    const run=++generation.current;
    setMessage('');setBusy('Waiting for authorizationâ€¦');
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
    setBusy('Reading documentsâ€¦');setMessage('');
    try{
      const term=more?searched:query;
      setList(drive.current?await drive.current.browse(term,more):await request<Listing>('list',{session:key,query:term,more}));
      if(!more)setSelected([]);
      setSearched(term);
    }catch(e){setMessage((e as Error).message);}
    finally{setBusy('');}
  }
  useEffect(()=>{
    try{imported.current=JSON.parse(localStorage.getItem('orumi-imports:'+owner+':'+vault+':'+provider)||'{}');}
    catch{imported.current={};}
    setSelected(Object.keys(imported.current));
  },[owner,vault,provider]);
  async function start(){
    const failed:string[]=[];
    const errors:string[]=[];
    for(const id of Object.keys(imported.current)){
      if(!selected.includes(id)){
        try{await vaultRequest(token,'/'+vault+'/documents/'+imported.current[id],{method:'DELETE'});delete imported.current[id];}
        catch(e){errors.push((e as Error).message);}
      }
    }
    for(const id of selected){
      if(imported.current[id])continue;
      setBusy('Importing '+(selected.indexOf(id)+1)+' of '+selected.length+'â€¦');
      try{
        const file=await drive.current?.file(id);
        const added=await vaultRequest<{id:string}>(token,'/'+vault+'/documents',file?
          {method:'POST',body:file,headers:{'Content-Type':'application/octet-stream','x-vault-filename':encodeURIComponent(file.name)}}:
          {method:'POST',body:JSON.stringify({id,session:key})});
        imported.current[id]=added.id;
      }
      catch(e){failed.push(id);errors.push(list?.items.find(x=>x.id===id)?.name+' Â· '+(e as Error).message);}
    }
    localStorage.setItem('orumi-imports:'+owner+':'+vault+':'+provider,JSON.stringify(imported.current));
    invalidateVaultDocumentsCache(owner,vault);setSelectedVaultInCache(owner,vault);
    setMessage((selected.length-failed.length)+' queued for indexing. '+errors.join(' '));
    setBusy('');
  }
  return <div className="space-y-6">
    <PageHeader title="Bring documents into a vault" description="Choose the files you want for meetings. Orumi indexes a copy of each selection. Uncheck an imported file and apply selection to remove its copy from this vault."/>
    <section className="grid overflow-hidden rounded-3xl bg-card shadow-sm md:grid-cols-[minmax(180px,1fr)_3fr]">
      <aside className="space-y-4 bg-secondary/50 p-6">
        <h2 className="text-sm font-semibold">Available sources</h2>
        <ul className="space-y-3 text-sm">
          <li className={provider==='drive'?'font-semibold text-foreground':'text-muted-foreground'}>Google Drive{provider==='drive' && <span> · Connected</span>}</li>
          <li className={provider==='notion'?'font-semibold text-foreground':'text-muted-foreground'}>Notion{provider==='notion' && <span> · Connected</span>}</li>
        </ul>
      </aside>
      <div className="min-w-0 space-y-5 p-6 md:p-8">
      <label className="grid gap-2 text-sm font-medium">Destination vault
        <Choice aria-label="Destination vault" disabled={!vaults?.length||!!busy||Object.keys(imported.current).length>0} value={vault} onValueChange={setVault}>
          {!vaults?.length && <option value="">{vaultError ? 'Could not load vaults' : vaults ? 'No vaults available' : 'Loading vaults…'}</option>}
          {vaults?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </Choice>
      </label>
      {vaultError && <p role="alert">{vaultError}</p>}
      {vaults?.length === 0 && !vaultError && <Link className="underline" to="/dashboard">Create a vault first</Link>}
      {!key ? <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button className="ink-button dashboard-action !h-10 !min-h-[40px] !px-5 !text-sm" disabled={!!busy||!vault||configured?.drive===false||(browserDrive&&!ready)} onClick={()=>connect('drive')}>Connect Google Drive</Button>
          <Button className="ink-button dashboard-action !h-10 !min-h-[40px] !px-5 !text-sm" aria-describedby={configured?.notion===false ? 'notion-pending' : undefined}
            disabled={!!busy||!vault||configured?.notion===false} onClick={()=>connect('notion')}>Connect Notion</Button>
        </div>
        {configured?.notion===false && <p id="notion-pending" className="text-xs text-muted-foreground">Notion setup is pending.</p>}
        {browserDrive && <p className="text-sm">Google grants access only to files you choose for Orumi. Only selected files are uploaded to Orumi.</p>}
        {configured?.drive===false && <p className="text-sm text-muted-foreground" role="status">Google Drive setup is pending.</p>}
      </div>:<>
        <div className="flex justify-between items-center"><strong>{provider==='drive'?'Google Drive':'Notion'}</strong>
        <Button className="ink-button" disabled={!!busy} onClick={async()=>{
          try{if(drive.current){localStorage.removeItem('orumi-drive:'+owner);activeDrive=undefined;drive.current=undefined;}else await request('disconnect',{session:key});setMessage('Import session ended.');}
          catch(e){setMessage((e as Error).message);}
          setList(undefined);setSelected([]);setKey('');setQuery('');setSearched('');
        }}>End session</Button></div>
        {drive.current && <Button className="ink-button" disabled={!!busy} onClick={async()=>{
          setBusy('Selecting files…');
          try{setList(await drive.current!.pick());}catch(e){setMessage((e as Error).message);}
          finally{setBusy('');}
        }}>Choose files from Google Drive</Button>}
        <form className="flex gap-2"  onSubmit={e=>{e.preventDefault();void search()}}>
          <input className="min-w-0 flex-1 rounded-xl bg-secondary px-3" aria-label="Search by name" placeholder="Search by name" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120}/>
          <Button className="ink-button" disabled={!!busy}>Search</Button>
        </form>
        <p className="text-sm">{provider==='drive'?'Docs, Sheets, Slides, PDF, DOCX, CSV and XLSX':'Shared pages with text and tables. Select nested pages separately. Images are excluded.'}</p>
        <div className="max-h-80 overflow-auto">
          {list?.items.map(item=><label key={item.id} className="flex items-center gap-3 p-2 text-sm hover:bg-secondary rounded-lg">
            <input type="checkbox" disabled={!!busy} checked={selected.includes(item.id)} onChange={e=>setSelected(e.target.checked?[...selected,item.id]:selected.filter(id=>id!==item.id))}/>
            <span className="break-all">{item.name}</span>
          </label>)}
          {!list?.items.length && <p>No matching documents. Check account permissions or search again.</p>}
          {list?.more && <Button className="ink-button" disabled={!!busy} onClick={()=>search(true)}>Show more</Button>}
        </div>
        <Button className="ink-button" disabled={!!busy||(!selected.length&&!Object.keys(imported.current).length)} onClick={start}>Apply selection ({selected.length})</Button>
      </>}
      <p className="text-sm" role="status">{busy||message}</p>
      <Link to="/dashboard" className="text-sm underline">View vault and indexing progress</Link>
      </div>
    </section>
  </div>;
}
