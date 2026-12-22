import pg from 'pg';
import { DashboardError } from '../dashboard-data.mjs';

export function connect(url) {
  const parsed = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.search || parsed.hash) {
    throw Error('Use a private PostgreSQL URL without parameters');
  }
  const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: true },
    max: 6, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  pool.on('error', () => console.error('Private database connection interrupted.'));
  return pool;
}

const denied = () => new DashboardError(403, 'Staff access changed. Sign in again.');
export const conflict = () => new DashboardError(409, 'A newer draft exists. Reload before making changes.');

export function repository(pool) {
  async function transaction(subject, epoch, task) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('tmc.subject',$1,true), set_config('tmc.epoch',$2,true)",
        [subject, String(epoch ?? '')]);
      const query = async (sql, values) => (await client.query(sql, values)).rows;
      const [runtime] = await query("SELECT NOT rolsuper AND NOT rolbypassrls AND row_security_active('tmc.staff') AND row_security_active('tmc.reference') AND row_security_active('tmc.revisions') AS restricted FROM pg_roles WHERE rolname=current_user");
      if (!runtime?.restricted) throw denied();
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
    authorize: subject => transaction(subject, undefined, (_, staff) => staff),
    run: (session, task) => transaction(session.subject, session.epoch, task),
  };
}
