// One-time private bootstrap. Requires a separate database owner connection.
// Only the offline parser receives bytes. Never log request bodies or returned records.
import { readFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { externalPath } from '../files.mjs';
import { connect } from './store.mjs';
import { extract } from './extract.mjs';

if (process.send) {
  process.once('message',({bytes,digest})=>{
    try { process.send(extract(bytes,digest)); }
    catch { process.send(null); }
  });
} else {
  try {
    const {TMC_IMPORT_FILE:file,TMC_IMPORT_SHA256:digest,TMC_IMPORT_APPROVED:approved,
      TMC_IMPORT_ADMIN:actor,TMC_OWNER_DATABASE_URL:url}=process.env;
    if (approved!=='yes' || !file || !digest || !actor || !url) throw Error();
    const bytes=await readFile(await externalPath(file));
    const folder=fileURLToPath(new URL('../',import.meta.url));
    const packet=await new Promise((resolve,reject)=>{
      const child=fork(fileURLToPath(import.meta.url),[],{
        env:{},serialization:'advanced',stdio:['ignore','ignore','ignore','ipc'],
        execArgv:['--permission','--allow-fs-read='+folder,'--max-old-space-size=640'],timeout:90000,
      });
      child.once('message',resolve);
      child.once('error',reject);
      child.once('exit',()=>reject(Error()));
      child.send({bytes,digest});
    });
    if(!packet) throw Error();
    const pool=connect(url);
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const roles=await client.query("SELECT 1 FROM tmc.staff WHERE active AND staff_role='admin' AND subject=$1",[actor]);
      if(!roles.rowCount) throw Error();
      await client.query('INSERT INTO tmc.reference(digest,layout) VALUES ($1,$2)',[digest,JSON.stringify(packet.layout)]);
      await client.query("INSERT INTO tmc.revisions VALUES(0,'seed',$1,now(),'Private import for review',$2)",[actor,JSON.stringify(packet.tables)]);
      await client.query('COMMIT');
      console.log('Initial draft saved. Review privately before publishing.');
    } catch {
      await client.query('ROLLBACK');
      throw Error();
    } finally { client.release(); await pool.end(); }
  } catch {
    console.error('Import unavailable. Verify approval, private source, checksum, role, database and schema.');
    process.exitCode=1;
  }
}
