import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import {createHash,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {pool,one,transaction} from '../db.js';
import {auth,authLimiter,validate,ensure,clearSession} from '../middleware/security.js';
import {config} from '../config.js';
import {queueMail} from '../mail.js';
import {id,routeId} from '../validation.js';
const router=Router();
const password=z.string().min(10,'Usa al menos 10 caracteres.').max(128).refine(v=>Buffer.byteLength(v,'utf8')<=72,'La contraseña admite hasta 72 bytes UTF-8.');
const digest=token=>createHash('sha256').update(token).digest('hex');
const recoveryLimiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Has solicitado varios enlaces. Espera unos minutos.'}});
router.get('/cuenta',auth(),async(req,res)=>res.json(await one(pool,'SELECT id_usuario,nombre,email,rol,recordatorios FROM usuarios WHERE id_usuario=$1',[req.user.id_usuario])));
router.put('/cuenta',auth(),validate(z.object({nombre:z.string().trim().min(2).max(100),recordatorios:z.boolean()})),async(req,res)=>{
 const d=req.validated;
 res.json(await transaction(req.user.id_usuario,db=>one(db,'UPDATE usuarios SET nombre=$2,recordatorios=$3 WHERE id_usuario=$1 RETURNING id_usuario,nombre,email,rol,recordatorios',[req.user.id_usuario,d.nombre,d.recordatorios])));
});
router.post('/cuenta/password',auth(),authLimiter,validate(z.object({actual:z.string().min(1).max(128),nueva:password})),async(req,res)=>{
 const d=req.validated;
 await transaction(req.user.id_usuario,async db=>{
  const u=await one(db,'SELECT * FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[req.user.id_usuario]);
  ensure(await bcrypt.compare(d.actual,u.password_hash),400,'La contraseña actual es incorrecta.');
  ensure(!await bcrypt.compare(d.nueva,u.password_hash),400,'Elige una contraseña diferente a la actual.');
  await db.query('UPDATE usuarios SET password_hash=$2 WHERE id_usuario=$1',[u.id_usuario,await bcrypt.hash(d.nueva,12)]);
  await db.query('UPDATE auth_sesiones SET revocada=true WHERE id_usuario=$1',[u.id_usuario]);
  await db.query('UPDATE recuperacion_cuenta SET usada_en=coalesce(usada_en,now()) WHERE id_usuario=$1',[u.id_usuario]);
 });
 clearSession(res);res.json({mensaje:'Contraseña actualizada. Inicia sesión de nuevo en tus dispositivos.'});
});
router.post('/auth/recuperar',recoveryLimiter,validate(z.object({email:z.email().trim().toLowerCase().max(254)})),async(req,res)=>{
 const started=Date.now();
 await transaction(null,async db=>{
  const u=await one(db,'SELECT id_usuario,email FROM usuarios WHERE email=$1 FOR UPDATE',[req.validated.email]);if(!u)return;
  const recent=await one(db,"SELECT 1 FROM recuperacion_cuenta WHERE id_usuario=$1 AND fecha_creacion>now()-interval '1 minute'",[u.id_usuario]);if(recent)return;
  const token=randomBytes(32).toString('hex');
  await db.query('UPDATE recuperacion_cuenta SET usada_en=coalesce(usada_en,now()) WHERE id_usuario=$1',[u.id_usuario]);
  await db.query("INSERT INTO recuperacion_cuenta(token_hash,id_usuario,expira_en) VALUES($1,$2,now()+interval '20 minutes')",[digest(token),u.id_usuario]);
  const link=`${config.origin}/#/recuperar/${token}`;
  await queueMail(db,{to:u.email,subject:'Recupera tu cuenta de CeroMerma',text:`Recibimos una solicitud para cambiar tu contraseña.\n\nAbre este enlace de un solo uso, válido durante 20 minutos:\n${link}\n\nSi no solicitaste este cambio, puedes ignorarlo. No compartas este enlace.`});
 });
 await new Promise(resolve=>setTimeout(resolve,Math.max(0,200-(Date.now()-started))));
 res.json({mensaje:'Si el correo está registrado, recibirás un enlace para recuperar tu cuenta.',modo_correo:config.mailTransport});
});
router.post('/auth/restablecer',recoveryLimiter,validate(z.object({token:z.string().regex(/^[a-f0-9]{64}$/),nueva:password})),async(req,res)=>{
 const {token,nueva}=req.validated;const hash=digest(token);
 await transaction(null,async db=>{
  const found=await one(db,'SELECT id_usuario FROM recuperacion_cuenta WHERE token_hash=$1',[hash]);ensure(found,400,'El enlace venció o no es válido. Solicita uno nuevo.');
  await db.query('SELECT id_usuario FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[found.id_usuario]);
  const row=await one(db,'SELECT *,expira_en>clock_timestamp() AS vigente FROM recuperacion_cuenta WHERE token_hash=$1 FOR UPDATE',[hash]);
  ensure(row&&!row.usada_en&&row.vigente,400,'El enlace venció o ya fue utilizado. Solicita uno nuevo.');
  await db.query("SELECT set_config('app.actor_id',$1,true)",[String(found.id_usuario)]);
  await db.query('UPDATE usuarios SET password_hash=$2 WHERE id_usuario=$1',[found.id_usuario,await bcrypt.hash(nueva,12)]);
  await db.query('UPDATE recuperacion_cuenta SET usada_en=coalesce(usada_en,now()) WHERE id_usuario=$1',[found.id_usuario]);
  await db.query('UPDATE auth_sesiones SET revocada=true WHERE id_usuario=$1',[found.id_usuario]);
 });clearSession(res);res.json({mensaje:'Contraseña restablecida. Ya puedes iniciar sesión.'});
});
router.get('/notificaciones',auth(),async(req,res)=>{
 const rows=await pool.query('SELECT * FROM notificaciones WHERE id_usuario=$1 ORDER BY fecha_creacion DESC,id_notificacion DESC LIMIT 100',[req.user.id_usuario]);
 const n=await one(pool,'SELECT count(*)::int AS total FROM notificaciones WHERE id_usuario=$1 AND NOT leida',[req.user.id_usuario]);
 res.json({notificaciones:rows.rows,sin_leer:n.total});
});
router.post('/notificaciones/leer-todas',auth(),async(req,res)=>{await pool.query('UPDATE notificaciones SET leida=true WHERE id_usuario=$1 AND NOT leida',[req.user.id_usuario]);res.json({mensaje:'Notificaciones marcadas como leídas.'});});
router.post('/notificaciones/:id/leer',auth(),async(req,res)=>{
 const row=await one(pool,'UPDATE notificaciones SET leida=true WHERE id_notificacion=$1 AND id_usuario=$2 RETURNING id_notificacion',[routeId(req),req.user.id_usuario]);ensure(row,404,'Notificación no encontrada.');res.json({leida:true});
});
export default router;
