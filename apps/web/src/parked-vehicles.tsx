import { Component, Suspense, useMemo, type ReactNode } from 'react'
import { useLoader } from '@react-three/fiber'
import { Box3, Group, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
import type { CampusData, Point } from './campus-scene'
const base=`${import.meta.env.BASE_URL}vehicles/`
const models=[
 ['cars/NormalCar1.obj',4.5],['cars/NormalCar2.obj',4.5],['cars/SUV.obj',4.8],
 ['cars/SportsCar.obj',4.5],['cars/SportsCar2.obj',4.5],['cars/Taxi.obj',4.5],
 ['cars/CAR Model by Ignition Labs - 5zUWP5UsLg-.glb',4.8],
 ['motorcycles/Motorcycle by Poly by Google - dse64pqMKAR.glb',2.1],
 ['bicycles/Bicycle by Poly by Google - 19VoUuA2pcN.glb',1.8],
 ['buses/Bus by Poly by Google - 4CPpvEmrMoF.glb',10],
 ['buses/SCHOOL BUS by Kyle Li - 2_1dZHNPJqJ.glb',9],
 ['emergency/Ambulance by Poly by Google - 8NOFImgkI5N.glb',5.8]
] as const
function normalize(source:Object3D,length:number){
 const root=new Group(), pivot=new Group(), model=source.clone(true)
 root.add(pivot);pivot.add(model)
 let size=new Box3().setFromObject(pivot).getSize(new Vector3())
 // Rotate the parent in world-aligned axes, not the imported scene's local axes.
 if(size.y>Math.max(size.x,size.z)*1.25){
   if(size.x>size.z)pivot.rotation.z=Math.PI/2
   else pivot.rotation.x=-Math.PI/2
   pivot.updateMatrixWorld(true)
   size=new Box3().setFromObject(pivot).getSize(new Vector3())
 }
 if(size.x>size.z)pivot.rotateOnWorldAxis(new Vector3(0,1,0),Math.PI/2)
 pivot.updateMatrixWorld(true)
 const box=new Box3().setFromObject(pivot),extent=box.getSize(new Vector3()),center=box.getCenter(new Vector3())
 const scale=length/Math.max(.001,extent.x,extent.z)
 pivot.position.set(-center.x,-box.min.y,-center.z)
 root.scale.setScalar(scale)
 return root
}
function Glb({path,length}:{path:string;length:number}){
 const {scene}=useLoader(GLTFLoader,base+path)
 const model=useMemo(()=>normalize(scene,length),[scene,length])
 return <primitive object={model}/>
}
function Obj({path,length}:{path:string;length:number}){
 const materials=useLoader(MTLLoader,base+path.replace(/\.obj$/,'.mtl'))
 const source=useLoader(OBJLoader,base+path,loader=>{materials.preload();loader.setMaterials(materials)})
 const model=useMemo(()=>normalize(source,length),[source,length])
 return <primitive object={model}/>
}
function VehiclePlaceholder({length}:{length:number}){
 return <mesh position={[0,.55,0]}><boxGeometry args={[Math.min(2,length*.45),1.1,length]}/><meshStandardMaterial color="#e0a54b" wireframe /></mesh>
}
class VehicleBoundary extends Component<{children:ReactNode;length:number;path:string},{failed:boolean}>{
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(error:unknown){console.error('Vehicle asset failed:',this.props.path,error)}
 render(){return this.state.failed?<VehiclePlaceholder length={this.props.length}/>:this.props.children}
}
function inside(x:number,z:number,ring:Point[]){
 let hit=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[u,v]=ring[j]
  if((b>z)!==(v>z)&&x<(u-a)*(z-b)/(v-b)+a)hit=!hit
 }return hit
}
export function ParkedVehicles({spawn,fits,height,data}:{spawn:{x:number;z:number};fits:(x:number,z:number)=>boolean;height:(x:number,z:number)=>number;data:CampusData}){
 const spots=useMemo(()=>{
 const result:{path:string;length:number;x:number;y:number;z:number;yaw:number}[]=[]
 const paved=data.landscape.surfaces.filter(s=>s.kind==='paving').flatMap(s=>s.polygons)
 const fountain=data.scenicSpots.find(s=>s.id==='water-fountain')?.position
 const anchors:Point[]=[fountain??[spawn.x,spawn.z],[spawn.x,spawn.z]]
 const candidates:{x:number;z:number;yaw:number;zone:number;score:number}[]=[]
 for(let zone=0;zone<anchors.length;zone++){
  const [ax,az]=anchors[zone]
  for(let row=-12;row<=12;row++)for(let col=-18;col<=18;col++){
   const x=ax+col*3.6,z=az+row*12
   candidates.push({x,z,yaw:0,zone,score:Math.hypot(x-ax,z-az)})
  }
 }
 candidates.sort((a,b)=>a.score-b.score)
 for(const [index,[path,length]] of models.entries()){
  // Temporarily display only the motorcycle; retain the fleet assets for later.
  if(!path.startsWith('motorcycles/'))continue
  const zone=index<7?0:1
  const width=index===7||index===8?.9:2.6
  for(const p of candidates.filter(p=>p.zone===zone)){
   if(Math.hypot(p.x-spawn.x,p.z-spawn.z)<8)continue
   if(result.some(q=>Math.abs(q.x-p.x)<3.4&&Math.abs(q.z-p.z)<(q.length+length)/2+1.5))continue
   const samples=[-1,0,1].flatMap(a=>[-1,0,1].map(b=>[p.x+a*(width/2+.35),p.z+b*(length/2+.5)] as Point))
   if(!samples.every(([x,z])=>fits(x,z)&&paved.some(([outer,...holes])=>inside(x,z,outer)&&!holes.some(h=>inside(x,z,h)))))continue
   result.push({path,length,x:p.x,z:p.z,y:height(p.x,p.z),yaw:p.yaw});break
  }
 }
 return result
 },[spawn.x,spawn.z,fits,height,data])
 return <>{spots.map(p=><group key={p.path} position={[p.x,p.y,p.z]} rotation={[0,p.yaw,0]}><VehicleBoundary path={p.path} length={p.length}><Suspense fallback={<VehiclePlaceholder length={p.length}/>}>{p.path.endsWith('.obj')?<Obj path={p.path} length={p.length}/>:<Glb path={p.path} length={p.length}/>}</Suspense></VehicleBoundary></group>)}</>
}
