import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import portal from '../../api/portal.mjs';
import { deploymentSettings,staffPath } from '../../api/staff.mjs';

test('existing resource API and closed staff entry match the PHP originals', async t=>{
  const server=createServer(portal);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const get=path=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path);
  const source=async name=>(await readFile(new URL('../../api/'+name+'.php',import.meta.url),'utf8')).replaceAll('\r','');
  const resources=await source('resources');
  const response=await get('resources.php');
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.source,'UKM MyCohort');
  const rows=resources.split('\n').filter(row=>row.includes("['category'"));
  assert.equal(body.resources.length,rows.length);
  body.resources.forEach((row,i)=>{
    assert.deepEqual(Object.keys(row),['category','title','description','search','url']);
    for(const [key,value] of Object.entries(row)) assert(rows[i].includes("'"+key+"' => '"+value+"'"));
  });
  assert.deepEqual(await (await get('portal?view=resources')).json(),body);
  const original=(await source('staff-dashboard')).split('?>')[1].trim();
  for(const path of ['staff-dashboard.php','portal?view=staff']) {
    const gate=await get(path);
    assert.equal(gate.status,503);
    assert.match(gate.headers.get('cache-control'),/no-store/);
    assert.equal((await gate.text()).trim(),original);
  }
});

test('production adapter accepts only the approved domain, cloud store and synthetic environment',()=>{
  const env={VERCEL_ENV:'production',TMC_CLOUD_ENABLED:'true',TMC_DATA_MODE:'synthetic',
    TMC_DATABASE_URL:'postgresql://example.invalid/postgres',
    TMC_STAFF_ORIGIN:'https://tmc-official-website-preview.vercel.app',
    TMC_ALLOWED_HOSTED_DOMAINS:'ukm.edu.my', GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture'};
  assert.equal(deploymentSettings(env).syntheticOnly,true);
  assert.equal(deploymentSettings(env).domain,'ukm.edu.my');
  assert.deepEqual(deploymentSettings({...env,TMC_GOOGLE_DEMO_VIEWERS:'true'}),deploymentSettings(env));
  assert.equal(deploymentSettings({...env,TMC_GOOGLE_DEMO_VIEWERS:'true',TMC_DATA_MODE:'real'}),null);
  for(const key of Object.keys(env)) assert.equal(deploymentSettings({...env,[key]:''}),null);
  for(const overrides of [{VERCEL_ENV:'preview'},{TMC_DATA_MODE:'real'},
    {TMC_ALLOWED_HOSTED_DOMAINS:'ukm.edu.my,siswa.ukm.edu.my'},
    {TMC_STAFF_ORIGIN:'https://staff.example.test'}]) assert.equal(deploymentSettings({...env,...overrides}),null);
});
test('only explicitly allowed staff paths are forwarded, preserving OAuth state',()=>{
  const callback='/auth/google/callback?state=a%2Bb&code=example';
  assert.equal(staffPath(callback),callback);
  assert.equal(staffPath('/api/staff?__page=auth/google/callback&state=a%2Bb&code=example'),callback);
  assert.equal(staffPath('/api/staff?__page=dashboard/staff.css'),'/dashboard/staff.css');
  assert.equal(staffPath('/dashboard?__page=auth/logout'),'/dashboard');
  for(const path of ['/api/staff','//other.test','/private','/api/staff?__page=dashboard/../server.mjs',
    '/api/staff?__page=auth/logout&__page=dashboard']) assert.equal(staffPath(path),undefined);
});
