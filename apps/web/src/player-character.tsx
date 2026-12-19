import { Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Group, AnimationMixer, Box3, Vector3, Mesh, MeshStandardMaterial, MeshPhongMaterial } from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

export interface PlayerPose {
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  airborne?: boolean
  seated?: boolean
}

const skin = '#b98460'
const shirt = '#42677d'
const trousers = '#303a49'
const shoes = '#e3e5df'

function Capsule({ radius, length, color, y = 0 }: { radius: number; length: number; color: string; y?: number }) {
  return <mesh position={[0,y,0]} castShadow receiveShadow>
    <capsuleGeometry args={[radius,length,5,10]} />
    <meshStandardMaterial color={color} roughness={0.85} />
  </mesh>
}

function PrimitiveCharacter({ pose, shirtColor = shirt }: { pose: RefObject<PlayerPose>; shirtColor?: string }) {
  const root = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const leftArm = useRef<Group>(null)
  const rightArm = useRef<Group>(null)
  const leftLeg = useRef<Group>(null)
  const rightLeg = useRef<Group>(null)
  const leftKnee = useRef<Group>(null)
  const rightKnee = useRef<Group>(null)
  const phase = useRef(0)
  const blend = useRef(0)
  useFrame((_, delta) => {
    const p = pose.current
    if (!p || !root.current) return
    const dt = Math.min(delta, 0.05)
    root.current.position.set(p.x,p.y,p.z)
    root.current.rotation.y = p.yaw
    const moving = Math.min(1,Math.abs(p.speed)/1.8)
    blend.current += (moving-blend.current)*(1-Math.exp(-dt*12))
    phase.current += dt * Math.min(15, Math.abs(p.speed)*3.5)
    const stride = Math.sin(phase.current)*blend.current*(p.speed>2.5?0.85:0.48)
    const swing = p.seated ? 0 : p.airborne ? -0.35 : stride
    if (leftLeg.current) leftLeg.current.rotation.x = p.seated ? -1.4 : swing
    if (rightLeg.current) rightLeg.current.rotation.x = p.seated ? -1.4 : -swing
    if (leftKnee.current) leftKnee.current.rotation.x = p.seated ? 1.45 : Math.max(0,-stride)*0.9
    if (rightKnee.current) rightKnee.current.rotation.x = p.seated ? 1.45 : Math.max(0,stride)*0.9
    if (leftArm.current) leftArm.current.rotation.x = p.seated ? -0.8 : -swing*0.8
    if (rightArm.current) rightArm.current.rotation.x = p.seated ? -0.8 : swing*0.8
    if (torso.current) {
      torso.current.position.y = p.seated ? -0.32 : Math.abs(Math.sin(phase.current))*blend.current*0.025
      torso.current.rotation.x = p.speed>2.5 ? 0.12 : 0
    }
  })
  return <group ref={root}>
    <group ref={torso}>
      <mesh position={[0,1.19,0]} castShadow><boxGeometry args={[0.36,0.43,0.22]}/><meshStandardMaterial color={shirtColor} roughness={0.9}/></mesh>
      <Capsule radius={0.065} length={0.06} color={skin} y={1.45}/>
      <mesh position={[0,1.61,0]} castShadow><sphereGeometry args={[0.115,16,12]}/><meshStandardMaterial color={skin}/></mesh>
      <mesh position={[0,1.675,-0.012]} castShadow><sphereGeometry args={[0.118,16,10,0,Math.PI*2,0,Math.PI*0.56]}/><meshStandardMaterial color="#28221f"/></mesh>
      <mesh position={[0,1.22,-0.17]} castShadow><boxGeometry args={[0.28,0.36,0.15]}/><meshStandardMaterial color="#253e36" roughness={0.95}/></mesh>
      {[-1,1].map(side=><group key={side} ref={side<0?leftArm:rightArm} position={[side*0.23,1.37,0]}>
        <Capsule radius={0.072} length={0.13} color={shirtColor} y={-0.09}/>
        <Capsule radius={0.052} length={0.23} color={skin} y={-0.29}/>
      </group>)}
    </group>
    {[-1,1].map(side=><group key={side} ref={side<0?leftLeg:rightLeg} position={[side*0.095,0.96,0]}>
      <Capsule radius={0.083} length={0.31} color={trousers} y={-0.21}/>
      <group ref={side<0?leftKnee:rightKnee} position={[0,-0.43,0]}>
        <Capsule radius={0.067} length={0.32} color={trousers} y={-0.21}/>
        <mesh position={[0,-0.48,0.045]} castShadow><boxGeometry args={[0.15,0.10,0.25]}/><meshStandardMaterial color={shoes}/></mesh>
      </group>
    </group>)}
  </group>
}

