// Cámaras de fotomultas: el poste de franjas en cada punto real de Bogotá, el aviso antes de llegar y el comparendo a quien
// pasa por encima del límite. Los puntos salen de fotomultasDatos.js. Aquí no se cambia nada del manejo ni del tráfico.
// Todos los postes a la vista van en una sola llamada de dibujo, con el material de siempre.
import {T,scene,mats,Batch} from './render.js'
import {CAMARAS} from './fotomultasDatos.js'
import {solidoSuelto} from './espacio.js'
import {arsenal,pesos} from './arsenal.js'
import {tr} from './idioma.js'
const {hypot,abs,min,round,atan2,sin,cos}=Math

// Lo que se le descuenta al jugador por cada comparendo. En 0 no toca la plata.
export const VALOR_COMPARENDO=0
// Al pasar de 10 comparendos la policía sube una estrella: en el 11, el 22, el 33…
export const COMPARENDOS_POR_ESTRELLA=11
// En metros: desde dónde se ve el poste, desde dónde avisa y hasta dónde sigue midiendo después de pasarlo.
const VISTA=260,AVISO=150,TRAMO=100,CUPO=12
const CLAVE='bogotown.comparendos'
// Medidas del poste: ancho, fondo, alto de cada uno de los dos módulos y paso de la franja.
const W=.42,F=.3,H=1.5,PASO=.3,NEGRO='#15171a',AMARILLO='#d9e021'

// Parte de un polígono donde y-x está entre a y b. Las franjas no se montan sobre el negro: de lejos titilarían.
function franja(p,a,b){
 for(const [k,s] of [[a,1],[b,-1]]){
  const q=[],d=([x,y])=>s*(y-x-k)
  p.forEach((m,i)=>{
   const n=p[(i+1)%p.length],u=d(m),v=d(n)
   if(u>=0)q.push(m)
   if(u*v<0){const t=u/(u-v);q.push([m[0]+(n[0]-m[0])*t,m[1]+(n[1]-m[1])*t])}
  })
  p=q
 }
 return p
}
export function modelo(b){
 for(const base of [.12,.12+H+.05]){
  for(const s of [1,-1]){
   const marco=[[-W/2,base],[W/2,base],[W/2,base+H],[-W/2,base+H]]
   for(let k=base-W/2,i=0;k<base+H+W/2;k+=PASO/2,i++){
    const p=franja(marco,k,k+PASO/2)
    for(let j=2;j<p.length;j++)b.face('solid',[p[0],p[j-1],p[j]].map(([x,y])=>[s*x,y,s*F/2]),i%2?AMARILLO:NEGRO,[0,0,1,0,1,1])
   }
   b.face('solid',[[s*W/2,base,s*F/2],[s*W/2,base,-s*F/2],[s*W/2,base+H,-s*F/2],[s*W/2,base+H,s*F/2]],NEGRO)
  }
  b.face('solid',[[-W/2,base+H,F/2],[W/2,base+H,F/2],[W/2,base+H,-F/2],[-W/2,base+H,-F/2]],NEGRO)
 }
 // La base se entierra: el andén y el separador no están a la misma altura.
 b.box('solid',NEGRO,0,-.1,0,W*.8,.46,F*.8)
 b.box('solid',NEGRO,0,.12+H+.025,0,W*.8,.07,F*.8)
}

