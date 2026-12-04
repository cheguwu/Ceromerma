import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool,transaction,one } from '../db.js';
import { auth,authLimiter,validate,ensure,issueSession,clearSession } from '../middleware/security.js';
import { credentials,register } from '../validation.js';
const router=Router();
// Mitiga diferencias de tiempo entre correos existentes e inexistentes.
const dummyHash=await bcrypt.hash('un-valor-sin-cuenta',12);
router.post('/registro',authLimiter,validate(register),async(req,res)=>{
 const d=req.validated; const hash=await bcrypt.hash(d.password,12);
 const user=await transaction(null,async db=>{
  const u=await one(db,'INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES($1,$2,$3,$4) RETURNING id_usuario,nombre,email,rol',[d.nombre,d.email,hash,d.rol]);
  if(d.rol==='ESTABLECIMIENTO') {
   const l=d.local;
   await db.query('INSERT INTO establecimientos(id_usuario,nombre_comercial,ruc,distrito,direccion,horario_atencion) VALUES($1,$2,$3,$4,$5,$6)',[u.id_usuario,l.nombre_comercial,l.ruc,l.distrito,l.direccion,l.horario_atencion]);
  } return u;
 });
 await issueSession(user,res); res.status(201).json({usuario:user});
});
router.post('/login',authLimiter,validate(credentials),async(req,res)=>{
 const d=req.validated; const u=await one(pool,'SELECT * FROM usuarios WHERE email=$1',[d.email]);
 const valid=await bcrypt.compare(d.password,u?.password_hash||dummyHash);
 ensure(u&&valid,401,'Correo o contraseña incorrectos.');
 await issueSession(u,res); res.json({mensaje:'Sesión iniciada.'});
});
router.get('/yo',auth(),async(req,res)=>res.json({usuario:req.user}));
router.post('/logout',async(req,res)=>{
 if(req.sessionId) await pool.query('UPDATE auth_sesiones SET revocada=true WHERE jti=$1',[req.sessionId]);
 clearSession(res);res.json({mensaje:'Sesión cerrada.'});
});
export default router;
