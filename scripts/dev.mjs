import 'dotenv/config';
import { spawn } from 'node:child_process';
import { mkdir,writeFile,access,readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import {prepareApplicationRole} from './app-role.mjs';
import { startLocalDatabase } from './local-db.mjs';
import { migrate,seed } from './database.mjs';
let localDb;const children=[];let stopping=false;
async function stop(code=0) {
 if(stopping)return;stopping=true;
 for(const c of children)c.kill('SIGTERM');
 await Promise.all(children.map(c=>new Promise(resolve=>{if(c.exitCode!==null)return resolve();c.once('exit',resolve);setTimeout(resolve,4000).unref();})));
 if(localDb)await localDb.stop();process.exit(code);
}
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>stop());
try {
 await mkdir('.local',{recursive:true});
 if(!process.env.JWT_SECRET||process.env.JWT_SECRET.includes('REEMPLAZAR')) {
  try {process.env.JWT_SECRET=(await readFile('.local/jwt-secret','utf8')).trim();} catch {process.env.JWT_SECRET=randomBytes(48).toString('hex');await writeFile('.local/jwt-secret',process.env.JWT_SECRET,{mode:0o600});}
 }
 let url=process.env.DATABASE_URL;
 if(!url) {localDb=await startLocalDatabase();url=localDb.url;}
 await migrate(url);await seed(url);
 // En el modo portátil, el servidor web no recibe credenciales del propietario.
 if(localDb) process.env.DATABASE_URL=await prepareApplicationRole(url);
 else process.env.DATABASE_URL=url;
 function launch(file,args,watch=false) {
  const child=spawn(process.execPath,[...(watch?['--watch']:[]),file,...args],{stdio:'inherit',env:process.env});children.push(child);
  child.once('exit',code=>{if(!stopping)stop(code||0);});return child;
 }
 launch('src/server/index.js',[],true);
 launch('node_modules/vite/bin/vite.js',[]);
 console.log('\nCeroMerma: http://localhost:5173 · Ctrl+C para detener.\n');
} catch(e) {console.error('No se pudo iniciar:',e.message);await stop(1);}
