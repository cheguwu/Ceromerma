import 'dotenv/config';
import pg from 'pg';
import {applyMigrations} from './database.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export const tables=['usuarios','establecimientos','paquetes_excedentes','reservas','transacciones_simuladas','favoritos','alertas','reportes_calidad','configuracion_comercial','auditoria_log','fotos_local','notificaciones'];
const identity={usuarios:'id_usuario',establecimientos:'id_local',paquetes_excedentes:'id_paquete',reservas:'id_reserva',transacciones_simuladas:'id_tx',alertas:'id_alerta',reportes_calidad:'id_reporte',auditoria_log:'id_log',notificaciones:'id_notificacion'};
export async function backup(url,file) {
 const client=new pg.Client({connectionString:url});await client.connect();
 try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const data={formato:'ceromerma-backup-v1',fecha:new Date().toISOString(),tablas:{}};
  for(const table of tables)data.tablas[table]=(await client.query(`SELECT * FROM ${table}`)).rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Buffer.isBuffer(v)?{__bytea_base64:v.toString('base64')}:v])));
  await client.query('COMMIT');await writeFile(file,JSON.stringify(data),{mode:0o600});return data;
 } catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
}
export async function restore(url,file) {
 const client=new pg.Client({connectionString:url});await client.connect();
 try {
  const data=JSON.parse(await readFile(file,'utf8'));if(data.formato!=='ceromerma-backup-v1')throw new Error('Formato de respaldo desconocido.');
  const existing=await client.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' LIMIT 1");
  if(existing.rowCount)throw new Error('La recuperación solo se permite sobre una base vacía. No se sobrescriben datos.');
  await client.query('BEGIN');await applyMigrations(client);
  for(const t of tables)await client.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
  await client.query('DELETE FROM configuracion_comercial');
  for(const t of tables)for(const row of data.tablas[t]||[]) {
   const columns=Object.keys(row);
   const known=(await client.query('SELECT column_name FROM information_schema.columns WHERE table_schema=\'public\' AND table_name=$1',[t])).rows.map(r=>r.column_name);
   if(columns.some(c=>!known.includes(c)))throw new Error('El respaldo contiene columnas no reconocidas.');
   await client.query(`INSERT INTO ${t} (${columns.map(c=>`"${c}"`).join(',')}) OVERRIDING SYSTEM VALUE VALUES (${columns.map((_,i)=>`$${i+1}`).join(',')})`,Object.values(row).map(v=>v&&typeof v==='object'&&typeof v.__bytea_base64==='string'?Buffer.from(v.__bytea_base64,'base64'):v));
  }
  for(const [table,id] of Object.entries(identity))await client.query(`SELECT setval(pg_get_serial_sequence($1,$2),coalesce(max(${id}),1),count(*)>0) FROM ${table}`,[table,id]);
  for(const t of tables)await client.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
  await client.query('COMMIT');return data;
 }catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,file]=process.argv.slice(2);if(!file||!['crear','restaurar'].includes(mode))throw new Error('Uso: node scripts/backup.mjs crear|restaurar archivo.json');
 let url=process.env.DATABASE_URL;
 if(!url){const {password}=JSON.parse(await readFile('.local/credential.json','utf8'));url=`postgresql://ceromerma_owner:${password}@127.0.0.1:54329/ceromerma`;}
 await (mode==='crear'?backup:restore)(url,file);console.log(`Respaldo ${mode==='crear'?'guardado':'restaurado'}: ${file}`);
}
