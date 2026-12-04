import 'dotenv/config';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
let url=process.env.DATABASE_URL;
if(!url){const {password}=JSON.parse(await readFile('.local/credential.json','utf8'));url=`postgresql://ceromerma_owner:${password}@127.0.0.1:54329/ceromerma`;}
const db=new pg.Client({connectionString:url});await db.connect();
try {
 await db.query('BEGIN');
 const result=await db.query(`INSERT INTO paquetes_excedentes(id_local,titulo,descripcion,categoria,precio_regular,precio_oferta,stock_inicial,stock_disponible,hora_apertura_general,hora_inicio_recojo,hora_cierre_recojo,alimento_apto,imagen)
 SELECT l.id_local,v.titulo,'Selección de excedentes del día. Datos ficticios. Consulta ingredientes y alérgenos con el local.',v.categoria,v.regular,v.oferta,5,5,now()-interval '30 minutes',now()-interval '15 minutes',now()+interval '8 hours',true,v.imagen
 FROM establecimientos l CROSS JOIN (VALUES
 ('Bolsa de panes artesanales','Panadería',28.00,10.90,'pan'),('Croissants para compartir','Pastelería',32.00,12.90,'croissant'),('Tu pausa de café','Cafetería',25.00,9.90,'cafe'),('Caja sorpresa del día','Mixto',36.00,14.90,'mixto')
 ) v(titulo,categoria,regular,oferta,imagen)
 WHERE l.ruc IN ('20000000001','20000000002','20000000003','20000000004','20000000005') AND l.estado_verificacion='VERIFICADO' RETURNING id_paquete`);
 await db.query('COMMIT');console.log(`${result.rowCount} paquetes nuevos de demostración. Se conserva todo el historial anterior.`);
}catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
