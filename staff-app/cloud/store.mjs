import pg from 'pg';
import { DashboardError } from '../dashboard-data.mjs';

export function connect(url) {
  const parsed = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.search || parsed.hash) {
    throw Error('Use a private PostgreSQL URL without parameters');
  }
  const ca=process.env.TMC_DATABASE_CA;
  const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: true, ...(ca?{ca}:{}) },
    max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000, query_timeout: 15000 });
  pool.on('error', () => console.error('Private database connection interrupted.'));
  return pool;
}

const denied = () => new DashboardError(403, 'Staff access changed. Sign in again.');
export const conflict = () => new DashboardError(409, 'A newer draft exists. Reload before making changes.');

export function repository(pool, { syntheticOnly=false }={}) {
  async function transaction(subject, epoch, task, {claims,session}={}) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('tmc.subject',$1,true), set_config('tmc.epoch',$2,true)",
        [subject, String(epoch ?? '')]);
      const query = async (sql, values) => (await client.query(sql, values)).rows;
      const [runtime] = await query("SELECT NOT rolsuper AND NOT rolbypassrls AND row_security_active('tmc.staff') AND row_security_active('tmc.reference') AND row_security_active('tmc.revisions') AS restricted FROM pg_roles WHERE rolname=current_user");
      if (!runtime?.restricted) throw denied();
      if (syntheticOnly) {
        const [config] = await query("SELECT tmc.synthetic_database() AS allowed");
        if (!config?.allowed) throw denied();
      }
      if (claims) await query('SELECT tmc.claim_invitation($1,$2,$3)', [subject,claims.email,claims.hd]);
      if (session) {
        await query("SELECT set_config('tmc.fingerprint',$1,true)",[session.fingerprint]);
        const [active]=await query("SELECT 1 FROM tmc.runtime WHERE purpose='session' AND fingerprint=$1 AND payload->>'subject'=$2 AND expires>now() FOR SHARE",[session.fingerprint,subject]);
        if (!active || session.deadline<=Date.now()) throw denied();
      }
      const [staff] = await query('SELECT staff_role AS role, epoch::text AS epoch FROM tmc.staff WHERE subject=$1 AND active', [subject]);
      if (!staff || (epoch !== undefined && staff.epoch !== epoch)) throw denied();
      const result = await task(query, staff);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') throw conflict();
      throw error;
    } finally {
      client.release();
    }
  }
  return {
    authorize: claims => transaction(claims.sub, undefined, (_, staff) => staff, {claims}),
    run: (session, task) => transaction(session.subject, session.epoch, task, {session}),
  };
}
