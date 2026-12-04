import {Router} from 'express';
import multer from 'multer';
import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {rateLimit} from 'express-rate-limit';
import {pool,transaction,one} from '../db.js';
import {auth,ensure} from '../middleware/security.js';
import {ownLocal,packageSelect} from '../services.js';
import {routeId} from '../validation.js';
const router=Router();
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:4*1024*1024,files:1,fields:1}});
const photoLimiter=rateLimit({windowMs:60000,limit:15,keyGenerator:req=>String(req.user.id_usuario),standardHeaders:'draft-8',legacyHeaders:false});
const photoList=async(db,localId)=>(await db.query("SELECT id_foto,id_local,descripcion,fecha_creacion,'/api/v1/locales/'||id_local||'/fotos/'||id_foto AS url FROM fotos_local WHERE id_local=$1 ORDER BY fecha_creacion,id_foto",[localId])).rows;
router.get('/locales/:id',async(req,res)=>{
 const id=routeId(req);
 const local=await one(pool,"SELECT id_local,nombre_comercial,distrito,direccion,horario_atencion,descripcion,telefono,indicaciones_recojo,destacado_hasta FROM establecimientos WHERE id_local=$1 AND estado_verificacion='VERIFICADO'",[id]);
 ensure(local,404,'Este establecimiento no está disponible.');
 const packages=await pool.query(`${packageSelect} WHERE p.id_local=$1 AND p.estado='ACTIVO' AND p.stock_disponible>0 AND p.hora_cierre_recojo>now()
 AND (now()>=p.hora_apertura_general OR ($2::boolean AND p.acceso_anticipado AND now()>=p.hora_apertura_general-interval '15 minutes')) ORDER BY p.fecha_publicacion DESC LIMIT 100`,[id,!!req.user?.premium_activo]);
 res.json({local,fotos:await photoList(pool,id),paquetes:packages.rows});
});
router.get('/locales/:id/fotos/:foto',async(req,res)=>{
 ensure(/^[0-9a-f-]{36}$/i.test(req.params.foto),404,'Fotografía no encontrada.');
 const photo=await one(pool,`SELECT f.*,l.estado_verificacion,l.id_usuario FROM fotos_local f JOIN establecimientos l USING(id_local) WHERE f.id_local=$1 AND f.id_foto=$2`,[routeId(req),req.params.foto]);
 ensure(photo&&(photo.estado_verificacion==='VERIFICADO'||req.user?.rol==='ADMIN'||String(req.user?.id_usuario)===String(photo.id_usuario)),404,'Fotografía no encontrada.');
 res.set({'Content-Type':'image/jpeg','Cache-Control':'no-cache','ETag':`"${photo.id_foto}"`});
 if(req.headers['if-none-match']===`"${photo.id_foto}"`)return res.status(304).end();
 res.send(photo.contenido);
});
router.get('/local/perfil/fotos',auth('ESTABLECIMIENTO'),async(req,res)=>{
 const l=await ownLocal(pool,req.user);res.json({fotos:await photoList(pool,l.id_local)});
});
router.post('/local/perfil/fotos',auth('ESTABLECIMIENTO'),photoLimiter,upload.single('foto'),async(req,res)=>{
 ensure(req.file,400,'Selecciona una fotografía JPEG, PNG o WebP.');
 let bytes;
 try{
  const img=sharp(req.file.buffer,{limitInputPixels:16000000,failOn:'error'});const meta=await img.metadata();
  ensure(['jpeg','png','webp'].includes(meta.format)&&(!meta.pages||meta.pages===1),400,'Utiliza una fotografía JPEG, PNG o WebP sin animación.');
  bytes=await img.rotate().resize({width:1600,height:1200,fit:'inside',withoutEnlargement:true}).jpeg({quality:82}).toBuffer();
 }catch(e){if(e.status)throw e;ensure(false,400,'No pudimos leer la fotografía. Selecciona una imagen válida de hasta 16 megapíxeles.');}
 ensure(bytes.length<=1048576,400,'La fotografía es demasiado compleja. Prueba una imagen más pequeña.');
 const photo=await transaction(req.user.id_usuario,async db=>{
  const l=await one(db,'SELECT id_local FROM establecimientos WHERE id_usuario=$1 FOR UPDATE',[req.user.id_usuario]);ensure(l,404,'Local no encontrado.');
  const {n}=await one(db,'SELECT count(*)::int AS n FROM fotos_local WHERE id_local=$1',[l.id_local]);ensure(n<6,409,'Puedes guardar hasta seis fotos. Elimina una antes de subir otra.');
  const p=await one(db,'INSERT INTO fotos_local(id_foto,id_local,contenido,descripcion) VALUES($1,$2,$3,$4) RETURNING id_foto,id_local,descripcion',[randomUUID(),l.id_local,bytes,'Fotografía del establecimiento']);
  return {...p,url:`/api/v1/locales/${l.id_local}/fotos/${p.id_foto}`};
 });res.status(201).json({foto:photo});
});
router.delete('/local/perfil/fotos/:foto',auth('ESTABLECIMIENTO'),async(req,res)=>{
 ensure(/^[0-9a-f-]{36}$/i.test(req.params.foto),404,'Fotografía no encontrada.');
 await transaction(req.user.id_usuario,async db=>{
  const l=await one(db,'SELECT id_local FROM establecimientos WHERE id_usuario=$1 FOR UPDATE',[req.user.id_usuario]);ensure(l,404,'Local no encontrado.');
  const p=await one(db,'DELETE FROM fotos_local WHERE id_local=$1 AND id_foto=$2 RETURNING id_foto',[l.id_local,req.params.foto]);ensure(p,404,'Fotografía no encontrada en tu local.');
 });res.json({mensaje:'Fotografía eliminada.'});
});
export default router;
