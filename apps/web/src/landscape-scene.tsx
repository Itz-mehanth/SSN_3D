import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Object3D, Path, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Point } from './campus-scene'

type PlantKind = 'palm' | 'broadleaf' | 'shrub'
type SurfaceKind = 'asphalt' | 'paving' | 'kerb' | 'lawn'
type Polygon = Point[][]
interface Plant {
  id: string
  kind: PlantKind
  position: Point
  heightM: number
  crownM: number
  yaw: number
}
export interface LandscapeData {
  id: string
  pilotId: string
  contextRing: Point[]
  references: { id: string; label: string; url: string; evidence: string }[]
  surfaces: { kind: SurfaceKind; polygons: Polygon[] }[]
  vegetation: Plant[]
  routeIds: string[]
}

const tone: Record<SurfaceKind, string> = {
  asphalt: '#92938b',
  paving: '#cabea6',
  kerb: '#ded5be',
  lawn: '#83a454',
}
const surfaceLevel: Record<SurfaceKind, number> = { asphalt: 0.44, paving: 0.46, kerb: 0.44, lawn: 0.19 }
const plantKinds: PlantKind[] = ['palm', 'broadleaf', 'shrub']
const surfaceTileM: Record<SurfaceKind, number> = { asphalt: 4, paving: 2.4, kerb: 3, lawn: 41 }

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

function terrainTexture(kind: SurfaceKind) {
  const size = 128
  const texels = new Uint8Array(size * size * 4)
  const background = new Color(tone[kind])
  const grout = new Color('#99937e')
  const pixel = new Color()
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const grain = ((Math.imul(x + 19, 20873) ^ Math.imul(z + 3, 37547)) & 255) / 255
      if (kind === 'paving') {
        const row = Math.floor(z / 32)
        const seam = z % 32 < 2 || (x + row % 2 * 16) % 32 < 2
        const tile = ((Math.floor((x + row % 2 * 16) / 32) * 7 + row * 3) % 5) / 5
        pixel.copy(seam ? grout : background).multiplyScalar(0.92 + tile * 0.13 + grain * 0.07)
      } else if (kind === 'lawn') {
        const patch = tileNoise(x * 7 / size, z * 7 / size, 7)
        const blades = tileNoise(x * 19 / size, z * 19 / size, 19)
        pixel.copy(background).multiplyScalar(0.77 + patch * 0.24 + blades * 0.13 + grain * 0.08)
      } else {
        pixel.copy(background).multiplyScalar(0.89 + grain * 0.22)
      }
      pixel.convertLinearToSRGB()
      const i = (z * size + x) * 4
      texels[i] = Math.min(255, Math.round(pixel.r * 255))
      texels[i + 1] = Math.min(255, Math.round(pixel.g * 255))
      texels[i + 2] = Math.min(255, Math.round(pixel.b * 255))
      texels[i + 3] = 255
    }
  }
  const texture = new DataTexture(texels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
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
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geometry
}

function twig(start: Vector3, end: Vector3, base: number, tip: number) {
  const delta = end.clone().sub(start)
  const mesh = new CylinderGeometry(tip, base, delta.length(), 7)
  mesh.applyQuaternion(new Object3D().quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()))
  return mesh.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2)
}

function mergeParts(parts: BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return geometry
}

function grownCrown(kind: 'broadleaf' | 'shrub') {
  const trunkTop = kind === 'shrub' ? 0.4 : 0.78
  const trunk = twig(new Vector3(), new Vector3(-0.025, trunkTop, 0.018), 0.036, 0.014)
  const layers: number[][] = kind === 'shrub' ? [
    [0, 0.59, 0, 0.37, 0.38, 0.36], [-0.22, 0.49, 0.09, 0.22, 0.29, 0.27],
    [0.23, 0.45, -0.07, 0.24, 0.24, 0.29],
  ] : [
    [0.02, 0.69, 0.02, 0.32, 0.28, 0.31], [-0.25, 0.62, -0.08, 0.25, 0.22, 0.22],
    [0.24, 0.62, 0.06, 0.25, 0.22, 0.23], [-0.08, 0.67, 0.26, 0.24, 0.19, 0.23],
    [0.05, 0.7, -0.26, 0.23, 0.19, 0.23], [-0.13, 0.84, 0, 0.22, 0.16, 0.21],
    [0.16, 0.79, -0.1, 0.22, 0.2, 0.21],
  ]
  const crown = mergeParts(layers.map(([x, y, z, sx, sy, sz], index) => {
    const leaf = new IcosahedronGeometry(1, 2).rotateY(index * 1.3)
      .scale(sx, sy, sz).translate(x, y, z)
    const positions = leaf.getAttribute('position')
    const colors: number[] = []
    for (let i = 0; i < positions.count; i++) {
      const light = 0.77 + 0.26 * positions.getY(i) + (index % 3) * 0.04
      const color = new Color(kind === 'shrub' ? '#759244' : '#648747').multiplyScalar(light)
      colors.push(color.r, color.g, color.b)
    }
    leaf.setAttribute('color', new Float32BufferAttribute(colors, 3))
    return leaf
  }))
  return { trunk, crown }
}

