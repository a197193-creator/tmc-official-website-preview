import assert from 'node:assert/strict';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { database, adapter } from './database.mjs';
import { validatePublication } from '../cloud/tables.mjs';
import { fixture } from './fixture.mjs';
import { identityStore } from '../cloud/identity.mjs';

export async function exercise(t,{subject,origin,directory,start,login,domain,clientId}) {
  const {tables,layout}=fixture();
  validatePublication(tables,layout);
  const folder=path.join(directory,'pg');
  let db=await database(subject,folder);
  const pool=adapter(db);
  let target=await start(pool);
  t.after(async()=>{ target.server.close(); await db.close(); });
  const get=(cookie,route)=>target.request('/dashboard'+route,{headers: {cookie}});
  const post=(cookie,csrf,body,extra={})=>target.request('/dashboard/manage',{
    method:'POST',headers:{cookie,origin,'content-type':'application/json','x-tmc-csrf':csrf,...extra},body:JSON.stringify(body)});
  const load=async cookie=>{
    const response=await get(cookie,'/edit');
    assert.equal(response.status,200);
    return JSON.parse((await response.text()).match(/id="records-json">([^<]+)/)[1]);
  };
  const viewer=await login(target,subject),editor=await login(target,'20002'),admin=await login(target,'30003');
  await t.test('signed out and uninvited UKM users cannot read staff data or obtain a session',async()=>{
    const landing=await get('','');
    assert.equal(landing.status,302);
    assert.equal(landing.headers.get('location'),'/auth/google');
    assert.equal(await login(target,'40004','mock.uninvited@'+domain),403);
    assert.equal((await get('','/report?v=0')).status,401);
    assert.equal((await get('','/edit')).status,401);
  });
  await t.test('invited UKM viewer, one-time enrollment, callback replay and cross-server logout', async ctx=>{
    const second=await start(pool);
    ctx.after(()=>second.server.close());
    const address='mock.invited@'+domain, expired='mock.expired@'+domain;
    await db.exec('RESET ROLE');
    await db.query("INSERT INTO tmc.invitations(email,domain,staff_role,expires,approved_by) VALUES "+
      "($1,$2,'viewer',now()+interval '1 day','test'),($3,$2,'admin',now()-interval '1 day','test')",
      [address,domain,expired]);
    await db.exec('SET ROLE tmc_app');
    assert.equal(await login(target,'50005',expired),403);
    assert.equal(await login(target,'50005',address,second,{email_verified:false}),403);
    assert.equal(await login(target,'50005',address,second,{hd:undefined}),403);
    assert.equal(await login(target,'50005','invite@other.example.test'),403);
    const cookie=await login(target,'50005',address,second);
    assert.equal(typeof cookie,'string');
    assert.equal(await login(second,'60006',address),403);
    const page=await (await get(cookie,'')).text();
    assert.match(page,/Fictional data only/);
    assert.match(page,/Staff Only · viewer/);
    assert.equal((await get(cookie,'/report?v=0')).status,200);
    assert.equal((await get(cookie,'/export')).status,403);
    assert.equal((await get(cookie,'/edit')).status,403);
    const csrf=page.match(/name="csrf" value="([^"]+)"/)[1];
    assert.equal((await second.request('/auth/logout',{method:'POST',headers:{cookie,origin},
      body:new URLSearchParams({csrf})})).status,303);
    assert.equal((await get(cookie,'/report?v=0')).status,401);
    await db.exec("RESET ROLE; UPDATE tmc.staff SET active=false WHERE subject='50005'; SET ROLE tmc_app;");
    assert.equal(await login(target,'50005',address),403);
  });
  const {csrf}=await load(editor);
  const write=body=>post(editor,csrf,body);
  const save={revision:0,action:'save',section:'dexa',row:['bone','2031','0'],index:1};
  const upload={revision:1,action:'append',section:'retina',csv:'Count,Project,Date\n0,Demo,2030-03-01',mapping:[1,2,0]};
  await t.test('protected pages, scripts, views, backups, direct uploads and CSRF',async()=>{
    for(const route of ['/edit','/editor.js','/export','/report?v=0','/projects?v=0','/recruitment?v=0','/report.js','/staff.css']) {
      const denied=await get('',route);
      assert.equal(denied.status,401);
      assert.match(denied.headers.get('cache-control'),/private, no-store/);
    }
    for(const route of ['/edit','/editor.js','/export','?preview=1','/projects?v=0&preview=1']) assert.equal((await get(viewer,route)).status,403);
    const page=await (await get(viewer,'')).text();
    assert.doesNotMatch(page,/Edit Dashboard/);
    const viewerToken=page.match(/name="csrf" value="([^"]+)"/)[1];
    assert.equal((await post('',csrf,save)).status,401);
    assert.equal((await post(viewer,viewerToken,save)).status,403);
    assert.equal((await post(editor,csrf,save,{origin:'https://other.example.test'})).status,403);
    assert.equal((await post(editor,'wrong',save)).status,403);
    assert.equal((await post(editor,csrf,save,{'content-type':'text/html'})).status,415);
    assert.equal((await get(editor,'/export')).status,403);
    assert.equal((await get(admin,'/export')).status,200);
    assert.equal((await get(viewer,'/report?v=0')).status,200);
  });
  await t.test('concurrent saves, draft isolation and row-level security',async()=>{
    const responses=await Promise.all([write(save),write(save)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    assert.equal((await get(viewer,'/report?v=1')).status,409);
    const preview=await get(editor,'/report?v=1&preview=1');
    assert.match(await preview.text(),/"2031","0"/);
    await db.query("SELECT set_config('tmc.subject',$1,false),set_config('tmc.epoch','1',false)",[subject]);
    assert.equal((await db.query('SELECT * FROM tmc.revisions')).rows.length,1);
    await assert.rejects(db.query("INSERT INTO tmc.revisions VALUES(2,'publish',$1,now(),'invalid','{}')",[subject]),/security/);
    await db.exec("RESET tmc.subject; RESET tmc.epoch;");
    assert.equal((await db.query('SELECT * FROM tmc.reference')).rows.length,0);
  });
  await t.test('rejects HTML, duplicates, invalid dates, units, hierarchy, mapping and partial imports',async()=>{
    for(const row of ['<html>','1,Demo,2030-01-01','2,Demo,2030-02-30','3kg,Demo,2030-01-02','1,Demo','-1,Demo,2030-01-04','0,Demo,2030-03-01']) {
      assert.equal((await write({...upload,csv:upload.csv+'\n'+row,preview:true})).status,422);
    }
    assert.equal((await write({...save,revision:1,index:0,section:'projects',row:['1','2','Loop','','']})).status,422);
    assert.equal((await write({...upload,mapping:[1,1,0],preview:true})).status,422);
    assert.equal((await write({...upload,confirmed:'append'})).status,422);
    assert.equal((await load(editor)).revision,1);
  });
  await t.test('preview is bound to the exact import, publication and restore require confirmation',async()=>{
    const preview=await (await write({...upload,preview:true})).json();
    assert.deepEqual(preview.sample,[['Demo','2030-03-01','0']]);
    const commit={...upload,confirmed:'append',proof:preview.proof};
    assert.equal((await write({...commit,csv:upload.csv.replace('03-01','03-02')})).status,422);
    assert.equal((await write({...commit,action:'replace'})).status,422);
    assert.equal((await write(commit)).status,200);
    assert.equal((await write({revision:2,action:'publish'})).status,422);
    assert.equal((await write({revision:2,action:'publish',confirmed:'publish'})).status,200);
    assert.match(await (await get(viewer,'/report?v=3')).text(),/2030-03-01/);
    const restore={action:'restore',version:0,revision:3};
    assert.equal((await write(restore)).status,422);
    const state=await load(admin);
    assert.equal((await post(admin,state.csrf,{...restore,confirmed:'restore'})).status,200);
    assert.equal((await load(editor)).tables.retina.length,1);
    assert.match(await (await get(viewer,'/report?v=3')).text(),/2030-03-01/);
  });
  await t.test('the obsolete demo flag and cookies cannot restore staff access',async ctx=>{
    const strict=await start(pool,true);
    ctx.after(()=>strict.server.close());
    const attempt=(sub,email,claims)=>login(strict,sub,email,strict,claims);
    assert.equal(await attempt('77001','mock.unassigned@'+domain,{}),403);
    assert.equal(await attempt('77002','fictional@gmail.com',{hd:undefined}),403);
    for(const other of ['siswa.'+domain,'hctm.'+domain,'elsewhere.example.test']) {
      assert.equal(await attempt('20002','mock@'+other,{hd:other}),403);
      assert.equal(await attempt('20002','mock@'+other,{hd:domain}),403);
      assert.equal(await attempt('20002','mock@'+domain,{hd:other}),403);
    }
    const legacy=identityStore(pool,[origin,clientId,[domain],true,true]);
    const old=await legacy.issue('session',{demo:true,csrf:'test'},600);
    const cookie='__Host-tmc_staff='+old;
    assert.equal((await get(cookie,'/report?v=0')).status,401);
    assert.equal((await get(cookie,'')).status,302);
    await legacy.revoke('session',old);
    await db.exec('RESET ROLE');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM tmc.staff WHERE subject LIKE '77%'")).rows[0].n,0);
    await db.exec('SET ROLE tmc_app');
  });
  await t.test('role removal revokes sessions even after reinstatement',async()=>{
    await db.exec("RESET ROLE; UPDATE tmc.staff SET active=false WHERE subject='20002'; SET ROLE tmc_app;");
    assert.equal((await get(editor,'')).status,403);
    await db.exec("RESET ROLE; UPDATE tmc.staff SET active=true WHERE subject='20002'; SET ROLE tmc_app;");
    assert.equal((await get(editor,'/edit')).status,403);
    assert.equal((await write({...save,revision:4})).status,403);
  });
  await t.test('app and test database restart preserve only the published viewer version',async()=>{
    target.server.close();
    await db.close();
    db=new PGlite(folder);
    await db.exec('SET ROLE tmc_app');
    target=await start(adapter(db));
    assert.equal((await get(viewer,'/report?v=3')).status,200);
    const newViewer=await login(target,subject);
    assert.match(await (await get(newViewer,'/report?v=3')).text(),/2030-03-01/);
    assert.equal((await load(await login(target,'20002'))).revision,4);
  });
  if(process.env.TMC_BROWSER_TEST==='1') await t.test('Chrome staff management and cross-session refresh',async()=>{
    const { exerciseEditor }=await import('./browser.mjs');
    await exerciseEditor(target,origin,await login(target,'20002'),await login(target,subject));
  });
  await t.test('server rejects expired cookies independently of the browser',async ctx=>{
    const active=await login(target,subject);
    const now=Date.now();
    ctx.mock.method(Date,'now',()=>now+4*3600*1000+1);
    assert.equal((await get(active,'/report?v=3')).status,401);
    assert.equal((await get(active,'')).status,302);
  });
  await t.test('rate limits repeated authentication requests',async()=>{
    let response;
    for(let i=0;i<61;i++) response=await target.request('/auth/google/callback');
    assert.equal(response.status,429);
  });
}