function RiggedCharacter({pose, shirtColor}:{pose:RefObject<PlayerPose>; shirtColor?: string}) {
  const source=useLoader(FBXLoader, `${import.meta.env.BASE_URL}characters/Casual_Hoodie.fbx`)
  const root=useRef<Group>(null)
  const {model,mixer,clips}=useMemo(()=>{
    const model=clone(source)
    model.updateMatrixWorld(true)
    const box=new Box3().setFromObject(model), size=box.getSize(new Vector3()), center=box.getCenter(new Vector3())
    const scale=1.75/Math.max(.001,size.y)
    model.scale.multiplyScalar(scale)
    model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale)
    model.traverse(o=>{
      if(!(o instanceof Mesh))return
      o.castShadow=true;o.receiveShadow=true
      const materials=Array.isArray(o.material)?o.material:[o.material]
      const adjusted=materials.map(original=>{
        const m=original.clone()
        if(m instanceof MeshPhongMaterial){m.shininess=4;m.specular.setScalar(.035)}
        if(m instanceof MeshStandardMaterial){m.roughness=.88;m.metalness=0}
        if(shirtColor && /shirt|hoodie|top|torso|body/i.test(o.name + ' ' + m.name) && 'color' in m){
          m.color.set(shirtColor).lerp(m.color, 0.35)
        }
        return m
      })
      o.material=Array.isArray(o.material)?adjusted:adjusted[0]
    })
    const mixer=new AnimationMixer(model)
    const clips=source.animations.map(clip=>{
      const copy=clip.clone()
      // Gameplay owns translation; keep locomotion in place.
      copy.tracks=copy.tracks.filter(t=>!(/(?:hips|pelvis|root).*\.position$/i.test(t.name)))
      return copy
    })
    return {model,mixer,clips}
  },[source, shirtColor])
  const current=useRef<ReturnType<AnimationMixer['clipAction']>|null>(null)
  useEffect(()=>()=>{mixer.stopAllAction();mixer.uncacheRoot(model)},[mixer,model])
  useFrame((_,dt)=>{
    const p=pose.current;if(!root.current)return
    root.current.position.set(p.x,p.y,p.z);root.current.rotation.y=p.yaw
    const match=(re:RegExp)=>clips.find(c=>re.test(c.name))
    const idle=match(/(?:^|[|_: ])idle[ _-]*neutral$/i)??match(/(?:^|[|_: ])neutral[ _-]*idle$/i)??match(/(?:^|[|_: ])idle$/i)??match(/idle.*neutral|neutral.*idle/i)
    const clip=p.seated?match(/sit|drive/i)??idle:p.airborne?match(/jump/i)??idle:p.speed>2.5?match(/(?:^|[|_ ])run$/i)??match(/run/i)??idle:p.speed>.15?match(/walk/i)??idle:idle
    if(clip){
      const next=mixer.clipAction(clip)
      if(current.current!==next){current.current?.fadeOut(.18);next.reset().fadeIn(.18).play();current.current=next}
    }
    if(!clip && current.current){current.current.stop();current.current=null;mixer.setTime(0)}
    mixer.update(Math.min(dt,.1))
  })
  return <group ref={root}><primitive object={model}/></group>
}

export function PlayerCharacter({pose, shirtColor}:{pose:RefObject<PlayerPose>; shirtColor?: string}) {
  const [available,setAvailable]=useState(false)
  useEffect(()=>{
    let live=true
    fetch(`${import.meta.env.BASE_URL}characters/Casual_Hoodie.fbx`,{method:'HEAD'}).then(r=>{
      if(live&&r.ok&&!r.headers.get('content-type')?.includes('text/html'))setAvailable(true)
    }).catch(()=>{})
    return()=>{live=false}
  },[])
  return available?<Suspense fallback={<PrimitiveCharacter pose={pose} shirtColor={shirtColor}/>}><RiggedCharacter pose={pose} shirtColor={shirtColor}/></Suspense>:<PrimitiveCharacter pose={pose} shirtColor={shirtColor}/>
}
