import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { mkdir,readFile,writeFile,access } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export async function startLocalDatabase(directory=new URL('../.local/',import.meta.url).pathname,port=54329) {
 await mkdir(directory,{recursive:true});
 const credentialFile=`${directory}/credential.json`;
 let password;
 try { password=JSON.parse(await readFile(credentialFile,'utf8')).password; } catch { password=randomBytes(24).toString('hex');await writeFile(credentialFile,JSON.stringify({password}),{mode:0o600}); }
 const pgServer=new EmbeddedPostgres({databaseDir:`${directory}/postgres`,user:'ceromerma_owner',password,port,persistent:true,authMethod:'scram-sha-256',postgresFlags:['-h','127.0.0.1'],initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{},onError:()=>{}});
 try {await access(`${directory}/postgres/PG_VERSION`);} catch {await pgServer.initialise();}
 await pgServer.start();
 const client=new pg.Client({host:'127.0.0.1',port,user:'ceromerma_owner',password,database:'postgres'});await client.connect();
 try {if(!(await client.query("SELECT 1 FROM pg_database WHERE datname='ceromerma'")).rowCount) await client.query('CREATE DATABASE ceromerma');} finally {await client.end();}
 return {url:`postgresql://ceromerma_owner:${password}@127.0.0.1:${port}/ceromerma`,stop:()=>pgServer.stop(),directory};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 const db=await startLocalDatabase();
 console.log('PostgreSQL local activo en 127.0.0.1:54329. Credenciales en .local/credential.json (ignorado por Git).');
 for(const signal of ['SIGINT','SIGTERM']) process.on(signal,async()=>{await db.stop();process.exit(0);});
}
