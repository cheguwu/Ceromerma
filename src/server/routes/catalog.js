import { Router } from 'express';
import { pool,transaction,one } from '../db.js';
import { auth,ensure,validate } from '../middleware/security.js';
import { packageSelect } from '../services.js';
import { routeId,reasonSchema } from '../validation.js';
const router=Router();
const visible=`l.estado_verificacion='VERIFICADO' AND p.estado='ACTIVO' AND p.stock_disponible>0 AND p.hora_cierre_recojo>now()
 AND (now()>=p.hora_apertura_general OR ($3::boolean AND p.acceso_anticipado AND now()>=p.hora_apertura_general-interval '15 minutes'))`;
router.get('/simulacion/tarifas',async(req,res)=>res.json(await one(pool,'SELECT cuota_premium,tarifa_visibilidad FROM configuracion_comercial WHERE id=1')));
router.get('/paquetes',async(req,res)=>{
 const district=typeof req.query.distrito==='string'?req.query.distrito.slice(0,80):'';
 const category=typeof req.query.categoria==='string'?req.query.categoria.slice(0,40):'';
 const premium=!!req.user?.premium_activo;
 const search=typeof req.query.buscar==='string'?req.query.buscar.slice(0,100):'';
 const rows=await pool.query(`${packageSelect} WHERE ${visible} AND ($1='' OR l.distrito=$1) AND ($2='' OR p.categoria=$2)
 AND ($4='' OR p.titulo ILIKE '%'||$4||'%' OR l.nombre_comercial ILIKE '%'||$4||'%')
 ORDER BY (coalesce(l.destacado_hasta>now(),false)) DESC,p.fecha_publicacion DESC,p.id_paquete LIMIT 100`,[district,category,premium,search]);
 res.json({paquetes:rows.rows});
});
router.get('/paquetes/:id',async(req,res)=>{
 const p=await one(pool,`${packageSelect} WHERE p.id_paquete=$1 AND l.estado_verificacion='VERIFICADO' AND p.estado IN ('ACTIVO','AGOTADO') AND p.hora_cierre_recojo>now()
 AND (now()>=p.hora_apertura_general OR ($2::boolean AND p.acceso_anticipado AND now()>=p.hora_apertura_general-interval '15 minutes'))`,[routeId(req),!!req.user?.premium_activo]);
 ensure(p,404,'Esta oferta ya no está disponible.');res.json({paquete:p});
});
router.get('/locales',async(req,res)=>res.json({locales:(await pool.query("SELECT id_local,nombre_comercial,distrito,direccion,horario_atencion FROM establecimientos WHERE estado_verificacion='VERIFICADO' ORDER BY nombre_comercial LIMIT 100")).rows}));
router.post('/paquetes/:id/reportar',auth('CONSUMIDOR'),validate(reasonSchema),async(req,res)=>{
 const id=routeId(req);ensure(await one(pool,'SELECT 1 FROM paquetes_excedentes WHERE id_paquete=$1',[id]),404,'Paquete no encontrado.');
 const report=await transaction(req.user.id_usuario,db=>one(db,'INSERT INTO reportes_calidad(id_paquete,id_consumidor,motivo) VALUES($1,$2,$3) RETURNING *',[id,req.user.id_usuario,req.validated.motivo]));
 res.status(201).json({reporte:report});
});
export default router;
