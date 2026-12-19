import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree, useLoader } from '@react-three/fiber'
import {
  Box3, Mesh, Matrix4, MeshStandardMaterial, PointLight, BufferGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, OrthographicCamera,
  MOUSE, Path, Shape, ShapeGeometry, TOUCH, Vector2, Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { asphaltRelief, asphaltTileM, groundTileM, PilotLandscape, Planting, terrainTextures, type LandscapeData } from './landscape-scene'
import { CampusDrive, type DriveControls, type DriveReport } from './drive-scene'
import type { DriveRoad } from './drive-model'
import { StreetLight } from './street-light'
import { CampusExterior, ExteriorFallback, type BuildingModel } from './campus-exterior'

function MorningSky() {
  const sky=useRef<import('three').Mesh>(null)
  useFrame(({camera})=>sky.current?.position.copy(camera.position))
  return <mesh ref={sky} frustumCulled={false} renderOrder={-1000}><sphereGeometry args={[450,32,16]}/><shaderMaterial side={1} depthWrite={false} vertexShader={`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`} fragmentShader={`varying vec3 vDir;void main(){vec3 d=normalize(vDir);float h=max(d.y,0.);vec3 c=mix(vec3(.77,.86,.94),vec3(.18,.43,.76),pow(h,.55));float sun=max(dot(d,normalize(vec3(-.5,.65,-.4))),0.);c+=vec3(.18,.13,.06)*pow(sun,18.);gl_FragColor=vec4(c,1.);}`}/></mesh>
}
function SunsetSky() {
  const sky = useRef<import('three').Mesh>(null)
  useFrame(({camera})=>sky.current?.position.copy(camera.position))
  const uniforms=useMemo(()=>({sunDirection:{value:new Vector3(-120,48,-70).normalize()}}),[])
  return <mesh ref={sky} frustumCulled={false} renderOrder={-1000}>
    <sphereGeometry args={[450,48,24]}/>
    <shaderMaterial side={1} depthWrite={false} uniforms={uniforms}
      vertexShader={`varying vec3 vDirection; void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`}
      fragmentShader={`varying vec3 vDirection; uniform vec3 sunDirection;
        void main(){
          vec3 d=normalize(vDirection); float h=max(d.y,0.0);
          float a=max(dot(d,sunDirection),0.0);
          vec3 sky=mix(vec3(0.98,0.72,0.43),vec3(0.32,0.52,0.78),smoothstep(0.0,0.62,h));
          sky=mix(sky,vec3(0.18,0.35,0.62),smoothstep(0.45,1.0,h));
          sky+=vec3(0.42,0.19,0.045)*pow(a,12.0)*exp(-h*2.0);
          sky+=vec3(1.0,0.62,0.22)*pow(a,180.0)*0.55;
          sky=mix(sky,vec3(1.0,0.87,0.56),smoothstep(0.99986,0.99996,a));
          gl_FragColor=vec4(sky,1.0);
          #include <colorspace_fragment>
        }`}/>
  </mesh>
}
export type Point = [number, number]
type Polygon = Point[][]
export type MapView = 'aerial' | 'plan' | 'landscape' | 'drive'
export interface Place {
  id: string
  name: string
  position: Point
  reference: string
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


function ParkedCollegeBuses({data}:{data:CampusData}) {
  const positions=useMemo(()=>{
    const anchor=data.landmarks.find(p=>p.id==='node/5147015166'||/mechanical/i.test(p.name))
    if(!anchor)return []
    const inside=(x:number,z:number,ring:Point[])=>{
      let yes=false
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [a,b]=ring[i],[c,d]=ring[j]
        if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes
      }
      return yes
    }
    const nearRoute=(x:number,z:number)=>{
      return data.routes.some(r=>r.lines.some(line=>line.slice(1).some(([bx,bz],i)=>{
        const [ax,az]=line[i],dx=bx-ax,dz=bz-az
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)))
        return Math.hypot(x-ax-t*dx,z-az-t*dz)<r.widthM/2+3
      })))
    }
    const result:Point[]=[]
    for(let row=0;row<5&&result.length<8;row++)for(let col=0;col<11&&result.length<8;col++){
      const x=anchor.position[0]+(col-5)*4.1,z=anchor.position[1]-56-row*14
      const samples=[-3,-1.5,0,1.5,3].flatMap(a=>[-8,-5.7,-2.8,0,2.8,5.7,8].map(b=>[x+a,z+b]))
      const clear = samples.every(([a,b]) => {
        if (!inside(a,b,data.boundary.ring) || nearRoute(a,b)) return false
        if (data.buildings.some(building => building.polygons.some(p => inside(a,b,p[0])) || (building.model && inside(a,b,building.model.envelope)))) return false
        if (data.areas.some(area => area.category === 'water' && area.polygons.some(p => inside(a,b,p[0])))) return false
        return true
      })
      if (clear) result.push([x,z])
    }
    return result
  },[data])
  return <Suspense fallback={null}><CollegeBusModels positions={positions}/></Suspense>
}
function CollegeBusModels({positions}:{positions:Point[]}){
  const asset=useLoader(GLTFLoader,import.meta.env.BASE_URL+'vehicles/school-bus.glb')
  const model=useMemo(()=>{
    const root=asset.scene.clone(true)
    root.updateMatrixWorld(true)
    const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3())
    const turn=size.x>size.z
    const scale=10.5/Math.max(size.x,size.z)
    const transform=new Matrix4().makeRotationY(turn?Math.PI/2:0).multiply(new Matrix4().makeScale(scale,scale,scale)).multiply(new Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z))
    const parts:{geometry:Mesh['geometry'];material:Mesh['material'];matrix:Matrix4}[]=[]
    const yellow=new MeshStandardMaterial({color:'#efbd20',roughness:.48})
    const rubber=new MeshStandardMaterial({color:'#222222',roughness:.9})
    const glass=new MeshStandardMaterial({color:'#293f49',roughness:.25,metalness:.15})
    root.traverse(node=>{
      if(!(node instanceof Mesh))return
      const wheel=/wheel/i.test(node.name+' '+node.parent?.name)
      const windowPart=/SchoolBus_1$/.test(node.name)
      parts.push({geometry:node.geometry,material:wheel?rubber:windowPart?glass:yellow,matrix:transform.clone().multiply(node.matrixWorld)})
    })
    return parts
  },[asset])
  return <>{model.map((part,i)=><instancedMesh key={i} args={[part.geometry,part.material,positions.length]} castShadow receiveShadow ref={mesh=>{if(!mesh)return;positions.forEach(([x,z],j)=>mesh.setMatrixAt(j,new Matrix4().makeTranslation(x,.22,z).multiply(part.matrix)));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere()}}/>)}</>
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

