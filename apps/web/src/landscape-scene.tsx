import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  Box3, CanvasTexture, Group, LOD, Mesh, Matrix4, BoxGeometry, SphereGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Object3D, Path, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LandscapeGrass, scatterSample } from './landscape-grass'
import type { Place, Point } from './campus-scene'

type PlantKind = 'palm' | 'broadleaf' | 'shrub'
type SurfaceKind = 'grooved' | 'asphalt' | 'paving' | 'kerb' | 'lawn'
type Polygon = Point[][]
interface Plant {
  id: string
  kind: PlantKind
  position: Point
  heightM: number
  crownM: number
  yaw: number
  baseY?: number
  species?: string
}
export interface LandscapeData {
  id: string
  pilotId: string
  contextRing: Point[]
  references: { id: string; label: string; url: string; evidence: string }[]
  surfaces: { kind: SurfaceKind; polygons: Polygon[] }[]
  vegetation: Plant[]
  campusVegetation: Plant[]
  fountainSouthPath?: { start: Point; end: Point; widthM: number }
  cdcLandingRadius?: number
  cdcPergola?: { start: Point; end: Point; widthM: number }
  corridorProps?: {
    signs: { id: string; label: string; position: Point; yaw: number }[]
    benches: { id: string; position: Point; yaw: number }[]
  }
  park: Place & { paths: Polygon[]; medians: Polygon[]; vegetation: Plant[] }
  grassPolygons: Polygon[]
  walkLandings?: { id: string; height: number; polygons: Polygon[] }[]
  pedestrianOnly?: Polygon[]
  /** Where a walk opens onto a road: the two ends of the dropped kerb. */
  walkMouths?: [number, number][][]
  /** The board at the fountain garden that opens the map when someone walks up to it. */
  mapBoard?: [number, number]
  routeIds: string[]
}

const tone: Record<SurfaceKind | 'soil', string> = {
  grooved: '#91877b',
  asphalt: '#686b69',
  paving: '#c9c4b8',
  kerb: '#d4d1c7',
  lawn: '#64883e',
  soil: '#b47d52',
}
const surfaceLevel: Record<SurfaceKind, number> = { grooved: 0.475, asphalt: 0.44, paving: 0.46, kerb: 0.44, lawn: 0.19 }
export const dividedRoadSurfaceY = { median: 0.36, sidewalk: 0.21, verge: 0.17 }
const plantKinds: PlantKind[] = ['palm', 'broadleaf', 'shrub']
const surfaceTileM: Record<SurfaceKind, number> = { grooved: 1.2, asphalt: 4.2, paving: 2.4, kerb: 3.6, lawn: 41 }
export const asphaltTileM = surfaceTileM.asphalt
export const groundTileM = surfaceTileM.lawn
export const asphaltRelief = 0.004

function tileNoise(x: number, z: number, cells: number) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const blend = (a: number, b: number, t: number) => a + (b - a) * t
  const random = (a: number, b: number) => {
    const hash = Math.imul(a % cells + 27, 374761393) ^ Math.imul(b % cells + 19, 668265263)
    return ((Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 16) & 65535) / 65535
  }
  const u = smooth(x - ix)
  const v = smooth(z - iz)
  return blend(blend(random(ix, iz), random(ix + 1, iz), u),
    blend(random(ix, iz + 1), random(ix + 1, iz + 1), u), v)
}

function surfaceTexture(texels: Uint8Array, size: number, color: boolean) {
  const texture = new DataTexture(texels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  if (color) texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

export function terrainTextures(kind: SurfaceKind | 'soil', park = false) {
  const size = kind === 'asphalt' || park ? 384 : kind === 'lawn' || kind === 'soil' || kind === 'grooved' ? 256 : 128
  const texels = new Uint8Array(size * size * 4)
  const heights = new Uint8Array(texels.length)
  const roughness = new Uint8Array(texels.length)
  const background = new Color(park ? '#c7b993' : tone[kind])
  const grout = new Color('#92918a')
  const grassSun = new Color('#8da64d')
  const grassShade = new Color('#426b36')
  const soilLight = new Color('#c8996b')
  const soilDark = new Color('#8e593e')
  const kerbYellow = new Color('#e6b72b')
  const kerbBlack = new Color('#292b29')
  const pixel = new Color()
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const grain = scatterSample(x, z)
      let relief = 0.5
      let rough = 0.87
      if (kind === 'grooved') {
        const tile = size/2
        const tx = Math.floor(x/tile), tz = Math.floor(z/tile)
        const u = x%tile, v = z%tile
        const edge = Math.min(u,v,tile-1-u,tile-1-v)
        const seam = edge < 1
        const rib = (tx+tz)%2===0 ? u : v
        const groove = edge > 2 && rib%6 < 2
        const wear = tileNoise(x*8/size,z*8/size,8)
        const tone = 0.91 + wear*0.08 + grain*0.06 + (tx-tz)*0.021
        pixel.copy(background).multiplyScalar(tone * (seam ? 0.64 : groove ? 0.83 : 1))
        relief = seam ? 0.27 : groove ? 0.43 : 0.60 + grain*0.08
        rough = 0.83 + wear*0.1
      } else if (kind === 'asphalt') {
        const patch = tileNoise(x * 6 / size, z * 6 / size, 6)
        const aggregate = tileNoise(x * 131 / size, z * 131 / size, 131)
        const dust = tileNoise(x * 28 / size, z * 28 / size, 28)
        const repaired = tileNoise(x * 3 / size, z * 3 / size, 3)
        const binder = 0.91 + aggregate * 0.18
        pixel.copy(background).multiplyScalar(binder * (0.86 + patch * 0.16 + dust * 0.12 + grain * 0.06))
        if (repaired > 0.73) pixel.multiplyScalar(0.96)
        relief = 0.32 + aggregate * 0.28 + grain * 0.18
        rough = 0.76 + dust * 0.21
      } else if (kind === 'paving') {
        const row = Math.floor(z / (park ? 24 : 16))
        const zig = park ? Math.round(4*Math.sin(z*Math.PI/12)) : 0
        const seam = park ? z%24<2 || (x+row%2*16+zig+384)%32<2 : z % 16 < 1 || (x + row % 2 * 16) % 32 < 1
        const tile = ((Math.floor((x + row % 2 * 16) / 32) * 7 + row * 3) % 5) / 5
        const mottling = tileNoise(x * 12 / size, z * 12 / size, 12)
        pixel.copy(seam ? grout : background).multiplyScalar(0.91 + tile * 0.12 + grain * 0.025 + mottling * 0.065)
        relief = seam ? 0.28 : 0.58 + grain * 0.08
        rough = 0.86 + mottling * 0.1
      } else if (kind === 'lawn' || kind === 'soil') {
        const patch = tileNoise(x * 7 / size, z * 7 / size, 7)
        const blades = tileNoise(x * 19 / size, z * 19 / size, 19)
        const fine = tileNoise(x * 83 / size, z * 83 / size, 83)
        const broad = tileNoise(x * 3 / size, z * 3 / size, 3)
        if (kind === 'lawn') {
          pixel.copy(background).lerp(grassShade, (1-broad)*0.32).lerp(grassSun, patch*0.30)
          pixel.multiplyScalar(0.88 + blades*0.15 + fine*0.10 + grain*0.035)
          relief = 0.38 + fine*0.25 + grain*0.12
        } else {
          pixel.copy(background).lerp(soilDark,(1-patch)*0.38).lerp(soilLight,broad*0.35)
          pixel.multiplyScalar(0.88 + fine*0.18 + grain*0.07)
          relief = 0.35 + fine*0.25 + grain*0.18
        }
        rough = 0.87 + patch * 0.1
      } else if (kind === 'kerb') {
        const wear = tileNoise(x * 14 / size, z * 14 / size, 14)
        const seam = x % 43 < 2 || z % 43 < 2
        pixel.copy(x < size / 2 ? kerbYellow : kerbBlack).lerp(background, wear > 0.78 ? 0.18 : 0.025).multiplyScalar((seam ? 0.88 : 1) * (0.86 + wear * 0.14 + grain * 0.06))
        relief = seam ? 0.27 : 0.63 + wear * 0.23
      } else {
        pixel.copy(background).multiplyScalar(0.89 + grain * 0.22)
      }
      pixel.convertLinearToSRGB()
      const i = (z * size + x) * 4
      texels[i] = Math.min(255, Math.round(pixel.r * 255))
      texels[i + 1] = Math.min(255, Math.round(pixel.g * 255))
      texels[i + 2] = Math.min(255, Math.round(pixel.b * 255))
      texels[i + 3] = 255
      heights.fill(Math.round(relief * 255), i, i + 3)
      heights[i + 3] = 255
      roughness.fill(Math.round(rough * 255), i, i + 3)
      roughness[i + 3] = 255
    }
  }
  return {
    map: surfaceTexture(texels, size, true),
    bumpMap: surfaceTexture(heights, size, false),
    roughnessMap: surfaceTexture(roughness, size, false),
  }
}

