// Public OAuth client restricted to https://orumi.live. The access token stays
// in this closure and only the selected files cross the Orumi upload boundary.
const clientId='221475751485-kma2fbiagegi77eqiga87b94p3p7s1bj.apps.googleusercontent.com';
const scope='https://www.googleapis.com/auth/drive.file';
type Identity={accounts:{oauth2:{initTokenClient(options:{
  client_id:string;scope:string;include_granted_scopes:boolean;callback:(result:{access_token?:string;error?:string})=>void;
  error_callback:()=>void;
}):{requestAccessToken:(options?:{prompt:string})=>void}}}};
const identity=()=> (window as Window & {google?:Identity}).google?.accounts?.oauth2;
let loading:Promise<void>|undefined;
export function loadDrive(){
  if(identity())return Promise.resolve();
  return loading??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>resolve();
    script.onerror=()=>{loading=undefined;reject(new Error('Google sign-in could not load.'));};
    document.head.append(script);
  });
}
export function authorizeDrive(silent=false){
  return new Promise<ReturnType<typeof driveReader>>((resolve,reject)=>{
    const google=identity();
    if(!google)return reject(new Error('Google sign-in is loading. Try again.'));
    google.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
      callback:r=>r.access_token?resolve(driveReader(r.access_token)):reject(new Error('Drive permission was not granted.')),
      error_callback:()=>reject(new Error('Google sign-in was cancelled or blocked.'))
    }).requestAccessToken(silent?{prompt:'none'}:undefined);
  });
}
const docx='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const xlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const formats:Record<string,[string,string?]>={
  [docx]:['docx'],[xlsx]:['xlsx'],'application/pdf':['pdf'],'text/csv':['csv'],
  'application/vnd.google-apps.document':['docx',docx],
  'application/vnd.google-apps.spreadsheet':['xlsx',xlsx],
  'application/vnd.google-apps.presentation':['pdf','application/pdf']
};
type DriveFile={name:string;id:string;mimeType:string;size?:string};
export function driveReader(access:string){
  let files:DriveFile[]=[];
  let cursor='';
  const get=async(path:string)=>{
    const r=await fetch('https://www.googleapis.com/drive/v3/files'+path,{
      headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(30000),cache:'no-store'
    });
    if(!r.ok)throw new Error(r.status===401?'Drive session expired. Reconnect to import.':
      'Drive could not read the file list or export. Check permissions and file size.');
    return r;
  };
  return {
    selection: () => ({items:[...files],more:false}),
    async pick(){
      const key=import.meta.env.VITE_GOOGLE_PICKER_API_KEY;
      if(!key)throw new Error('Google Picker is not configured. Ask Orumi support to enable file selection.');
      await new Promise<void>((resolve,reject)=>{
        const load=()=> (window as any).gapi.load('picker',{callback:resolve,onerror:()=>reject(new Error('Google Picker could not load.'))});
        if((window as any).gapi){load();return;}
        const script=document.createElement('script');
        script.src='https://apis.google.com/js/api.js';
        script.onload=load;script.onerror=()=>reject(new Error('Google Picker could not load.'));
        document.head.append(script);
      });
      return new Promise<{items:DriveFile[];more:boolean}>((resolve,reject)=>{
        const picker=(window as any).google.picker;
        const view=new picker.DocsView(picker.ViewId.DOCS).setMode(picker.DocsViewMode.LIST).setMimeTypes(Object.keys(formats).join(','));
        const dialog=new picker.PickerBuilder().setAppId(clientId.split('-')[0])
          .setDeveloperKey(key).setOAuthToken(access).setOrigin(location.origin)
          .addView(view).enableFeature(picker.Feature.MULTISELECT_ENABLED)
          .setCallback((data:any)=>{
            if(data.action===picker.Action.CANCEL){resolve({items:files,more:false});return;}
            if(data.action!==picker.Action.PICKED)return;
            void Promise.all(data.docs.map(async(doc:{id:string})=>
              (await get('/'+encodeURIComponent(doc.id)+'?fields=id,name,mimeType,size&supportsAllDrives=true')).json()
            )).then(selected=>{
              files=[...new Map([...files,...selected].map(file=>[file.id,file])).values()];
              resolve({items:files,more:false});
            }).catch(reject);
          }).build();
        dialog.setVisible(true);
      });
    },
    async browse(query='',more=false){
      const params=new URLSearchParams({
        q:'trashed = false and ('+Object.keys(formats).map(t=>"mimeType = '"+t+"'").join(' or ')+')'+
          (query?" and name contains '"+query.replace(/['\\]/g,"\\$&")+"'":''),
        fields:'nextPageToken,files(id,name,mimeType,size)',pageSize:'100',
        supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(more&&cursor?{pageToken:cursor}:{})
      });
      const response=await (await get('?'+params)).json();
      files=[...(more?files:[]),...response.files];
      cursor=response.nextPageToken;
      return {items:files,more:!!cursor};
    },
    async file(id:string){
      const file=files.find(f=>f.id===id);
      if(!file||!Object.hasOwn(formats,file.mimeType))throw new Error('Select a supported file first.');
      const [ext,exportAs]=formats[file.mimeType];
      const limit=12*1024*1024;
      if(!exportAs && Number(file.size)>limit)throw new Error('Files must be under 12 MB.');
      const res=await get('/'+encodeURIComponent(id)+(exportAs?'/export?mimeType='+encodeURIComponent(exportAs):'?alt=media&supportsAllDrives=true'));
      const blob=await res.blob();
      if(!blob.size||blob.size>limit)throw new Error('Empty file or over 12 MB.');
      const name=file.name.replace(/[\\/]/g,' ').slice(0,165);
      return new File([blob],name.toLowerCase().endsWith('.'+ext)?name:name+'.'+ext);
    }
  };
}