export function CampusScene({ data, view, focus, reset, onZoom, driveControls, onDriveReport, driveDestination, lighting = 'day' }: {
  data: CampusData
  view: MapView
  focus?: Place
  reset: number
  onZoom: (zoom: number) => void
  driveControls: RefObject<DriveControls>
  onDriveReport: (report: DriveReport) => void
  driveDestination?: Point
  lighting?: 'day' | 'sunset' | 'night'
}) {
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
          <CampusDrive data={data} destination={driveDestination} controls={driveControls}
            night={night} reset={reset} onReport={onDriveReport} onZoom={onZoom} />
        </Suspense>
      ) : <MapControls {...{ data, view, focus, reset, onZoom }} />}
      <color attach="background" args={[night ? '#101c38' : sunset ? '#d99a7d' : driving ? '#dcecff' : '#ffffff']} />
      {driving && !night && !sunset && <MorningSky/>}
      {driving && sunset && <><SunsetSky/><fogExp2 attach="fog" args={['#e6c6a0',0.0011]}/></>}
      <hemisphereLight args={night ? ['#849fdf','#343b4c',0.65] : sunset ? ['#d3e1ff','#a99b78',1.35] : driving ? ['#d9e9ff', '#82916a', 1.55]
        : landscape ? ['#e9f2ff', '#798864', 1.9] : ['#fff8e7', '#859382', 1.8]} />
      {night ? <directionalLight position={[70,100,-80]} color="#a9c5ff" intensity={0.65}/> : sunset ? <directionalLight position={[-120,48,-70]} color="#ffdb9e" intensity={3.0} castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-160} shadow-camera-right={160} shadow-camera-top={160} shadow-camera-bottom={-160} shadow-camera-near={1} shadow-camera-far={420} shadow-normalBias={0.08}/> : driving ? <StreetLight /> : landscape ? (
        <directionalLight position={[-92, 155, -68]} color="#fff3d9" intensity={2.55}
          castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-136} shadow-camera-right={136}
          shadow-camera-top={136} shadow-camera-bottom={-136} shadow-camera-near={10} shadow-camera-far={380}
          shadow-normalBias={0.13} />
      ) : (
        <directionalLight position={[-530, 900, -320]} color="#fff3dd" intensity={2.25}
          castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-1050} shadow-camera-right={1050}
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
      {geometry.divided?.map(({kind,mesh})=><mesh key={kind} geometry={mesh} position-y={kind==='median'?.59:kind==='sidewalk'?.47:.45} receiveShadow><meshStandardMaterial color={kind==='sidewalk'?'#bdb8ad':kind==='median'?'#56733c':'#71964e'} roughness={.95} side={DoubleSide}/></mesh>)}

      {geometry.buildings.map(({ id, mesh, confidence, model }) => {
        const massing = (
          <mesh key={id} geometry={mesh} castShadow receiveShadow position-y={0.4} dispose={null}>
            <meshStandardMaterial color={landscape ? '#c9c4ae' : mapColors[confidence]} roughness={0.94} />
          </mesh>
        )
        return model && view !== 'plan' ? (
          <ExteriorFallback key={id} fallback={massing}>
            <Suspense fallback={massing}><CampusExterior placement={model} /></Suspense>
          </ExteriorFallback>
        ) : massing
      })}
      <mesh geometry={geometry.boundary} position-y={0.62}>
        <meshBasicMaterial color={mapColors.boundary} side={DoubleSide} />
      </mesh>
      {night && <CampusNightLights data={data} />}
      {landscape && <PilotLandscape data={data.landscape} street={driving} night={night} />}
      {view !== 'plan' && <ParkedCollegeBuses data={data} />}
      {view !== 'plan' && <Planting plants={data.landscape.campusVegetation} compact />}
      {view !== 'plan' && <Planting plants={data.landscape.park.vegetation} compact dense />}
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
