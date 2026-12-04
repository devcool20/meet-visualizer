import { it, expect, vi } from 'vitest';
import express from 'express';
import { createServer } from 'node:http';
import { createGenerateCardRouter } from '../routes/generate-card.js';
import type { AuthProvider } from '../auth/supabase.js';
import type { CardGenerator } from '../generation/card-generator.js';
it('serves the public instrument without account credentials, validates input and bounds generation', async () => {
 const generate=vi.fn(async(_userId: string, _text: string, _options: unknown)=>({kind:'generated',card:{v:1,id:'demo',revision:1,title:'Answer',blocks:[]},provider:'bedrock',fromCache:false}));
 const app=express();app.use(express.json());app.use(createGenerateCardRouter({} as AuthProvider,{generate} as unknown as CardGenerator));
 const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=(server.address() as {port:number}).port;
 const send=(transcript:string)=>fetch('http://127.0.0.1:'+port+'/api/demo/generate-card',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({transcript})});
 try {
  expect((await send('x'.repeat(221))).status).toBe(400);
  for(let i=0;i<6;i++)expect((await send('Who is Ranbir Kapoor?')).status).toBe(200);
  expect((await send('Another question')).status).toBe(429);
  expect(generate).toHaveBeenCalledTimes(6);
  expect(generate.mock.calls[0][0]).toBe('public-landing-demo');
 } finally { server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve())); }
});

