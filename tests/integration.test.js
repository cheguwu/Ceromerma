import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,writeFile,mkdir,readFile,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomBytes,randomUUID,createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import {backup,restore,tables} from '../scripts/backup.mjs';
import {prepareApplicationRole} from '../scripts/app-role.mjs';
import { startLocalDatabase } from '../scripts/local-db.mjs';
import { migrate,seed } from '../scripts/database.mjs';
let db,folder,owner,server,base,pool,closeExpired,users,generateReminders,dispatchMail;
const results=[];
function check(name,fn){test(name,async()=>{const started=performance.now();try{await fn();results.push({name,estado:'APROBADO',duracion_ms:Math.round(performance.now()-started)});}catch(e){results.push({name,estado:'FALLÓ',detalle:e.message});throw e;}});}
async function request(path,{cookie,method='GET',body,origin='http://localhost:5173'}={}) {
 const response=await fetch(`${base}/api/v1${path}`,{method,headers:{...(body instanceof FormData?{}:{'Content-Type':'application/json'}),Origin:origin,...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0],headers:response.headers};
}
async function login(email){const r=await request('/auth/login',{method:'POST',body:{email,password:'DemoCero2026!'}});assert.equal(r.status,200,JSON.stringify(r.data));return r.cookie;}
async function fixturePackage(localId,overrides={}) {
 const p={id_local:localId,titulo:'Paquete de integración',descripcion:'Excedente apto de prueba para integración',categoria:'Panadería',precio_regular:28,precio_oferta:10.90,stock_inicial:3,stock_disponible:3,hora_apertura_general:new Date(Date.now()-60000).toISOString(),hora_inicio_recojo:new Date(Date.now()-30000).toISOString(),hora_cierre_recojo:new Date(Date.now()+3*3600000).toISOString(),acceso_anticipado:false,alimento_apto:true,...overrides};
 const keys=Object.keys(p);const {rows}=await owner.query(`INSERT INTO paquetes_excedentes(${keys.join(',')}) VALUES(${keys.map((_,i)=>`$${i+1}`).join(',')}) RETURNING *`,Object.values(p));return rows[0];
}
async function reserve(cookie,p,quantity=1){return request('/consumidor/reservas',{cookie,method:'POST',body:{id_paquete:p.id_paquete,cantidad:quantity}});}
async function codeDeliver(cookie,code){return request('/local/canjear',{cookie,method:'POST',body:{codigo:code}});}
before(async()=>{
 process.env.JWT_SECRET=randomBytes(48).toString('hex');process.env.NODE_ENV='test';process.env.CLIENT_ORIGIN='http://localhost:5173';
 folder=await mkdtemp(`${tmpdir()}/ceromerma-tests-`);process.env.LOCAL_MAIL_DIR=`${folder}/correos`;process.env.MAIL_TRANSPORT='local';db=await startLocalDatabase(folder,54330);process.env.DATABASE_URL=db.url;
 await migrate(db.url);await seed(db.url);owner=new pg.Client({connectionString:db.url});await owner.connect();
 const {app}=await import('../src/server/app.js');({pool}=await import('../src/server/db.js'));({closeExpired}=await import('../src/server/services.js'));({generateReminders}=await import('../src/server/notifications.js'));({dispatchMail}=await import('../src/server/mail.js'));
 server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
 users={consumer:await login('cliente@ceromerma.test'),local:await login('miraflores@ceromerma.test'),otherLocal:await login('barranco@ceromerma.test'),admin:await login('admin@ceromerma.test')};
});
after(async()=>{
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}if(pool)await pool.end();if(owner)await owner.end();if(db)await db.stop();if(folder)await rm(folder,{recursive:true,force:true});
 await mkdir('tests/artifacts',{recursive:true});await writeFile('tests/artifacts/resultados.json',JSON.stringify({fecha:new Date().toISOString(),entorno:'PostgreSQL 18 portátil, API Express local, datos aislados',resultados:results},null,2));
});
check('Datos semilla: 5 locales, 20 paquetes y contraseñas con hash',async()=>{
 assert.equal(Number((await owner.query('SELECT count(*) FROM establecimientos')).rows[0].count),5);
 assert.equal(Number((await owner.query('SELECT count(*) FROM paquetes_excedentes')).rows[0].count),20);
 const u=(await owner.query("SELECT * FROM usuarios WHERE email='cliente@ceromerma.test'")).rows[0];assert.match(u.password_hash,/^\$2/);assert.ok(await bcrypt.compare('DemoCero2026!',u.password_hash));
});
check('JWT/RBAC, CORS y entradas: accesos ajenos, token inválido e inyección rechazados',async()=>{
 assert.equal((await request('/admin/resumen',{cookie:users.consumer})).status,403);
 assert.equal((await request('/local/paquetes',{cookie:users.consumer})).status,403);
 assert.equal((await request('/consumidor/reservas',{cookie:users.local})).status,403);
 assert.equal((await request('/auth/yo',{cookie:'cm_session=invalid'})).status,401);
 assert.equal((await request('/auth/login',{method:'POST',body:{email:"' OR 1=1 --",password:'x'}})).status,400);
 assert.equal((await request('/auth/logout',{method:'POST',cookie:users.consumer,origin:'https://intruso.test'})).status,403);
 assert.equal((await request('/paquetes/no-es-id')).status,400);
 const headers=(await request('/salud')).headers;assert.equal(headers.get('x-content-type-options'),'nosniff');assert.ok(headers.get('content-security-policy'));
});
check('Registro seguro: no autoasignación ADMIN; local pendiente no publica hasta aprobación',async()=>{
 const info={nombre:'Local Prueba',email:'nuevo@ceromerma.test',password:'DemoCero2026!',privacidad:true,rol:'ADMIN'};
 assert.equal((await request('/auth/registro',{method:'POST',body:info})).status,400);
 const r=await request('/auth/registro',{method:'POST',body:{...info,rol:'ESTABLECIMIENTO',local:{nombre_comercial:'Local QA',ruc:'20999999999',distrito:'Miraflores',direccion:'Av. Ficticia 123',horario_atencion:'08:00–22:00'}}});assert.equal(r.status,201);
 const body={titulo:'Bolsa QA',descripcion:'Pan apto para el consumo de prueba',categoria:'Panadería',precio_regular:20,precio_oferta:8,stock_inicial:2,hora_apertura_general:new Date().toISOString(),hora_inicio_recojo:new Date(Date.now()+60000).toISOString(),hora_cierre_recojo:new Date(Date.now()+3*3600000).toISOString(),alimento_apto:true};
 assert.equal((await request('/local/paquetes',{cookie:r.cookie,method:'POST',body})).status,403);
 const l=(await owner.query("SELECT id_local FROM establecimientos WHERE ruc='20999999999'")).rows[0];
 assert.equal((await request(`/admin/locales/${l.id_local}/aprobar`,{cookie:users.admin,method:'POST'})).status,200);
 assert.equal((await request('/local/paquetes',{cookie:r.cookie,method:'POST',body})).status,201);
 assert.equal((await request('/local/paquetes',{cookie:r.cookie,method:'POST',body:{...body,precio_oferta:22}})).status,400);
 assert.equal((await request('/local/paquetes',{cookie:r.cookie,method:'POST',body:{...body,alimento_apto:false}})).status,400);
});
check('CA01: catálogo filtrado por distrito, categoría y texto',async()=>{
 const r=await request('/paquetes?distrito=Miraflores&categoria=Pasteler%C3%ADa');assert.equal(r.status,200);assert.ok(r.data.paquetes.length);assert.ok(r.data.paquetes.every(p=>p.distrito==='Miraflores'&&p.categoria==='Pastelería'));
 assert.equal((await request('/paquetes?buscar=zzzz-sin-resultados')).data.paquetes.length,0);
});
check('CA02: dos reservas simultáneas de la última unidad producen 201 y 409',async()=>{
 const p=await fixturePackage(1,{stock_inicial:1,stock_disponible:1});
 const attempts=await Promise.all([reserve(users.consumer,p),reserve(users.consumer,p)]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
 const stored=(await owner.query('SELECT stock_disponible FROM paquetes_excedentes WHERE id_paquete=$1',[p.id_paquete])).rows[0];assert.equal(stored.stock_disponible,0);
 const won=attempts.find(r=>r.status===201).data.reserva;assert.match(won.codigo_recojo,/^[A-Z0-9]{8}$/);
});
check('CA03: aislamiento entre locales y código de un solo uso, incluso con canjes simultáneos',async()=>{
 const p=await fixturePackage(1);const r=(await reserve(users.consumer,p)).data.reserva;
 assert.equal((await codeDeliver(users.otherLocal,r.codigo_recojo)).status,400);
 const attempts=await Promise.all([codeDeliver(users.local,r.codigo_recojo),codeDeliver(users.local,r.codigo_recojo)]);assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400]);
 const tx=(await owner.query('SELECT * FROM transacciones_simuladas WHERE id_reserva=$1',[r.id_reserva])).rows;assert.equal(tx.length,1);assert.equal(tx[0].monto_comision,'1.09');
});
check('CA04: tasa al mes 7, redondeo decimal e historial financiero inmutable',async()=>{
 const old=(await owner.query('SELECT * FROM transacciones_simuladas ORDER BY id_tx LIMIT 1')).rows[0];
 await owner.query("UPDATE configuracion_comercial SET fecha_lanzamiento=now()-interval '7 months',tasa_regular=0.15 WHERE id=1");
 const p=await fixturePackage(1,{precio_regular:20,precio_oferta:9.99});const r=(await reserve(users.consumer,p)).data.reserva;
 const delivered=await codeDeliver(users.local,r.codigo_recojo);assert.equal(delivered.status,200);assert.equal(delivered.data.transaccion.monto_comision,'1.50');assert.equal(delivered.data.transaccion.tasa_comision_aplicada,'0.1500');
 const retained=(await owner.query('SELECT * FROM transacciones_simuladas WHERE id_tx=$1',[old.id_tx])).rows[0];assert.equal(retained.tasa_comision_aplicada,old.tasa_comision_aplicada);
 await assert.rejects(owner.query('UPDATE transacciones_simuladas SET monto_comision=0 WHERE id_tx=$1',[old.id_tx]),e=>e.code==='42501');
 await owner.query('UPDATE configuracion_comercial SET fecha_lanzamiento=now() WHERE id=1');
});
check('RN04: cancelar restaura stock una sola vez y se rechaza fuera de plazo',async()=>{
 const p=await fixturePackage(1);const r=(await reserve(users.consumer,p)).data.reserva;
 assert.equal((await request(`/consumidor/reservas/${r.id_reserva}/cancelar`,{cookie:users.consumer,method:'POST'})).status,200);
 assert.equal((await request(`/consumidor/reservas/${r.id_reserva}/cancelar`,{cookie:users.consumer,method:'POST'})).status,409);
 assert.equal((await owner.query('SELECT stock_disponible FROM paquetes_excedentes WHERE id_paquete=$1',[p.id_paquete])).rows[0].stock_disponible,3);
 assert.equal((await owner.query('SELECT count(*) FROM transacciones_simuladas WHERE id_reserva=$1',[r.id_reserva])).rows[0].count,'0');
 const late=await fixturePackage(1,{hora_cierre_recojo:new Date(Date.now()+20*60000).toISOString()});const lr=(await reserve(users.consumer,late)).data.reserva;
 assert.equal((await request(`/consumidor/reservas/${lr.id_reserva}/cancelar`,{cookie:users.consumer,method:'POST'})).status,400);
});
check('RN03/RF11: canje fuera de horario y vencimientos sin comisión ni reposición',async()=>{
 const future=await fixturePackage(1,{hora_inicio_recojo:new Date(Date.now()+60000).toISOString()});const fr=(await reserve(users.consumer,future)).data.reserva;
 assert.equal((await codeDeliver(users.local,fr.codigo_recojo)).status,400);
 const p=await fixturePackage(1);const r=(await reserve(users.consumer,p)).data.reserva;
 await owner.query("UPDATE paquetes_excedentes SET hora_apertura_general=now()-interval '3 hours',hora_inicio_recojo=now()-interval '2 hours',hora_cierre_recojo=now()-interval '1 hour' WHERE id_paquete=$1",[p.id_paquete]);
 await closeExpired();
 assert.equal((await owner.query('SELECT estado FROM reservas WHERE id_reserva=$1',[r.id_reserva])).rows[0].estado,'NO_RECOGIDA');
 assert.equal((await owner.query('SELECT estado,stock_disponible FROM paquetes_excedentes WHERE id_paquete=$1',[p.id_paquete])).rows[0].estado,'VENCIDO');
 assert.equal((await codeDeliver(users.local,r.codigo_recojo)).status,400);
 assert.equal((await owner.query('SELECT count(*) FROM transacciones_simuladas WHERE id_reserva=$1',[r.id_reserva])).rows[0].count,'0');
});
check('CA05: Premium vigente accede 15 min antes; gratuito, vencido y acceso demasiado temprano se rechazan',async()=>{
 const p=await fixturePackage(1,{acceso_anticipado:true,hora_apertura_general:new Date(Date.now()+10*60000).toISOString(),hora_inicio_recojo:new Date(Date.now()+15*60000).toISOString()});
 assert.equal((await reserve(users.consumer,p)).status,403);
 assert.equal((await request('/consumidor/premium',{cookie:users.consumer,method:'POST'})).status,200);
 assert.equal((await request('/consumidor/premium',{cookie:users.consumer,method:'POST'})).status,409);
 assert.equal((await reserve(users.consumer,p)).status,201);
 const early=await fixturePackage(1,{acceso_anticipado:true,hora_apertura_general:new Date(Date.now()+20*60000).toISOString(),hora_inicio_recojo:new Date(Date.now()+25*60000).toISOString()});assert.equal((await reserve(users.consumer,early)).status,403);
 await owner.query("UPDATE usuarios SET vigencia_premium=now()-interval '1 minute' WHERE email='cliente@ceromerma.test'");assert.equal((await reserve(users.consumer,p)).status,403);
 await owner.query("UPDATE paquetes_excedentes SET hora_apertura_general=now()-interval '1 second' WHERE id_paquete=$1",[p.id_paquete]);assert.equal((await reserve(users.consumer,p)).status,201);
});
check('RF05/RF17: edición protegida, aislamiento y alertas de favoritos persistentes',async()=>{
 await request('/consumidor/favoritos/1',{cookie:users.consumer,method:'PUT'});
 const body={titulo:'Nueva bolsa para favoritos',descripcion:'Contenido de prueba apto para consumo',categoria:'Panadería',precio_regular:20,precio_oferta:8,stock_inicial:3,hora_apertura_general:new Date().toISOString(),hora_inicio_recojo:new Date(Date.now()+60000).toISOString(),hora_cierre_recojo:new Date(Date.now()+4*3600000).toISOString(),alimento_apto:true};
 const created=await request('/local/paquetes',{cookie:users.local,method:'POST',body});assert.equal(created.status,201);const p=created.data.paquete;
 const alerts=await request('/consumidor/alertas',{cookie:users.consumer});assert.ok(alerts.data.alertas.some(a=>a.id_paquete===p.id_paquete));
 await reserve(users.consumer,p,2);
 assert.equal((await request(`/local/paquetes/${p.id_paquete}`,{cookie:users.otherLocal,method:'PUT',body})).status,404);
 assert.equal((await request(`/local/paquetes/${p.id_paquete}`,{cookie:users.local,method:'PUT',body:{...body,stock_inicial:1}})).status,409);
 assert.equal((await request(`/local/paquetes/${p.id_paquete}`,{cookie:users.local,method:'PUT',body:{...body,precio_oferta:7}})).status,409);
 assert.equal((await request(`/local/paquetes/${p.id_paquete}/desactivar`,{cookie:users.local,method:'POST'})).status,409);
 const permitted=await request(`/local/paquetes/${p.id_paquete}`,{cookie:users.local,method:'PUT',body:{...body,stock_inicial:4}});assert.equal(permitted.status,200);assert.equal(permitted.data.paquete.stock_disponible,2);
});
check('CA06: destaque ordenado y etiquetado solo durante su vigencia',async()=>{
 const r=await request('/local/destacar',{cookie:users.otherLocal,method:'POST'});assert.equal(r.status,200);
 const catalog=await request('/paquetes');assert.equal(catalog.data.paquetes[0].id_local,'2');assert.equal(catalog.data.paquetes[0].destacado,true);
 assert.equal((await request('/local/destacar',{cookie:users.otherLocal,method:'POST'})).status,409);
 await owner.query("UPDATE establecimientos SET destacado_hasta=now()-interval '1 minute' WHERE id_local=2");
 const later=await request('/paquetes');assert.ok(later.data.paquetes.filter(p=>p.id_local==='2').every(p=>!p.destacado));
});
check('RF21/RF22: moderación y bitácora append-only sin contraseña ni código',async()=>{
 const p=await fixturePackage(1);
 const report=await request(`/paquetes/${p.id_paquete}/reportar`,{cookie:users.consumer,method:'POST',body:{motivo:'Información incompleta de alérgenos en prueba'}});assert.equal(report.status,201);
 assert.equal((await request(`/admin/reportes/${report.data.reporte.id_reporte}/resolver`,{cookie:users.admin,method:'POST',body:{motivo:'Se bloquea para revisión de calidad',bloquear:true}})).status,200);
 assert.equal((await reserve(users.consumer,p)).status,409);
 const logs=(await owner.query('SELECT * FROM auditoria_log')).rows;assert.ok(logs.some(l=>l.actor_id==='1'&&l.entidad==='reportes_calidad'));
 const serialized=JSON.stringify(logs);assert.ok(!serialized.includes('password_hash'));assert.ok(!serialized.includes('codigo_recojo'));
 await assert.rejects(owner.query('DELETE FROM auditoria_log'),e=>e.code==='42501');
 await assert.rejects(owner.query('TRUNCATE auditoria_log'),e=>e.code==='42501');
});
check('RF19/RF20: bruto de comercios separado de comisiones y servicios de plataforma',async()=>{
 const r=await request('/admin/resumen',{cookie:users.admin});assert.equal(r.status,200);
 const expected=(await owner.query("SELECT sum(monto_comision) FILTER(WHERE tipo_ingreso='COMISION') AS comisiones,sum(monto_venta) FILTER(WHERE tipo_ingreso='COMISION') AS bruto FROM transacciones_simuladas")).rows[0];
 assert.equal(r.data.comisiones,expected.comisiones);assert.equal(r.data.ventas_brutas,expected.bruto);assert.ok(Number(r.data.membresias)>0);assert.ok(Number(r.data.visibilidad)>0);assert.ok(Number(r.data.comisiones)<Number(r.data.ventas_brutas));
});
check('Sesión HttpOnly, expiración y revocación efectiva al cerrar sesión',async()=>{
 const r=await request('/auth/login',{method:'POST',body:{email:'cliente@ceromerma.test',password:'DemoCero2026!'}});assert.equal(r.status,200);
 assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/SameSite=Strict/);
 assert.equal((await request('/auth/logout',{cookie:r.cookie,method:'POST'})).status,200);
 assert.equal((await request('/auth/yo',{cookie:r.cookie})).status,401);
 const expired=jwt.sign({},process.env.JWT_SECRET,{subject:'2',jwtid:randomUUID(),issuer:'ceromerma',audience:'ceromerma-web',expiresIn:-1});
 assert.equal((await request('/auth/yo',{cookie:`cm_session=${expired}`})).status,401);
});
check('RNF01 rendimiento: 100 consumidores concurrentes, consulta y reserva, p95 menor de 3 s',async()=>{
 const p=await fixturePackage(1,{stock_inicial:100,stock_disponible:100});
 const hash=(await owner.query('SELECT password_hash FROM usuarios LIMIT 1')).rows[0].password_hash;
 const cookies=[];
 for(let i=0;i<100;i++) {
  const u=(await owner.query("INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES('Carga QA',$1,$2,'CONSUMIDOR') RETURNING id_usuario",[`load${i}@ceromerma.test`,hash])).rows[0];const jti=randomUUID();
  await owner.query("INSERT INTO auth_sesiones(jti,id_usuario,expira_en) VALUES($1,$2,now()+interval '1 hour')",[jti,u.id_usuario]);
  const token=jwt.sign({},process.env.JWT_SECRET,{subject:u.id_usuario,jwtid:jti,issuer:'ceromerma',audience:'ceromerma-web',expiresIn:'1h'});cookies.push(`cm_session=${token}`);
 }
 const durations=await Promise.all(cookies.map(async cookie=>{const started=performance.now();const c=await request('/paquetes?distrito=Miraflores',{cookie});assert.equal(c.status,200);const r=await reserve(cookie,p);assert.equal(r.status,201,JSON.stringify(r.data));return performance.now()-started;}));
 durations.sort((a,b)=>a-b);const p95=durations[94];assert.ok(p95<3000,`p95=${p95.toFixed(1)} ms`);
 assert.equal((await owner.query('SELECT stock_disponible FROM paquetes_excedentes WHERE id_paquete=$1',[p.id_paquete])).rows[0].stock_disponible,0);
 await mkdir('tests/artifacts',{recursive:true});await writeFile('tests/artifacts/carga.json',JSON.stringify({fecha:new Date().toISOString(),usuarios:100,solicitudes:200,p95_ms:Math.round(p95),max_ms:Math.round(durations.at(-1)),objetivo_ms:3000,entorno:'PostgreSQL 18 + Express, 100 identidades JWT, localhost. Cada duración incluye consulta seguida de reserva.'},null,2));
 console.log(`100 usuarios · p95 consulta+reserva: ${p95.toFixed(1)} ms`);
});

