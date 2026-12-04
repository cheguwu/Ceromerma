import pg from 'pg';
import './config.js';
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
pool.on('error', (err) => console.error('Conexión PostgreSQL interrumpida:', err.code));
export async function transaction(actor, fn) {
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.actor_id',$1,true)", [actor ? String(actor) : '']);
  const result = await fn(client);
  await client.query('COMMIT'); return result;
 } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
}
export async function one(db, sql, params = []) { return (await db.query(sql, params)).rows[0]; }
