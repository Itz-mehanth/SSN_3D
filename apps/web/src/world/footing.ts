import type { Material, Mesh, Object3D, Vector4 } from 'three'
import { makeRideHeight } from '../drive-model.ts'
import type { CampusData, Point } from '../campus-scene'

type Height = (x: number, z: number) => number
/** The open ground of the whole campus, as world.tsx draws it. */
export const lawnTop = 0.17

/** Heights for wheels and for feet, from the mapped surfaces alone. */
export function groundHeights(data: Pick<CampusData, 'landscape' | 'areas' | 'dividedRoad' | 'routes'>) {
  const elevations = { asphalt: 0.19, paving: 0.2, grooved: 0.215, kerb: 0.19, lawn: lawnTop }, divided = { median: 0.36, sidewalk: 0.205, verge: lawnTop }
  const mapped = makeRideHeight([
    ...data.landscape.surfaces.map(({ kind, polygons }) => ({ height: elevations[kind], polygons })),
    ...data.areas.map(({ polygons }) => ({ height: lawnTop, polygons })),
    { height: 0.205, polygons: data.landscape.park.paths },
    ...(['verge', 'sidewalk', 'median'] as const).map((kind) => ({ height: divided[kind], polygons: data.dividedRoad?.[kind] ?? [] })),
  ], data.routes.map(({ kind, ...route }) => ({ ...route, height: kind === 'road' ? 0.19 : 0.2 })))
  // Most of the campus is on no mapped surface, but it is drawn all the same.
  const ride: Height = (x, z) => Math.max(lawnTop, mapped(x, z))
  return { ride }
}

/** Every level triangle low enough to step on, whatever mesh it belongs to. Plants, water, glass and people are not ground. */
function levels(world: Object3D, from: number, to: number, visit: (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, y: number) => void) {
  world.traverse((o) => {
    const mesh = o as Mesh, material = [mesh.material].flat()[0] as Material | undefined
    if (!mesh.isMesh || 'isInstancedMesh' in o || !material || material.transparent || /terrain|foliage|grass|water/.test(material.customProgramCacheKey())) return
    const { index } = mesh.geometry, p = mesh.geometry.getAttribute('position')
    if (!index || !p || mesh.geometry.getAttribute('plant')) return
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), y = p.getY(a)
      if (y < from || y > to) continue
      const b = index.getX(i + 1), c = index.getX(i + 2)
      if (Math.abs(p.getY(b) - y) > 0.05 || Math.abs(p.getY(c) - y) > 0.05) continue
      visit(p.getX(a), p.getZ(a), p.getX(b), p.getZ(b), p.getX(c), p.getZ(c), y)
    }
  })
}

const cellSize = 4
/** What is really drawn underfoot: kerbs, plinths, steps and floors that no map knows about. */
export class Treads {
  private readonly corners: number[] = []
  private readonly cells = new Map<number, number[]>()
  constructor(world: Object3D) {
    levels(world, lawnTop - 0.004, 0.62, (ax, az, bx, bz, cx, cz, y) => {
      // Slivers such as railings and bench slats hold nobody up.
      const area = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2, longest = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz))
      if (area * 2 < longest * 0.09) return
      const id = this.corners.push(ax, az, bx, bz, cx, cz, y) - 7
      for (let i = Math.floor(Math.min(ax, bx, cx) / cellSize); i <= Math.floor(Math.max(ax, bx, cx) / cellSize); i++) for (let k = Math.floor(Math.min(az, bz, cz) / cellSize); k <= Math.floor(Math.max(az, bz, cz) / cellSize); k++) {
        const key = i * 65536 + k, list = this.cells.get(key)
        if (list) list.push(id); else this.cells.set(key, [id])
      }
    })
  }
  at(x: number, z: number) {
    let top = 0; const list = this.cells.get(Math.floor(x / cellSize) * 65536 + Math.floor(z / cellSize)), q = this.corners
    if (list) for (const t of list) {
      if (q[t + 6] <= top) continue
      const a = (q[t + 2] - q[t]) * (z - q[t + 1]) - (x - q[t]) * (q[t + 3] - q[t + 1]), b = (q[t + 4] - q[t + 2]) * (z - q[t + 3]) - (x - q[t + 2]) * (q[t + 5] - q[t + 3]), c = (q[t] - q[t + 4]) * (z - q[t + 5]) - (x - q[t + 4]) * (q[t + 1] - q[t + 5])
      if (a >= 0 && b >= 0 && c >= 0 || a <= 0 && b <= 0 && c <= 0) top = q[t + 6]
    }
    return top
  }
}
/** Set by the world once it is built; until then only the map is known. `at` is what shoes stand on, steps included. */
export const footing: { treads: Treads | null; at: Height } = { treads: null, at: () => lawnTop }

