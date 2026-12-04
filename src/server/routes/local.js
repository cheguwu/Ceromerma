import { Router } from 'express';
import { pool,transaction,one } from '../db.js';
import { auth,ensure,validate } from '../middleware/security.js';
import { ownLocal,dashboard,redeem } from '../services.js';
import { routeId,localSchema,packageSchema,codeSchema } from '../validation.js';
const router=Router();router.use(auth('ESTABLECIMIENTO'));
router.get('/perfil',async(req,res)=>res.json({local:await ownLocal(pool,req.user)}));
router.put('/perfil',validate(localSchema),async(req,res)=>{
 const d=req.validated;
 const local=await transaction(req.user.id_usuario,db=>one(db,'UPDATE establecimientos SET nombre_comercial=$2,distrito=$3,direccion=$4,horario_atencion=$5,descripcion=$6,telefono=$7,indicaciones_recojo=$8 WHERE id_usuario=$1 RETURNING *',[req.user.id_usuario,d.nombre_comercial,d.distrito,d.direccion,d.horario_atencion,d.descripcion,d.telefono,d.indicaciones_recojo]));res.json({local});
});
router.get('/paquetes',async(req,res)=>{
 const l=await ownLocal(pool,req.user);
 res.json({paquetes:(await pool.query('SELECT * FROM paquetes_excedentes WHERE id_local=$1 ORDER BY fecha_publicacion DESC LIMIT 100',[l.id_local])).rows});
});
router.post('/paquetes',validate(packageSchema),async(req,res)=>{
 const d=req.validated;ensure(Date.parse(d.hora_cierre_recojo)>Date.now(),400,'El cierre del recojo debe estar en el futuro.');
 ensure(Date.parse(d.hora_inicio_recojo)>Date.now(),400,'El inicio del recojo debe estar en el futuro.');
 const result=await transaction(req.user.id_usuario,async db=>{
  const l=await ownLocal(db,req.user,true,true);
  const p=await one(db,`INSERT INTO paquetes_excedentes(id_local,titulo,descripcion,categoria,precio_regular,precio_oferta,stock_inicial,stock_disponible,hora_apertura_general,hora_inicio_recojo,hora_cierre_recojo,acceso_anticipado,alimento_apto,imagen)
   VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,true,$12) RETURNING *`,[l.id_local,d.titulo,d.descripcion,d.categoria,d.precio_regular,d.precio_oferta,d.stock_inicial,d.hora_apertura_general,d.hora_inicio_recojo,d.hora_cierre_recojo,d.acceso_anticipado,d.imagen]);
  await db.query(`INSERT INTO alertas(id_usuario,id_paquete) SELECT id_usuario,$2 FROM favoritos WHERE id_local=$1 ON CONFLICT DO NOTHING`,[l.id_local,p.id_paquete]);
  return p;
 });res.status(201).json({paquete:result});
});
router.put('/paquetes/:id',validate(packageSchema),async(req,res)=>{
 const d=req.validated;
 ensure(Date.parse(d.hora_cierre_recojo)>Date.now(),400,'El cierre debe estar en el futuro.');
 const p=await transaction(req.user.id_usuario,async db=>{
  const l=await ownLocal(db,req.user,true,true);
  const old=await one(db,'SELECT * FROM paquetes_excedentes WHERE id_paquete=$1 AND id_local=$2 FOR UPDATE',[routeId(req),l.id_local]);
  ensure(old,404,'No encontramos este paquete en tu local.');
  ensure(['ACTIVO','AGOTADO'].includes(old.estado),409,'Una publicación cerrada o bloqueada no puede editarse.');
  const counts=await one(db,"SELECT coalesce(sum(cantidad) FILTER(WHERE estado<>'CANCELADA'),0)::int AS comprometidas,count(*) FILTER(WHERE estado='CONFIRMADA')::int AS activas FROM reservas WHERE id_paquete=$1",[old.id_paquete]);
  ensure(d.stock_inicial>=counts.comprometidas,409,'El stock total no puede ser menor a las unidades comprometidas.');
  if(counts.activas) {
   ensure(Number(d.precio_oferta)===Number(old.precio_oferta) && Number(d.precio_regular)===Number(old.precio_regular)
    && +new Date(d.hora_apertura_general)===+old.hora_apertura_general && +new Date(d.hora_inicio_recojo)===+old.hora_inicio_recojo
    && +new Date(d.hora_cierre_recojo)===+old.hora_cierre_recojo && d.acceso_anticipado===old.acceso_anticipado
    && d.titulo===old.titulo&&d.descripcion===old.descripcion&&d.categoria===old.categoria&&d.imagen===old.imagen,
    409,'Hay reservas activas. Solo puedes ajustar el stock total; conserva el contenido, precio y horarios.');
  }
  const stock=d.stock_inicial-counts.comprometidas;
  return one(db,`UPDATE paquetes_excedentes SET titulo=$2,descripcion=$3,categoria=$4,precio_regular=$5,precio_oferta=$6,stock_inicial=$7,stock_disponible=$8,hora_apertura_general=$9,hora_inicio_recojo=$10,hora_cierre_recojo=$11,acceso_anticipado=$12,imagen=$13,estado=$14 WHERE id_paquete=$1 RETURNING *`,[old.id_paquete,d.titulo,d.descripcion,d.categoria,d.precio_regular,d.precio_oferta,d.stock_inicial,stock,d.hora_apertura_general,d.hora_inicio_recojo,d.hora_cierre_recojo,d.acceso_anticipado,d.imagen,stock?'ACTIVO':'AGOTADO']);
 });res.json({paquete:p});
});
router.post('/paquetes/:id/desactivar',async(req,res)=>{
 const p=await transaction(req.user.id_usuario,async db=>{
  const l=await ownLocal(db,req.user,false,true);
  const p=await one(db,'SELECT * FROM paquetes_excedentes WHERE id_paquete=$1 AND id_local=$2 FOR UPDATE',[routeId(req),l.id_local]);ensure(p,404,'Paquete no encontrado.');
  const active=await one(db,"SELECT 1 FROM reservas WHERE id_paquete=$1 AND estado='CONFIRMADA'",[p.id_paquete]);
  ensure(!active,409,'No puedes desactivar una publicación con reservas activas.');
  ensure(p.estado!=='BLOQUEADO',403,'Solo administración puede gestionar un bloqueo.');
  return one(db,"UPDATE paquetes_excedentes SET estado='VENCIDO' WHERE id_paquete=$1 RETURNING *",[p.id_paquete]);
 });res.json({paquete:p});
});
router.get('/reservas',async(req,res)=>{
 const l=await ownLocal(pool,req.user);
 res.json({reservas:(await pool.query(`SELECT r.id_reserva,r.cantidad,r.estado,r.fecha_reserva,r.fecha_entrega,r.precio_unitario,p.titulo,p.hora_cierre_recojo,u.nombre AS consumidor
 FROM reservas r JOIN paquetes_excedentes p USING(id_paquete) JOIN usuarios u ON u.id_usuario=r.id_consumidor WHERE p.id_local=$1 ORDER BY r.fecha_reserva DESC LIMIT 100`,[l.id_local])).rows});
});
router.post('/canjear',validate(codeSchema),async(req,res)=>res.json(await redeem(req.user,req.validated.codigo)));
router.get('/resumen',async(req,res)=>res.json(await dashboard(req.user)));
router.post('/destacar',async(req,res)=>{
 const result=await transaction(req.user.id_usuario,async db=>{
  const l=await one(db,'SELECT * FROM establecimientos WHERE id_usuario=$1 FOR UPDATE',[req.user.id_usuario]);
  ensure(l?.estado_verificacion==='VERIFICADO',403,'Tu local debe estar verificado.');
  ensure(!l.destacado_hasta||+l.destacado_hasta<Date.now(),409,'Tu espacio destacado de prueba ya está activo.');
  const updated=await one(db,"UPDATE establecimientos SET destacado_hasta=now()+interval '7 days',fecha_destacado_desde=now() WHERE id_local=$1 RETURNING destacado_hasta",[l.id_local]);
  await db.query("INSERT INTO transacciones_simuladas(id_local,id_usuario,monto_venta,tipo_ingreso) SELECT $1,$2,tarifa_visibilidad,'VISIBILIDAD' FROM configuracion_comercial WHERE id=1",[l.id_local,req.user.id_usuario]);
  return updated;
 });res.json(result);
});
export default router;
