import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { pool, one } from '../db.js';
import { config } from '../config.js';
export class HttpError extends Error { constructor(status,message) { super(message); this.status=status; } }
export function ensure(condition,status,message) { if (!condition) throw new HttpError(status,message); }
export const authLimiter = rateLimit({ windowMs: 15*60*1000, limit: 30, standardHeaders:'draft-8', legacyHeaders:false, message:{error:'Demasiados intentos. Intenta de nuevo en unos minutos.'} });
export const reserveLimiter = rateLimit({ windowMs: 60*1000, limit: 30, standardHeaders:'draft-8', legacyHeaders:false, keyGenerator: req => String(req.user.id_usuario), message:{error:'Has realizado muchas reservas. Espera un minuto.'} });
const cookieOptions = { httpOnly:true, secure:config.production, sameSite:'strict', path:'/api/v1', maxAge:2*60*60*1000 };
export async function issueSession(user,res) {
 const jti = randomUUID();
 const token = jwt.sign({}, config.secret, { subject:String(user.id_usuario), jwtid:jti, expiresIn:'2h', algorithm:'HS256', issuer:'ceromerma', audience:'ceromerma-web' });
 await pool.query("INSERT INTO auth_sesiones(jti,id_usuario,expira_en) VALUES($1,$2,now()+interval '2 hours')", [jti,user.id_usuario]);
 res.cookie('cm_session',token,cookieOptions);
}
export function clearSession(res) { res.clearCookie('cm_session',{...cookieOptions,maxAge:undefined}); }
export async function loadUser(req,res,next) {
 const token = req.cookies.cm_session;
 if (!token) return next();
 let payload;
 try { payload=jwt.verify(token,config.secret,{algorithms:['HS256'],issuer:'ceromerma',audience:'ceromerma-web'}); } catch { clearSession(res); return next(); }
 req.user = await one(pool, `SELECT u.id_usuario,u.nombre,u.email,u.rol,u.es_premium,u.vigencia_premium,u.recordatorios,
 (u.es_premium AND u.vigencia_premium>now()) AS premium_activo,
 l.id_local,l.estado_verificacion,l.nombre_comercial FROM auth_sesiones s JOIN usuarios u USING(id_usuario)
 LEFT JOIN establecimientos l USING(id_usuario) WHERE s.jti=$1 AND s.id_usuario=$2 AND NOT s.revocada AND s.expira_en>now()`,[payload.jti,payload.sub]);
 req.sessionId = payload.jti; next();
}
export function auth(...roles) { return (req,res,next) => { ensure(req.user,401,'Inicia sesión para continuar.'); ensure(!roles.length || roles.includes(req.user.rol),403,'Tu cuenta no tiene permiso para esta acción.'); next(); }; }
export function validate(schema,source='body') { return (req,res,next) => { const parsed=schema.safeParse(req[source]); if (!parsed.success) throw new HttpError(400,parsed.error.issues[0]?.message || 'Revisa los datos ingresados.'); req.validated=parsed.data; next(); }; }
export function originGuard(req,res,next) {
 if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.origin) ensure(req.headers.origin===config.origin,403,'Origen no autorizado.');
 next();
}
export function errorHandler(err,req,res,next) {
 if (err.code==='LIMIT_FILE_SIZE') return res.status(413).json({error:'La fotografía debe pesar como máximo 4 MB.'});
 if (err.name==='MulterError') return res.status(400).json({error:'Selecciona una sola fotografía válida.'});
 if (err.name==='ZodError') return res.status(400).json({error:'Identificador o datos no válidos.'});
 if (err.status) return res.status(err.status).json({error:err.message});
 if (err.code==='23505') return res.status(409).json({error:'Este registro ya existe. Revisa el correo, RUC o reporte.'});
 if (['23514','23503','22P02','22003'].includes(err.code)) return res.status(400).json({error:'Los datos no cumplen las condiciones de la operación.'});
 if (err.type==='entity.parse.failed') return res.status(400).json({error:'El formato de la solicitud no es válido.'});
 console.error('Error del servidor:',err.code || err.message);
 res.status(500).json({error:'No pudimos completar la operación. Intenta de nuevo.'});
}
