import { useMemo, useLayoutEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { PlayerCharacter, type PlayerPose } from './player-character'
type Point = {x:number;z:number}
const crowd=[
  {avatar:'kenney-medium',skinId:'skater-masculine',shirtColor:'#2f6fb0'},{avatar:'kenney-feminine',skinId:'skater-feminine',shirtColor:'#1f7a5c'},
  {avatar:'kenney-medium',skinId:'adventurer',shirtColor:'#8fb3dd'},{avatar:'kenney-feminine',skinId:'cyborg-feminine',shirtColor:'#d99a26'},
  {avatar:'kenney-large',skinId:'criminal-masculine',shirtColor:'#4a7fb5'},{avatar:'kenney-feminine',skinId:'skater-feminine',shirtColor:'#b5452f'},
  {avatar:'kenney-large',skinId:'skater-masculine',shirtColor:'#b8322a'},{avatar:'kenney-medium',skinId:'adventurer',shirtColor:'#e6e2d8'},
] as const
export function CampusPedestrians({spawn,fits,height,vehicle}:{
  spawn:Point;fits:(x:number,z:number)=>boolean;height:(x:number,z:number)=>number;
  vehicle:{current:Point|null}
}){
  const agents=useMemo(()=>Array.from({length:8},(_,i)=>({
    pose:{current:{x:0,y:-100,z:0,yaw:0,speed:0} as PlayerPose},
    home:{x:0,z:0}, timer:0, heading:i*2.4, seed:i+1
  })),[])
  useLayoutEffect(()=>{
    // Preserve live agents across render-driven callback changes.
    const occupied:Point[]=agents.filter(a=>a.pose.current.y>=-20&&fits(a.pose.current.x,a.pose.current.z)).map(a=>({x:a.pose.current.x,z:a.pose.current.z}))
    agents.forEach((a,i)=>{
      const p=a.pose.current
      if(p.y>=-20&&fits(p.x,p.z)){p.y=height(p.x,p.z);return}
      a.pose.current.y=-100
      for(let j=0;j<48;j++){
        const angle=(i*7+j)*2.399963, radius=9+(j%5)*4
        const x=spawn.x+Math.sin(angle)*radius,z=spawn.z+Math.cos(angle)*radius
        if(!fits(x,z)||occupied.some(p=>Math.hypot(p.x-x,p.z-z)<2))continue
        a.home={x,z};occupied.push(a.home)
        a.pose.current={x,y:height(x,z),z,yaw:angle,speed:0}
        a.timer=i*.3;break
      }
    })
  },[agents,spawn.x,spawn.z,fits,height])
  useFrame((_,delta)=>{
    const dt=Math.min(.05,delta)
    for(const a of agents){
      const p=a.pose.current;if(p.y< -20)continue
      a.timer-=dt
      const car=vehicle.current
      const nearCar=car&&Math.hypot(car.x-p.x,car.z-p.z)<3
      if(nearCar&&car)a.heading=Math.atan2(p.x-car.x,p.z-car.z)
      else if(Math.hypot(p.x-a.home.x,p.z-a.home.z)>12)a.heading=Math.atan2(a.home.x-p.x,a.home.z-p.z)
      else if(a.timer<=0){a.seed=(a.seed*1664525+1013904223)>>>0;a.heading+=(a.seed/4294967296-.5)*2.8;a.timer=2+a.seed/4294967296*4}
      const turn=Math.atan2(Math.sin(a.heading-p.yaw),Math.cos(a.heading-p.yaw))
      p.yaw+=Math.max(-3*dt,Math.min(3*dt,turn))
      const speed=nearCar?1.8:1.15
      const x=p.x+Math.sin(p.yaw)*speed*dt,z=p.z+Math.cos(p.yaw)*speed*dt
      const clear=agents.every(b=>b===a||b.pose.current.y< -20||Math.hypot(b.pose.current.x-x,b.pose.current.z-z)>.8)
      if(fits(x,z)&&clear&&(!car||Math.hypot(car.x-x,car.z-z)>1.8)){p.x=x;p.z=z;p.y=height(x,z);p.speed=speed}
      else{p.speed=0;a.heading=p.yaw+1.7;a.timer=1}
    }
  })
  return <>{agents.map((a,i)=><PlayerCharacter key={i} pose={a.pose} {...crowd[i%crowd.length]}/>)}</>
}
