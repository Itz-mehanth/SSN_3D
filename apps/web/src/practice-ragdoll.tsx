import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, Mesh, Vector3 } from 'three'
import { createRagdoll, stepRagdoll } from './ragdoll-model'
import type { PlayerPose } from './player-character'

export function PracticeRagdoll({pose, reaction}: {pose:RefObject<PlayerPose>; reaction:RefObject<{health:number;recovery:number}>}) {
  const root=useRef<Group>(null)
  const body=useRef(createRagdoll())
  const active=useRef(false)
  const limbs=useRef<(Mesh|null)[]>([])
  const head=useRef<Mesh>(null)
  const direction=useRef(new Vector3())
  const up=useRef(new Vector3(0,1,0))
  useFrame((_,dt)=>{
    const p=pose.current,r=reaction.current,g=root.current
    if(!g||!p||!r)return
    const enabled=p.y>-20&&r.health===0&&r.recovery>.55
    g.visible=enabled
    if(!enabled){active.current=false;return}
    if(!active.current){body.current=createRagdoll();active.current=true
      for(const j of body.current.joints)j.previous.z=j.z-.004*j.y
    }
    stepRagdoll(body.current,dt)
    g.position.set(p.x,p.y-.14*Math.min(1,Math.max(0,(2-r.recovery)/.28)),p.z)
    g.rotation.y=p.yaw
    const {joints,links}=body.current
    head.current?.position.set(joints[0].x,joints[0].y,joints[0].z)
    links.slice(0,14).forEach((link,i)=>{
      const m=limbs.current[i];if(!m)return
      const a=joints[link.a],b=joints[link.b]
      m.position.set((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2)
      const d=direction.current.set(b.x-a.x,b.y-a.y,b.z-a.z)
      const length=d.length()
      if(length>1e-6)m.quaternion.setFromUnitVectors(up.current,d.normalize())
      m.scale.y=length
    })
  })
  return <group ref={root} visible={false}>
    <mesh ref={head}><sphereGeometry args={[.13,12,8]}/><meshStandardMaterial color="#b98460"/></mesh>
    {Array.from({length:14},(_,i)=><mesh key={i} ref={m=>{limbs.current[i]=m}}><cylinderGeometry args={[i===1?.19:.075,i===1?.19:.075,1,8]}/><meshStandardMaterial color={i<8?"#42677d":"#303a49"}/></mesh>)}
  </group>
}
