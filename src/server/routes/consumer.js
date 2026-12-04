import { Router } from 'express';
import { pool,transaction,one } from '../db.js';
import { auth,ensure,validate,reserveLimiter } from '../middleware/security.js';
import { reserve,cancel,dashboard } from '../services.js';
import { routeId,reservationSchema } from '../validation.js';
const router=Router();
router.use(auth('CONSUMIDOR'));
router.post('/reservas',reserveLimiter,validate(reservationSchema),async(req,res)=>res.status(201).json({reserva:await reserve(req.user,req.validated)}));
router.get('/reservas',async(req,res)=>{
 const rows=await pool.query(`SELECT r.*,p.titulo,p.imagen,p.hora_inicio_recojo,p.hora_cierre_recojo,l.nombre_comercial,l.distrito,l.direccion,
 (now()<=p.hora_cierre_recojo-interval '30 minutes' AND r.estado='CONFIRMADA') AS puede_cancelar
 FROM reservas r JOIN paquetes_excedentes p USING(id_paquete) JOIN establecimientos l USING(id_local)
 WHERE r.id_consumidor=$1 ORDER BY r.fecha_reserva DESC LIMIT 100`,[req.user.id_usuario]);
 res.json({reservas:rows.rows});
});
router.post('/reservas/:id/cancelar',async(req,res)=>res.json({reserva:await cancel(req.user,routeId(req))}));
router.get('/resumen',async(req,res)=>res.json(await dashboard(req.user)));
router.get('/favoritos',async(req,res)=>res.json({favoritos:(await pool.query(`SELECT l.* FROM favoritos f JOIN establecimientos l USING(id_local) WHERE f.id_usuario=$1 ORDER BY l.nombre_comercial`,[req.user.id_usuario])).rows}));
router.put('/favoritos/:id',async(req,res)=>{
 ensure(await one(pool,"SELECT 1 FROM establecimientos WHERE id_local=$1 AND estado_verificacion='VERIFICADO'",[routeId(req)]),404,'Local no encontrado.');
 await pool.query('INSERT INTO favoritos(id_usuario,id_local) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id_usuario,routeId(req)]);res.json({guardado:true});
});
router.delete('/favoritos/:id',async(req,res)=>{await pool.query('DELETE FROM favoritos WHERE id_usuario=$1 AND id_local=$2',[req.user.id_usuario,routeId(req)]);res.json({guardado:false});});
router.get('/alertas',async(req,res)=>res.json({alertas:(await pool.query(`SELECT a.*,p.titulo,l.nombre_comercial FROM alertas a JOIN paquetes_excedentes p USING(id_paquete) JOIN establecimientos l USING(id_local) WHERE a.id_usuario=$1 ORDER BY a.fecha_creacion DESC LIMIT 50`,[req.user.id_usuario])).rows}));
router.post('/alertas/:id/leer',async(req,res)=>{await pool.query('UPDATE alertas SET leida=true WHERE id_alerta=$1 AND id_usuario=$2',[routeId(req),req.user.id_usuario]);res.json({leida:true});});
router.post('/premium',async(req,res)=>{
 const result=await transaction(req.user.id_usuario,async db=>{
  const u=await one(db,'SELECT *,es_premium AND vigencia_premium>now() AS activo FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[req.user.id_usuario]);
  ensure(!u.activo,409,'Tu membresía Premium de prueba ya está activa.');
  const updated=await one(db,"UPDATE usuarios SET es_premium=true,vigencia_premium=now()+interval '30 days' WHERE id_usuario=$1 RETURNING vigencia_premium",[u.id_usuario]);
  await db.query("INSERT INTO transacciones_simuladas(id_usuario,monto_venta,tipo_ingreso) SELECT $1,cuota_premium,'PREMIUM' FROM configuracion_comercial WHERE id=1",[u.id_usuario]);
  return updated;
 });res.json(result);
});
export default router;
