import { ShapeUtils, Vector2 } from 'three'
import { Surf, rgb, type V3 } from './mesher.ts'
import type { P2, Polygon } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import type { Board } from './boards.ts'

export interface WalkFittings {
  /** Raised floors. `rise` is the height above the ground. */
  terraces: { id: string; ring: P2[]; rise: number; tone?: 'granite' | 'slab' | 'concrete' }[]
  /** A sloping walk. `rise` is its height at each end, `rail` how far right of the middle a handrail stands. */
  ramps: { id: string; from: P2; to: P2; widthM: number; rise: [number, number]; rail?: number[] }[]
  /** Clipped rows along a line. People cannot walk through them. */
  hedges: { id: string; line: P2[]; heightM: number; plant?: 'croton' }[]
  boards: Board[]
}
const g = 0.17, concrete = rgb('#aeaca5'), steel = rgb('#c3c8cb'), white = rgb('#eceeec'), blue = rgb('#1f62c0'), tones = { concrete, granite: rgb('#3b3c40'), slab: rgb('#cfc9bb') }
const closed = (ring: P2[]) => [...ring, ring[0]]
/** A point `t` of the way up a ramp and `across` metres right of its middle. */
const rampSpot = ({ from: [ax, az], to: [bx, bz] }: WalkFittings['ramps'][number]) => { const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; return (t: number, across: number): P2 => [ax + ux * l * t - uz * across, az + uz * l * t + ux * across] }
const boardPosts = ({ at: [x, z], yaw, width }: Board): [P2, P2] => { const d = width * 0.3; return [[x - Math.cos(yaw) * d, z + Math.sin(yaw) * d], [x + Math.cos(yaw) * d, z - Math.sin(yaw) * d]] }

/** Walk collisions and floor heights, from the same list the drawing uses. */
export function walkSolids({ terraces, ramps, hedges, boards }: WalkFittings) {
  const solids: P2[][][] = [], strip = ([ax, az]: P2, [bx, bz]: P2, half: number) => { const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * half, nz = (bx - ax) / l * half; solids.push([closed([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]])]) }
  for (const { line } of hedges) for (let i = 1; i < line.length; i++) strip(line[i - 1], line[i], 0.4)
  for (const board of boards) strip(...boardPosts(board), 0.12)
  const floors = terraces.map(({ ring, rise }) => ({ height: g + rise, polygons: [[closed(ring)]] as Polygon[] }))
  for (const ramp of ramps) {
    const { rise: [low, high], widthM, rail = [] } = ramp, spot = rampSpot(ramp), n = Math.max(1, Math.ceil(Math.abs(high - low) / 0.03))
    for (let i = 0; i < n; i++) floors.push({ height: g + low + (high - low) * (i + 0.5) / n, polygons: [[closed([spot(i / n, -widthM / 2), spot((i + 1) / n, -widthM / 2), spot((i + 1) / n, widthM / 2), spot(i / n, widthM / 2)])]] })
    for (const t of rail) strip(spot(0, t), spot(1, t), 0.05)
  }
  return { solids, floors }
}

export function walkFittings({ terraces, ramps, hedges, boards }: WalkFittings, sinkAt: (p: P2) => Sink) {
  for (const { ring, rise, tone = 'concrete' } of terraces) {
    const { solid } = sinkAt(ring[0]), area = ring.reduce((sum, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return sum + ax * bz - bx * az }, 0)
    solid.polygon(ring, ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []), g + rise, tones[tone], (tone === 'slab' ? Surf.paving : Surf.step) as 0)
    ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az) || 1, out = Math.sign(area); solid.quad([ax, g - 0.1, az], [bx, g - 0.1, bz], [bx, g + rise, bz], [ax, g + rise, az], tones[tone], Surf.step, [(bz - az) / l * out, 0, (ax - bx) / l * out], [0.85, 0.85, 1, 1]) })
  }
  for (const ramp of ramps) {
    const { rise: [low, high], widthM, rail = [] } = ramp, spot = rampSpot(ramp), { solid } = sinkAt(ramp.from), h = widthM / 2, [a, b, c, d] = [spot(0, -h), spot(1, -h), spot(1, h), spot(0, h)], length = Math.hypot(ramp.to[0] - ramp.from[0], ramp.to[1] - ramp.from[1])
    solid.quad([a[0], g + low, a[1]], [b[0], g + high, b[1]], [c[0], g + high, c[1]], [d[0], g + low, d[1]], concrete, Surf.concrete, [0, 1, 0])
    for (const [p, q, side] of [[a, b, -1], [d, c, 1]] as const) { const n = spot(0, side), o = spot(0, 0); solid.quad([p[0], g - 0.1, p[1]], [q[0], g - 0.1, q[1]], [q[0], g + high, q[1]], [p[0], g + low, p[1]], concrete, Surf.concrete, [n[0] - o[0], 0, n[1] - o[1]], [0.85, 0.85, 1, 1]) }
    for (const t of rail) {
      const posts = Math.max(1, Math.round(length / 1.2)), at = (k: number, up: number): V3 => { const [x, z] = spot(k, t); return [x, g + low + (high - low) * k + up, z] }
      for (let i = 0; i <= posts; i++) { const [x, y, z] = at(i / posts, 0); solid.cylinder(x, y - 0.02, z, 0.022, 0.022, 0.92, 8, steel, Surf.metal) }
      for (const up of [0.5, 0.9]) for (const [dx, dy] of [[0.025, 0], [0, 0.025]] as const) {
        const [p, q] = [at(0, up), at(1, up)], s = spot(0, t + dx), o = spot(0, t), ox = s[0] - o[0], oz = s[1] - o[1], corners: V3[] = [[p[0] - ox, p[1] - dy, p[2] - oz], [q[0] - ox, q[1] - dy, q[2] - oz], [q[0] + ox, q[1] + dy, q[2] + oz], [p[0] + ox, p[1] + dy, p[2] + oz]]
        solid.quad(corners[0], corners[1], corners[2], corners[3], steel, Surf.metal); solid.quad(corners[1], corners[0], corners[3], corners[2], steel, Surf.metal)
      }
    }
  }
  for (const { line, heightM, plant = 'hedge' } of hedges) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.62)), { beds } = sinkAt([ax, az])
    for (let k = 0; k <= n; k++) beds.push({ species: plant, x: ax + (bx - ax) * k / n, y: 0.12, z: az + (bz - az) * k / n, height: heightM, crown: 1 })
  }
  for (const board of boards) {
    const { at: [x, z], yaw, width, height, low, shows } = board, { solid } = sinkAt([x, z]), map = shows === 'map', thick = map ? 0.28 : 0.08, back = -thick / 2 - 0.012, body = map ? white : blue, r = map ? 0.085 : 0.05
    for (const [px, pz] of boardPosts(board)) solid.cylinder(px, 0.1, pz, r, r, g + low, 10, body, Surf.metal)
    solid.box(x + Math.sin(yaw) * back, g + low, z + Math.cos(yaw) * back, width + 0.06, height + 0.06, thick, body, Surf.metal, yaw, { bottom: true })
  }
}
