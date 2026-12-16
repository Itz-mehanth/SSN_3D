import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Object3D,
} from 'three'
import type { Point } from './campus-scene'

type Polygon = Point[][]
const spacing = 0.24
const radius = 28
const capacity = 16_000

export function scatterSample(x: number, z: number, salt = 0) {
  const n = Math.imul(x + 83, 0x1b873593) ^ Math.imul(z + 379, 0xcc9e2d51) ^ Math.imul(salt + 3, 0x85ebca77)
  return (Math.imul(n ^ (n >>> 16), 0x27d4eb2d) >>> 0) / 4294967296
}

function inside(x: number, z: number, ring: Point[]) {
  let yes = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1]
    const [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) yes = !yes
  }
  return yes
}

function grassGeometry() {
  const position: number[] = []
  const colors: number[] = []
  const color = [new Color('#586839'), new Color('#869b52'), new Color('#9eaa5d')]
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.39996
    const dx = Math.cos(angle)
    const dz = Math.sin(angle)
    const h = 0.075 + 0.075 * scatterSample(i, 2)
    const width = 0.005 + 0.003 * scatterSample(i, 5)
    const root = [dx * 0.027, 0, dz * 0.027]
    const mid = [dx * (0.038 + h * 0.22), h * 0.56, dz * (0.038 + h * 0.22)]
    const tip = [dx * (0.026 + h * 0.7), h, dz * (0.026 + h * 0.7)]
    const edge = (p: number[], w: number) => [p[0] - dz * w, p[1], p[2] + dx * w]
    const points = [edge(root, width), edge(root, -width), edge(mid, width * 0.66),
      edge(root, -width), edge(mid, -width * 0.66), edge(mid, width * 0.66),
      edge(mid, width * 0.66), edge(mid, -width * 0.66), tip]
    for (const point of points) {
      position.push(...point)
      const shade = color[point[1] === 0 ? 0 : point[1] === h ? 2 : 1]
      colors.push(shade.r, shade.g, shade.b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function LandscapeGrass({ polygons }: { polygons: Polygon[] }) {
  const group = useRef<InstancedMesh>(null)
  const previous = useRef('')
  const geometry = useMemo(grassGeometry, [])
  const transform = useMemo(() => new Object3D(), [])
  const tint = useMemo(() => new Color(), [])
  const areas = useMemo(() => polygons.map((rings) => {
    const ring = rings[0]
    return {
      rings,
      bounds: [Math.min(...ring.map(([x]) => x)), Math.min(...ring.map(([, z]) => z)),
        Math.max(...ring.map(([x]) => x)), Math.max(...ring.map(([, z]) => z))],
    }
  }), [polygons])
  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame(({ camera }) => {
    const mesh = group.current
    if (!mesh) return
    const cx = Math.floor(camera.position.x / 7) * 7 + 3.5
    const cz = Math.floor(camera.position.z / 7) * 7 + 3.5
    const key = `${cx}:${cz}`
    if (key === previous.current) return
    previous.current = key
    let count = 0
    const local = areas.filter(({ bounds: [a, b, c, d] }) =>
      a < cx + radius && b < cz + radius && c > cx - radius && d > cz - radius)
    for (let i = Math.floor((cx - radius) / spacing); i <= (cx + radius) / spacing && count < capacity; i++) {
      for (let j = Math.floor((cz - radius) / spacing); j <= (cz + radius) / spacing && count < capacity; j++) {
        const x = (i + scatterSample(i, j, 1)) * spacing
        const z = (j + scatterSample(i, j, 2)) * spacing
        const d = Math.hypot(x - cx, z - cz)
        const density = Math.min(1, (radius - d) / 14)
        if (scatterSample(i, j, 3) >= density * 0.88) continue
        if (!local.some(({ rings: [outer, ...holes], bounds: [a, b, c, e] }) =>
          x > a && x < c && z > b && z < e && inside(x, z, outer) && !holes.some((ring) => inside(x, z, ring)))) continue
        const height = 0.58 + scatterSample(i, j, 4) * 0.84
        transform.position.set(x, 0.197, z)
        transform.rotation.y = scatterSample(i, j, 5) * Math.PI * 2
        transform.scale.set(1.05, height, 1.05)
        transform.updateMatrix()
        mesh.setMatrixAt(count, transform.matrix)
        mesh.setColorAt(count++, tint.setRGB(0.7 + scatterSample(i, j, 6) * 0.38,
          0.76 + scatterSample(i, j, 7) * 0.33, 0.68 + scatterSample(i, j, 8) * 0.35))
      }
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })

  return <instancedMesh ref={group} args={[geometry, undefined, capacity]} count={0} frustumCulled={false} receiveShadow>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.96} />
  </instancedMesh>
}