export function fotomultas({altura,say,ley,enSala=()=>false,hud}){
 const postes=CAMARAS.map(([x,z,limite,vias])=>({x,z,limite,vias:vias.map(([x,z,u,v,ancho])=>({x,z,u,v,ancho,s:NaN})),
  // De frente a los carros que vigila.
  a:atan2(-vias[0][2],-vias[0][3]),avisado:false,quitar:null}))
 let total=0
 try{total=Math.max(0,parseInt(localStorage.getItem(CLAVE))||0)}catch{}
 let malla=null,cerca=[],repaso=0,tramo=null,luz=null
 const matriz=new T.Matrix4()
 function armar(){
  const g=new T.Group(),b=new Batch(g,false)
  modelo(b);b.finish()
  malla=new T.InstancedMesh(g.children[0].geometry,mats.solid,CUPO)
  malla.name='Fotomultas';malla.frustumCulled=false;malla.receiveShadow=true;malla.count=0
  scene.add(malla)
 }
 // Dos veces por segundo: cuáles están cerca. Lo demás sólo mira esa lista, casi siempre vacía.
 function escoger(p){
  const lista=postes.filter(q=>(q.d=hypot(q.x-p.x,q.z-p.z))<VISTA)
  if(lista.length>CUPO){lista.sort((a,b)=>a.d-b.d);lista.length=CUPO}
  if(lista.length===cerca.length&&lista.every((q,i)=>q===cerca[i]))return
  for(const q of cerca)if(!lista.includes(q)){q.quitar?.();q.quitar=null;q.avisado=false;for(const v of q.vias)v.s=NaN}
  cerca=lista
  if(!malla){if(!lista.length)return;armar()}
  malla.count=lista.length;malla.visible=!!lista.length
  lista.forEach((q,i)=>{
   // El sólido no cae encima de quien esté parado ahí.
   if(!q.quitar&&q.d>3)q.quitar=solidoSuelto(q.x,q.z,W,F,-q.a)
   malla.setMatrixAt(i,matriz.makeRotationY(q.a).setPosition(q.x,altura(q.x,q.z)+.15,q.z))
  })
  malla.instanceMatrix.needsUpdate=true
 }
 function destello(){
  if(!hud||matchMedia('(prefers-reduced-motion:reduce)').matches)return
  if(!luz){
   luz=document.createElement('div');luz.id='destello'
   luz.style.cssText='inset:0;background:#fff;opacity:0;pointer-events:none'
   hud.appendChild(luz)
  }
  luz.animate([{opacity:.5},{opacity:0}],{duration:280,easing:'ease-out'})
 }
 function comparendo(kmh,limite){
  total++
  try{localStorage.setItem(CLAVE,total)}catch{}
  const cobro=min(VALOR_COMPARENDO,arsenal.plata)
  if(cobro>0)arsenal.sumar(-cobro)
  destello()
  const buscado=total%COMPARENDOS_POR_ESTRELLA===0&&!enSala()
  // Primero la policía: el aviso de abajo reemplaza al suyo y dice las dos cosas.
  if(buscado)ley.crimen('comparendos')
  const datos={v:kmh,limite,n:total,plata:pesos(cobro)}
  say(buscado?tr('Comparendo n.º {n}: ibas a {v} km/h. ¡La policía te busca!',datos):
   cobro>0?tr('Te hicieron un comparendo: ibas a {v} km/h y el límite es {limite}. Pagaste {plata}. Llevas {n}',datos):
   tr('Te hicieron un comparendo: ibas a {v} km/h y el límite es {limite}. Llevas {n}',datos))
 }
 return {
  actualizar(dt,p){
   if((repaso-=dt)<=0){repaso=.5;escoger(p)}
   if(!cerca.length&&!tramo)return
   const c=p.seat
   // Ni a pie, ni en bicicleta, ni en avioneta, ni por encima en un puente.
   if(!c||c.avion||c.tipo==='bike'||c.tipo==='ebike'||abs(p.nivel||0)>2.5){tramo=null;for(const q of cerca)for(const v of q.vias)v.s=NaN;return}
   const kmh=round(abs(p.v)*3.6),m=p.v<0?-1:1,u=m*sin(p.a),w=-m*cos(p.a)
   for(const q of cerca)for(const v of q.vias){
    const dx=p.x-v.x,dz=p.z-v.z,s=dx*v.u+dz*v.v,lado=abs(dx*v.v-dz*v.u),antes=v.s
    v.s=NaN
    if(u*v.u+w*v.v<.6||abs(p.v)<1)continue
    if(!q.avisado&&s>-AVISO&&s<-8&&lado<v.ancho+1-s*.05){
     q.avisado=true
     say(tr('Cámara de fotodetección · Límite {limite} km/h',{limite:q.limite}))
    }
    if(lado>v.ancho+1.2)continue
    v.s=s
    // Pasó frente al poste en este cuadro. Un viaje por el mapa no cuenta.
    if(antes<0&&s>=0&&s-antes<8)tramo={q,v,recorrido:0}
   }
   if(!tramo)return
   const {q,v}=tramo
   if(kmh>q.limite){comparendo(kmh,q.limite);tramo=null;return}
   tramo.recorrido+=abs(p.v)*dt
   // Se acaba a los 100 m, o antes si se devuelve o voltea por otra calle.
   if(tramo.recorrido>TRAMO||u*v.u+w*v.v<.3||hypot(p.x-v.x,p.z-v.z)>TRAMO+10)tramo=null
  },
  estado:()=>({total,cerca:cerca.map(q=>[q.x,q.z]),midiendo:!!tramo,visibles:malla?.visible?malla.count:0,malla})
 }
}
