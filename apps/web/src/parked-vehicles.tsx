import { Suspense, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { Box3, Group, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
const base='/vehicles/'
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
 const root=new Group(), model=source.clone(true);root.add(model)
 const size=new Box3().setFromObject(model).getSize(new Vector3())
 if(size.x>size.z)model.rotation.y+=Math.PI/2
 const box=new Box3().setFromObject(model), extent=box.getSize(new Vector3()),center=box.getCenter(new Vector3())
 const scale=length/Math.max(.001,extent.z)
 model.position.sub(new Vector3(center.x,box.min.y,center.z))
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
export function ParkedVehicles({spawn,fits,height}:{spawn:{x:number;z:number};fits:(x:number,z:number)=>boolean;height:(x:number,z:number)=>number}){
 const spots=useMemo(()=>{
 const result:{path:string;length:number;x:number;y:number;z:number;yaw:number}[]=[]
 for(const [path,length] of models){
  for(let i=0;i<120;i++){
   const yaw=i*2.399963,radius=15+Math.floor(i/12)*7,x=spawn.x+Math.sin(yaw)*radius,z=spawn.z+Math.cos(yaw)*radius
   if(result.some(p=>Math.hypot(p.x-x,p.z-z)<(p.length+length)/2+2))continue
   if(![-1,0,1].every(a=>[-1,0,1].every(b=>fits(x+a*1.3,z+b*length/2))))continue
   result.push({path,length,x,y:height(x,z),z,yaw:0});break
  }
 }return result
 },[spawn.x,spawn.z,fits,height])
 return <>{spots.map(p=><group key={p.path} position={[p.x,p.y,p.z]} rotation={[0,p.yaw,0]}><Suspense fallback={null}>{p.path.endsWith('.obj')?<Obj path={p.path} length={p.length}/>:<Glb path={p.path} length={p.length}/>}</Suspense></group>)}</>
}
