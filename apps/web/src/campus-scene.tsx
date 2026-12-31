import { type Lighting } from './world/clock'
import type { Fittings } from './world/seating'
import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AnimationMixer, Box3, CanvasTexture, Group, Mesh, MeshStandardMaterial, Sprite, SRGBColorSpace, TextureLoader,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { LandscapeData } from './landscape-scene'
import { litByLamps } from './world/night'
import { compactAssets, World } from './world/world'
import { Finishing } from './world/finish'
import { FountainWater } from './world/fountain'
import { DroneCamera } from './world/drone'
import type { MapDrag, Spot } from './world/map-move'
import { Reveal } from './world/reveal'
import { CampusDrive, type DriveControls, type DriveReport } from './drive-scene'
import type { DriveRoad } from './drive-model'
import type { BuildingModel } from './campus-exterior'
import type { MultiplayerManager } from './multiplayer/network'
import { RemotePlayers } from './multiplayer/remote-players'

export type Point = [number, number]
type Polygon = Point[][]
export type MapView = 'aerial' | 'plan' | 'landscape' | 'drive'
export interface Place {
  short?: string
  group?: string
  id: string
  name: string
  position: Point
  reference: string
  walkEntry?: { position: Point; yaw: number }
  /** Where to arrive by road, when that is not the nearest road to the place itself. */
  driveEntry?: Point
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
  places: (Place & { short: string; group: string; also?: string[] })[]
  placeGroups: { id: string; name: string }[]
  solid?: Polygon[]
  /** Seats, tables and shopkeepers at the food places. */
  fittings?: Fittings
  trunks?: Point[]
  /** How high the drone must be to pass over each building, in metres. */
  roofs?: { ring: Point[]; top: number }[]
  /** How high each building's walls reach. A place name behind them is hidden. */
  walls?: { ring: Point[]; top: number }[]
  /** Land inside a compound wall but outside the mapped campus edge. */
  grounds?: Point[][]
  dividedRoad?: { median: Polygon[]; verge: Polygon[]; sidewalk: Polygon[]; /** The part of the sidewalk that is brick; the rest is the lid of the drain. */ brick?: Polygon[]; trees: Point[] }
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
    const materials=skins.map(map=>{map.flipY=false;map.colorSpace=SRGBColorSpace;map.needsUpdate=true;return litByLamps(new MeshStandardMaterial({map,roughness:.85}))})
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
      const y=building?Math.max(4,building.height.metres+2):p.id==='clock-tower'?19:p.id==='detected/1062b44d-06cb'?6.6:5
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

export function CampusScene({ mapDrag, above, onSpot, data, view, focus, reset, onZoom, driveControls, onDriveReport, driveDestination, facing, walkEntry, lighting = 'day', quality = 'balanced', multiplayer, remotePlayers = [], onSelectPlayer, onReady, onRide, building, onBuildTick, onBuilt, goal }: {
  mapDrag?: MapDrag
  above?: boolean
  onSpot?: (spot?: Spot) => void
  goal?: Place
  building?: { rate: number; delay: number; skip: boolean } | null
  onBuildTick?: (t: number) => void
  onBuilt?: () => void
  data: CampusData
  view: MapView
  focus?: Place
  reset: number
  onZoom: (zoom: number) => void
  driveControls: RefObject<DriveControls>
  onDriveReport: (report: DriveReport) => void
  driveDestination?: Point
  facing?: Point
  walkEntry?: Place['walkEntry']
  lighting?: Lighting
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
  return (
    <>
      {quality !== 'low' && !compactAssets() && <Finishing high={quality === 'ultra'} idle={Boolean(building)} />}
      <World data={data} lighting={lighting} quality={quality} street={driving} onReady={onReady} />
      {driving ? (
        <Suspense fallback={null}>
          <CampusDrive data={data} destination={driveDestination} facing={facing} walkEntry={walkEntry} controls={driveControls}
            night={night} quality={quality} goal={goal} onRide={onRide} reset={reset} onReport={onDriveReport} onZoom={onZoom} multiplayer={multiplayer} />
        </Suspense>
      ) : <DroneCamera {...{ view, focus, reset, onZoom, above, onSpot }} drag={mapDrag} building={Boolean(building)} />}
      {building && !driving && <Reveal rate={building.rate} delay={building.delay} skip={building.skip} coarse={quality === 'low'} onTick={onBuildTick} onDone={() => onBuilt?.()} />}
      {multiplayer && view !== 'plan' && remotePlayers.length > 0 && (
        <RemotePlayers manager={multiplayer} players={remotePlayers} onSelectPlayer={onSelectPlayer} />
      )}
      {fountain && <FountainWater model={fountain.model} animated plain={quality === 'low' || compactAssets()} best={quality === 'ultra'} />}
      {driving && quality !== 'low' && <WorldLocationLabels data={data} />}
      {driving && <Suspense fallback={null}><CampusPedestrians data={data} quality={quality} /></Suspense>}
    </>
  )
}
