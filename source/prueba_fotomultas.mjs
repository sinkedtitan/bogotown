// node source/prueba_fotomultas.mjs
// Fotomultas: postes fuera del asfalto y sobre la calzada correcta, aviso antes de llegar, un comparendo por pasada, el valor
// en 0 no toca la plata y una estrella cada 11.
import assert from 'node:assert/strict'
import {mkdtemp,readFile,copyFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {RETIRO,texto,tramos,ubicar} from './fotomultas/generar.mjs'
const base=new URL('../dist/',import.meta.url),{sin,cos,atan2,hypot,abs}=Math

// Los datos: al día con el mapa, ningún poste en la calzada y cada una vigila una vía de verdad.
const l=ubicar()
assert.equal(await readFile(new URL('fotomultasDatos.js',base),'utf8'),texto(l),'cambió el mapa: node source/fotomultas/generar.mjs')
assert.equal(l.length,65)
for(const {donde,corrido,fila:[x,z,limite,vias]} of l){
 assert.ok(corrido<3,donde+' se corrió '+corrido)
 assert.ok(tramos(x,z)[0].borde>RETIRO-.1,donde+' en la calzada')
 assert.ok(limite===50||limite===30);assert.ok(vias.length)
 for(const [ex,ez,u,v,ancho] of vias){
  assert.ok(abs(hypot(u,v)-1)<.01&&hypot(ex-x,ez-z)<ancho+15,donde)
  // Una calzada de un sentido nunca se vigila al revés.
  assert.ok(tramos(ex,ez).some(t=>t.borde<0&&(t.unica?t.u*u+t.v*v:abs(t.u*u+t.v*v))>.95),donde)
 }
}
assert.equal(l.filter(q=>q.fila[2]===30).length,4)

const tmp=await mkdtemp(join(tmpdir(),'fotomultas-')),guardado={}
globalThis.localStorage={getItem:k=>guardado[k]??null,setItem:(k,v)=>{guardado[k]=String(v)}}
const plata=globalThis.__plata=[]
try{
 await Promise.all([copyFile(new URL('fotomultas.js',base),join(tmp,'fotomultas.js')),...Object.entries({
  'package.json':'{"type":"module"}',
  // Una vía al norte con límite de 50 y, a 60 m al oriente, otra al sur con límite de 30.
  'fotomultasDatos.js':'export const CAMARAS=[[1006,1000,50,[[1000,1000,0,-1,5]]],[1054,1000,30,[[1060,1000,0,1,5]]]]',
  'three.js':await readFile(new URL('three.module.min.js',base),'utf8').then(s=>s.replaceAll('./three.core.min.js',new URL('three.core.min.js',base).href)),
  'render.js':`import * as T from './three.js'
export {T}
export const scene=new T.Scene(),mats={solid:new T.MeshBasicMaterial()}
export class Batch{constructor(g){this.g=g;this.p=[]}
 face(m,p){for(let i=2;i<p.length;i++)this.p.push(...p[0],...p[i-1],...p[i])}
 box(m,c,x,y,z,w,h,d){this.face(m,[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]])}
 finish(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));this.g.add(new T.Mesh(g,mats.solid))}}`,
  'espacio.js':'export const solidos=new Set();export const solidoSuelto=(...a)=>{solidos.add(a);return ()=>solidos.delete(a)}',
  'arsenal.js':'export const arsenal={plata:9000,sumar:n=>globalThis.__plata.push(n)},pesos=n=>"$"+n',
  'idioma.js':'export const tr=(s,d={})=>s.replace(/\\{(\\w+)\\}/g,(m,k)=>d[k])'
 }).map(([n,s])=>writeFile(join(tmp,n),s))])
 const cargar=n=>import(pathToFileURL(join(tmp,n)))
 const {fotomultas,VALOR_COMPARENDO,COMPARENDOS_POR_ESTRELLA}=await cargar('fotomultas.js'),{solidos}=await cargar('espacio.js')
 assert.equal(VALOR_COMPARENDO,0);assert.equal(COMPARENDOS_POR_ESTRELLA,11)
 let dichos=[],crimenes=[],sala=false
 const crear=()=>fotomultas({altura:()=>0,say:s=>dichos.push(s),ley:{crimen:c=>crimenes.push(c)},enSala:()=>sala})
 let f=crear()
 // Recorre de z0 a z1 a v(z) km/h.
 function pasar(x,z0,z1,v,extra={}){
  dichos=[]
  const s=Math.sign(z1-z0),p={x,z:z0,a:s<0?0:Math.PI,v:0,seat:{},nivel:0,...extra}
  for(let t=0;t<60*90&&(z1-p.z)*s>0;t++){p.v=(typeof v==='function'?v(p.z):v)/3.6*(extra.reversa?-1:1);f.actualizar(1/60,p);p.z+=s*abs(p.v)/60}
  return dichos.join(' | ')
 }
 const aviso=n=>`Cámara de fotodetección · Límite ${n} km/h`,multa=/comparendo/i
 assert.equal(pasar(1000,1300,700,48),aviso(50))
 assert.equal(pasar(1000,1300,700,50),aviso(50),'justo en el límite no hay comparendo')
 assert.equal(pasar(1000,1300,700,72),aviso(50)+' | Te hicieron un comparendo: ibas a 72 km/h y el límite es 50. Llevas 1')
 assert.equal(pasar(1000,1300,700,z=>z<950?80:45).match(/comparendo/g)?.length,1,'acelerar a 50 m del poste')
 assert.doesNotMatch(pasar(1000,1300,700,z=>z<880?80:45),multa,'acelerar después de los 100 m')
 assert.doesNotMatch(pasar(1000,1300,700,z=>z>1010?80:45),multa,'frenar antes del poste')
 assert.equal(pasar(1000,700,1300,80),'','en contravía no vigila')
 assert.match(pasar(1060,700,1300,40),/límite es 30/);assert.doesNotMatch(pasar(1060,700,1300,28),multa)
 assert.equal(pasar(1020,1300,700,80),'','otra calle')
 for(const extra of [{seat:null},{seat:{avion:true}},{seat:{tipo:'bike',ride:true}},{nivel:6}])assert.equal(pasar(1000,1300,700,80,extra),'')
 assert.match(pasar(1000,1300,700,80,{seat:{tipo:'moto',ride:true}}),multa)
 assert.match(pasar(1000,1300,700,60,{reversa:true,a:Math.PI}),multa,'en reversa también')
 // Llegar por el mapa más allá del poste no es pasar.
 {dichos=[];const p={x:1000,z:1040,a:0,v:20,seat:{},nivel:0};f.actualizar(1,p);p.z=960;f.actualizar(1,p);f.actualizar(.02,p);assert.doesNotMatch(dichos.join(),multa)}
 // El contador se guarda; en el 11 sube una estrella, y en una sala no.
 let n=f.estado().total;assert.equal(+guardado['bogotown.comparendos'],n);assert.equal(n,5)
 solidos.clear();f=crear();assert.equal(f.estado().total,n)
 while(n<10){pasar(1000,1300,700,80);n++}
 assert.deepEqual(crimenes,[]);assert.match(pasar(1000,1300,700,80),/n\.º 11.*policía/);assert.deepEqual(crimenes,['comparendos'])
 for(let i=0;i<10;i++)pasar(1000,1300,700,80)
 assert.equal(crimenes.length,1);sala=true;assert.doesNotMatch(pasar(1000,1300,700,80),/policía/);assert.equal(crimenes.length,1)
 assert.deepEqual(plata,[],'con valor 0 no se toca la plata')
 // Se quitan al alejarse y el modelo es liviano.
 const {malla}=f.estado();assert.ok(malla.geometry.attributes.position.count/3<220,malla.geometry.attributes.position.count/3+' triángulos')
 assert.ok([...malla.geometry.attributes.position.array].every(Number.isFinite))
 f.actualizar(1,{x:9000,z:0,a:0,v:0,seat:null});assert.equal(f.estado().visibles,0);assert.equal(solidos.size,0)
 console.log('fotomultas: 65 postes,',malla.geometry.attributes.position.count/3,'triángulos')
}finally{await rm(tmp,{recursive:true,force:true})}
