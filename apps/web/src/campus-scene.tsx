import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AnimationMixer, Box3, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PointLight, Sprite, SRGBColorSpace, TextureLoader, Vector3, type ShaderMaterial,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { LandscapeData } from './landscape-scene'
import { World } from './world/world'
import { DroneCamera } from './world/drone'
import { CampusDrive, type DriveControls, type DriveReport } from './drive-scene'
import type { DriveRoad } from './drive-model'
import type { BuildingModel } from './campus-exterior'
import type { MultiplayerManager } from './multiplayer/network'
import { RemotePlayers } from './multiplayer/remote-players'

function FountainJets({animated,night}:{animated:boolean;night:boolean}){
  const material=useRef<ShaderMaterial>(null)
  const uniforms=useMemo(()=>({
    time:{value:0},
    tint:{value:night?new Vector3(.45,.67,.88):new Vector3(.77,.91,1)},
    pixelRatio:{value:1},
  }),[night])
  const particles=useMemo(()=>{
    const positions:number[]=[],seeds:number[]=[]
    for(let jet=0;jet<24;jet++)for(let i=0;i<34;i++){
      positions.push(0,0,0)
      seeds.push(jet,(i+((jet*13)%17)/17)/34,((i*37+jet*17)%101)/101)
    }
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(positions,3))
    g.setAttribute('seed',new Float32BufferAttribute(seeds,3))
    return g
  },[])
  useEffect(()=>()=>particles.dispose(),[particles])
  useFrame(({clock,gl})=>{
    if(!material.current)return
    material.current.uniforms.time.value=animated?clock.elapsedTime:0
    material.current.uniforms.pixelRatio.value=gl.getPixelRatio()
  })
  return <points geometry={particles} frustumCulled={false}>
    <shaderMaterial ref={material} transparent depthWrite={false} uniforms={uniforms}
      vertexShader={`attribute vec3 seed;uniform float time;uniform float pixelRatio;varying float opacity;
      void main(){
        float central=1.-step(.5,seed.x);
        float splash=step(20.5,seed.x);
        float angle=(seed.x-1.)*6.283185/20.;
        float t=fract(seed.y+time*(1.28+central*.3+splash*.55));
        float spread=(seed.z-.5)*.16;
        angle+=spread*t+splash*seed.z*6.283185;
        // Start at the modeled bowl lip and accelerate into the basin.
        float r=.79+.44*t+spread*t;
        float h=1.59*(1.-t*t)+.04*t;
        r=mix(r,.08+.17*t+spread,central);
        h=mix(h,2.15+.45*4.*t*(1.-t),central);
        r=mix(r,1.23+.32*t+spread,splash);
        h=mix(h,.019+.19*4.*t*(1.-t)*(0.55+seed.z),splash);
        vec3 p=vec3(cos(angle)*r,h,sin(angle)*r);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((10.+9.*seed.z)*pixelRatio/max(1.,-mv.z),1.,4.);
        opacity=(.41+.54*seed.z)*smoothstep(0.,.042,t)*(1.-smoothstep(.88,1.,t));
      }`}
      fragmentShader={`uniform vec3 tint;varying float opacity;void main(){
        float r=length(gl_PointCoord-.5);
        float a=(1.-smoothstep(.15,.5,r))*opacity;
        gl_FragColor=vec4(tint,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}/>
  </points>
}
function FountainWater({model,animated,night,sunset}:{model:BuildingModel;animated:boolean;night:boolean;sunset:boolean}) {
  const material=useRef<ShaderMaterial>(null)
  const uniforms=useMemo(()=>({
    time:{value:0},
    skyTint:{value:night?new Vector3(.08,.15,.27):sunset?new Vector3(.83,.65,.43):new Vector3(.48,.68,.83)},
    waterTint:{value:night?new Vector3(.009,.041,.082):new Vector3(.014,.19,.36)},
  }),[night,sunset])
  useFrame(({clock})=>{
    if(material.current)material.current.uniforms.time.value=animated?clock.elapsedTime:0
  })
  return <group position={[model.center[0],.17,model.center[1]]} rotation-y={model.yaw} scale={model.scale}>
    <mesh position={[-model.pivot[0],.528-model.pivot[1],-model.pivot[2]]} rotation-x={-Math.PI/2}>
      <circleGeometry args={[3.42,96]}/>
      <shaderMaterial ref={material} uniforms={uniforms}
        vertexShader={`varying vec2 p; varying vec3 world; void main(){p=position.xy;world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`}
        fragmentShader={`uniform float time;uniform vec3 skyTint;uniform vec3 waterTint;varying vec2 p;varying vec3 world;
          void main(){
            float r=length(p);
            float impact=abs(r-1.23);
            float rings=sin(impact*27.-time*6.)*exp(-impact*1.9);
            float crossWave=sin(p.x*12.+p.y*7.+time*1.8)+.66*cos(p.y*17.-p.x*3.-time*1.3);
            vec3 n=normalize(vec3(.024*crossWave+.027*rings,1.,.025*cos(p.y*12.+p.x*7.-time)+.028*rings));
            vec3 v=normalize(cameraPosition-world);
            float fresnel=.055+.43*pow(1.-max(dot(n,v),0.),3.);
            vec3 c=mix(waterTint,skyTint,fresnel);
            c+=vec3(.11,.22,.27)*smoothstep(.74,1.,rings)*.46;
            c+=vec3(.06,.13,.16)*smoothstep(1.32,1.62,crossWave)*.25;
            c=mix(c,waterTint*.68,smoothstep(2.85,3.42,r)*.54);
            gl_FragColor=vec4(c,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`}/>
    </mesh>
    <group position={[-model.pivot[0],.528-model.pivot[1],-model.pivot[2]]}>
      <FountainJets animated={animated} night={night}/>
    </group>
  </group>
}
export type Point = [number, number]
type Polygon = Point[][]
export type MapView = 'aerial' | 'plan' | 'landscape' | 'drive'
export interface Place {
  id: string
  name: string
  position: Point
  reference: string
  walkEntry?: { position: Point; yaw: number }
}
export interface CampusData {
  source: { attribution: string; licenseUrl: string; capturedAt: string; boundary: string }
  coordinates: { trueNorthClockwiseDeg: number }
  boundary: { status: 'candidate'; areaM2: number; bounds: [Point, Point]; ring: Point[] }
  terrain: { status: 'flat-placeholder' }
  buildings: { id: string; polygons: Polygon[]; model?: BuildingModel; height: {
    metres: number; confidence: 'osm-height' | 'estimated-from-levels' | 'unknown'
  } }[]
  routes: { id: string; kind: 'road' | 'path'; lines: Point[][]; widthM: number }[]
  areas: { id: string; category: 'pitch' | 'green' | 'water'; polygons: Polygon[] }[]
  landmarks: Place[]
  geoEvidence: {
    referencePoints: Place[]
    vegetation: { date: string; zoneCount: number; inventoryCount: number; reference: string }
  }
  scenicSpots: (Place & { model: BuildingModel; outline: Polygon[] })[]
  pilot: { id: string; name: string; sizeM: number; center: Point; ring: Point[]; reference: string;
    routes: { id: string; kind: 'road' | 'path'; access: string }[] }
  landscape: LandscapeData
  driveRoads: DriveRoad[]
  /** Filled in when the generated world loads: extra structures and every tree trunk. */
  solid?: Polygon[]
  trunks?: Point[]
  dividedRoad?: { median: Polygon[]; verge: Polygon[]; sidewalk: Polygon[]; trees: Point[] }
}

export const mapColors = {
  boundary: '#557060',
  roads: '#777a78',
  paths: '#aa9678',
  pitch: '#a5b87f',
  green: '#64883e',
  water: '#93b4b6',
  marker: '#295848',
  pilot: '#aa533c',
  'osm-height': '#438276',
  'estimated-from-levels': '#a4a086',
  unknown: '#c18165',
}

/** Fixed-size local light pool; fixtures are estimated from the aerial reference. */
function CampusNightLights({data}:{data:CampusData}){
  const lights=useRef<(PointLight|null)[]>([])
  const elapsed=useRef(1)
  const fixtures=useMemo(()=>{
    const result:{x:number;z:number;y:number;color:string;power:number;range:number}[]=[]
    for(const route of data.routes.filter(r=>r.kind==='road'&&r.widthM>=3))for(const line of route.lines){
      let next=12
      for(let i=1;i<line.length;i++){
        const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z,len=Math.hypot(dx,dz)
        if(len<.01)continue
        while(next<len){
          const side=route.widthM/2+1.1
          result.push({x:x+dx*next/len-dz/len*side,z:z+dz*next/len+dx/len*side,y:6,color:'#ffd29a',power:160,range:24})
          next+=24
        }
        next-=len
      }
    }
    const f=data.scenicSpots.find(p=>p.id==='water-fountain')
    if(f)for(const [x,z] of [[-15,-15],[15,-15],[-15,15],[15,15]])result.push({x:f.position[0]+x,z:f.position[1]+z,y:7,color:'#f5f6ff',power:260,range:32})
    return result
  },[data])
  useFrame(({camera},dt)=>{
    elapsed.current+=dt
    if(elapsed.current<.25)return
    elapsed.current=0
    const nearest=fixtures.map(f=>({f,d:Math.hypot(f.x-camera.position.x,f.z-camera.position.z)})).filter(p=>p.d<85).sort((a,b)=>a.d-b.d)
    lights.current.forEach((light,i)=>{
      if(!light)return
      const f=nearest[i]?.f
      light.intensity=f?f.power:0
      if(f){light.position.set(f.x,f.y,f.z);light.color.set(f.color);light.distance=f.range}
    })
  })
  return <>{Array.from({length:8},(_,i)=><pointLight key={i} ref={light=>{lights.current[i]=light}} intensity={0} decay={2}/>)}{fixtures.map((f,i)=><mesh key={i} position={[f.x,f.y,f.z]}><sphereGeometry args={[.12,6,4]}/><meshBasicMaterial color={f.color}/></mesh>)}</>
}

function CampusPedestrians({data,quality}:{data:CampusData;quality:'low'|'balanced'|'ultra'}){
  const base='/characters/kenney/'
  const model=useLoader(GLTFLoader,base+'models/character-medium.glb')
  const walk=useLoader(GLTFLoader,base+'animations/walk.glb')
  const skins=useLoader(TextureLoader,[base+'skins/skater-masculine.png',base+'skins/skater-feminine.png'])
  const actors=useMemo(()=>{
    const paths=data.routes.filter(r=>r.kind==='path').flatMap(r=>r.lines).map(line=>{
      const segments=line.slice(1).map((b,i)=>({a:line[i],b,length:Math.hypot(b[0]-line[i][0],b[1]-line[i][1])})).filter(s=>s.length>.1)
      return {segments,length:segments.reduce((n,s)=>n+s.length,0)}
    }).filter(p=>p.length>=12)
    const count=quality==='low'?4:quality==='ultra'?16:8
    if(!paths.length)return []
    return Array.from({length:count},(_,i)=>({path:paths[i%paths.length],offset:((i*37)%101)/101,speed:.85+(i%5)*.13,color:['#7588a6','#a36d5c','#e1c7a1','#607e71','#8c769b'][i%5]}))
  },[data,quality])
  const characters=useMemo(()=>{
    const materials=skins.map(map=>{map.flipY=false;map.colorSpace=SRGBColorSpace;map.needsUpdate=true;return new MeshStandardMaterial({map,roughness:.85})})
    const clip=walk.animations.find(a=>a.name==='Walk')
    const bounds=new Box3().setFromObject(model.scene)
    const scale=1.72/Math.max(.01,bounds.max.y-bounds.min.y)
    return {materials,instances:actors.map((actor,i)=>{
      const scene=cloneSkeleton(model.scene)
      scene.traverse(node=>{if(node instanceof Mesh){node.material=materials[i%materials.length];node.frustumCulled=false}})
      const mixer=new AnimationMixer(scene)
      if(clip){const action=mixer.clipAction(clip);action.play();action.time=i*.17;action.timeScale=actor.speed/1.1}
      return {scene,mixer,scale,offset:-bounds.min.y*scale}
    })}
  },[actors,model,walk,skins])
  useEffect(()=>()=>{characters.instances.forEach(({mixer,scene})=>{mixer.stopAllAction();mixer.uncacheRoot(scene)});characters.materials.forEach(m=>m.dispose())},[characters])
  const refs=useRef<(Group|null)[]>([])
  useFrame(({clock,camera},dt)=>{
    actors.forEach((actor,i)=>{
      const g=refs.current[i];if(!g)return
      const {path,offset,speed}=actor
      const progress=(clock.elapsedTime*speed+offset*path.length*2)%(path.length*2)
      const reverse=progress>path.length
      let distance=reverse?path.length*2-progress:progress
      let segment=path.segments[path.segments.length-1]
      for(const candidate of path.segments){segment=candidate;if(distance<=candidate.length)break;distance-=candidate.length}
      const t=Math.max(0,Math.min(1,distance/segment.length))
      const x=segment.a[0]+(segment.b[0]-segment.a[0])*t,z=segment.a[1]+(segment.b[1]-segment.a[1])*t
      g.visible=Math.hypot(camera.position.x-x,camera.position.z-z)<(quality==='low'?30:55)
      if(!g.visible)return
      g.position.set(x,.21,z)
      g.rotation.y=Math.atan2(segment.b[0]-segment.a[0],segment.b[1]-segment.a[1])+(reverse?Math.PI:0)
      characters.instances[i].mixer.update(Math.min(dt,.1))
    })
  })
  return <>{characters.instances.map(({scene,scale,offset},i)=><group key={i} ref={g=>{refs.current[i]=g}} visible={false}>
    <group scale={scale} position={[0,offset,0]}><primitive object={scene} dispose={null}/></group>
  </group>)}</>
}

function WorldLocationLabels({data}:{data:CampusData}){
  const labels=useMemo(()=>{
    const places=Array.from(new Map([...data.landmarks,...data.scenicSpots].map(p=>[p.id,p])).values())
    return places.map(p=>{
      const canvas=document.createElement('canvas')
      canvas.width=768;canvas.height=128
      const ctx=canvas.getContext('2d')!
      ctx.font='600 38px system-ui'
      const w=Math.min(744,Math.ceil(ctx.measureText(p.name).width)+72)
      ctx.fillStyle='rgba(255,255,255,.94)'
      ctx.beginPath();ctx.roundRect((768-w)/2,12,w,92,28);ctx.fill()
      ctx.fillStyle='#7661a4';ctx.beginPath();ctx.arc((768-w)/2+27,58,7,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#252333';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.fillText(p.name,396,58,w-64)
      const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace
      const building=data.buildings.find(b=>b.id===p.id)
      const y=building?Math.max(4,building.height.metres+2):p.id==='clock-tower'?19:5
      return {p,texture,y}
    })
  },[data])
  const sprites=useRef<(Sprite|null)[]>([])
  const tick=useRef(0)
  useEffect(()=>()=>labels.forEach(l=>l.texture.dispose()),[labels])
  useFrame(({camera},dt)=>{
    tick.current+=dt
    if(tick.current<.15)return
    tick.current=0
    const candidates=labels.map((l,i)=>({i,d:Math.hypot(camera.position.x-l.p.position[0],camera.position.z-l.p.position[1])})).filter(l=>l.d<95).sort((a,b)=>a.d-b.d).slice(0,4)
    const visible=new Set(candidates.map(c=>c.i))
    sprites.current.forEach((sprite,i)=>{
      if(!sprite)return
      sprite.visible=visible.has(i)
      if(sprite.visible){
        const d=candidates.find(c=>c.i===i)!.d
        const width=Math.max(5,Math.min(15,d*.15))
        sprite.scale.set(width,width/6,1)
      }
    })
  })
  return <>{labels.map(({p,texture,y},i)=><sprite key={p.id} ref={node=>{sprites.current[i]=node}} position={[p.position[0],y,p.position[1]]} visible={false}><spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false}/></sprite>)}</>
}

export function CampusScene({ data, view, focus, reset, onZoom, driveControls, onDriveReport, driveDestination, walkEntry, lighting = 'day', quality = 'balanced', multiplayer, remotePlayers = [], onSelectPlayer, onReady, onRide }: {
  data: CampusData
  view: MapView
  focus?: Place
  reset: number
  onZoom: (zoom: number) => void
  driveControls: RefObject<DriveControls>
  onDriveReport: (report: DriveReport) => void
  driveDestination?: Point
  walkEntry?: Place['walkEntry']
  lighting?: 'day' | 'sunset' | 'night'
  quality?: 'low' | 'balanced' | 'ultra'
  multiplayer?: MultiplayerManager
  remotePlayers?: {
    id: string
    name: string
    avatar: import('./multiplayer/types').AvatarId
    skin: import('./multiplayer/types').KenneySkinId
    shirtColor: string
    carColor: string
  }[]
  onSelectPlayer?: (id: string) => void
  onReady?: () => void
  onRide?: (ride: import('./rides').RideId) => void
}) {
  const driving = view === 'drive'
  const night = lighting === 'night'
  const sunset = lighting === 'sunset'
  const fountain = data.scenicSpots.find(({ id }) => id === 'water-fountain')
  const tower = data.scenicSpots.find(({ id }) => id === 'clock-tower')
  return (
    <>
      <World data={data} lighting={lighting} quality={quality} street={driving} onReady={onReady} />
      {driving ? (
        <Suspense fallback={null}>
          <CampusDrive data={data} destination={driveDestination} walkEntry={walkEntry} controls={driveControls}
            night={night} quality={quality} onRide={onRide} reset={reset} onReport={onDriveReport} onZoom={onZoom} multiplayer={multiplayer} />
        </Suspense>
      ) : <DroneCamera {...{ view, focus, reset, onZoom }} />}
      {multiplayer && view !== 'plan' && remotePlayers.length > 0 && (
        <RemotePlayers manager={multiplayer} players={remotePlayers} onSelectPlayer={onSelectPlayer} />
      )}
      {fountain && <FountainWater model={fountain.model} animated night={night} sunset={sunset} />}
      {night && driving && <CampusNightLights data={data} />}
      {night && tower && [[13, 0], [-13, 0], [0, 13], [0, -13]].map(([x, z], i) => (
        <pointLight key={i} position={[tower.position[0] + x, 4.4, tower.position[1] + z]} color="#ffe6bf" intensity={520} distance={46} decay={1.9} />
      ))}
      {driving && quality !== 'low' && <WorldLocationLabels data={data} />}
      {driving && <Suspense fallback={null}><CampusPedestrians data={data} quality={quality} /></Suspense>}
    </>
  )
}
