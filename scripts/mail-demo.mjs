import 'dotenv/config';
import {readdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const directory=resolve(process.env.LOCAL_MAIL_DIR||'.local/correos');
let files;try{files=(await readdir(directory)).filter(f=>f.endsWith('.json'));}catch{console.log('Todavía no hay correos locales. Solicita un enlace desde «Olvidé mi contraseña» y espera unos segundos.');process.exit(0);}
const messages=await Promise.all(files.map(async file=>JSON.parse(await readFile(`${directory}/${file}`,'utf8'))));
messages.sort((a,b)=>b.fecha.localeCompare(a.fecha));
for(const message of messages.slice(0,10)){console.log(`\nPara: ${message.to}\nAsunto: ${message.subject}\nFecha: ${message.fecha}\n${message.text}\n`);}
console.log('Bandeja privada de desarrollo: los enlaces permiten cambiar contraseñas. No los compartas.');
