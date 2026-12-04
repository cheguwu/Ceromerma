import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});let files=[];for(const e of entries){const path=`${dir}/${e.name}`;if(e.isDirectory())files.push(...await walk(path));else if(path.endsWith('.js')||path.endsWith('.mjs'))files.push(path);}return files;}
for(const file of [...await walk('src/server'),...await walk('scripts'),...await walk('tests')]) {const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});if(result.status)process.exit(result.status);}
const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build'],{stdio:'inherit'});process.exit(result.status||0);
