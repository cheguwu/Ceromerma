export async function api(path,options={}) {
 const multipart=options.body instanceof FormData;
 const response=await fetch(`/api/v1${path}`,{credentials:'include',...options,headers:{...(multipart?{}:{'Content-Type':'application/json'}),...options.headers},body:options.body===undefined?undefined:multipart?options.body:JSON.stringify(options.body)});
 const data=await response.json().catch(()=>({error:'El servidor no está disponible.'}));
 if(!response.ok){const error=new Error(data.error||'No se pudo completar la solicitud.');error.status=response.status;throw error;}
 return data;
}
export const money=value=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(value||0));
export const date=value=>new Intl.DateTimeFormat('es-PE',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'}).format(new Date(value));
export const time=value=>new Intl.DateTimeFormat('es-PE',{hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'}).format(new Date(value));
export const imageFor=type=>`/images/${['pan','croissant','cafe','mixto'].includes(type)?type:'pan'}.jpg`;
export function peruInput(value) {
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));return parts.replace(' ','T');
}
export const inputToIso=value=>new Date(`${value}:00-05:00`).toISOString();
export const statusLabel={ACTIVO:'Disponible',AGOTADO:'Agotado',VENCIDO:'Cerrado',BLOQUEADO:'Bloqueado',CONFIRMADA:'Por recoger',ENTREGADA:'Recogida',CANCELADA:'Cancelada',NO_RECOGIDA:'No recogida',PENDIENTE:'Pendiente',VERIFICADO:'Verificado',ABIERTO:'Abierto',RESUELTO:'Resuelto'};