check('RNF08: respaldo consistente y recuperación en una base vacía con historial intacto',async()=>{
 const file=`${folder}/respaldo.json`;const snapshot=await backup(db.url,file);
 await owner.query('CREATE DATABASE ceromerma_recuperacion');const targetUrl=new URL(db.url);targetUrl.pathname='/ceromerma_recuperacion';const target=targetUrl.href;
 await restore(target,file);const restored=new pg.Client({connectionString:target});await restored.connect();
 try{for(const table of tables){const count=Number((await restored.query(`SELECT count(*) FROM ${table}`)).rows[0].count);assert.equal(count,snapshot.tablas[table].length,table);}
 await assert.rejects(restored.query('DELETE FROM auditoria_log'),e=>e.code==='42501');
 await assert.rejects(restore(target,file),/base vacía/);
 }finally{await restored.end();}
});

check('Privilegios de PostgreSQL: credencial de aplicación separada y sin escritura directa en auditoría',async()=>{
 const appUrl=await prepareApplicationRole(db.url,folder);
 assert.notEqual(new URL(appUrl).password,new URL(db.url).password);
 const c=new pg.Client({connectionString:appUrl});await c.connect();
 try{await c.query('SELECT 1 FROM usuarios LIMIT 1');
 await assert.rejects(c.query('DELETE FROM auditoria_log'),e=>e.code==='42501');
 await assert.rejects(c.query("INSERT INTO auditoria_log(entidad,id_registro,accion) VALUES('falso','0','INSERT')"),e=>e.code==='42501');
 await assert.rejects(c.query('SELECT * FROM schema_migrations'),e=>e.code==='42501');
 const r=(await c.query("SELECT rolsuper FROM pg_roles WHERE rolname=current_user")).rows[0];assert.equal(r.rolsuper,false);
 }finally{await c.end();}
});

