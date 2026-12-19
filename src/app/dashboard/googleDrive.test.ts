import {it,expect,vi} from 'vitest';
import {driveReader} from './googleDrive';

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
