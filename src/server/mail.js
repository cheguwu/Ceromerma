import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import nodemailer from 'nodemailer';
import {config} from './config.js';
import {pool} from './db.js';
const key=createHash('sha256').update(`ceromerma:correo:${config.secret}`).digest();
function encrypt(text){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([cipher.update(text,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64')).join('.');}
function decrypt(value){const [iv,tag,data]=value.split('.').map(v=>Buffer.from(v,'base64'));const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');}
export async function queueMail(db,{to,subject,text}){
 await db.query('INSERT INTO correo_salida(id_correo,destinatario,asunto,contenido_cifrado) VALUES($1,$2,$3,$4)',[randomUUID(),to,subject,encrypt(text)]);
}
let transporter;
async function deliver(mail){
 const message={to:mail.destinatario,subject:mail.asunto,text:decrypt(mail.contenido_cifrado)};
 if(config.mailTransport==='local'){
  const directory=resolve(process.env.LOCAL_MAIL_DIR||'.local/correos');await mkdir(directory,{recursive:true,mode:0o700});
  await writeFile(`${directory}/${mail.id_correo}.json`,JSON.stringify({...message,fecha:new Date().toISOString(),modo:'LOCAL · no enviado por Internet'},null,2),{mode:0o600});
 }else{
  transporter??=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||465),secure:process.env.SMTP_SECURE!=='false',requireTLS:true,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD},connectionTimeout:10000,socketTimeout:10000});
  await transporter.sendMail({...message,from:process.env.SMTP_FROM});
 }
}
let busy=false;
export async function dispatchMail(){
 if(busy)return;busy=true;let count=0;
 try{
  for(let i=0;i<5;i++){
   const db=await pool.connect();
   try{
    await db.query('BEGIN');const {rows}=await db.query("SELECT * FROM correo_salida WHERE estado<>'ENVIADO' AND intentos<5 AND proximo_intento<=now() ORDER BY fecha_creacion FOR UPDATE SKIP LOCKED LIMIT 1");
    if(!rows.length){await db.query('COMMIT');break;}
    const mail=rows[0];
    try{await deliver(mail);await db.query("UPDATE correo_salida SET estado='ENVIADO',enviado_en=now(),intentos=intentos+1 WHERE id_correo=$1",[mail.id_correo]);count++;}
    catch{await db.query("UPDATE correo_salida SET estado='ERROR',intentos=intentos+1,proximo_intento=now()+interval '2 minutes' WHERE id_correo=$1",[mail.id_correo]);console.error('No se pudo entregar un correo; se reintentará sin exponer su contenido.');}
    await db.query('COMMIT');
   }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  }
 }finally{busy=false;}return count;
}