check('Migración 002 no destructiva: conserva datos, comprueba checksum y puede repetirse',async()=>{
 const before=(await owner.query('SELECT count(*) FROM reservas')).rows[0].count;await migrate(db.url);
 assert.equal((await owner.query('SELECT count(*) FROM reservas')).rows[0].count,before);
 assert.equal((await owner.query('SELECT count(*) FROM schema_migrations')).rows[0].count,'2');
});
check('Perfiles públicos: descripción y recojo editables, información privada excluida y locales pendientes ocultos',async()=>{
 const body={nombre_comercial:'Miga & Masa',distrito:'Miraflores',direccion:'Av. Demo Larco 240',horario_atencion:'08:00 – 22:00',descripcion:'Panadería ficticia con panes artesanales del día.',telefono:'+51 999 000 000',indicaciones_recojo:'Presenta tu código en el mostrador.'};
 assert.equal((await request('/local/perfil',{cookie:users.local,method:'PUT',body})).status,200);
 const pub=await request('/locales/1');assert.equal(pub.status,200);assert.equal(pub.data.local.descripcion,body.descripcion);assert.equal(pub.data.local.indicaciones_recojo,body.indicaciones_recojo);
 assert.equal(pub.data.local.ruc,undefined);assert.equal(pub.data.local.email,undefined);assert.ok(Array.isArray(pub.data.paquetes));
 assert.equal((await request('/local/perfil',{cookie:users.consumer,method:'PUT',body})).status,403);
});
check('Fotos: procesado JPEG, rechazo de SVG/tamaño, máximo de 6 bajo concurrencia y aislamiento',async()=>{
 const bytes=await sharp({create:{width:120,height:80,channels:3,background:'#e5c3a1'}}).jpeg().withMetadata({density:300}).toBuffer();
 const upload=(cookie,file=bytes,name='foto.jpg',mime='image/jpeg')=>{const f=new FormData();f.append('foto',new Blob([file],{type:mime}),name);return request('/local/perfil/fotos',{cookie,method:'POST',body:f});};
 const r=await upload(users.local);assert.equal(r.status,201,JSON.stringify(r.data));
 const photo=await fetch(`${base}${r.data.foto.url}`);assert.equal(photo.status,200);assert.match(photo.headers.get('content-type'),/image\/jpeg/);
 const clean=await sharp(Buffer.from(await photo.arrayBuffer())).metadata();assert.equal(clean.width,120);assert.equal(clean.icc,undefined);assert.equal(clean.exif,undefined);
 assert.equal((await upload(users.local,Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"></svg>'),'imagen.svg','image/svg+xml')).status,400);
 assert.equal((await upload(users.local,Buffer.alloc(4*1024*1024+1))).status,413);
 const parallel=await Promise.all(Array.from({length:6},()=>upload(users.local)));assert.equal(parallel.filter(r=>r.status===201).length,5);assert.equal(parallel.filter(r=>r.status===409).length,1);
 assert.equal((await request('/local/perfil/fotos',{cookie:users.local})).data.fotos.length,6);
 assert.equal((await request(`/local/perfil/fotos/${r.data.foto.id_foto}`,{cookie:users.otherLocal,method:'DELETE'})).status,404);
 assert.equal((await request(`/local/perfil/fotos/${r.data.foto.id_foto}`,{cookie:users.local,method:'DELETE'})).status,200);
 assert.equal((await fetch(`${base}${r.data.foto.url}`)).status,404);
 const logs=JSON.stringify((await owner.query("SELECT * FROM auditoria_log WHERE entidad='fotos_local'")).rows);assert.ok(logs.includes(r.data.foto.id_foto));assert.ok(!logs.includes('contenido'));
 const registered=await request('/auth/registro',{method:'POST',body:{nombre:'Tienda Pendiente QA',email:'fotos-pendiente@ceromerma.test',password:'DemoCero2026!',rol:'ESTABLECIMIENTO',privacidad:true,local:{nombre_comercial:'Local Pendiente',ruc:'20999999998',distrito:'Surco',direccion:'Dirección ficticia 456',horario_atencion:'08:00–20:00'}}});
 assert.equal(registered.status,201);const pending=await upload(registered.cookie);assert.equal(pending.status,201);
 assert.equal((await fetch(`${base}${pending.data.foto.url}`)).status,404);
 assert.equal((await fetch(`${base}${pending.data.foto.url}`,{headers:{Cookie:registered.cookie}})).status,200);
 assert.equal((await request(`/locales/${pending.data.foto.id_local}`)).status,404);
});
check('Notificaciones: confirmación por rol, recordatorio único, preferencias y lectura solo propia',async()=>{
 const p=await fixturePackage(1,{hora_inicio_recojo:new Date(Date.now()+30*60000).toISOString()});const r=(await reserve(users.consumer,p)).data.reserva;
 let notifications=(await request('/notificaciones',{cookie:users.consumer})).data;
 assert.ok(notifications.notificaciones.some(n=>n.id_reserva===r.id_reserva&&n.tipo==='CONFIRMACION'));
 const localNotifications=(await request('/notificaciones',{cookie:users.local})).data;
 assert.ok(localNotifications.notificaciones.some(n=>n.id_reserva===r.id_reserva&&n.tipo==='NUEVA_RESERVA'));
 await generateReminders();assert.equal(await generateReminders(),0);
 const reminder=(await owner.query("SELECT * FROM notificaciones WHERE id_reserva=$1 AND tipo='RECORDATORIO'",[r.id_reserva])).rows;assert.equal(reminder.length,1);
 assert.equal((await request(`/notificaciones/${reminder[0].id_notificacion}/leer`,{cookie:users.otherLocal,method:'POST'})).status,404);
 assert.equal((await request(`/notificaciones/${reminder[0].id_notificacion}/leer`,{cookie:users.consumer,method:'POST'})).status,200);
 assert.equal((await request('/cuenta',{cookie:users.consumer,method:'PUT',body:{nombre:'Valeria Demo',recordatorios:false}})).status,200);
 const second=await fixturePackage(1);const r2=(await reserve(users.consumer,second)).data.reserva;await generateReminders();
 assert.equal((await owner.query("SELECT count(*) FROM notificaciones WHERE id_reserva=$1 AND tipo='RECORDATORIO'",[r2.id_reserva])).rows[0].count,'0');
 await request(`/consumidor/reservas/${r2.id_reserva}/cancelar`,{cookie:users.consumer,method:'POST'});
 assert.ok((await request('/notificaciones',{cookie:users.consumer})).data.notificaciones.some(n=>n.id_reserva===r2.id_reserva&&n.tipo==='CANCELACION'));
 await request('/notificaciones/leer-todas',{cookie:users.consumer,method:'POST'});assert.equal((await request('/notificaciones',{cookie:users.consumer})).data.sin_leer,0);
 assert.ok((await request('/notificaciones',{cookie:users.local})).data.sin_leer>0);
 await request('/cuenta',{cookie:users.consumer,method:'PUT',body:{nombre:'Valeria Demo',recordatorios:true}});
});
check('Mi cuenta: nombre y preferencias persistentes, contraseña actual obligatoria y sesiones revocadas',async()=>{
 const registered=await request('/auth/registro',{method:'POST',body:{nombre:'Cuenta QA',email:'cuenta-qa@ceromerma.test',password:'DemoCero2026!',rol:'CONSUMIDOR',privacidad:true}});assert.equal(registered.status,201);
 const cookie=registered.cookie;
 assert.equal((await request('/cuenta',{cookie,method:'PUT',body:{nombre:'Cuenta editada QA',recordatorios:false}})).status,200);
 const account=(await request('/cuenta',{cookie})).data;assert.equal(account.nombre,'Cuenta editada QA');assert.equal(account.recordatorios,false);
 assert.equal((await request('/cuenta/password',{cookie,method:'POST',body:{actual:'incorrecta',nueva:'NuevaClaveQA2026!'}})).status,400);
 assert.equal((await request('/cuenta/password',{cookie,method:'POST',body:{actual:'DemoCero2026!',nueva:'NuevaClaveQA2026!'}})).status,200);
 assert.equal((await request('/auth/yo',{cookie})).status,401);
 assert.equal((await request('/auth/login',{method:'POST',body:{email:'cuenta-qa@ceromerma.test',password:'DemoCero2026!'}})).status,401);
 assert.equal((await request('/auth/login',{method:'POST',body:{email:'cuenta-qa@ceromerma.test',password:'NuevaClaveQA2026!'}})).status,200);
});
check('Recuperación: respuesta genérica, correo cifrado, enlace temporal, único y revocación de sesiones',async()=>{
 const registered=await request('/auth/registro',{method:'POST',body:{nombre:'Recuperación QA',email:'recuperar-qa@ceromerma.test',password:'DemoCero2026!',rol:'CONSUMIDOR',privacidad:true}});assert.equal(registered.status,201);
 const cookie=registered.cookie;
 const known=await request('/auth/recuperar',{method:'POST',body:{email:'recuperar-qa@ceromerma.test'}});
 const unknown=await request('/auth/recuperar',{method:'POST',body:{email:'noexiste@ceromerma.test'}});
 assert.equal(known.status,200);assert.deepEqual(known.data,unknown.data);assert.equal(known.data.token,undefined);
 assert.equal(await dispatchMail(),1);
 const files=await readdir(`${folder}/correos`);const mail=JSON.parse(await readFile(`${folder}/correos/${files[0]}`,'utf8'));
 const token=/recuperar\/([a-f0-9]{64})/.exec(mail.text)[1];
 const stored=(await owner.query("SELECT * FROM recuperacion_cuenta WHERE id_usuario=(SELECT id_usuario FROM usuarios WHERE email='recuperar-qa@ceromerma.test')")).rows[0];
 assert.notEqual(stored.token_hash,token);assert.equal(stored.token_hash,createHash('sha256').update(token).digest('hex'));
 const queue=(await owner.query('SELECT contenido_cifrado FROM correo_salida LIMIT 1')).rows[0];assert.ok(!queue.contenido_cifrado.includes(token));
 const attempts=await Promise.all([request('/auth/restablecer',{method:'POST',body:{token,nueva:'RestablecidaQA2026!'}}),request('/auth/restablecer',{method:'POST',body:{token,nueva:'RestablecidaQA2026!'}})]);assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400]);
 assert.equal((await request('/auth/yo',{cookie})).status,401);
 assert.equal((await request('/auth/restablecer',{method:'POST',body:{token,nueva:'OtraClaveQA2026!'}})).status,400);
 const expiredToken=randomBytes(32).toString('hex');
 await owner.query("INSERT INTO recuperacion_cuenta(token_hash,id_usuario,expira_en) VALUES($1,$2,now()-interval '1 minute')",[createHash('sha256').update(expiredToken).digest('hex'),stored.id_usuario]);
 assert.equal((await request('/auth/restablecer',{method:'POST',body:{token:expiredToken,nueva:'OtraClaveQA2026!'}})).status,400);
 assert.equal((await request('/auth/login',{method:'POST',body:{email:'recuperar-qa@ceromerma.test',password:'RestablecidaQA2026!'}})).status,200);
 const logs=JSON.stringify((await owner.query('SELECT * FROM auditoria_log')).rows);assert.ok(!logs.includes(token));assert.ok(!logs.includes('RestablecidaQA2026!'));
});
check('Respaldo v1.1: recupera fotografías binarias y notificaciones sin tokens ni correos de acceso',async()=>{
 const file=`${folder}/respaldo-fotos.json`;const snapshot=await backup(db.url,file);assert.ok(snapshot.tablas.fotos_local.length);assert.ok(snapshot.tablas.notificaciones.length);
 assert.equal(snapshot.tablas.recuperacion_cuenta,undefined);assert.equal(snapshot.tablas.correo_salida,undefined);
 await owner.query('CREATE DATABASE ceromerma_fotos_recuperacion');const url=new URL(db.url);url.pathname='/ceromerma_fotos_recuperacion';await restore(url.href,file);
 const recovered=new pg.Client({connectionString:url.href});await recovered.connect();try{
  const original=(await owner.query('SELECT id_foto,contenido FROM fotos_local ORDER BY id_foto LIMIT 1')).rows[0];const copy=(await recovered.query('SELECT contenido FROM fotos_local WHERE id_foto=$1',[original.id_foto])).rows[0];assert.deepEqual(copy.contenido,original.contenido);
  assert.equal(Number((await recovered.query('SELECT count(*) FROM notificaciones')).rows[0].count),snapshot.tablas.notificaciones.length);
  assert.equal((await recovered.query('SELECT count(*) FROM recuperacion_cuenta')).rows[0].count,'0');
 }finally{await recovered.end();}
});
