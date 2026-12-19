import {it,expect,vi} from 'vitest';
import {authorizeDrive,driveReader} from './googleDrive';

it('exports only selected Drive documents and keeps access on Google requests',async()=>{
  const http=vi.fn()
    .mockResolvedValueOnce(Response.json({files:[{id:'one',name:'Notes',mimeType:'application/vnd.google-apps.document'},{id:'two',name:'Other',mimeType:'application/pdf'}]}))
    .mockResolvedValueOnce(new Response('example'));
  vi.stubGlobal('fetch',http);
  try{
    const reader=driveReader('fixture');
    await expect(reader.file('one')).rejects.toThrow();
    expect((await reader.browse()).items).toHaveLength(2);
    const file=await reader.file('one');
    expect(file.name).toBe('Notes.docx');
    expect(http).toHaveBeenCalledTimes(2);
    expect(http.mock.calls[1][0]).toContain('/files/one/export?');
    expect(http.mock.calls.every(([url])=>new URL(url).host==='www.googleapis.com')).toBe(true);
  }finally{vi.unstubAllGlobals();}
});

it('requests only per-file access without combining previous grants',async()=>{
  const init=vi.fn((options:any)=>({requestAccessToken:()=>options.callback({access_token:'fixture'})}));
  vi.stubGlobal('google',{accounts:{oauth2:{initTokenClient:init}}});
  try{
    await authorizeDrive();
    expect(init.mock.calls[0][0].scope).toBe('https://www.googleapis.com/auth/drive.file');
    expect(init.mock.calls[0][0].include_granted_scopes).toBe(false);
  }finally{vi.unstubAllGlobals();}
});
it('fails explicitly when Picker configuration is missing',async()=>{
  vi.stubEnv('VITE_GOOGLE_PICKER_API_KEY','');
  try{await expect(driveReader('fixture').pick()).rejects.toThrow('not configured');}
  finally{vi.unstubAllEnvs();}
});

it('uses Picker project and token to grant selection before metadata and export',async()=>{
  vi.stubEnv('VITE_GOOGLE_PICKER_API_KEY','browser-key');
  let callback:(data:any)=>void;
  const builder:any={};
  for(const name of ['setAppId','setDeveloperKey','setOAuthToken','setOrigin','addView','enableFeature'])
    builder[name]=vi.fn(()=>builder);
  builder.setCallback=vi.fn(fn=>{callback=fn;return builder});
  builder.build=()=>({setVisible:()=>callback({action:'picked',docs:[{id:'chosen'}]})});
  const view:any={setMode:()=>view,setMimeTypes:()=>view};
  vi.stubGlobal('gapi',{load:(_:string,opts:any)=>opts.callback()});
  vi.stubGlobal('google',{picker:{
    PickerBuilder:vi.fn(function(){return builder}),DocsView:vi.fn(function(){return view}),
    ViewId:{DOCS:'docs'},DocsViewMode:{LIST:'list'},Feature:{MULTISELECT_ENABLED:'multi'},
    Action:{PICKED:'picked',CANCEL:'cancel'}
  }});
  const http=vi.fn().mockResolvedValueOnce(Response.json({id:'chosen',name:'Selected',mimeType:'application/vnd.google-apps.document'}))
    .mockResolvedValueOnce(new Response('exported'));
  vi.stubGlobal('fetch',http);
  try{
    const reader=driveReader('file-token');
    expect((await reader.pick()).items[0].id).toBe('chosen');
    expect(builder.setAppId).toHaveBeenCalledWith('221475751485');
    expect(builder.setOAuthToken).toHaveBeenCalledWith('file-token');
    expect((await reader.file('chosen')).name).toBe('Selected.docx');
    expect(http.mock.calls[1][0]).toContain('/chosen/export?');
  }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();}
});
