import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree, useLoader } from '@react-three/fiber'
import {
  AnimationMixer, Box3, Mesh, MeshStandardMaterial, TextureLoader, Group, CanvasTexture, SRGBColorSpace, Sprite, PointLight, BufferGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, OrthographicCamera,
  MOUSE, Path, Shape, ShapeGeometry, TOUCH, Vector2, Vector3, type ShaderMaterial,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { asphaltRelief, asphaltTileM, dividedRoadSurfaceY, groundTileM, PilotLandscape, Planting, terrainTextures, type LandscapeData } from './landscape-scene'
import { CampusDrive, type DriveControls, type DriveReport } from './drive-scene'
import type { DriveRoad } from './drive-model'
import { StreetLight } from './street-light'
import { CampusExterior, ExteriorFallback, type BuildingModel } from './campus-exterior'
import type { MultiplayerManager } from './multiplayer/network'
import { RemotePlayers } from './multiplayer/remote-players'

function GoldenHourLight({shadowSize}:{shadowSize:number}) {
  const light=useRef<import('three').DirectionalLight>(null)
  useFrame(({camera})=>{
    if(!light.current)return
    const x=Math.round(camera.position.x), z=Math.round(camera.position.z)
    light.current.position.set(x-75,48,z-44)
    light.current.target.position.set(x,0,z)
    light.current.target.updateMatrixWorld()
  })
  return <directionalLight ref={light} position={[-75,48,-44]} color="#ffe1b2" intensity={2.65}
    castShadow shadow-mapSize={[shadowSize,shadowSize]} shadow-camera-left={-42} shadow-camera-right={42}
    shadow-camera-top={42} shadow-camera-bottom={-42} shadow-camera-near={1} shadow-camera-far={180}
    shadow-normalBias={0.045} shadow-bias={-0.0001}/>
}
function SunsetSky({low=false}:{low?:boolean}) {
  const sky = useRef<import('three').Mesh>(null)
  useFrame(({camera,clock})=>{sky.current?.position.copy(camera.position);uniforms.time.value=clock.elapsedTime})
  const uniforms=useMemo(()=>({sunDirection:{value:new Vector3(-75,48,-44).normalize()},time:{value:0},cloudDetail:{value:low?0:1}}),[low])
  return <mesh ref={sky} frustumCulled={false} renderOrder={-1000}>
    <sphereGeometry args={[450,48,24]}/>
    <shaderMaterial side={1} depthWrite={false} uniforms={uniforms}
      vertexShader={`varying vec3 vDirection; void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`}
      fragmentShader={`varying vec3 vDirection; uniform vec3 sunDirection; uniform float time; uniform float cloudDetail;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float v=.55*noise(p);p=p*2.03+17.;v+=.27*noise(p);p=p*2.07+11.;v+=.12*noise(p);if(cloudDetail>.5)v+=.06*noise(p*2.11);return v;}
        void main(){
          vec3 d=normalize(vDirection); float h=max(d.y,0.0);
          float a=max(dot(d,sunDirection),0.0);
          vec3 sky=mix(vec3(0.91,0.73,0.52),vec3(0.30,0.52,0.79),smoothstep(0.0,0.62,h));
          sky=mix(sky,vec3(0.15,0.32,0.62),smoothstep(0.45,1.0,h));
          sky+=vec3(0.42,0.19,0.045)*pow(a,12.0)*exp(-h*2.0);
          sky+=vec3(1.0,0.62,0.22)*pow(a,180.0)*0.55;
          sky=mix(sky,vec3(1.0,0.87,0.56),smoothstep(0.99986,0.99996,a));
          vec2 uv=d.xz/max(.12,d.y)*1.8+vec2(time*.004,time*.0015);
          float density=fbm(uv);
          float mask=smoothstep(.48,.68,density)*smoothstep(.07,.23,h)*(1.-smoothstep(.78,1.,h));
          float edge=fbm(uv+sunDirection.xz*.13);
          float lit=smoothstep(-.07,.08,density-edge);
          vec3 cloud=mix(vec3(.48,.52,.62),vec3(.98,.82,.64),lit);
          cloud=mix(cloud,vec3(1.,.68,.38),pow(a,5.)*.48);
          sky=mix(sky,cloud,mask*.83);
          gl_FragColor=vec4(sky,1.0);
          #include <colorspace_fragment>
        }`}/>
  </mesh>
}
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

function shapeFor([outer, ...holes]: Polygon) {
  const vectors = (ring: Point[]) => ring.slice(0, -1).map(([x, z]) => new Vector2(x, -z))
  const shape = new Shape(vectors(outer))
  shape.holes = holes.map((ring) => new Path(vectors(ring)))
  return shape
}

function stripGeometry(lines: Point[][], width: number) {
  const vertices = []
  const half = width / 2
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const length = Math.hypot(bx - ax, bz - az)
      if (!length) continue
      const dx = half * (bz - az) / length
      const dz = half * (ax - bx) / length
      vertices.push(ax + dx, 0, az + dz, ax - dx, 0, az - dz, bx + dx, 0, bz + dz,
        bx + dx, 0, bz + dz, ax - dx, 0, az - dz, bx - dx, 0, bz - dz)
    }
    for (const [x, z] of line) {
      for (let side = 0; side < 8; side++) {
        const a = side * Math.PI / 4
        const b = (side + 1) * Math.PI / 4
        vertices.push(x, 0, z, x + half * Math.cos(a), 0, z + half * Math.sin(a),
          x + half * Math.cos(b), 0, z + half * Math.sin(b))
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  return geometry
}

function worldUvs(mesh: BufferGeometry, tileM: number) {
  const positions = mesh.getAttribute('position')
  const uv = new Float32Array(positions.count * 2)
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getX(i) / tileM
    uv[i * 2 + 1] = positions.getZ(i) / tileM
  }
  mesh.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return mesh
}

function MapControls({ data, view, focus, reset, onZoom }: {
  data: CampusData
  view: MapView
  focus?: Place
  reset: number
  onZoom: (zoom: number) => void
}) {
  const { camera, gl, invalidate, size } = useThree()
  useLayoutEffect(() => {
    if (!(camera instanceof OrthographicCamera)) return
    const landscape = view === 'landscape'
    const { bounds: [[minX, maxX], [minZ, maxZ]] } = data.boundary
    const spot = landscape && data.scenicSpots.find(({ id }) => id === focus?.id)
    const parkFocus = landscape && focus?.id === data.landscape.park.id
    const spotSpan = spot && (spot.id === 'clock-tower' ? 88 : 50)
    const spanX = parkFocus ? 335 : spotSpan || (landscape ? 150 : focus ? 210 : maxX - minX)
    const spanZ = parkFocus ? 118 : spotSpan ? spotSpan * 0.9 : landscape ? 132 : focus ? 210 : maxZ - minZ
    const [pilotX, pilotZ] = data.pilot.center
    const [x, z] = landscape && !spot && !parkFocus ? [pilotX - 15, pilotZ - 28]
      : focus?.position ?? [(minX + maxX) / 2, (minZ + maxZ) / 2]
    const zoom = Math.min(size.width / (spanX * 1.14), size.height / (spanZ * 1.26))
    const minZoom = landscape ? zoom * 0.58 : Math.min(size.width / (maxX - minX), size.height / (maxZ - minZ)) * 0.55
    const maxLandscapePolar = Math.PI * 0.41
    camera.zoom = zoom
    if (landscape) {
      // Orthographic scale is controlled by zoom. Keep the near plane above the visible
      // ground even after zooming out and orbiting toward the horizon.
      const halfHeight = size.height / (2 * minZoom)
      const distance = Math.max(850, (halfHeight + 85) / Math.cos(maxLandscapePolar))
      const angle = parkFocus ? new Vector3(0, 165, 85) : new Vector3(-128, 113, -124)
      camera.position.copy(angle.setLength(distance)).add(new Vector3(x, 0, z))
    }
    else camera.position.set(x, view === 'aerial' ? 1120 : 1300, z + (view === 'aerial' ? 630 : 0.1))
    camera.updateProjectionMatrix()

    const controls = new OrbitControls(camera, gl.domElement)
    controls.target.copy(new Vector3(x, 0, z))
    controls.enableRotate = landscape
    controls.zoomToCursor = true
    controls.mouseButtons = { LEFT: landscape ? MOUSE.ROTATE : MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
    controls.touches = { ONE: landscape ? TOUCH.ROTATE : TOUCH.PAN, TWO: TOUCH.DOLLY_PAN }
    controls.maxPolarAngle = landscape ? maxLandscapePolar : Math.PI
    controls.minZoom = minZoom
    controls.maxZoom = landscape ? zoom * 3.2 : Math.max(4, zoom)
    const changed = () => {
      onZoom(camera.zoom)
      invalidate()
    }
    controls.update()
    controls.addEventListener('change', changed)
    changed()
    return () => controls.dispose()
  }, [camera, data, focus, gl, invalidate, onZoom, reset, size.width, size.height, view])
  return null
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
      g.position.set(x,.48,z)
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

export function CampusScene({ data, view, focus, reset, onZoom, driveControls, onDriveReport, driveDestination, walkEntry, lighting = 'day', quality = 'balanced', multiplayer, remotePlayers = [], onSelectPlayer }: {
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
}) {
  const shadowSize=quality==='ultra'?2048:1024
  const driving = view === 'drive'
  const landscape = view === 'landscape' || driving
  const night = view !== 'plan' && lighting === 'night'
  const sunset = view !== 'plan' && lighting === 'sunset'
  const streetPavement = useMemo(() => view !== 'plan' ? terrainTextures('asphalt') : undefined, [view])
  const sportsTurf = useMemo(() => view !== 'plan' ? terrainTextures('lawn') : undefined, [view])
  const roadsideGround = useMemo(() => view !== 'plan' ? terrainTextures('lawn') : undefined, [view])
  useEffect(() => () => {
    for (const surface of [streetPavement, roadsideGround, sportsTurf]) {
      if (surface) for (const texture of Object.values(surface)) texture.dispose()
    }
  }, [streetPavement, roadsideGround, sportsTurf])
  const geometry = useMemo(() => {
    const ground = worldUvs(new ShapeGeometry(shapeFor([data.boundary.ring])).rotateX(-Math.PI / 2), groundTileM)
    const boundary = stripGeometry([data.boundary.ring], 2.5)
    const pilot = stripGeometry([data.pilot.ring], 2)
    const pilotBuilding = data.buildings.find(({ id }) => id === data.pilot.id)
    const pilotRoof = pilotBuilding && {
      height: pilotBuilding.height.metres + 0.6,
      mesh: stripGeometry(pilotBuilding.polygons.flat(), 0.8),
    }
    const areas = data.areas.map(({ id, polygons, category }) => ({
      id, category, mesh: worldUvs(new ShapeGeometry(polygons.map(shapeFor)).rotateX(-Math.PI / 2), groundTileM),
    }))
    const scenicSpots = data.scenicSpots.map(({ id, outline, model }) => ({
      id, model, mesh: new ShapeGeometry(outline.map(shapeFor)).rotateX(-Math.PI / 2),
    }))
    const parkPaths = new ShapeGeometry(data.landscape.park.paths.map(shapeFor)).rotateX(-Math.PI / 2)
    const widths = new Map<string, { width: number; kind: 'road' | 'path'; lines: Point[][] }>()
    for (const route of data.routes) {
      const key = `${route.kind}:${route.widthM}`
      const entry = widths.get(key) ?? { width: route.widthM, kind: route.kind, lines: [] }
      entry.lines.push(...route.lines)
      widths.set(key, entry)
    }
    const routes = [...widths].map(([key, { width, kind, lines }]) => {
      const mesh = worldUvs(stripGeometry(lines, width), asphaltTileM)
      mesh.computeVertexNormals()
      return { key, width, kind, mesh }
    })
    const buildings = data.buildings.map(({ id, polygons, height, model }) => ({
      id, confidence: height.confidence, model,
      mesh: new ExtrudeGeometry(polygons.map(shapeFor), { depth: height.metres, bevelEnabled: false })
        .rotateX(-Math.PI / 2),
    }))
    const divided = data.dividedRoad && (['median','verge','sidewalk'] as const).map(kind=>({kind,mesh:new ShapeGeometry(data.dividedRoad![kind].map(shapeFor)).rotateX(-Math.PI/2)}))
    return { ground, boundary, pilot, pilotRoof, scenicSpots, parkPaths, areas, routes, buildings, divided }
  }, [data])

  useEffect(() => () => {
    geometry.ground.dispose()
    geometry.boundary.dispose()
    geometry.pilot.dispose()
    geometry.pilotRoof?.mesh.dispose()
    geometry.parkPaths.dispose()
    geometry.divided?.forEach(({mesh})=>mesh.dispose())
    for (const { mesh } of [...geometry.scenicSpots, ...geometry.areas, ...geometry.routes, ...geometry.buildings]) mesh.dispose()
  }, [geometry])

  return (
    <>
      {driving ? (
        <Suspense fallback={null}>
          <CampusDrive data={data} destination={driveDestination} walkEntry={walkEntry} controls={driveControls}
            night={night} reset={reset} onReport={onDriveReport} onZoom={onZoom} multiplayer={multiplayer} />
        </Suspense>
      ) : <MapControls {...{ data, view, focus, reset, onZoom }} />}
      {multiplayer && view !== 'plan' && remotePlayers.length > 0 && (
        <RemotePlayers manager={multiplayer} players={remotePlayers} onSelectPlayer={onSelectPlayer} />
      )}
      <color attach="background" args={[!driving ? '#ffffff' : night ? '#101c38' : sunset ? '#d99a7d' : '#dcecff']} />
      {driving && sunset && <><SunsetSky low={quality==='low'}/><fogExp2 attach="fog" args={['#e4d1b5',0.00135]}/></>}
      <hemisphereLight args={night ? ['#849fdf','#343b4c',0.65] : sunset ? ['#c9dcff','#8c926d',1.15] : driving ? ['#d9e9ff', '#82916a', 1.3]
        : landscape ? ['#e9f2ff', '#798864', 1.9] : ['#fff8e7', '#859382', 1.8]} />
      {night ? <directionalLight position={[70,100,-80]} color="#a9c5ff" intensity={0.65}/> : sunset && driving ? <GoldenHourLight key={shadowSize} shadowSize={shadowSize}/> : sunset ? <directionalLight position={[-120,48,-70]} color="#ffe1b2" intensity={2.65} castShadow shadow-mapSize={[shadowSize,shadowSize]} shadow-camera-left={-160} shadow-camera-right={160} shadow-camera-top={160} shadow-camera-bottom={-160} shadow-camera-near={1} shadow-camera-far={420} shadow-normalBias={0.08}/> : driving ? <StreetLight key={shadowSize} shadowSize={shadowSize}/> : landscape ? (
        <directionalLight position={[-92, 155, -68]} color="#fff3d9" intensity={2.55}
          castShadow shadow-mapSize={[shadowSize,shadowSize]} shadow-camera-left={-136} shadow-camera-right={136}
          shadow-camera-top={136} shadow-camera-bottom={-136} shadow-camera-near={10} shadow-camera-far={380}
          shadow-normalBias={0.13} />
      ) : (
        <directionalLight position={[-530, 900, -320]} color="#fff3dd" intensity={2.25}
          castShadow shadow-mapSize={[shadowSize,shadowSize]} shadow-camera-left={-1050} shadow-camera-right={1050}
          shadow-camera-top={730} shadow-camera-bottom={-730} shadow-camera-near={50} shadow-camera-far={2000}
          shadow-normalBias={0.45} />
      )}
      <mesh geometry={geometry.ground} receiveShadow>
        <meshStandardMaterial color={roadsideGround ? '#fff' : landscape ? '#64883e' : '#64883e'}
          map={roadsideGround?.map} roughnessMap={roadsideGround?.roughnessMap} bumpMap={roadsideGround?.bumpMap} bumpScale={.015} roughness={1} />
      </mesh>
      {geometry.areas.map(({ id, category, mesh }) => (
        <mesh key={id} geometry={mesh} position-y={0.16} receiveShadow={category === 'pitch' || category === 'green'}>
          {(category === 'pitch' || category === 'green') && sportsTurf ? (
            <meshStandardMaterial map={sportsTurf.map} roughnessMap={sportsTurf.roughnessMap} roughness={1} />
          ) : <meshBasicMaterial color={night ? (category==='water'?'#233955':'#26382e') : mapColors[category]} />}
        </mesh>
      ))}
      {geometry.scenicSpots.map(({ id, mesh, model }) => view === 'plan' ? (
        <mesh key={id} geometry={mesh} position-y={0.17}><meshBasicMaterial color={mapColors.green} /></mesh>
      ) : (
        <ExteriorFallback key={id} fallback={null}>
          <Suspense fallback={null}><CampusExterior placement={model} /></Suspense>
          {id === 'water-fountain' && <FountainWater model={model} animated={driving} night={night} sunset={sunset}/>}
          {night && id === 'clock-tower' && <group position={[model.center[0],0.6,model.center[1]]}>
            {[[9,0],[-9,0],[0,9],[0,-9]].map(([x,z],i)=><pointLight key={i} position={[x,8,z]} color="#f5f3ff" intensity={220} distance={38} decay={2}/>)}
          </group>}
        </ExteriorFallback>
      ))}
      {geometry.routes.map(({ key, kind, mesh }) => (
        <mesh key={key} geometry={mesh} position-y={kind === 'path' ? 0.38 : driving ? 0.435 : 0.28} receiveShadow={driving}>
          {streetPavement && kind === 'road'
            ? <meshStandardMaterial {...streetPavement} bumpScale={asphaltRelief} roughness={1} side={DoubleSide} />
            : <meshBasicMaterial color={night ? '#39424b' : kind === 'path' ? mapColors.paths : mapColors.roads} side={DoubleSide} />}
        </mesh>
      ))}
      {geometry.divided?.map(({kind,mesh})=><mesh key={kind} geometry={mesh} position-y={dividedRoadSurfaceY[kind]} receiveShadow><meshStandardMaterial color={kind==='sidewalk'?'#bdb8ad':kind==='median'?'#56733c':'#71964e'} roughness={.95} side={DoubleSide}/></mesh>)}

      {geometry.buildings.map(({ id, mesh, confidence, model }) => {
        const massing = (
          <mesh key={id} geometry={mesh} castShadow receiveShadow position-y={0.4} dispose={null}>
            <meshStandardMaterial color={landscape ? '#c9c4ae' : mapColors[confidence]} roughness={0.94} />
          </mesh>
        )
        return model && view !== 'plan' ? (
          <ExteriorFallback key={id} fallback={massing}>
            <Suspense fallback={massing}><CampusExterior placement={model} night={night} /></Suspense>
          </ExteriorFallback>
        ) : massing
      })}
      <mesh geometry={geometry.boundary} position-y={0.62}>
        <meshBasicMaterial color={mapColors.boundary} side={DoubleSide} />
      </mesh>
      {night && <CampusNightLights data={data} />}
      {driving && quality!=='low' && <WorldLocationLabels data={data}/>}
      {driving && <Suspense fallback={null}><CampusPedestrians data={data} quality={quality}/></Suspense>}
      {landscape && <PilotLandscape data={data.landscape} street={driving} night={night} low={quality==='low'} />}
      {view !== 'plan' && <Planting plants={data.landscape.campusVegetation} compact low={quality==='low'} />}
      {view !== 'plan' && <Planting plants={data.landscape.park.vegetation} compact dense low={quality==='low'} />}
      {view === 'aerial' && <mesh geometry={geometry.parkPaths} position-y={0.46}>
        <meshBasicMaterial color={mapColors.roads} />
      </mesh>}
      {!landscape && <mesh geometry={geometry.pilot} position-y={0.64} renderOrder={4}>
        <meshBasicMaterial color={mapColors.pilot} side={DoubleSide} depthTest={false} depthWrite={false} />
      </mesh>}
      {!landscape && focus?.id === data.pilot.id && geometry.pilotRoof && (
        <mesh geometry={geometry.pilotRoof.mesh} position-y={geometry.pilotRoof.height} renderOrder={4}>
          <meshBasicMaterial color={mapColors.pilot} side={DoubleSide} />
        </mesh>
      )}
      {!landscape && data.landmarks.map(({ id, position: [x, z] }) => (
        <mesh key={id} position={[x, 28, z]} rotation-x={-Math.PI / 2} renderOrder={3}>
          <circleGeometry args={[focus?.id === id ? 7 : 4.7, 20]} />
          <meshBasicMaterial color={mapColors.marker} depthTest={false} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}
