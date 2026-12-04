import React,{useEffect,useRef,useState,useId} from 'react';
import { X,Leaf,LoaderCircle,PackageOpen,Clock,MapPin,Heart,Star,CheckCircle2,AlertCircle } from 'lucide-react';
import { api,money,time,imageFor,statusLabel } from '../api';
export function Brand(){return <a className="brand" href="#/catalogo" aria-label="CeroMerma, inicio"><span className="brand-icon"><Leaf size={24}/></span><span>Cero<span className="brand-light">Merma</span><small>BUENO PARA TODOS.</small></span></a>;}
export function Modal({title,children,onClose,wide=false}) {
 const ref=useRef();const titleId=useId();
 useEffect(()=>{
  const previous=document.activeElement;const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const el=ref.current;const focusable=()=>[...el.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')].filter(n=>!n.disabled);
  focusable()[0]?.focus();
  const key=e=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const all=focusable();if(!all.length)return;if(e.shiftKey&&document.activeElement===all[0]){e.preventDefault();all.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===all.at(-1)){e.preventDefault();all[0].focus();}}};
  el.addEventListener('keydown',key);return()=>{document.body.style.overflow=oldOverflow;el.removeEventListener('keydown',key);previous?.focus();};
 },[onClose]);
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className={`modal ${wide?'modal-wide':''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}><header className="modal-header"><h2 id={titleId}>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Cerrar ventana"><X/></button></header>{children}</section></div>;
}
export function Field({label,children,hint}){return <label className="field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;}
export function ErrorBox({error}){return error?<div className="error-box" role="alert"><AlertCircle size={18}/><span>{error.message||error}</span></div>:null;}
export function Loading(){return <div className="empty" role="status"><LoaderCircle className="spin"/><p>Cargando algo bueno…</p></div>;}
export function Empty({title='Todavía no hay resultados',text='Prueba con otros filtros o vuelve más tarde.',action}){return <div className="empty"><span className="empty-icon"><PackageOpen size={34}/></span><h3>{title}</h3><p>{text}</p>{action}</div>;}
export function Badge({status,children}){return <span className={`badge badge-${status?.toLowerCase()}`}>{children||statusLabel[status]||status}</span>;}
export function Stat({label,value,icon:Icon=Leaf,detail}){return <article className="stat"><div className="stat-top"><span>{label}</span><Icon size={19}/></div><strong>{value}</strong>{detail&&<small>{detail}</small>}</article>;}
export function useData(path,version=0){
 const [state,set]=useState({data:null,error:null,loading:true});
 useEffect(()=>{let active=true;set(s=>({...s,loading:true,error:null}));api(path).then(data=>active&&set({data,error:null,loading:false})).catch(error=>active&&set({data:null,error,loading:false}));return()=>{active=false;};},[path,version]);
 return state;
}
export function PackageCard({pack,onOpen,isFavorite,onFavorite}) {
 const discount=Math.round((1-Number(pack.precio_oferta)/Number(pack.precio_regular))*100);
 return <article className="package-card">
  <div className="card-image-wrap"><button className="card-image-button" onClick={()=>onOpen(pack)} aria-label={`Ver ${pack.titulo} de ${pack.nombre_comercial}`}><img src={imageFor(pack.imagen)} alt={pack.titulo} className="card-image" loading="lazy"/></button><span className="discount">−{discount}%</span>{pack.destacado&&<span className="featured"><Star size={12} fill="currentColor"/> Destacado</span>}<button className={`favorite ${isFavorite?'is-favorite':''}`} aria-label={isFavorite?'Quitar de favoritos':'Guardar local en favoritos'} aria-pressed={isFavorite} onClick={()=>onFavorite(pack.id_local)}><Heart size={19} fill={isFavorite?'currentColor':'none'}/></button><span className="stock-tag"><span/>{pack.stock_disponible} disponibles</span></div>
  <div className="card-body"><div className="shop-line"><span className="shop-initial">{pack.nombre_comercial.slice(0,1)}</span><a className="shop-profile-link" href={`#/tienda/${pack.id_local}`}>{pack.nombre_comercial}</a><CheckCircle2 size={13}/></div><button className="card-title" onClick={()=>onOpen(pack)}>{pack.titulo}</button><p className="location"><MapPin size={13}/>{pack.distrito}<span>·</span>{pack.categoria}</p><p className="pickup"><Clock size={14}/> Recojo {time(pack.hora_inicio_recojo)} – {time(pack.hora_cierre_recojo)}</p><div className="card-bottom"><div><span className="old-price">{money(pack.precio_regular)}</span><strong>{money(pack.precio_oferta)}</strong></div><button className="btn btn-small btn-outline" onClick={()=>onOpen(pack)}>Ver paquete</button></div></div>
 </article>;
}
