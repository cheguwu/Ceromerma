import 'dotenv/config';
import pg from 'pg';
import { readFile,readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export async function migrationFiles() {
 const base={version:1,path:new URL('../db/schema.sql',import.meta.url)};
 const dir=new URL('../db/migrations/',import.meta.url);
 const names=(await readdir(dir)).filter(n=>/^\d+.*\.sql$/.test(n)).sort();
 return [base,...names.map(n=>({version:Number(n.split('_')[0]),path:new URL(n,dir)}))];
}
export async function applyMigrations(db) {
 await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())');
 for(const file of await migrationFiles()) {
  const sql=await readFile(file.path,'utf8');const checksum=createHash('sha256').update(sql).digest('hex');
  const exists=(await db.query('SELECT * FROM schema_migrations WHERE version=$1',[file.version])).rows[0];
  if(exists&&exists.checksum!==checksum)throw new Error(`La migración ${file.version} fue modificada después de aplicarse. Crea una nueva.`);
  if(!exists){await db.query(sql);await db.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)',[file.version,checksum]);}
 }
}
export async function migrate(url) {
 const db=new pg.Client({connectionString:url});await db.connect();
 try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(563101)');await applyMigrations(db);await db.query('COMMIT');}
 catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
}
export async function seed(url) {
 const db=new pg.Client({connectionString:url});await db.connect();
 try {
  await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(563102)');
  const {rows}=await db.query('SELECT count(*) AS n FROM usuarios');
  if(Number(rows[0].n)===0) await db.query(await readFile(new URL('../db/seeds.sql',import.meta.url),'utf8'));
  await db.query('COMMIT');
 } catch(e) {await db.query('ROLLBACK');throw e;} finally {await db.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 if(!process.env.DATABASE_URL) throw new Error('Define DATABASE_URL o usa npm run dev.');
 if(process.argv[2]==='seed') await seed(process.env.DATABASE_URL);else await migrate(process.env.DATABASE_URL);
 console.log('Base de datos preparada.');
}
