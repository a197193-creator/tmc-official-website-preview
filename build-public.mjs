// Only these reviewed public files are served by the static deployment.
import { readFile, readdir, mkdir, copyFile, lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('.',import.meta.url));
const out=join(root,'portal-static');
const manifest=JSON.parse(await readFile(join(root,'public-files.json'),'utf8'));
assert.equal(new Set(manifest).size,manifest.length);
await mkdir(out,{recursive:true});
assert(!(await lstat(out)).isSymbolicLink());
for (const path of manifest) {
  assert(/^(?:(?:assets(?:\/introduction)?|data|dashboard-demo)\/)?[a-zA-Z0-9_-][a-zA-Z0-9_. -]*\.(?:css|html|js|json|csv|svg|jpe?g|png|webp|gif|pdf|avif|ico)$/i.test(path),path);
  const src=join(root,path), dest=join(out,path);
  await mkdir(dirname(dest),{recursive:true});
  assert(!(await lstat(dirname(dest))).isSymbolicLink());
  assert(!(await lstat(dirname(src))).isSymbolicLink());
  assert((await lstat(src)).isFile());
  const existing=await lstat(dest).catch(error=>{ if(error.code!=='ENOENT') throw error; });
  if(existing) assert(existing.isFile() && existing.nlink===1);
  await copyFile(src,dest);
}
const actual=[];
for (const name of await readdir(out,{recursive:true})) {
  const stat=await lstat(join(out,name));
  assert(!stat.isSymbolicLink());
  if(stat.isFile()) actual.push(name.replaceAll('\\','/'));
}
assert.deepEqual(actual.sort(),manifest.sort(),'Unexpected file in static output');
console.log('Verified '+manifest.length+' public portal files.');

// Exercise the production pooler without fetching or logging any private rows.
// An unavailable test database must not take the public portal offline.
if (process.env.VERCEL_ENV==='production' && process.env.TMC_DATA_MODE==='synthetic') {
  let pool;
  try {
    const {connect}=await import('./staff-app/cloud/store.mjs');
    pool=connect(process.env.TMC_DATABASE_URL);
    const result=await pool.query(`SELECT current_user='tmc_portal' AND
      NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND
      row_security_active('tmc.staff') AND row_security_active('tmc.reference') AND
      row_security_active('tmc.revisions') AND row_security_active('tmc.runtime') AND
      NOT has_table_privilege(current_user,'tmc.invitations','SELECT') AND
      tmc.synthetic_database() AND NOT EXISTS(SELECT 1 FROM tmc.revisions) AS restricted
      FROM pg_roles WHERE rolname=current_user`);
    assert.equal(result.rows[0]?.restricted,true);
    console.log('Staff synthetic database check passed with restricted access.');
  } catch (err) {
    const code=['ENOTFOUND','ETIMEDOUT','ECONNREFUSED','ECONNRESET','28P01','42501','ERR_ASSERTION',
      'SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(err.code)?err.code:'unavailable';
    console.warn('Staff synthetic database check did not pass ('+code+').');
    if (process.env.TMC_CLOUD_ENABLED==='true') process.exitCode=1;
  } finally {
    if (pool) await pool.end();
  }
}
