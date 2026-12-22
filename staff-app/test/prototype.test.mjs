import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { passwordRecord, prototypeServer } from '../cloud/prototype.mjs';

test('synthetic prototype is off by default, rate limited, read only and revocable by rotation', async t=>{
  const origin='https://synthetic.example.test';
  const config={TMC_PROTOTYPE_ORIGIN:origin};
  const server=prototypeServer(()=>config);
  server.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const request=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual',...options});
  assert.equal((await request('/')).status,503);
  const code=randomBytes(36).toString('base64url');
  config.TMC_PROTOTYPE_HASH=await passwordRecord(code);
  config.TMC_PROTOTYPE_ENABLED='synthetic-only';
  const options={method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code})};
  const signed=await request('/login',options);
  assert.equal(signed.status,303);
  const headers={cookie:signed.headers.get('set-cookie').split(';')[0]};
  assert.match(await (await request('/',{headers})).text(),/fictional/);
  assert.equal((await request('/dashboard/edit',{headers})).status,403);
  config.TMC_PROTOTYPE_HASH=await passwordRecord(randomBytes(36).toString('hex'));
  assert.doesNotMatch(await (await request('/',{headers})).text(),/fictional/);
  for(let i=0;i<4;i++) assert.equal((await request('/login',{...options,body:''})).status,403);
  assert.equal((await request('/login',options)).status,429);
});