function surfaceGeometry(polygons: Polygon[], kind: SurfaceKind) {
  const points = (ring: Point[]) => ring.slice(0, -1).map(([x, z]) => new Vector2(x, -z))
  const shapes = polygons.map(([outer, ...holes]) => {
    const shape = new Shape(points(outer))
    shape.holes = holes.map((hole) => new Path(points(hole)))
    return shape
  })
  const geometry = (kind === 'kerb'
    ? new ExtrudeGeometry(shapes, { depth: 0.14, bevelEnabled: false })
    : new ShapeGeometry(shapes)).rotateX(-Math.PI / 2)
  const positions = geometry.getAttribute('position')
  const uv = new Float32Array(positions.count * 2)
  for (let index = 0; index < positions.count; index++) {
    uv[index * 2] = positions.getX(index) / surfaceTileM[kind]
    uv[index * 2 + 1] = positions.getZ(index) / surfaceTileM[kind]
  }
  if (kind === 'kerb') {
    // Project vertices onto the nearest ring segment, using cumulative perimeter distance.
    const segments = polygons.flatMap(polygon => polygon.flatMap(ring => {
      let distance = 0
      return ring.slice(1).map(([bx,bz], i) => {
        const [ax,az] = ring[i]
        const dx = bx-ax, dz = bz-az, length = Math.hypot(dx,dz)
        const segment = { ax, az, dx, dz, length, distance }
        distance += length
        return segment
      }).filter(segment => segment.length > 0.0001)
    }))
    for (let i=0; i<positions.count; i++) {
      const x=positions.getX(i), z=positions.getZ(i)
      let best=Infinity, along=0
      for (const segment of segments) {
        const {ax,az,dx,dz,length,distance}=segment
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(length*length)))
        const error=(x-ax-t*dx)**2+(z-az-t*dz)**2
        if(error<best) { best=error; along=distance+t*length }
      }
      uv[i*2]=along/1.6
      uv[i*2+1]=positions.getY(i)/0.14
    }
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geometry
}

function twig(start: Vector3, end: Vector3, base: number, tip: number, segments = 1, sides = 9) {
  const delta = end.clone().sub(start)
  const mesh = new CylinderGeometry(tip, base, delta.length(), sides, segments)
  mesh.applyQuaternion(new Object3D().quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()))
  return mesh.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2)
}

function mergeParts(parts: BufferGeometry[]) {
  const normalized = parts.map((part) => (part.index ? part.toNonIndexed() : part))
  const geometry = mergeGeometries(normalized)
  for (const part of parts) part.dispose()
  for (const part of normalized) if (!parts.includes(part)) part.dispose()
  return geometry
}

