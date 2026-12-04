import pg from 'pg';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
// El servidor web recibe una contraseña independiente de la cuenta propietaria.
export async function prepareApplicationRole(ownerUrl,directory='.local') {
 await mkdir(directory,{recursive:true});let password;
 try{password=JSON.parse(await readFile(`${directory}/app-credential.json`,'utf8')).password;}
 catch{password=randomBytes(24).toString('hex');await writeFile(`${directory}/app-credential.json`,JSON.stringify({password}),{mode:0o600});}
 const client=new pg.Client({connectionString:ownerUrl});await client.connect();
 try {
  if(!(await client.query("SELECT 1 FROM pg_roles WHERE rolname='ceromerma_app'")).rowCount)await client.query('CREATE ROLE ceromerma_app LOGIN');
  const quoted=(await client.query("SELECT format('ALTER ROLE ceromerma_app LOGIN PASSWORD %L',$1::text) AS sql",[password])).rows[0].sql;
  await client.query(quoted);
  await client.query('GRANT USAGE ON SCHEMA public TO ceromerma_app');
  await client.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ceromerma_app');
  await client.query('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ceromerma_app');
  await client.query('REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON auditoria_log FROM ceromerma_app');
  await client.query('REVOKE UPDATE,DELETE,TRUNCATE ON transacciones_simuladas FROM ceromerma_app');
  await client.query('REVOKE ALL ON schema_migrations FROM ceromerma_app');
 }finally{await client.end();}
 const url=new URL(ownerUrl);url.username='ceromerma_app';url.password=password;return url.href;
}
