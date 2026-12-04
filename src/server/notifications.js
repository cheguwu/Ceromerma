import {pool} from './db.js';
export async function generateReminders(){
 const result=await pool.query(`INSERT INTO notificaciones(id_usuario,id_reserva,tipo,titulo,mensaje,clave)
 SELECT r.id_consumidor,r.id_reserva,'RECORDATORIO','Tu paquete te está esperando',
 'Recoge '||p.titulo||' en '||l.nombre_comercial||'. Horario de Lima: '||to_char(p.hora_inicio_recojo AT TIME ZONE 'America/Lima','DD/MM HH24:MI')||' a '||to_char(p.hora_cierre_recojo AT TIME ZONE 'America/Lima','DD/MM HH24:MI')||'. Consulta tu código en Mis reservas.',
 'recordatorio:'||r.id_reserva FROM reservas r JOIN paquetes_excedentes p USING(id_paquete) JOIN establecimientos l USING(id_local) JOIN usuarios u ON u.id_usuario=r.id_consumidor
 WHERE r.estado='CONFIRMADA' AND u.recordatorios AND l.estado_verificacion='VERIFICADO' AND p.estado IN ('ACTIVO','AGOTADO')
 AND now()>=p.hora_inicio_recojo-interval '1 hour' AND now()<p.hora_cierre_recojo ON CONFLICT(clave) DO NOTHING`);
 return result.rowCount;
}
