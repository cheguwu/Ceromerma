import React,{useState,useEffect} from 'react';
import {Bell,CheckCheck,Clock,ShoppingBag,CheckCircle2,Info} from 'lucide-react';
import {api,date} from '../api';
import {useData,Loading,Empty,ErrorBox} from '../components/ui';
export function NotificationBell({user,version}){
 const [count,setCount]=useState(0);
 useEffect(()=>{
  setCount(0);if(!user)return;let live=true;
  const load=()=>api('/notificaciones').then(d=>live&&setCount(d.sin_leer)).catch(()=>{});
  load();const timer=setInterval(load,30000);window.addEventListener('cm-notifications',load);window.addEventListener('focus',load);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('cm-notifications',load);window.removeEventListener('focus',load);};
 },[user?.id_usuario,version]);
 if(!user)return null;
 return <a className="icon-btn notification-bell" href="#/notificaciones" aria-label={`Notificaciones${count?`, ${count} sin leer`:''}`} title="Notificaciones"><Bell size={19}/>{count>0&&<span>{count>99?'99+':count}</span>}</a>;
}
export default function Notifications({user,notify}){
 const [tick,setTick]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const {data,loading,error:loadError}=useData('/notificaciones',tick);
 useEffect(()=>{const t=setInterval(()=>setTick(v=>v+1),30000);return()=>clearInterval(t);},[]);
 async function read(id){setBusy(true);setError('');try{await api(id?`/notificaciones/${id}/leer`:'/notificaciones/leer-todas',{method:'POST'});setTick(v=>v+1);window.dispatchEvent(new Event('cm-notifications'));}catch(e){setError(e.message);}finally{setBusy(false);}}
 const target=user.rol==='CONSUMIDOR'?'reservas':user.rol==='ESTABLECIMIENTO'?'local':'admin';
 return <main className="container dashboard notifications-page" tabIndex={-1}><div className="page-heading"><div><span className="eyebrow">AL TANTO DE LO BUENO</span><h1>Tus notificaciones</h1><p className="muted">Reservas, entregas y recordatorios en un solo lugar.</p></div><button className="btn btn-outline" disabled={busy||!data?.sin_leer} onClick={()=>read()}><CheckCheck size={18}/>Marcar todas como leídas</button></div><ErrorBox error={error||loadError}/><p className="info-box"><Clock size={18}/><span>{user.rol==='CONSUMIDOR'?<>Los recordatorios aparecen desde una hora antes del inicio del recojo. Puedes desactivarlos en <a href="#/cuenta">Mi cuenta</a>. </>:<>Los avisos operativos de tu cuenta se guardan aquí. </>}La bandeja se actualiza mientras la web está abierta.</span></p>{loading?<Loading/>:data?.notificaciones.length?<div className="notification-list">{data.notificaciones.map(n=><article key={n.id_notificacion} className={`notification-item ${n.leida?'is-read':''}`}><span className="notification-symbol">{n.tipo==='RECORDATORIO'?<Clock/>:n.tipo==='ENTREGA'?<CheckCircle2/>:n.tipo==='BLOQUEO'?<Info/>:<ShoppingBag/>}</span><div><div className="notification-title"><h2>{n.titulo}</h2>{!n.leida&&<span className="unread-label">Sin leer</span>}</div><p>{n.mensaje}</p><small>{date(n.fecha_creacion)}</small><div className="button-row"><a className="text-btn" href={`#/${target}`}>{user.rol==='CONSUMIDOR'?'Ver mis reservas':'Ir a mi panel'}</a>{!n.leida&&<button className="text-btn" disabled={busy} onClick={()=>read(n.id_notificacion)}>Marcar como leída</button>}</div></div></article>)}</div>:<Empty title="Por aquí todo está al día" text="Cuando reserves, recibas una entrega o se acerque el recojo, verás los avisos aquí."/>}</main>;
}
