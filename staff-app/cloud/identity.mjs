import { createHash, randomBytes } from 'node:crypto';
export const fingerprint = value => createHash('sha256').update(value).digest('hex');

// The connection can change after every transaction when using Supavisor.
export function identityStore(pool, issuerKey) {
  const hash = (purpose, id) => fingerprint(JSON.stringify([issuerKey,purpose,id]));
  async function run(purpose, id, sql, args=[]) {
    if (!id) return;
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const fp=hash(purpose,id);
      await client.query("SELECT set_config('tmc.fingerprint',$1,true)",[fp]);
      const {rows}=await client.query(sql,[purpose,fp,...args]);
      if(purpose==='limit') await client.query('SELECT tmc.prune_runtime()');
      await client.query('COMMIT');
      return rows[0];
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally { client.release(); }
  }
  const where=' WHERE purpose=$1 AND fingerprint=$2';
  const live=where+' AND expires>now()';
  return {
    async issue(purpose, payload, seconds) {
      const id=randomBytes(32).toString('base64url');
      await run(purpose,id,'INSERT INTO tmc.runtime VALUES($1,$2,to_timestamp($3/1000.0),$4)',
        [Date.now()+seconds*1000,JSON.stringify(payload)]);
      return id;
    },
    async take(id) {
      return (await run('login',id,'DELETE FROM tmc.runtime'+live+' RETURNING payload'))?.payload;
    },
    async session(id) {
      const row=await run('session',id,'SELECT payload,extract(epoch from expires)*1000 AS deadline FROM tmc.runtime'+live);
      if (!row || Number(row.deadline)<=Date.now()) return;
      return {...row.payload, deadline:Number(row.deadline), fingerprint:hash('session',id)};
    },
    async revoke(purpose,id) {
      await run(purpose,id,'DELETE FROM tmc.runtime'+where);
    },
    async limited(key, maximum) {
      const row=await run('limit',key,
        "INSERT INTO tmc.runtime VALUES($1,$2,now()+interval '1 minute','1'::jsonb) "+
        'ON CONFLICT(purpose,fingerprint) DO UPDATE SET '+
        "expires=CASE WHEN tmc.runtime.expires<=now() THEN now()+interval '1 minute' ELSE tmc.runtime.expires END, "+
        'payload=to_jsonb(CASE WHEN tmc.runtime.expires<=now() THEN 1 ELSE tmc.runtime.payload::integer+1 END) '+
        'RETURNING payload');
      return row.payload>maximum;
    },
  };
}