/**
 * Where grass cannot grow (red) and where it escapes the mower at the foot of a tree (green), half a metre a texel.
 * Each texel asks 16 points, so an edge stays straight however many triangles it is made of.
 */
export function groundMask(world: Object3D, extent: Vector4, floors: Point[][][], trees: number[][], perMetre = 2) {
  const width = Math.round(extent.z * perMetre), height = Math.round(extent.w * perMetre), bits = new Uint16Array(width * height), data = new Uint8Array(width * height * 2), fine = perMetre * 4
  const across = (x: number) => (x - extent.x) * fine - 0.5, down = (z: number) => (z - extent.y) * fine - 0.5
  const row = (j: number, from: number, to: number) => {
    const y = j >> 2, down4 = (j & 3) * 4
    for (let i = Math.max(0, Math.ceil(from)), end = Math.min(width * 4 - 1, Math.floor(to)); i <= end; i++) {
      if (!(i & 3) && i + 3 <= end) { bits[y * width + (i >> 2)] |= 15 << down4; i += 3 } else bits[y * width + (i >> 2)] |= 1 << (down4 + (i & 3))
    }
  }
  /** Fills a ring, or a triangle, between each pair of crossings. */
  const fill = (xs: number[][]) => {
    let low = Infinity, high = -Infinity; for (const ring of xs) for (let i = 1; i < ring.length; i += 2) { low = Math.min(low, ring[i]); high = Math.max(high, ring[i]) }
    for (let j = Math.max(0, Math.ceil(low)); j <= Math.min(height * 4 - 1, Math.floor(high)); j++) {
      const cuts: number[] = []
      for (const ring of xs) for (let i = 0, n = ring.length; i < n; i += 2) { const ax = ring[i], ay = ring[i + 1], bx = ring[(i + 2) % n], by = ring[(i + 3) % n]; if (ay > j !== by > j) cuts.push(ax + (j - ay) * (bx - ax) / (by - ay)) }
      if (cuts.length > 2) cuts.sort((a, b) => a - b); else if (cuts[0] > cuts[1]) cuts.reverse()
      for (let i = 0; i + 1 < cuts.length; i += 2) row(j, cuts[i], cuts[i + 1])
    }
  }
  levels(world, lawnTop - 0.004, 0.42, (ax, az, bx, bz, cx, cz) => fill([[across(ax), down(az), across(bx), down(bz), across(cx), down(cz)]]))
  for (const polygon of floors) fill(polygon.map((ring) => ring.flatMap(([x, z]) => [across(x), down(z)])))
  for (let i = 0; i < bits.length; i++) if (bits[i]) { let n = bits[i], count = 0; while (n) { n &= n - 1; count++ } data[i * 2] = Math.round(count / 16 * 255) }
  for (const [x, z, trunk] of trees) {
    const reach = (trunk * 1.8 + 0.7) * perMetre, cx = (x - extent.x) * perMetre - 0.5, cz = (z - extent.y) * perMetre - 0.5
    for (let j = Math.max(0, Math.floor(cz - reach)); j <= Math.min(height - 1, cz + reach); j++) for (let i = Math.max(0, Math.floor(cx - reach)); i <= Math.min(width - 1, cx + reach); i++) {
      const near = 1.6 * (1 - Math.hypot(i - cx, j - cz) / reach), at = (j * width + i) * 2 + 1
      if (near > 0) data[at] = Math.max(data[at], Math.min(255, near * 255))
    }
  }
  return { width, height, data }
}

/** Where the ground map means open country beyond the wall, with its paddies and scrub. A blend of verge and bare soil is brighter than that, and is neither. */
export const wildGlsl = 'smoothstep(.1, .18, cover.r) * smoothstep(.14, .24, cover.g) * (1. - step(.6, cover.g)) * (1. - step(.45, cover.r)) * (1. - smoothstep(.48, .55, cover.r + cover.g))'
const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The same rule, for tests and for anything placed by the ground map. */
export const wildShare = (r: number, g: number) => ramp(0.1, 0.18, r) * ramp(0.14, 0.24, g) * (g < 0.6 ? 1 : 0) * (r < 0.45 ? 1 : 0) * (1 - ramp(0.48, 0.55, r + g))