function grownCrown(kind: 'broadleaf' | 'shrub', compact: boolean, dense: boolean) {
  const shrub = kind === 'shrub'
  const forks = shrub ? 5 : compact ? 6 : 10
  const wood = [twig(new Vector3(), new Vector3(-0.04, 0.63, 0.02), 0.044, 0.018, 8)]
  const clusters: Vector3[] = [new Vector3(0.015, 0.84, 0)]
  for (let i = 0; i < forks; i++) {
    const angle = i * 2.39996 + (scatterSample(i, 17) - 0.5) * 0.48
    const y = 0.35 + scatterSample(i, 3) * 0.27
    const base = new Vector3(-0.035, shrub ? 0.14 : y - 0.12, 0.015)
    const elbow = new Vector3(Math.cos(angle) * 0.14, y + 0.08, Math.sin(angle) * 0.14)
    wood.push(twig(base, elbow, 0.023, 0.012, 3))
    for (const fork of [-1, 1]) {
      const radial = angle + fork * 0.43
      const reach = 0.20 + scatterSample(i, fork, 23) * 0.13
      const end = new Vector3(Math.cos(radial) * reach, y + 0.15 + scatterSample(i, fork, 71) * 0.17,
        Math.sin(radial) * reach)
      wood.push(twig(elbow, end, 0.012, 0.003, 3))
      clusters.push(end)
      if (!compact && !shrub) {
        const tip = end.clone().add(new Vector3(Math.cos(radial + 0.5) * 0.07, 0.065, Math.sin(radial + 0.5) * 0.07))
        wood.push(twig(end, tip, 0.004, 0.0015, 2))
        clusters.push(tip)
      }
    }
  }
  // Sculpted foliage masses support the leaf silhouettes without requiring alpha textures.
  // Keep the same instanced geometry and planting coordinates.
  if (kind === 'broadleaf') {
    const masses: BufferGeometry[] = []
    const greens = ['#42682e','#527b35','#60883b','#739744'].map(c=>new Color(c))
    clusters.forEach((cluster,index)=>{
      const radius=0.105+scatterSample(index,41)*0.045
      const mass=new SphereGeometry(1,compact?7:10,compact?5:7)
      const pos=mass.getAttribute('position')
      const rgb:number[]=[]
      for(let j=0;j<pos.count;j++){
        const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j)
        const ripple=1+0.12*Math.sin(x*9+index)*Math.cos(z*8+y*5)
        pos.setXYZ(j,cluster.x+x*radius*ripple,Math.min(0.995,cluster.y+y*radius*0.83*ripple),cluster.z+z*radius*ripple)
        const tone=greens[index%greens.length].clone().multiplyScalar(0.83+0.24*(y+1)/2)
        rgb.push(tone.r,tone.g,tone.b)
      }
      mass.setAttribute('color',new Float32BufferAttribute(rgb,3))
      mass.computeVertexNormals()
      const flat=mass.toNonIndexed()
      mass.dispose()
      masses.push(flat)
    })
    const core=mergeParts(masses)
    const positions=Array.from(core.getAttribute('position').array)
    const colors=Array.from(core.getAttribute('color').array)
    core.dispose()
    // A sparse outer layer breaks up the solid silhouette.
    clusters.forEach((cluster,index)=>{
      const count=compact?12:28
      for(let i=0;i<count;i++){
        const angle=scatterSample(index,i,21)*Math.PI*2
        const y=cluster.y+(scatterSample(index,i,32)-0.5)*0.19
        const x=cluster.x+Math.cos(angle)*0.13,z=cluster.z+Math.sin(angle)*0.13
        const dx=Math.cos(angle)*0.045,dz=Math.sin(angle)*0.045
        positions.push(x-dx,y-0.012,z-dz,x-dz*0.5,y+0.025,z+dx*0.5,x+dx,y+0.012,z+dz,
          x-dx,y-0.012,z-dz,x+dx,y+0.012,z+dz,x+dz*0.5,y-0.025,z-dx*0.5)
        const tone=greens[(index+i)%greens.length]
        for(let j=0;j<6;j++)colors.push(tone.r,tone.g,tone.b)
      }
    })
    const crown=new BufferGeometry()
    crown.setAttribute('position',new Float32BufferAttribute(positions,3))
    crown.setAttribute('color',new Float32BufferAttribute(colors,3))
    crown.computeVertexNormals()
    return {trunk:mergeParts(wood),crown}
  }
  const positions: number[] = []
  const colors: number[] = []
  const palette = (shrub ? ['#3d5b29', '#657e37', '#8d9e4c'] : ['#294326', '#3d582c', '#526e35', '#718943', '#8b9b50'])
    .map((color) => new Color(color))
  clusters.forEach((cluster, index) => {
    const leafCount = compact ? (dense && !shrub ? 42 : 22) : shrub ? 104 : 112
    for (let i = 0; i < leafCount; i++) {
      const phi = scatterSample(index, i, 2) * Math.PI * 2
      const vertical = 2 * scatterSample(index, i, 5) - 1
      const radial = Math.sqrt(1 - vertical * vertical) * Math.cbrt(scatterSample(index, i, 3))
      const spread = shrub ? 0.17 : 0.13 + scatterSample(index, 22) * 0.055
      const x = cluster.x + Math.cos(phi) * radial * spread
      const z = cluster.z + Math.sin(phi) * radial * spread
      const y = Math.min(0.977, cluster.y + vertical * (shrub ? 0.21 : 0.155))
      const yaw = scatterSample(index, i, 7) * Math.PI * 2
      const length = (shrub ? 0.067 : compact ? 0.054 : 0.025) + scatterSample(index, i, 9) * 0.035
      const width = length * (0.25 + scatterSample(index, i, 11) * 0.20)
      const rise = (scatterSample(index, i, 10) - 0.48) * length * 1.4
      const dx = Math.cos(yaw)
      const dz = Math.sin(yaw)
      const root = [x - dx * length, y - rise, z - dz * length]
      const tip = [x + dx * length, y + rise, z + dz * length]
      const a = [x - dz * width, y, z + dx * width]
      const b = [x + dz * width, y, z - dx * width]
      const fold = [x, y + width * 0.28, z]
      for (const point of [root, a, fold, fold, a, tip, root, fold, b, fold, tip, b]) {
        positions.push(...point)
        const tone = palette[Math.floor(scatterSample(index, i, 13) * palette.length)]
        const shade = (point === fold ? 1.12 : 0.88 + scatterSample(i, index, 14) * 0.2) * (0.78 + 0.25 * Math.min(1, y))
        colors.push(tone.r * shade, tone.g * shade, tone.b * shade)
      }
    }
  })
  const crown = new BufferGeometry()
  crown.setAttribute('position', new Float32BufferAttribute(positions, 3))
  crown.setAttribute('color', new Float32BufferAttribute(colors, 3))
  crown.computeVertexNormals()
  const trunk = mergeParts(wood)
  return { trunk, crown }
}

function palmCrown(low = false) {
  const foot = new Vector3(0, 0, 0)
  const knee = new Vector3(0.035, 0.49, 0.02)
  const top = new Vector3(0, 0.82, 0)
  const collar = new Vector3(0, 0.85, 0)
  const trunk = mergeParts([
    twig(foot, knee, 0.046, 0.029, low ? 4 : 24), twig(knee, top, 0.029, 0.027, low ? 4 : 18),
    twig(top, collar, 0.044, 0.03),
  ])
  const positions: number[] = []
  const colors: number[] = []
  const fronds = low ? 12 : 20
  const segments = low ? 7 : 16
  for (let frond = 0; frond < fronds; frond++) {
    const angle = frond * Math.PI * 2 / fronds + (frond % 3) * 0.13
    const length = 0.32 + scatterSample(frond, 29) * 0.17
    const lift = 0.10 + scatterSample(frond, 31) * 0.23
    const spine = (t: number, side = 0, drop = 0) => [
      Math.cos(angle) * length * t - Math.sin(angle) * side,
      0.82 + Math.sin(Math.PI * t) * lift - t * 0.22 - drop,
      Math.sin(angle) * length * t + Math.cos(angle) * side,
    ]
    const color = new Color(['#3e5925', '#638033', '#7b903d'][frond % 3])
    const triangle = (a: number[], b: number[], c: number[]) => {
      positions.push(...a, ...b, ...c)
      for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b)
    }
    for (let segment = 0; segment < segments; segment++) {
      const a = segment / segments
      const b = (segment + 1) / segments
      const widthA = 0.005 + Math.sin(a * Math.PI) * 0.027
      const widthB = 0.005 + Math.sin(b * Math.PI) * 0.027
      triangle(spine(a, -widthA), spine(a, widthA), spine(b, widthB))
      triangle(spine(a, -widthA), spine(b, widthB), spine(b, -widthB))
      if (segment === 0) continue
      const leaflet = Math.sin(a * Math.PI) * 0.153
      for (const side of [-1, 1]) {
        const tip = spine(a + 0.075, side * leaflet, 0.043)
        const ridge = spine(a + 0.045, side * leaflet * 0.52, 0.009)
        triangle(spine(a - 0.03), ridge, tip)
        triangle(ridge, spine(a + 0.028), tip)
      }
    }
  }
  const crown = new BufferGeometry()
  crown.setAttribute('position', new Float32BufferAttribute(positions, 3))
  crown.setAttribute('color', new Float32BufferAttribute(colors, 3))
  crown.computeVertexNormals()
  return { trunk, crown }
}

