import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.mjs';

export async function database(subject, directory) {
  const db = new PGlite(directory);
  const {layout,tables}=fixture();
  await db.exec(await readFile(new URL('../migrations/001_staff.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/002_identity.sql',import.meta.url),'utf8'));
  await db.query("INSERT INTO tmc.staff(subject,staff_role,active) VALUES ($1,'viewer',true),('20002','editor',true),('30003','admin',true)",[subject]);
  await db.query("INSERT INTO tmc.reference(digest,layout) VALUES ('synthetic',$1)",[JSON.stringify(layout)]);
  await db.query("INSERT INTO tmc.revisions VALUES(0,'publish','30003',now(),'Synthetic only',$1)",[JSON.stringify(tables)]);
  await db.exec('SET ROLE tmc_app');
  return db;
}
// PGlite has one connection. Serialize leases like a one-connection pg pool.
export function adapter(db) {
  let previous=Promise.resolve();
  return {async connect(){
    const pending=previous;
    let release;
    previous=new Promise(resolve=>{ release=resolve; });
    await pending;
    return {query:(sql,params)=>db.query(sql,params),release};
  }};
}
