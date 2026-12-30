// Ubica las cámaras de fotodetección en las vías del juego y escribe dist/fotomultasDatos.js.
//
//   node source/fotomultas/generar.mjs
//
// camaras.json trae los puntos que miden velocidad (infracción C29) y que la ANSV da por operando el 30 de diciembre de 2026.
// Coordenadas: «Cámaras Salvavidas Bogotá D.C.», Secretaría Distrital de Movilidad, CC BY 4.0. El límite es el que autorizó
// la ANSV; `limiteMovilidad` aparece donde el de la Secretaría es otro. Cada punto se amarra a la calzada que vigila según
// el sentido de su dirección, y el poste se corre lo justo para no quedar sobre el asfalto.
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
const RAIZ=new URL('../../',import.meta.url),{hypot,round,cos,sin,min,max,PI}=Math
// Del borde de la calzada al eje del poste, y hasta dónde se busca la calzada vigilada.
export const RETIRO=.6
const CERCA=6,SENTIDOS={'N-S':[0,1],'S-N':[0,-1],'O-E':[1,0],'E-O':[-1,0]}
const celdas=new Map()
function vias(i,j){
 const k=i+'_'+j
 if(!celdas.has(k)){
  const f=['','norte/','urbana/'].map(c=>new URL(`dist/ciudad/${c}${k}.bin`,RAIZ)).find(existsSync)
  celdas.set(k,f?JSON.parse(gunzipSync(readFileSync(f)))[0]:[])
 }
 return celdas.get(k)
}
// Tramos a menos de 45 m: borde es la distancia al borde de la calzada, negativa adentro; lado, positiva a la derecha.
export function tramos(x,z){
 const l=[],i=round(x/256),j=round((z+115)/256)
 for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(const [cm,,nombre,r,unica] of vias(i+a,j+b))for(let k=1;k<r.length;k++){
  const [px,pz,qx,qz]=[...r[k-1],...r[k]].map(v=>v/10),L=hypot(qx-px,qz-pz)
  if(!L)continue
  const u=(qx-px)/L,v=(qz-pz)/L,t=max(0,min(L,(x-px)*u+(z-pz)*v)),ex=px+t*u,ez=pz+t*v,d=hypot(x-ex,z-ez)
  if(d<45)l.push({ancho:cm/100,nombre,unica:!!unica,u,v,ex,ez,borde:d-cm/100,lado:(x-px)*-v+(z-pz)*u})
 }
 return l.sort((a,b)=>a.borde-b.borde)
}
function calzadas(c,x,z){
 const texto=c.donde.join(' '),lista=[]
 const lenta=/LEN/i.test(texto),rapida=/R[AÁ]P/i.test(texto),avenida=/^A[VU]/.test(texto)
 let sentidos=Object.keys(SENTIDOS).filter(s=>texto.includes(s))
 // Sin sentido en la dirección vigila los dos.
 if(!sentidos.length)sentidos=['N-S','S-N']
 for(const s of sentidos){
  const [su,sv]=SENTIDOS[s],deEste=[]
  for(const t of tramos(x,z)){
   const k=t.u*su+t.v*sv
   if(/^(Conector|Vía)/.test(t.nombre)||avenida&&/^Calle/.test(t.nombre)||Math.abs(k)<.3||t.unica&&k<0)continue
   // En una calle de doble sentido se vigila hacia donde dice la dirección.
   const m=k<0?-1:1
   deEste.push({...t,u:t.u*m,v:t.v*m,lado:t.lado*m})
  }
  // La calzada rápida va por el separador: la cámara queda a su derecha.
  const una=rapida&&!lenta?deEste.find(t=>t.lado>0):deEste[0]
  if(!una||una.borde>14)throw Error('Sin calzada: '+texto)
  const elegidas=[una]
  // Un poste entre la lenta y la rápida, sin decir cuál, vigila las dos.
  if(lenta===rapida)for(const t of deEste)if(t.nombre===una.nombre&&t.unica&&t.borde<CERCA&&elegidas.every(o=>Math.abs(o.lado-t.lado)>5))elegidas.push(t)
  lista.push(...elegidas)
 }
 return lista
}
function poste(x,z){
 for(let r=0;r<12;r+=.25)for(let k=0,n=r?24:1;k<n;k++){
  const X=x+r*cos(2*PI*k/n),Z=z+r*sin(2*PI*k/n)
  if((tramos(X,Z)[0]?.borde??9)>=RETIRO)return [X,Z]
 }
 throw Error('Sin sitio para el poste')
}
const r1=v=>+v.toFixed(1),r3=v=>+v.toFixed(3)
export function ubicar(){
 return JSON.parse(readFileSync(new URL('camaras.json',import.meta.url))).map(c=>{
  const n=(c.lat-4.6771797)*110585,e=(c.lon+74.0526848)*110954,x=-.4579*n+.889*e,z=-.889*n-.4579*e
  const [X,Z]=poste(x,z),l=calzadas(c,x,z)
  return {donde:c.donde[0],corrido:hypot(X-x,Z-z),fila:[r1(X),r1(Z),c.limite,l.map(t=>[r1(t.ex),r1(t.ez),r3(t.u),r3(t.v),t.ancho])]}
 })
}
export const texto=l=>`// Generado por source/fotomultas/generar.mjs. No editar a mano.
// Postes de fotodetección: [x, z, límite en km/h, calzadas que vigila]. Cada calzada: [x, z] del eje frente al poste, sentido
// de los carros [u, v] y distancia del eje al borde. Datos de la Secretaría Distrital de Movilidad, CC BY 4.0 (CREDITS.md).
export const CAMARAS=[
${l.map(q=>JSON.stringify(q.fila)+', // '+q.donde).join('\n')}
]
`
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const l=ubicar()
 writeFileSync(new URL('dist/fotomultasDatos.js',RAIZ),texto(l))
 console.log(l.length,'postes; el que más se corrió,',max(...l.map(q=>q.corrido)).toFixed(1),'m')
}