type PlantMesh = ReturnType<typeof grownCrown>

function PlantGroup({ plants, kind, model, wind = false }: { plants: Plant[]; kind: PlantKind; model: PlantMesh; wind?: boolean }) {
  const trunk = useRef<InstancedMesh>(null)
  const crown = useRef<InstancedMesh>(null)
  const windTime=useMemo(()=>({value:0}),[])
  const windShader=useMemo(()=> (shader: {uniforms:Record<string,{value:unknown}>;vertexShader:string})=>{
    shader.uniforms.ssnWindTime=windTime
    shader.vertexShader='uniform float ssnWindTime;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root=instanceMatrix[3].xyz;
        float phase=root.x*.071+root.z*.053;
        float gust=sin(ssnWindTime*1.15+phase)+.35*sin(ssnWindTime*2.3+phase*1.7);
        float weight=smoothstep(.35,.95,position.y);
        transformed.x+=gust*.009*weight;
        transformed.z+=cos(ssnWindTime*.87+phase)*.006*weight;
      #endif
    `)
  },[windTime])
  useFrame(({clock,camera})=>{
    if(wind && camera.type!=='OrthographicCamera' && crown.current?.parent?.visible)windTime.value=clock.elapsedTime
  })

  useLayoutEffect(() => {
    if (!trunk.current || !crown.current) return
    const transform = new Object3D()
    plants.forEach(({ position: [x, z], crownM, heightM, yaw, baseY = 0.22 }, index) => {
      transform.position.set(x, baseY, z)
      transform.scale.set(crownM, heightM, crownM)
      transform.rotation.y = yaw * Math.PI / 180
      transform.updateMatrix()
      trunk.current!.setMatrixAt(index, transform.matrix)
      crown.current!.setMatrixAt(index, transform.matrix)
      crown.current!.setColorAt(index, new Color().setRGB(0.88 + scatterSample(index, 51) * 0.12, 0.87 + scatterSample(index, 52) * 0.13, 0.82 + scatterSample(index, 53) * 0.18))
    })
    trunk.current.instanceMatrix.needsUpdate = true
    crown.current.instanceMatrix.needsUpdate = true
    if (crown.current.instanceColor) crown.current.instanceColor.needsUpdate = true
    trunk.current.computeBoundingSphere()
    crown.current.computeBoundingSphere()
  }, [model, plants])

  return (
    <>
      <instancedMesh ref={trunk} args={[model.trunk, undefined, plants.length]} castShadow>
        <meshStandardMaterial color={kind === 'palm' ? '#aa9677' : '#78674b'} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crown} args={[model.crown, undefined, plants.length]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.94} onBeforeCompile={wind?windShader:undefined} customProgramCacheKey={()=>wind?"ssn-foliage-wind-v1":"ssn-foliage-static-v1"} />
      </instancedMesh>
    </>
  )
}

function BroadleafTile({plants,model,farModel}:{plants:Plant[];model:PlantMesh;farModel:PlantMesh}) {
  const near=useRef<Group>(null),far=useRef<Group>(null)
  const center=useMemo(()=>new Vector3(plants.reduce((a,p)=>a+p.position[0],0)/plants.length,0,plants.reduce((a,p)=>a+p.position[1],0)/plants.length),[plants])
  const radius=useMemo(()=>Math.max(...plants.map(p=>Math.hypot(p.position[0]-center.x,p.position[1]-center.z))),[plants,center])
  const distant=useRef(false)
  useFrame(({camera})=>{
    const distance=Math.max(0,camera.position.distanceTo(center)-radius)
    distant.current=camera.type==='OrthographicCamera'||distance>(distant.current?95:115)
    if(near.current)near.current.visible=!distant.current
    if(far.current)far.current.visible=distant.current
  })
  return <><group ref={near}><PlantGroup plants={plants} kind="broadleaf" model={model} wind/></group><group ref={far} visible={false}><PlantGroup plants={plants} kind="broadleaf" model={farModel}/></group></>
}
function simplifiedCanopy(shrub = false):PlantMesh {
  const height = shrub ? 0.3 : 0.65
  const stem = new CylinderGeometry(.025,.045,height,5).translate(0,height/2,0)
  const trunk = shrub ? stem : mergeParts([
    stem.toNonIndexed(),
    ...[0.2,2.3,4.4].map((angle,i) =>
      twig(new Vector3(0,.43+i*.025,0),new Vector3(Math.cos(angle)*.24,.76,Math.sin(angle)*.24),.018,.007,1,5)),
  ])
  if (!shrub) stem.dispose()
  const parts:BufferGeometry[]=[]
  const colors=['#527b35','#64883e','#42682e']
  const clusters = shrub ? 4 : 5
  for(let i=0;i<clusters;i++){
    const a=i*Math.PI*2/clusters
    const g=new SphereGeometry(1,shrub?5:7,shrub?4:5)
      .scale(shrub?.30:.25,shrub?.31:.19,shrub?.30:.25)
      .translate(Math.cos(a)*.19,(shrub ? .56 : .77)+(i%2)*.035,Math.sin(a)*.19)
    const c=new Color(colors[i%3]),rgb=[]
    for(let j=0;j<g.getAttribute('position').count;j++)rgb.push(c.r,c.g,c.b)
    g.setAttribute('color',new Float32BufferAttribute(rgb,3))
    parts.push(g.toNonIndexed());g.dispose()
  }
  const crown=mergeParts(parts)
  return {trunk,crown}
}

function PlantKindGroups({ plants, kind, compact, dense, low = false }: {
  plants: Plant[]; kind: PlantKind; compact: boolean; dense: boolean; low?: boolean
}) {
  const model = useMemo(() => kind === 'palm' ? palmCrown(low)
    : low ? simplifiedCanopy(kind === 'shrub') : grownCrown(kind, compact, dense), [kind, compact, dense, low])
  const farModel=useMemo(()=>kind==='broadleaf'&&!low?simplifiedCanopy():null,[kind,low])
  useEffect(()=>()=>{farModel?.trunk.dispose();farModel?.crown.dispose()},[farModel])
  const groups = useMemo(() => {
    const byTile = new Map<string, Plant[]>()
    for (const plant of plants) {
      const [x, z] = plant.position
      const tileSize=kind==='broadleaf'?48:96
      const key = compact || kind==='broadleaf' ? `${Math.floor(x / tileSize)}:${Math.floor(z / tileSize)}` : 'pilot'
      const group = byTile.get(key) ?? []
      group.push(plant)
      byTile.set(key, group)
    }
    return [...byTile]
  }, [plants, compact, kind])
  useEffect(() => () => {
    model.trunk?.dispose()
    model.crown.dispose()
  }, [model])
  return groups.map(([key, tile]) => farModel ? <BroadleafTile key={key} plants={tile} model={model} farModel={farModel}/> : <PlantGroup key={key} kind={kind} model={model} plants={tile} />)
}

const fanPalmUrl=import.meta.env.BASE_URL+'vegetation/washingtonia-robusta-miami-fan-palm-trio-willitblender.glb'
function FanPalms({plants}:{plants:Plant[]}){
  const asset=useLoader(GLTFLoader,fanPalmUrl)
  const models=useMemo(()=>plants.map((plant,i)=>{
    const variant=['tall','medium','short'][i%3]
    const lod=new LOD()
    for(const [level,distance] of [[0,0],[1,32],[2,85]] as const){
      const name='palm_'+variant+(level?'_LOD'+level:'')
      const source=asset.scenes.map(scene=>scene.getObjectByName(name)).find(Boolean)
      if(!source)continue
      const clone=source.clone(true)
      clone.position.set(0,0,0)
      clone.updateMatrixWorld(true)
      const bounds=new Box3().setFromObject(clone,true)
      const size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3())
      if(size.y<=0)continue
      const scale=plant.heightM/size.y
      const group=new Group()
      clone.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale)
      clone.scale.multiplyScalar(scale)
      clone.traverse(o=>{o.castShadow=level<2;o.receiveShadow=true})
      group.add(clone)
      lod.addLevel(group,distance)
    }
    lod.position.set(plant.position[0],plant.baseY??.19,plant.position[1])
    lod.rotation.y=plant.yaw*Math.PI/180
    return lod
  }),[asset,plants])
  return <>{models.map((model,i)=><primitive key={plants[i].id} object={model}/>)}</>
}

function AssetPlants({plants,file}:{plants:Plant[];file:string}){
  const {scene}=useLoader(GLTFLoader,import.meta.env.BASE_URL+'vegetation/'+file)
  const batches=useMemo(()=>{
    scene.updateMatrixWorld(true)
    const bounds=new Box3().setFromObject(scene,true)
    const size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3())
    const parts:InstancedMesh[]=[]
    if(size.y<=0||size.x<=0||size.z<=0)return parts
    scene.traverse(node=>{
      if(!(node instanceof Mesh))return
      const batch=new InstancedMesh(node.geometry,node.material,plants.length)
      const transform=new Object3D()
      const matrix=new Matrix4()
      plants.forEach((p,i)=>{
        transform.position.set(p.position[0],p.baseY??.19,p.position[1])
        transform.rotation.y=p.yaw*Math.PI/180
        transform.scale.set(p.crownM/Math.max(size.x,size.z),p.heightM/size.y,p.crownM/Math.max(size.x,size.z))
        transform.updateMatrix()
        matrix.copy(transform.matrix).multiply(new Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z)).multiply(node.matrixWorld)
        batch.setMatrixAt(i,matrix)
      })
      batch.instanceMatrix.needsUpdate=true
      batch.computeBoundingSphere()
      batch.castShadow=true
      batch.receiveShadow=true
      parts.push(batch)
    })
    return parts
  },[scene,plants])
  useEffect(()=>()=>batches.forEach(b=>b.dispose()),[batches])
  return <>{batches.map((b,i)=><primitive key={i} object={b}/>)}</>
}

export function Planting({ plants, compact = false, dense = false, low = false }: { plants: Plant[]; compact?: boolean; dense?: boolean; low?: boolean }) {
  const groups = useMemo(() => plantKinds.map((kind) => ({
    kind, plants: plants.filter((plant) => plant.kind === kind && plant.species !== 'Cycas' && !plant.id.startsWith('cdc-photo-palm-') && !plant.id.startsWith('fountain-date-palm-') && !plant.id.startsWith('median-date-palm-')),
  })), [plants])
  const datePalms=useMemo(()=>plants.filter(p=>p.id.startsWith('cdc-photo-palm-')||p.id.startsWith('fountain-date-palm-')||p.id.startsWith('median-date-palm-')),[plants])
  const cycads=useMemo(()=>plants.filter(p=>p.species==='Cycas'),[plants])
  return <>
    {groups.map(({ kind, plants }) => plants.length > 0 && (kind==='palm'&&dense&&!low
      ? <Suspense key={kind} fallback={<PlantKindGroups {...{kind,plants,compact,dense}}/>}><FanPalms plants={plants}/></Suspense>
      : <PlantKindGroups key={kind} {...{kind,plants,compact,dense,low}} />))}
    {cycads.length>0&&<Suspense fallback={<PlantKindGroups kind="shrub" plants={cycads} compact={compact} dense={dense}/>}>
      {low ? <PlantKindGroups kind="shrub" plants={cycads} compact={compact} dense={false} low/> : <AssetPlants plants={cycads} file="cycad.glb"/>}
    </Suspense>}
    {datePalms.length>0&&<Suspense fallback={<PlantKindGroups kind="palm" plants={datePalms} compact={compact} dense={dense}/>}>
      {low ? <PlantKindGroups kind="palm" plants={datePalms} compact={compact} dense={false} low/> : <AssetPlants plants={datePalms} file="date-palm.glb"/>}
    </Suspense>}
  </>
}


/** Provisional street furniture sampled on existing lawn boundaries, never on road surfaces. */
function CampusFurniture({ data, night = false }: { data: LandscapeData; night?: boolean }) {
  const geometry = useMemo(() => {
    const lawns = data.surfaces.filter(s => s.kind === 'lawn').flatMap(s => s.polygons)
    const paving = data.surfaces.filter(s => s.kind === 'paving').flatMap(s => s.polygons)
    const insideRing = (x: number, z: number, ring: Point[]) => {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a,b] = ring[i], [c,d] = ring[j]
        if ((b > z) !== (d > z) && x < (c-a)*(z-b)/(d-b)+a) inside = !inside
      }
      return inside
    }
    const inPoly = (x: number,z: number,p: Polygon) => insideRing(x,z,p[0]) && !p.slice(1).some(r => insideRing(x,z,r))
    const stones: BufferGeometry[] = [], poles: BufferGeometry[] = [], lamps: BufferGeometry[] = []
    const accepted: Point[] = [], lightPoints: Point[] = [], binPoints: Point[] = []
    const red: BufferGeometry[] = [], green: BufferGeometry[] = [], concrete: BufferGeometry[] = [], slats: BufferGeometry[] = []
    const benchPoints: Point[] = []
    for (const polygon of paving) {
      const ring = polygon[0]
      let carry = 0
      for (let i=1;i<ring.length;i++) {
        const [ax,az]=ring[i-1], [bx,bz]=ring[i]
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)
        if (len < 0.01) continue
        for (let t=carry;t<len;t+=2.8) {
          const x=ax+dx*t/len,z=az+dz*t/len
          for (const sign of [-1,1]) {
            const px=x-sign*dz/len*0.48,pz=z+sign*dx/len*0.48
            if (!lawns.some(p=>inPoly(px,pz,p))) continue
            if (accepted.some(([u,v])=>Math.hypot(u-px,v-pz)<2.3)) continue
            if (data.vegetation.some(p=>Math.hypot(p.position[0]-px,p.position[1]-pz)<0.85)) continue
            accepted.push([px,pz])
            stones.push(new SphereGeometry(0.24,16,10).translate(px,0.43,pz))
            if (!lightPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<18)) {
              lightPoints.push([px,pz])
              poles.push(new CylinderGeometry(0.045,0.075,4.6,10).translate(px,2.49,pz))
              poles.push(new CylinderGeometry(0.12,0.16,0.22,12).translate(px,0.30,pz))
              poles.push(new BoxGeometry(0.65,0.065,0.065).translate(px+0.28,4.72,pz))
              lamps.push(new BoxGeometry(0.34,0.11,0.22).translate(px+0.58,4.68,pz))
            }
            if (Math.hypot(px-data.park.position[0],pz-data.park.position[1]) < 65 && !binPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<32) && !lightPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<1.2)) {
              binPoints.push([px,pz])
              const parts = binPoints.length % 2 ? red : green
              const angle = -Math.atan2(dz,dx)
              const place = (g: BufferGeometry) => parts.push(g.rotateY(angle).translate(px,0.19,pz))
              const body = new BoxGeometry(.43,.67,.43)
              const pos=body.attributes.position
              for(let k=0;k<pos.count;k++) if(pos.getY(k)<0){pos.setX(k,pos.getX(k)*.82);pos.setZ(k,pos.getZ(k)*.82)}
              body.computeVertexNormals()
              place(body.translate(0,.335,0))
              place(new BoxGeometry(.48,.055,.48).translate(0,.69,0))
              const arch = new Shape()
              arch.absarc(0,0,.235,0,Math.PI,false)
              arch.absarc(0,0,.195,Math.PI,0,true)
              arch.closePath()
              place(new ExtrudeGeometry(arch,{depth:.43,bevelEnabled:false,curveSegments:16}).translate(0,.715,-.215))
            }
            if (Math.hypot(px-data.park.position[0],pz-data.park.position[1])<65 && !benchPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<14) && !binPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<2) && !lightPoints.some(([u,v])=>Math.hypot(u-px,v-pz)<2)) {
              const bx=px-sign*dz/len*.65,bz=pz+sign*dx/len*.65
              if(!lawns.some(p=>inPoly(bx,bz,p))) continue
              if([...data.vegetation,...data.park.vegetation].some(p=>Math.hypot(p.position[0]-bx,p.position[1]-bz)<1.3))continue
              benchPoints.push([bx,bz])
              const angle=-Math.atan2(dz,dx)+(sign===1?0:Math.PI)
              const put=(g:BufferGeometry,parts:BufferGeometry[])=>parts.push(g.rotateY(angle).translate(bx,.19,bz))
              for(const side of [-1,1]){
                const profile=new Shape()
                profile.moveTo(-.29,0);profile.lineTo(-.12,0);profile.quadraticCurveTo(0,.23,.12,0);profile.lineTo(.29,0);profile.lineTo(.25,.4);profile.lineTo(.29,.9);profile.quadraticCurveTo(.23,.99,.15,.9);profile.lineTo(.09,.43);profile.lineTo(-.29,.43);profile.closePath()
                put(new ExtrudeGeometry(profile,{depth:.12,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:2}).rotateY(Math.PI/2).translate(side*.59-.06,0,0),concrete)
              }
              for(let k=0;k<3;k++){
                put(new BoxGeometry(1.5,.055,.145).translate(0,.46,-.16+k*.16),slats)
                put(new BoxGeometry(1.5,.145,.055).translate(0,.58+k*.155,.23),slats)
              }
            }
            break
          }
        }
        carry = (carry-len)%2.8
        if(carry<0) carry+=2.8
      }
    }
    return {meshes:[stones,poles,lamps,red,green,concrete,slats].map(parts=>parts.length ? mergeParts(parts) : null),lightPoints}
  },[data])
  useEffect(()=>()=>geometry.meshes.forEach(g=>g?.dispose()),[geometry])
  return <>{geometry.meshes.map((g,i)=>g && <mesh key={i} geometry={g} castShadow receiveShadow>
    <meshStandardMaterial color={['#d5d4ce','#e5e5df','#c4c9c7','#c52f29','#185c40','#c9cbc7','#ce3933'][i]} roughness={i===0?0.94:i>=3?0.72:0.48} metalness={i===0||i>=3?0:0.55} emissive={night&&i===2?'#fff5df':'#000000'} emissiveIntensity={night&&i===2?2.5:0}/>
  </mesh>)}{night&&geometry.lightPoints.map(([x,z],i)=><mesh key={`pool-${i}`} position={[x+.58,.49,z]} rotation-x={-Math.PI/2}><circleGeometry args={[3.5,24]}/><meshBasicMaterial color="#fff4d8" transparent opacity={.16} depthWrite={false}/></mesh>)}</>
}


/** Low planting and stone edging on mapped park medians. */
function ParkMedianDetails({ data }: { data: LandscapeData }) {
  const geometry = useMemo(() => {
    const edging: BufferGeometry[] = [], flowers: BufferGeometry[] = [], redFlowers: BufferGeometry[] = [], leaves: BufferGeometry[] = []
    for (const polygon of data.park.medians) {
      const ring = polygon[0]
      if (!ring || ring.length < 4) continue
      for (let i=1;i<ring.length;i++) {
        const [ax,az]=ring[i-1], [bx,bz]=ring[i]
        const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)
        if(len<0.01) continue
        edging.push(new BoxGeometry(len,0.14,0.12).rotateY(-Math.atan2(dz,dx)).translate((ax+bx)/2,0.49,(az+bz)/2))
      }
      const minX=Math.min(...ring.map(p=>p[0])),maxX=Math.max(...ring.map(p=>p[0]))
      const minZ=Math.min(...ring.map(p=>p[1])),maxZ=Math.max(...ring.map(p=>p[1]))
      const inside=(x:number,z:number,r:Point[])=>{
        let yes=false
        for(let i=0,j=r.length-1;i<r.length;j=i++){
          const [a,b]=r[i],[c,d]=r[j]
          if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes
        }
        return yes
      }
      for(let i=Math.ceil(minX/0.85);i<maxX/0.85;i++)for(let j=Math.ceil(minZ/0.85);j<maxZ/0.85;j++){
        const x=(i+scatterSample(i,j,31)*0.35)*0.85,z=(j+scatterSample(i,j,32)*0.35)*0.85
        if(![[0,0],[0.24,0],[-0.24,0],[0,0.24],[0,-0.24]].every(([a,b])=>inside(x+a,z+b,ring)&&!polygon.slice(1).some(h=>inside(x+a,z+b,h))))continue
        if(data.park.vegetation.some(p=>Math.hypot(p.position[0]-x,p.position[1]-z)<0.7))continue
        // Keep the island grass open around the cycads.
      }
    }
    return [edging,leaves,flowers,redFlowers].map(parts=>parts.length?mergeParts(parts):null)
  },[data])
  useEffect(()=>()=>geometry.forEach(g=>g?.dispose()),[geometry])
  return <>{geometry.map((g,i)=>g&&<mesh key={i} geometry={g} receiveShadow castShadow>
    <meshStandardMaterial color={['#e5e4dc','#47642c','#d65b93','#b83e49'][i]} roughness={0.9}/>
  </mesh>)}</>
}

/** White pedestrian edging, restricted to park paths bordering mapped lawn. */
function ParkPathEdging({ data }: { data: LandscapeData }) {
  const geometry = useMemo(() => {
    const lawns = data.surfaces.filter(s => s.kind === 'lawn').flatMap(s => s.polygons)
    const inside = (x: number, z: number, ring: Point[]) => {
      let hit = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a,b] = ring[i], [c,d] = ring[j]
        if ((b > z) !== (d > z) && x < (c-a)*(z-b)/(d-b)+a) hit = !hit
      }
      return hit
    }
    const onLawn = (x: number,z: number) => lawns.some(p => inside(x,z,p[0]) && !p.slice(1).some(r => inside(x,z,r)))
    const parts: BufferGeometry[] = []
    for (const polygon of data.park.paths) for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const [ax,az] = ring[i-1], [bx,bz] = ring[i]
        const dx = bx-ax, dz = bz-az, len = Math.hypot(dx,dz)
        if (len < 0.08) continue
        const count = Math.ceil(len / 1.5)
        for (let j = 0; j < count; j++) {
          const t = (j+0.5)/count, x = ax+dx*t, z = az+dz*t
          if (!onLawn(x-dz/len*0.16,z+dx/len*0.16) && !onLawn(x+dz/len*0.16,z-dx/len*0.16)) continue
          if (data.park.medians.some(p => p.some(r => r.slice(1).some(([u,v],k) => {
            const [a,b] = r[k], ex=u-a, ez=v-b, l=ex*ex+ez*ez
            const q=l ? Math.max(0,Math.min(1,((x-a)*ex+(z-b)*ez)/l)) : 0
            return Math.hypot(x-a-q*ex,z-b-q*ez)<0.25
          })))) continue
          parts.push(new BoxGeometry(len/count,0.12,0.13).rotateY(-Math.atan2(dz,dx)).translate(x,0.48,z))
        }
      }
    }
    return parts.length ? mergeParts(parts) : null
  }, [data])
  useEffect(() => () => geometry?.dispose(), [geometry])
  return geometry ? <mesh geometry={geometry} receiveShadow castShadow>
    <meshStandardMaterial color="#e5e4de" roughness={0.92} />
  </mesh> : null
}

/** Open CDC approach with low flowering borders, confirmed by user. */
function CdcFlowerBorders({data}:{data:LandscapeData}){
  const geometry=useMemo(()=>{
    const p=data.cdcPergola
    if(!p)return []
    const dx=p.end[0]-p.start[0],dz=p.end[1]-p.start[1],length=Math.hypot(dx,dz)
    if(length<1)return []
    const ux=dx/length,uz=dz/length
    const parts:BufferGeometry[][]=[[],[],[],[]]
    const place=(g:BufferGeometry,t:number,y:number,o:number,k:number)=>parts[k].push(g.translate(p.start[0]+ux*t-uz*o,y,p.start[1]+uz*t+ux*o))
    for(let i=0;i<Math.floor(length/.36);i++){
      const t=.35+i*.36
      if(t>length-.4)break
      for(const side of [-1,1]){
        const o=side*(p.widthM/2+.48),r=scatterSample(i,side+1,71)
        place(new SphereGeometry(.35+r*.12,7,5).scale(1,.75,1),t,.55,o,i%2)
        for(let j=0;j<5;j++){
          const a=scatterSample(i,j,72),b=scatterSample(i,j,73)
          place(new SphereGeometry(.055+a*.035,5,4),t+(a-.5)*.48,.77+b*.15,o+(b-.5)*.42,2+(i%5===0?1:0))
        }
      }
    }
    return parts.map(p=>p.length?mergeParts(p):null)
  },[data])
  useEffect(()=>()=>geometry.forEach(g=>g?.dispose()),[geometry])
  return <>{geometry.map((g,i)=>g&&<mesh key={i} geometry={g} castShadow receiveShadow><meshStandardMaterial color={['#365c29','#527b35','#d63443','#efc448'][i]} roughness={.9}/></mesh>)}</>
}

/** Three-column concrete slabs with grass joints and slim pedestrian lamps. */
function FountainApproachDetails({data,night}:{data:LandscapeData;night:boolean}){
  const geometry=useMemo(()=>{
    const p=data.fountainSouthPath
    if(!p)return []
    const dx=p.end[0]-p.start[0],dz=p.end[1]-p.start[1],len=Math.hypot(dx,dz)
    if(len<.5)return []
    const ux=dx/len,uz=dz/len,yaw=-Math.atan2(dz,dx)
    const parts:BufferGeometry[][]=[[],[],[],[],[],[],[]]
    const place=(g:BufferGeometry,t:number,y:number,o:number,k:number)=>parts[k].push(g.rotateY(yaw).translate(p.start[0]+ux*t-uz*o,y,p.start[1]+uz*t+ux*o))
    place(new BoxGeometry(len,.025,p.widthM),len/2,.481,0,0)
    for(const o of [-1,1])place(new BoxGeometry(len,.10,.12),len/2,.52,o*(p.widthM/2+.06),6)
    const rows=Math.ceil(len/.72),step=len/rows,w=p.widthM/3
    for(let i=0;i<rows;i++)for(let j=0;j<3;j++){
      place(new BoxGeometry(step-.045,.035,w-.045),(i+.5)*step,.51,(j-1)*w,1+Math.floor(scatterSample(i,j,81)*3))
    }
    for(let t=4;t<len-2;t+=12){
      const o=(Math.floor(t/12)%2?1:-1)*(p.widthM/2+1.65)
      place(new CylinderGeometry(.045,.065,3.4,8),t,1.89,o,4)
      place(new CylinderGeometry(.28,.28,.055,16),t,3.76,o,4)
      place(new CylinderGeometry(.21,.065,.30,12),t,3.58,o,5)
      for(let j=0;j<3;j++){
        const angle=j*Math.PI*2/3
        const brace=new CylinderGeometry(.014,.014,.39,6).rotateZ(-.52).rotateY(angle).translate(.09*Math.cos(angle),0,-.09*Math.sin(angle))
        place(brace,t,3.57,o,4)
      }
    }
    return parts.map(p=>p.length?mergeParts(p):null)
  },[data])
  useEffect(()=>()=>geometry.forEach(g=>g?.dispose()),[geometry])
  return <>{geometry.map((g,i)=>g&&<mesh key={i} geometry={g} castShadow receiveShadow><meshStandardMaterial color={['#45552d','#99978e','#a8a69d','#8d8e86','#41494d','#eae9dc','#e0e0d6'][i]} roughness={.88} emissive={night&&i===5?'#fff2d3':'#000000'} emissiveIntensity={night&&i===5?2:0}/></mesh>)}</>
}

/** Radial concrete landing and open slab approach at CDC. */
function CdcEntrancePaving({data}:{data:LandscapeData}){
  const geometry=useMemo(()=>{
    const p=data.cdcPergola,r=data.cdcLandingRadius
    if(!p||!r)return []
    const dx=p.end[0]-p.start[0],dz=p.end[1]-p.start[1],len=Math.hypot(dx,dz)
    if(len<r)return []
    const ux=dx/len,uz=dz/len,yaw=-Math.atan2(dz,dx)
    const parts:BufferGeometry[][]=[[],[],[],[]]
    const put=(g:BufferGeometry,t:number,o:number,k:number)=>parts[k].push(g.rotateY(yaw).translate(p.start[0]+ux*t-uz*o,.51,p.start[1]+uz*t+ux*o))
    const rows=Math.ceil((len-r)/.7),step=(len-r)/rows,w=p.widthM/3
    for(let i=0;i<rows;i++)for(let j=0;j<3;j++)put(new BoxGeometry(step-.025,.035,w-.025),(i+.5)*step,(j-1)*w,1+Math.floor(scatterSample(i,j,91)*3))
    const rings=Math.ceil(r/.65),sectors=16
    for(let i=0;i<rings;i++)for(let j=0;j<sectors;j++){
      const inner=i*r/rings+.015,outer=(i+1)*r/rings-.015,a=j*Math.PI/sectors+.008,b=(j+1)*Math.PI/sectors-.008
      const tile=new Shape()
      const pts=[[inner,a],[outer,a],[outer,(a+b)/2],[outer,b],[inner,b],[inner,(a+b)/2]]
      pts.forEach(([radius,angle],k)=>{const x=-radius*Math.sin(angle),y=-radius*Math.cos(angle);if(k===0)tile.moveTo(x,y);else tile.lineTo(x,y)})
      tile.closePath()
      put(new ShapeGeometry(tile).rotateX(-Math.PI/2),len,0,1+(i+j)%3)
    }
    return parts.map(p=>p.length?mergeParts(p):null)
  },[data])
  useEffect(()=>()=>geometry.forEach(g=>g?.dispose()),[geometry])
  return <>{geometry.map((g,i)=>g&&<mesh key={i} geometry={g} receiveShadow><meshStandardMaterial color={['#536b35','#b8ac91','#c3b69a','#bfb197'][i]} roughness={.9}/></mesh>)}</>
}

function DatePalmBeds({data}:{data:LandscapeData}){
  const geometry=useMemo(()=>{
    const parts=data.vegetation.filter(p=>p.id.startsWith('fountain-date-palm-')||p.id.startsWith('cdc-photo-palm-')).map(p=>new CylinderGeometry(.85,.9,.045,24).translate(p.position[0],.22,p.position[1]))
    return parts.length?mergeParts(parts):null
  },[data])
  useEffect(()=>()=>geometry?.dispose(),[geometry])
  return geometry?<mesh geometry={geometry} receiveShadow><meshStandardMaterial color="#79523b" roughness={1}/></mesh>:null
}

function makeSignTexture(label: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0e8cb8'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#dff5ff'
  ctx.lineWidth = 4
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, canvas.width / 2, canvas.height / 2)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function CorridorProps({ data }: { data: LandscapeData }) {
  const props = data.corridorProps
  const signTextures = useMemo(() => (props?.signs ?? []).map((s) => makeSignTexture(s.label)), [props])
  useEffect(() => () => signTextures.forEach((t) => t.dispose()), [signTextures])
  if (!props) return null
  return (
    <>
      {props.signs.map((sign, i) => (
        <group key={sign.id} position={[sign.position[0], 0.19, sign.position[1]]} rotation-y={sign.yaw}>
          {[-0.48, 0.48].map((x) => (
            <mesh key={x} position={[x, 0.72, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.024, 0.024, 1.44, 8]} />
              <meshStandardMaterial color="#e5e6e0" roughness={0.65} />
            </mesh>
          ))}
          <mesh position={[0, 1.24, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.38, 0.34, 0.045]} />
            <meshStandardMaterial map={signTextures[i]} roughness={0.45} />
          </mesh>
        </group>
      ))}
      {props.benches.map((bench) => (
        <group key={bench.id} position={[bench.position[0], 0.19, bench.position[1]]} rotation-y={bench.yaw}>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.65, 0.08, 0.48]} />
            <meshStandardMaterial color="#c8c4b8" roughness={0.9} />
          </mesh>
          {[-0.6, 0.6].map((x) => (
            <mesh key={x} position={[x, 0.21, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.14, 0.42, 0.42]} />
              <meshStandardMaterial color="#b3afa3" roughness={0.92} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  )
}

export function PilotLandscape({ data, street, night = false, low = false }: { data: LandscapeData; street: boolean; night?: boolean; low?: boolean }) {
  const surfaces = useMemo(() => data.surfaces.filter(({ polygons }) => polygons.length).map(({ kind, polygons }) => ({
    kind, geometry: surfaceGeometry(polygons, kind), textures: terrainTextures(kind),
  })), [data])
  const parkSurface=useMemo(()=>({geometry:surfaceGeometry(data.park.paths,'paving'),textures:terrainTextures('paving',true)}),[data])
  useEffect(()=>()=>{parkSurface.geometry.dispose();Object.values(parkSurface.textures).forEach(t=>t.dispose())},[parkSurface])
  useEffect(() => () => {
    for (const { geometry, textures } of surfaces) {
      geometry.dispose()
      for (const texture of Object.values(textures)) texture.dispose()
    }
  }, [surfaces])

  return (
    <>
      {surfaces.map(({ kind, geometry, textures }) => (
        <mesh key={kind} geometry={geometry} position-y={surfaceLevel[kind]} receiveShadow>
          <meshStandardMaterial {...textures} bumpScale={kind === 'asphalt' ? asphaltRelief : kind === 'lawn' ? 0.012 : 0.015}
            roughness={1} />
        </mesh>
      ))}
      <mesh geometry={parkSurface.geometry} position-y={.463} receiveShadow><meshStandardMaterial {...parkSurface.textures} bumpScale={.012} roughness={1}/></mesh>
      <Planting plants={data.vegetation} low={low} />
      <CdcFlowerBorders data={data} />
      <FountainApproachDetails data={data} night={night} />
      <DatePalmBeds data={data} />
      <CdcEntrancePaving data={data} />
      <CampusFurniture data={data} night={night} />
      <CorridorProps data={data} />
      <ParkMedianDetails data={data} />
      <ParkPathEdging data={data} />
      {street && <LandscapeGrass polygons={data.grassPolygons} low={low} />}
    </>
  )
}