function palmCrown() {
  const foot = new Vector3(0, 0, 0)
  const knee = new Vector3(0.035, 0.49, 0.02)
  const top = new Vector3(0, 0.82, 0)
  const collar = new Vector3(0, 0.85, 0)
  const trunk = mergeParts([
    twig(foot, knee, 0.046, 0.029), twig(knee, top, 0.029, 0.027),
    twig(top, collar, 0.044, 0.03),
  ])
  const positions: number[] = []
  const colors: number[] = []
  for (let frond = 0; frond < 16; frond++) {
    const angle = frond * Math.PI * 2 / 16 + (frond % 3) * 0.13
    const length = 0.35 + (frond % 4) * 0.034
    const lift = 0.16 + (frond % 3) * 0.086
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
    for (let segment = 0; segment < 11; segment++) {
      const a = segment / 11
      const b = (segment + 1) / 11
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

function PlantGroup({ plants, kind }: { plants: Plant[]; kind: PlantKind }) {
  const trunk = useRef<InstancedMesh>(null)
  const crown = useRef<InstancedMesh>(null)
  const model = useMemo(() => kind === 'palm' ? palmCrown() : grownCrown(kind), [kind])

  useLayoutEffect(() => {
    if (!trunk.current || !crown.current) return
    const transform = new Object3D()
    plants.forEach(({ position: [x, z], crownM, heightM, yaw }, index) => {
      transform.position.set(x, 0.22, z)
      transform.scale.set(crownM, heightM, crownM)
      transform.rotation.y = yaw * Math.PI / 180
      transform.updateMatrix()
      trunk.current!.setMatrixAt(index, transform.matrix)
      crown.current!.setMatrixAt(index, transform.matrix)
      crown.current!.setColorAt(index, new Color().setScalar(0.83 + (index % 5) * 0.045))
    })
    trunk.current.instanceMatrix.needsUpdate = true
    crown.current.instanceMatrix.needsUpdate = true
    if (crown.current.instanceColor) crown.current.instanceColor.needsUpdate = true
    trunk.current.computeBoundingSphere()
    crown.current.computeBoundingSphere()
  }, [model, plants])

  useEffect(() => () => {
    model.trunk?.dispose()
    model.crown?.dispose()
  }, [model])

  return (
    <>
      <instancedMesh ref={trunk} args={[model.trunk, undefined, plants.length]} castShadow>
        <meshStandardMaterial color={kind === 'palm' ? '#aa9677' : '#78674b'} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crown} args={[model.crown, undefined, plants.length]} castShadow receiveShadow>
        <meshStandardMaterial vertexColors side={kind === 'palm' ? DoubleSide : undefined} roughness={0.94} />
      </instancedMesh>
    </>
  )
}

export function PilotLandscape({ data }: { data: LandscapeData }) {
  const surfaces = useMemo(() => data.surfaces.filter(({ polygons }) => polygons.length).map(({ kind, polygons }) => ({
    kind, geometry: surfaceGeometry(polygons, kind), texture: terrainTexture(kind),
  })), [data])
  const planting = useMemo(() => plantKinds.map((kind) => ({
    kind, plants: data.vegetation.filter((plant) => plant.kind === kind),
  })), [data])
  useEffect(() => () => {
    for (const { geometry, texture } of surfaces) {
      geometry.dispose()
      texture.dispose()
    }
  }, [surfaces])

  return (
    <>
      {surfaces.map(({ kind, geometry, texture }) => (
        <mesh key={kind} geometry={geometry} position-y={surfaceLevel[kind]} receiveShadow>
          <meshStandardMaterial map={texture} roughness={0.91} />
        </mesh>
      ))}
      {planting.map(({ kind, plants }) => plants.length > 0 && <PlantGroup key={kind} {...{ kind, plants }} />)}
    </>
  )
}
