import { Router } from 'express';
import { pool,transaction,one } from '../db.js';
import { auth,ensure,validate } from '../middleware/security.js';
import { dashboard,closeExpired } from '../services.js';
import { routeId,reasonSchema,settingsSchema } from '../validation.js';
const router=Router();router.use(auth('ADMIN'));
router.get('/resumen',async(req,res)=>res.json(await dashboard(req.user)));
router.get('/locales',async(req,res)=>res.json({locales:(await pool.query('SELECT l.*,u.email FROM establecimientos l JOIN usuarios u USING(id_usuario) ORDER BY l.id_local DESC LIMIT 100')).rows}));
router.post('/locales/:id/aprobar',async(req,res)=>{
 const local=await transaction(req.user.id_usuario,db=>one(db,"UPDATE establecimientos SET estado_verificacion='VERIFICADO',motivo_bloqueo=NULL WHERE id_local=$1 RETURNING *",[routeId(req)]));
 ensure(local,404,'Local no encontrado.');res.json({local});
});
router.post('/locales/:id/bloquear',validate(reasonSchema),async(req,res)=>{
 const local=await transaction(req.user.id_usuario,db=>one(db,"UPDATE establecimientos SET estado_verificacion='BLOQUEADO',motivo_bloqueo=$2 WHERE id_local=$1 RETURNING *",[routeId(req),req.validated.motivo]));
 ensure(local,404,'Local no encontrado.');res.json({local});
});
router.get('/reportes',async(req,res)=>res.json({reportes:(await pool.query(`SELECT r.*,p.titulo,l.nombre_comercial FROM reportes_calidad r JOIN paquetes_excedentes p USING(id_paquete) JOIN establecimientos l USING(id_local) ORDER BY r.fecha_reporte DESC LIMIT 100`)).rows}));
router.post('/reportes/:id/resolver',validate(reasonSchema),async(req,res)=>{
 const result=await transaction(req.user.id_usuario,async db=>{
  const r=await one(db,'SELECT * FROM reportes_calidad WHERE id_reporte=$1 FOR UPDATE',[routeId(req)]);ensure(r,404,'Reporte no encontrado.');ensure(r.estado==='ABIERTO',409,'Este reporte ya fue resuelto.');
  const block=req.body.bloquear===true;
  if(block) await db.query("UPDATE paquetes_excedentes SET estado='BLOQUEADO',motivo_bloqueo=$2 WHERE id_paquete=$1",[r.id_paquete,req.validated.motivo]);
  return one(db,"UPDATE reportes_calidad SET estado='RESUELTO',resolucion=$2 WHERE id_reporte=$1 RETURNING *",[r.id_reporte,`${block?'Bloqueado':'Revisado'}: ${req.validated.motivo}`]);
 });res.json({reporte:result});
});
router.get('/auditoria',async(req,res)=>{
 const before=Number(req.query.antes)||Number.MAX_SAFE_INTEGER;
 res.json({registros:(await pool.query('SELECT * FROM auditoria_log WHERE id_log<$1 ORDER BY id_log DESC LIMIT 50',[before])).rows});
});
router.get('/configuracion',async(req,res)=>res.json(await one(pool,'SELECT * FROM configuracion_comercial WHERE id=1')));
router.put('/configuracion',validate(settingsSchema),async(req,res)=>{
 const d=req.validated;
 res.json(await transaction(req.user.id_usuario,db=>one(db,'UPDATE configuracion_comercial SET fecha_lanzamiento=$1,tasa_lanzamiento=$2,tasa_regular=$3,cuota_premium=$4,tarifa_visibilidad=$5 WHERE id=1 RETURNING *',[d.fecha_lanzamiento,d.tasa_lanzamiento,d.tasa_regular,d.cuota_premium,d.tarifa_visibilidad])));
});
router.get('/transacciones',async(req,res)=>res.json({transacciones:(await pool.query('SELECT * FROM transacciones_simuladas ORDER BY fecha_registro DESC LIMIT 100')).rows}));
router.post('/cerrar-vencidas',async(req,res)=>res.json(await closeExpired()));
export default router;
