import { randomInt } from 'node:crypto';
import { pool, transaction, one } from './db.js';
import { ensure } from './middleware/security.js';
export const packageSelect=`SELECT p.*,l.nombre_comercial,l.distrito,l.direccion,l.horario_atencion,l.destacado_hasta,
 (l.destacado_hasta>now()) AS destacado, GREATEST(0,round((1-p.precio_oferta/p.precio_regular)*100))::int AS descuento
 FROM paquetes_excedentes p JOIN establecimientos l USING(id_local)`;
export async function closeExpired() {
 return transaction(null,async db=>{
  const expired=await db.query("UPDATE paquetes_excedentes SET estado='VENCIDO' WHERE estado IN ('ACTIVO','AGOTADO') AND hora_cierre_recojo<=now() RETURNING id_paquete");
  // También abarca publicaciones bloqueadas cuyo horario haya vencido.
  const result=await db.query(`UPDATE reservas r SET estado='NO_RECOGIDA' FROM paquetes_excedentes p
   WHERE r.id_paquete=p.id_paquete AND r.estado='CONFIRMADA' AND p.hora_cierre_recojo<=now() RETURNING r.id_reserva`);
  return {ofertas_cerradas:expired.rowCount,reservas_no_recogidas:result.rowCount};
 });
}
export async function ownLocal(db,user,verified=false,lock=false) {
 const local=await one(db,`SELECT * FROM establecimientos WHERE id_usuario=$1 ${lock?'FOR SHARE':''}`,[user.id_usuario]);
 ensure(local,404,'No se encontró el perfil del local.');
 if(verified) ensure(local.estado_verificacion==='VERIFICADO',403,'Tu local debe estar verificado para realizar esta acción.');
 return local;
}
export async function reserve(user,data) {
 return transaction(user.id_usuario,async db=>{
  const location=await one(db,'SELECT id_local FROM paquetes_excedentes WHERE id_paquete=$1',[data.id_paquete]);
  ensure(location,404,'No encontramos este paquete.');
  const local=await one(db,'SELECT * FROM establecimientos WHERE id_local=$1 FOR SHARE',[location.id_local]);
  ensure(local.estado_verificacion==='VERIFICADO',409,'Este local no está disponible.');
  const p=await one(db,`SELECT *,now() AS reloj FROM paquetes_excedentes WHERE id_paquete=$1 FOR UPDATE`,[data.id_paquete]);
  ensure(p.estado==='ACTIVO' && p.stock_disponible>=data.cantidad,409,'Este paquete acaba de agotarse o no tiene suficientes unidades.');
  const now=+p.reloj;
  ensure(now<+p.hora_cierre_recojo,409,'El horario de recojo ya terminó.');
  const premium=await one(db,'SELECT es_premium AND vigencia_premium>now() AS activo FROM usuarios WHERE id_usuario=$1',[user.id_usuario]);
  const earliest=+p.hora_apertura_general-(p.acceso_anticipado&&premium.activo?15*60000:0);
  ensure(now>=earliest,403,'Esta oferta todavía no abrió para tu cuenta.');
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  // Serialización corta para comprobar unicidad sin abortar la transacción ante una colisión.
  await db.query("SELECT pg_advisory_xact_lock(726319)");
  for(let i=0;i<10;i++) {
   code=Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join('');
   if(!await one(db,'SELECT 1 FROM reservas WHERE codigo_recojo=$1',[code])) break;
   code=null;
  }
  ensure(code,503,'No pudimos generar el comprobante. Intenta de nuevo.');
  await db.query("UPDATE paquetes_excedentes SET stock_disponible=stock_disponible-$2,estado=CASE WHEN stock_disponible=$2 THEN 'AGOTADO' ELSE 'ACTIVO' END WHERE id_paquete=$1",[p.id_paquete,data.cantidad]);
  return one(db,`INSERT INTO reservas(id_paquete,id_consumidor,cantidad,codigo_recojo,precio_unitario,precio_regular_unitario)
   VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[p.id_paquete,user.id_usuario,data.cantidad,code,p.precio_oferta,p.precio_regular]);
 });
}
export async function cancel(user,id) {
 return transaction(user.id_usuario,async db=>{
  const initial=await one(db,'SELECT * FROM reservas WHERE id_reserva=$1 AND id_consumidor=$2',[id,user.id_usuario]);
  ensure(initial,404,'No encontramos esa reserva.');
  const p=await one(db,'SELECT *,now() AS reloj FROM paquetes_excedentes WHERE id_paquete=$1 FOR UPDATE',[initial.id_paquete]);
  const r=await one(db,'SELECT * FROM reservas WHERE id_reserva=$1 FOR UPDATE',[id]);
  ensure(r.estado==='CONFIRMADA',409,'La reserva ya no se puede cancelar.');
  ensure(+p.reloj<=+p.hora_cierre_recojo-30*60000,400,'Solo puedes cancelar hasta 30 minutos antes del cierre de recojo.');
  if(['ACTIVO','AGOTADO'].includes(p.estado)&&+p.reloj<+p.hora_cierre_recojo) await db.query("UPDATE paquetes_excedentes SET stock_disponible=stock_disponible+$2,estado='ACTIVO' WHERE id_paquete=$1",[p.id_paquete,r.cantidad]);
  return one(db,"UPDATE reservas SET estado='CANCELADA' WHERE id_reserva=$1 RETURNING *",[id]);
 });
}
export async function redeem(user,code) {
 return transaction(user.id_usuario,async db=>{
  const local=await ownLocal(db,user,true,true);
  const initial=await one(db,`SELECT r.id_reserva,r.id_paquete FROM reservas r JOIN paquetes_excedentes p USING(id_paquete) WHERE r.codigo_recojo=$1 AND p.id_local=$2`,[code,local.id_local]);
  ensure(initial,400,'Código inválido o perteneciente a otro local.');
  const p=await one(db,'SELECT *,now() AS reloj FROM paquetes_excedentes WHERE id_paquete=$1 FOR UPDATE',[initial.id_paquete]);
  const r=await one(db,'SELECT * FROM reservas WHERE id_reserva=$1 FOR UPDATE',[initial.id_reserva]);
  ensure(r.estado==='CONFIRMADA',400,'Este código ya fue utilizado, cancelado o venció.');
  ensure(+p.reloj>=+p.hora_inicio_recojo && +p.reloj<+p.hora_cierre_recojo,400,'El código está fuera del horario de recojo.');
  ensure(p.estado!=='BLOQUEADO',400,'La publicación está bloqueada. Contacta a administración.');
  await db.query("UPDATE reservas SET estado='ENTREGADA',fecha_entrega=now() WHERE id_reserva=$1",[r.id_reserva]);
  const tx=await one(db,`INSERT INTO transacciones_simuladas(id_reserva,id_local,id_usuario,monto_venta,tasa_comision_aplicada,monto_comision,tipo_ingreso)
   SELECT $1,$2,$3,$4::numeric*$5::int,tasa,round(($4::numeric*$5::int)*tasa,2),'COMISION'
   FROM (SELECT CASE WHEN now()<fecha_lanzamiento+interval '6 months' THEN tasa_lanzamiento ELSE tasa_regular END AS tasa FROM configuracion_comercial WHERE id=1) c RETURNING *`,[r.id_reserva,local.id_local,r.id_consumidor,r.precio_unitario,r.cantidad]);
  return {mensaje:'Entrega confirmada. ¡Un paquete más aprovechado!',transaccion:tx};
 });
}
export async function dashboard(user) {
 if(user.rol==='CONSUMIDOR') return one(pool,`SELECT count(*) FILTER(WHERE estado='CONFIRMADA')::int AS activas,
 count(*) FILTER(WHERE estado='ENTREGADA')::int AS entregas,
 coalesce(sum(cantidad) FILTER(WHERE estado='ENTREGADA'),0)::int AS paquetes_rescatados,
 coalesce(sum((precio_regular_unitario-precio_unitario)*cantidad) FILTER(WHERE estado='ENTREGADA'),0) AS ahorro FROM reservas WHERE id_consumidor=$1`,[user.id_usuario]);
 const local=user.rol==='ESTABLECIMIENTO'?await ownLocal(pool,user):null;
 const localId=local?.id_local||null;
 const packs=await one(pool,`SELECT count(*)::int AS publicaciones,coalesce(sum(stock_inicial),0)::int AS paquetes_publicados FROM paquetes_excedentes WHERE ($1::bigint IS NULL OR id_local=$1)`,[localId]);
 const reservations=await one(pool,`SELECT coalesce(sum(r.cantidad) FILTER(WHERE r.estado='CONFIRMADA'),0)::int AS reservados,
 coalesce(sum(r.cantidad) FILTER(WHERE r.estado='ENTREGADA'),0)::int AS recogidos,
 coalesce(sum(r.cantidad) FILTER(WHERE r.estado='NO_RECOGIDA'),0)::int AS no_recogidos
 FROM reservas r JOIN paquetes_excedentes p USING(id_paquete) WHERE ($1::bigint IS NULL OR p.id_local=$1)`,[localId]);
 const finance=await one(pool,`SELECT coalesce(sum(monto_venta) FILTER(WHERE tipo_ingreso='COMISION'),0) AS ventas_brutas,
 coalesce(sum(monto_comision) FILTER(WHERE tipo_ingreso='COMISION'),0) AS comisiones,
 coalesce(sum(monto_venta-monto_comision) FILTER(WHERE tipo_ingreso='COMISION'),0) AS neto_local,
 coalesce(sum(monto_venta) FILTER(WHERE tipo_ingreso='PREMIUM'),0) AS membresias,
 coalesce(sum(monto_venta) FILTER(WHERE tipo_ingreso='VISIBILIDAD'),0) AS visibilidad
 FROM transacciones_simuladas WHERE ($1::bigint IS NULL OR id_local=$1)`,[localId]);
 return {...packs,...reservations,...finance,local};
}
