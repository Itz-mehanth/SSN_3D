import type { Construction, Site } from './construction.ts'
/**
 * The smaller things that make the campus a place: courts and their nets, stands, food counters, the shrine by the coach yard,
 * parked two-wheelers, entrance portals and what stands on the roofs. Positions come from data/campus/amenities.json.
 */
import type { FlagGround, Shopfront } from './shops.ts'
import type { P2 } from './architecture.ts'
import type { HostelGround, HostelPark } from './hostel-park.ts'
import { benchBoxes, type GentsNine } from './gents-nine.ts'
import { benchSolids, type BenchSpot } from './tower-benches.ts'
import type { Bed, Sink } from './landmarks.ts'
import { chaiTruck, foodPark, freshCrush, juiceCoffee, nilavans, smallCanteen, snowSnacks } from './food-places.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

type Line = { from: P2; to: P2 }
/** The running track: an outer and an inner line with the same number of points, and its lanes. */
export interface Track { lanes: number; outer: P2[]; inner: P2[] }
export interface Amenities {
  flagGround: FlagGround
  hostelPark: HostelPark
  gentsNine: GentsNine
  towerBenches?: { at: BenchSpot[] }
  gentsGround: HostelGround
  /** Standing water along the highway. */
  roadsideWater: { id: string; ring: P2[] }[]
  shopfronts: Shopfront[]
  yards: { id: string; kind: 'red' | 'pavers' | 'concrete' | 'tarmac' | 'court'; polygons: P2[][][] }[]
  stands: { id: string }[]
  skylights: { on: string; kind: 'barrel' | 'box'; at: P2[]; size: P2 }[]
  pergolas: { ring: P2[]; height: number; /** Slats that follow a line along a wall. */ strip?: { line: P2[]; width: number }; /** A thin white roof beside it, on one post. */ canopy?: [P2, P2, P2] }[]
  portals: { id: string; at: P2; yaw: number; width: number; height: number; text: string; sub?: string }[]
  stalls: { id: string; name: string; colour: string; roof: string; yaw: number; ring: P2[]; as?: 'fresh-crush' | 'chai-truck' | 'juice-coffee' | 'snow-snacks' | 'nilavan' | 'canteen' | 'food-park' }[]
  sheds: { id: string; roof: string; ring: P2[]; as?: 'shops' | 'room' | 'block'; guess?: string }[]
  cars: [number, number, number][]
  /** Low walls and wire fences that stand on their own, along an open line. */
  edges: { id: string; kind: 'wall' | 'wire'; line: P2[]; heightM: number }[]
  bikes: (Line & { count: number; yaw: number })[]
  walls: (Line & { height: number; faces: string[]; /** The college's letters at the right-hand end. */ logo?: string })[]
  hexagon: { at: P2; outer: P2[]; gaps: number[] }
  construction: Construction
  sites: Site[]
  track: Track
  /** Ways that are driven but have no paving, kerb, paint or lamps. */
  unpaved: string[]
  parking: Parking; gateLamps: [number, number, number][]; barricades: [number, number, number][]
}
/** The car park by the gate: bays run from one end of its west edge to the other. */
export interface Parking { bays: Line & { count: number; depth: number }; islands: P2[][]; fence: P2[]; sign: { at: P2; yaw: number; text: string }; booth: P2; boom: P2; lamps: [number, number, number][] }

const white = rgb('#eceeec'), steel = rgb('#9aa2a6'), dark = rgb('#23262a'), pale = rgb('#cfccc2'), net = rgb('#e6e8e4')
const ground = 0.17

/** Work in a frame of its own: x to the right, z towards the viewer standing in front. */
function frame([x, z]: P2, yaw: number, solid: Mesher) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const n = (nx: number, ny: number, nz: number): V3 => [nx * c + nz * s, ny, -nx * s + nz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.concrete) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw, { bottom: true }) }
  const post = (lx: number, y: number, lz: number, r: number, h: number, color: V3, sides = 6) => { const q = p(lx, y, lz); solid.cylinder(q[0], y, q[2], r, r, h, sides, color, Surf.metal, false) }
  return { p, n, box, post }
}
const middle = (ring: P2[]): P2 => { const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] }
/** Width and depth of a ring as seen along a yaw. */
function spread(ring: P2[], yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), xs = ring.map(([x, z]) => x * c - z * s), zs = ring.map(([x, z]) => x * s + z * c)
  const lx = (Math.min(...xs) + Math.max(...xs)) / 2, lz = (Math.min(...zs) + Math.max(...zs)) / 2
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs), at: [lx * c + lz * s, -lx * s + lz * c] as P2 }
}

/* ------------------------------------------------------------------ courts */

export type Sport = 'basketball' | 'tennis' | 'volleyball'
export const courtSize: Record<Sport, P2> = { basketball: [15, 28], tennis: [10.97, 23.77], volleyball: [9, 18] }
const arc = (cx: number, cz: number, r: number, a0: number, a1: number, steps = 24): P2[] => Array.from({ length: steps + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / steps; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] })
const oblong = (x0: number, x1: number, z0: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]

/** Regulation markings about the middle of a court whose long side runs along z. */
export function markings(sport: Sport): P2[][] {
  const [w, l] = courtSize[sport], x = w / 2, z = l / 2, out: P2[][] = [oblong(-x, x, -z, z)]
  if (sport === 'volleyball') return [...out, [[-x, 0], [x, 0]], [[-x, -3], [x, -3]], [[-x, 3], [x, 3]]]
  if (sport === 'tennis') { const s = 8.23 / 2; return [...out, [[-s, -z], [-s, z]], [[s, -z], [s, z]], [[-s, -6.4], [s, -6.4]], [[-s, 6.4], [s, 6.4]], [[0, -6.4], [0, 6.4]]] }
  out.push([[-x, 0], [x, 0]], arc(0, 0, 1.8, 0, Math.PI * 2, 36))
  for (const e of [-1, 1]) {
    const hoop = e * (z - 1.575), bend = Math.acos(6.6 / 6.75)
    out.push([[-2.45, e * z], [-2.45, e * (z - 5.8)], [2.45, e * (z - 5.8)], [2.45, e * z]])
    out.push(arc(0, e * (z - 5.8), 1.8, 0, -e * Math.PI, 18))
    out.push([[-6.6, e * z], [-6.6, hoop - e * Math.sin(bend) * 6.75], ...arc(0, hoop, 6.75, e > 0 ? Math.PI + bend : Math.PI - bend, e > 0 ? Math.PI * 2 - bend : bend, 30), [6.6, e * z]])
  }
  return out
}
/** The coloured floor inside the lines, as seen from above: blue three-point areas with a dark key on the campus court; by the hostels lilac ends, cream three-point areas and a filled centre circle. */
export function courtFloor(sport: Sport, home = false): { outer: P2[]; tone: 'end' | 'arc' | 'key' | 'dot' }[] {
  if (sport !== 'basketball') return []
  const z = 14
  return [...home ? [{ tone: 'dot' as const, outer: arc(0, 0, 1.8, 0, Math.PI * 2, 36) }] : [], ...[-1, 1].flatMap((e) => [
    ...home ? [{ tone: 'end' as const, outer: oblong(-7.5, 7.5, Math.min(e * z, e * (z - 4.6)), Math.max(e * z, e * (z - 4.6))) }] : [],
    { tone: 'arc' as const, outer: [[-6.75, e * z] as P2, ...arc(0, e * (z - 1.575), 6.75, e > 0 ? Math.PI : Math.PI, e > 0 ? Math.PI * 2 : 0, 30), [6.75, e * z] as P2, [-6.75, e * z] as P2] },
    { tone: 'key' as const, outer: oblong(-2.45, 2.45, Math.min(e * z, e * (z - 5.8)), Math.max(e * z, e * (z - 5.8))) },
  ])]
}

/** Nets are thin cords, close enough to read as mesh without a texture. */
function mesh(f: ReturnType<typeof frame>, solid: Mesher, half: number, low: number, high: number, simple: boolean, gap = 0.16) {
  const cord = (x0: number, y0: number, x1: number, y1: number, r = 0.006) => { const flat = y0 === y1; solid.quad(f.p(x0 - (flat ? 0 : r), y0 - (flat ? r : 0), 0), f.p(x1 + (flat ? 0 : -r) + (flat ? 0 : 2 * r), y0 - (flat ? r : 0), 0), f.p(x1 + (flat ? 0 : r), y1 + (flat ? r : 0), 0), f.p(x0 - (flat ? 0 : r), y1 + (flat ? r : 0), 0), dark, Surf.metal, f.n(0, 0, 1)) }
  if (!simple) { for (let x = -half; x <= half; x += gap) cord(x, low, x, high); for (let y = low; y < high; y += gap) cord(-half, y, half, y) }
  f.box(0, high - 0.03, 0, half * 2, 0.07, 0.02, net, Surf.plaster)
}

export function court(sport: Sport, at: P2, solid: Mesher, simple: boolean, turn = 0, home = false) {
  const f = frame(at, turn, solid)
  if (sport === 'basketball') for (const e of [-1, 1]) {
    // One leg behind the line, an arm over it, a white board with its square, and the ring.
    const base = e * 15.1, board = e * 12.8
    f.post(0, ground, base, 0.09, 3.5, steel, 8); f.box(0, ground, base, 0.7, 0.12, 0.7, pale)
    if (!simple) {
      // Pad round the leg, stays from leg to arm and from arm to board, bolts at the foot and a soft edge under the board.
      f.box(0, ground + 0.12, base, 0.3, 1.75, 0.3, rgb('#2c4f86'), Surf.concrete); const beam = (y0: number, z0: number, y1: number, z1: number, x: number, r = 0.03) => { const a = f.p(x, y0, z0), b = f.p(x, y1, z1), nx = f.n(1, 0, 0); for (const [dy, up] of [[r, 1], [-r, -1]] as const) solid.quad([a[0] - nx[0] * r, a[1] + dy, a[2] - nx[2] * r], [a[0] + nx[0] * r, a[1] + dy, a[2] + nx[2] * r], [b[0] + nx[0] * r, b[1] + dy, b[2] + nx[2] * r], [b[0] - nx[0] * r, b[1] + dy, b[2] - nx[2] * r], steel, Surf.metal, [0, up, 0]); for (const s of [-1, 1]) solid.quad([a[0] + nx[0] * r * s, a[1] - r, a[2] + nx[2] * r * s], [a[0] + nx[0] * r * s, a[1] + r, a[2] + nx[2] * r * s], [b[0] + nx[0] * r * s, b[1] + r, b[2] + nx[2] * r * s], [b[0] + nx[0] * r * s, b[1] - r, b[2] + nx[2] * r * s], steel, Surf.metal, f.n(s, 0, 0)) }
      beam(2.2, base, 3.36, base - e * 1.3, 0); for (const s of [-0.5, 0.5]) { beam(3.4, base - e * 0.5, 3.75, board + e * 0.05, s * 0.9); f.box(s * 0.62, ground + 0.12, base + s * 0.5, 0.05, 0.05, 0.05, dark, Surf.metal) }
      f.box(0, 2.86, board, 1.84, 0.07, 0.09, rgb('#2c4f86'), Surf.concrete)
    }
    f.box(0, 3.35, (base + board) / 2, 0.1, 0.12, Math.abs(base - board), steel, Surf.metal)
    f.box(0, 2.9, board, 1.8, 1.05, 0.05, white, Surf.metal)
    for (const [x, y, w, h] of [[0, 3.02, 0.62, 0.05], [0, 3.47, 0.62, 0.05], [-0.3, 3.02, 0.05, 0.5], [0.3, 3.02, 0.05, 0.5]]) f.box(x, y, board - e * 0.035, w, h, 0.012, rgb('#c23a2a'), Surf.plaster)
    const ring = 12, rim = f.p(0, 3.05, board - e * 0.4)
    for (let i = 0; i < ring; i++) { const a = (i + 0.5) / ring * Math.PI * 2; solid.box(rim[0] + Math.cos(a) * 0.23, 3.05, rim[2] + Math.sin(a) * 0.23, 0.125, 0.02, 0.02, rgb('#d3552c'), Surf.metal, -a + Math.PI / 2) }
    if (!simple) for (let i = 0; i < ring; i++) { const a = i / ring * Math.PI * 2, b = a + 0.5; solid.quad([rim[0] + Math.cos(a) * 0.225, 3.05, rim[2] + Math.sin(a) * 0.225], [rim[0] + Math.cos(a + 0.05) * 0.225, 3.05, rim[2] + Math.sin(a + 0.05) * 0.225], [rim[0] + Math.cos(b + 0.05) * 0.14, 2.63, rim[2] + Math.sin(b + 0.05) * 0.14], [rim[0] + Math.cos(b) * 0.14, 2.63, rim[2] + Math.sin(b) * 0.14], net, Surf.plaster, [Math.cos(a), 0, Math.sin(a)]) }
    if (home && e > 0 && !simple) {
      // Two plank benches inside the fence, a bin, and a ball left on the floor.
      for (const z of [-4.5, 4.5]) { for (const dz of [-0.9, 0.9]) f.box(8.05, ground, z + dz, 0.34, 0.4, 0.1, pale, Surf.concrete); f.box(8.05, ground + 0.4, z, 0.4, 0.05, 2.3, rgb('#7a5a3a'), Surf.wood) }
      f.post(8, ground, 0, 0.24, 0.75, rgb('#2f7a52'), 12)
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * Math.PI / 6, r0 = Math.cos(a) * 0.12, r1 = Math.cos(a + Math.PI / 6) * 0.12, q = f.p(4.2, 0, 7.1); solid.cylinder(q[0], ground + 0.165 + Math.sin(a) * 0.12, q[2], r0, r1, (Math.sin(a + Math.PI / 6) - Math.sin(a)) * 0.12, 12, rgb('#c4622b'), Surf.concrete, false) }
    }
  } else {
    const volley = sport === 'volleyball', half = volley ? 5.1 : 6.4, top = volley ? 2.43 : 1.07, low = volley ? 1.43 : 0.2
    for (const s of [-1, 1]) { f.post(s * half, ground, 0, 0.05, top + 0.1, volley ? rgb('#3d5f8a') : dark, 8); f.box(s * half, ground, 0, 0.4, 0.05, 0.4, pale) }
    mesh(f, solid, half - 0.05, ground + low, ground + top, simple, volley ? 0.2 : 0.16)
    // The umpire's ladder chair.
    const x = half + 0.9, seat = volley ? 1.5 : 1.7
    for (const dx of [-0.3, 0.3]) for (const dz of [-0.35, 0.35]) f.post(x + dx, ground, dz, 0.025, seat, steel)
    f.box(x, ground + seat, 0, 0.7, 0.06, 0.8, rgb('#3f6f9a'), Surf.wood); f.box(x + 0.33, ground + seat, 0, 0.05, 0.6, 0.8, rgb('#3f6f9a'), Surf.wood)
    for (let i = 1; i < 5; i++) f.box(x - 0.3, ground + i * 0.3, 0, 0.03, 0.03, 0.7, steel, Surf.metal)
  }
}

/** A chain-link fence: posts, rails and, near by, a slack diamond of wires. */
export function fence(ring: P2[], solid: Mesher, height: number, open: number[] = [], color = steel) {
  for (let i = 1; i < ring.length; i++) {
    if (open.includes(i - 1)) continue
    const [a, b] = [ring[i - 1], ring[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), f = frame([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], yaw, solid)
    const posts = Math.max(1, Math.round(l / 3)); for (let k = 0; k <= posts; k++) f.post(-l / 2 + l * k / posts, ground, 0, 0.035, height, color)
    for (const y of [0.1, height / 2, height]) f.box(0, ground + y, 0, l, 0.035, 0.035, color, Surf.metal)
    for (let x = -l / 2 + 0.3; x < l / 2; x += 0.3) f.box(x, ground + 0.1, 0, 0.008, height - 0.1, 0.008, color, Surf.metal)
  }
}

/** Five concrete steps under a pale sheet: the strip between the clay court and the basketball court, open on both sides. */
export function stand(ring: P2[], solid: Mesher) {
  const { w, d, at } = spread(ring, 0), f = frame(at, 0, solid), rows = 4, tread = w / 2 / rows
  for (const s of [-1, 1]) for (let i = 0; i < rows; i++) f.box(s * (w / 2 - tread * (i + 0.5)), ground, 0, tread, 0.4 * (i + 1), d - 0.6, i % 2 ? pale : rgb('#bdbab0'), Surf.step)
  const bays = Math.round(d / 5)
  for (let i = 0; i <= bays; i++) { const z = -d / 2 + 0.5 + (d - 1) * i / bays; f.post(0, ground + 1.6, z, 0.07, 3, steel, 8); for (const s of [-1, 1]) f.box(s * w / 4, 4.55, z, w / 2, 0.09, 0.07, steel, Surf.metal) }
  for (let i = 0; i < 8; i++) f.box(-w / 2 + (i + 0.5) * w / 8, 4.68 + Math.sin((i + 0.5) / 8 * Math.PI) * 0.25, 0, w / 8 + 0.02, 0.05, d, i % 2 ? white : rgb('#dfe2df'), Surf.metal)
}

/* ------------------------------------------------------------------ food */

/** Drawn from a photograph where there is one. Otherwise plain: a room, a counter with its shutter half down, a sheet on posts and the listed name, because nothing more is known. */
export function stall(place: Pick<Amenities['stalls'][number], 'ring' | 'name' | 'colour' | 'roof' | 'yaw' | 'as'>, sink: Sink, _simple: boolean) {
  if (place.as) return { 'fresh-crush': freshCrush, 'chai-truck': chaiTruck, 'juice-coffee': juiceCoffee, 'snow-snacks': snowSnacks, nilavan: nilavans, canteen: smallCanteen, 'food-park': foodPark }[place.as](place, sink)
  const { ring, name, colour, roof, yaw } = place, { solid, signs } = sink
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, solid), tone = rgb(colour), sheet = rgb(roof), wall = rgb('#d3cec0')
  const hw = w / 2 - 0.2, back = -d / 2 + 0.15, front = d / 2 - Math.min(1.2, d * 0.28), high = 2.75
  f.box(0, 0.05, 0, w, 0.2, d, rgb('#a39c8f'))
  f.box(0, 0.25, back, hw * 2, high, 0.12, wall); for (const s of [-1, 1]) f.box(s * hw, 0.25, (back + front) / 2, 0.12, high, front - back, wall)
  f.box(0, 0.25, front, hw * 2, 0.95, 0.2, wall); f.box(0, 1.2, front + 0.06, hw * 2, 0.05, 0.42, rgb('#a7a59d'))
  for (let i = 0; i < 6; i++) f.box(0, 2.3 - i * 0.1, front, hw * 2 - 0.12, 0.09, i % 2 ? 0.05 : 0.07, steel, Surf.metal); f.box(0, 2.4, front, hw * 2, 0.6, 0.12, wall)
  const ribs = Math.round(w / 0.42), y = (z: number) => 3.1 + (z + d / 2) / d * 0.35
  for (const z of [-d / 2 - 0.1, d / 2 + 0.2]) f.box(0, y(z) - 0.09, z, w + 0.3, 0.08, 0.06, steel, Surf.metal)
  for (let i = 0; i < ribs; i++) { const x0 = -w / 2 - 0.2 + i * (w + 0.4) / ribs, x1 = x0 + (w + 0.4) / ribs, lift = i % 2 ? 0.05 : 0, z0 = -d / 2 - 0.25, z1 = d / 2 + 0.4; for (const s of [1, -1]) solid.quad(f.p(x0, y(z0) + lift + s * 0.012, z0), f.p(x1, y(z0) + lift + s * 0.012, z0), f.p(x1, y(z1) + lift + s * 0.012, z1), f.p(x0, y(z1) + lift + s * 0.012, z1), sheet, Surf.metal, f.n(0, s, 0), s > 0 ? [1, 1, 1, 1] : [0.6, 0.6, 0.6, 0.6]) }
  for (const x of [-hw, hw]) f.post(x, 0.25, d / 2 + 0.1, 0.045, 3.1, steel, 8)
  if (name) { f.box(0, 2.5, front + 0.09, Math.min(hw * 1.9, name.length * 0.34 + 0.4), 0.42, 0.05, tone); signs.push({ text: name, position: f.p(0, 2.71, front + 0.125), yaw, width: Math.min(hw * 1.7, name.length * 0.3), height: 0.3, color: '#fff8e6' }) }
}
/** Work sheds behind the food park: block walls and a pale sheet. */
export function shed({ ring, roof }: Pick<Amenities['sheds'][number], 'ring' | 'roof'>, solid: Mesher) {
  const [a, b] = ring, yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), { w, d, at } = spread(ring, yaw), f = frame(at, yaw, solid)
  f.box(0, 0.05, 0, w - 0.6, 2.9, d - 0.6, rgb('#cfc9bb')); f.box(w * 0.2, 0.17, d / 2 - 0.29, 1, 2.1, 0.04, rgb('#4c5a63'), Surf.metal); f.box(-w * 0.22, 1.2, d / 2 - 0.29, 1.2, 0.9, 0.04, dark, Surf.metal)
  for (let i = 0, n = Math.round(w / 0.5); i < n; i++) f.box(-w / 2 + (i + 0.5) * w / n, 2.98 + (i % 2) * 0.04, 0, w / n + 0.01, 0.05, d + 0.3, rgb(roof), Surf.metal)
}

/* ------------------------------------------------------------------ parking */

export const bikePlaces = ({ from, to, count, yaw }: Amenities['bikes'][number]) => Array.from({ length: count }, (_, i) => ({ x: from[0] + (to[0] - from[0]) * (i + 0.5) / count, z: from[1] + (to[1] - from[1]) * (i + 0.5) / count, yaw: yaw + Math.sin(i * 7.3) * 0.06 }))
const paints = ['#1d1f22', '#7e1d1f', '#d7dad9', '#24466f', '#8a8f93', '#2a2a2d', '#b8322b', '#3f5a47'].map(rgb)
/** A scooter or a motorcycle on its stand, about 1.8 m long. */
export function bike(solid: Mesher, x: number, z: number, yaw: number, index: number) {
  const f = frame([x, z], yaw, solid), tone = paints[index * 5 % paints.length], black = rgb('#17181a'), chrome = rgb('#a7adb0'), scooter = index % 3 !== 1
  const wheel = (lx: number, r: number) => { const sides = 10; for (let i = 0; i < sides; i++) { const a = (i + 0.5) / sides * Math.PI * 2, h = r * 0.66, q = f.p(lx + Math.cos(a) * r * 0.84, 0, 0); solid.box(q[0], ground + r + Math.sin(a) * r * 0.84 - h * 0.25, q[2], h, h * 0.5, 0.1, black, Surf.metal, yaw) } f.box(lx, ground + r * 0.6, 0, r * 0.8, r * 0.8, 0.04, chrome, Surf.metal) }
  const r = scooter ? 0.23 : 0.3; wheel(-0.62, r); wheel(0.62, r)
  if (scooter) { f.box(-0.42, ground + 0.36, 0, 0.78, 0.34, 0.3, tone, Surf.tile); f.box(0.02, ground + 0.24, 0, 0.5, 0.07, 0.3, black); f.box(0.38, ground + 0.26, 0, 0.1, 0.62, 0.36, tone, Surf.tile); f.box(0.62, ground + 0.44, 0, 0.36, 0.08, 0.16, tone, Surf.tile) }
  else { f.box(0.08, ground + 0.6, 0, 0.5, 0.2, 0.24, tone, Surf.tile); f.box(0, ground + 0.26, 0, 0.42, 0.34, 0.24, chrome, Surf.metal); f.box(-0.72, ground + 0.62, 0, 0.36, 0.06, 0.18, tone, Surf.tile); f.box(0.58, ground + 0.4, 0, 0.05, 0.5, 0.16, chrome, Surf.metal) }
  f.box(-0.36, ground + (scooter ? 0.7 : 0.72), 0, 0.72, 0.09, 0.26, black); f.box(0.4, ground + 0.92, 0, 0.05, 0.05, 0.68, black, Surf.metal); f.box(0.48, ground + 0.78, 0, 0.1, 0.16, 0.18, scooter ? tone : chrome, Surf.tile)
  for (const s of [-1, 1]) f.box(0.4, ground + 0.97, s * 0.3, 0.02, 0.2, 0.02, chrome, Surf.metal)
}

/* ------------------------------------------------------------------ entrances and roofs */

/** Near-black stone wall with the names of the colleges in gold, one under the other from the left, and flowers along its foot. The lettering faces the road; the back was not seen. */
export function nameWall({ from, to, height, faces, logo }: Amenities['walls'][number], { solid, signs, beds }: Sink) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), yaw = -Math.atan2(to[1] - from[1], to[0] - from[0]), f = frame([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], yaw, solid)
  f.box(0, 0.05, 0, l, height, 0.4, rgb('#1d1a19'), Surf.stone)
  const step = (height - 0.35) / faces.length, tall = step * 0.86
  faces.forEach((text, i) => { const width = text.length * tall * 0.45; signs.push({ text, position: f.p(-l / 2 + 0.3 + width / 2, height - 0.1 - step * (i + 0.5), 0.215), yaw, width, height: tall, color: '#e2c063', style: 'small-caps' }) })
  if (logo) signs.push({ text: logo, position: f.p(l / 2 - 1.05, height * 0.66, 0.215), yaw, width: 1.5, height: 0.8, color: '#e2c063', style: 'logo' })
  for (let i = 0, n = Math.floor(l / 0.7); i < n; i++) { const [x, , z] = f.p(-l / 2 + (i + 0.5) * l / n, 0, 0.75); beds.push({ species: 'flower', x, y: 0.17, z, height: 0.42, crown: 0.75 }) }
}

/** A tall frame around the doors: dark slabs of stone and glass at SNU. */
export function portal(door: Amenities['portals'][number], sink: Sink) {
  const { at, yaw, width: w, height: h, text, sub } = door, { solid, glass, signs, beds } = sink
  const f = frame(at, yaw, solid), slate = rgb('#3c3f43'), pane = (x0: number, x1: number, y0: number, y1: number, z: number) => glass.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), rgb('#6f97a0'), 200 as SurfId, f.n(0, 0, 1), [1, 1, 1, 1], [0, 0, x1 - x0, y1 - y0])
  f.box(0, 0.05, 2.2, w + 2, 0.2, 5, rgb('#b5aa9a'), Surf.paving)
  // White piers and lintel standing proud of the wall, a slate slab beside the glass, and a deep canopy.
  for (const s of [-1, 1]) f.box(s * (w / 2 + 0.3), 0.2, 0.9, 0.6, h, 1.8, white, Surf.plaster); f.box(0, h - 0.4, 0.9, w + 1.2, 0.8, 1.8, white, Surf.plaster)
  f.box(-w * 0.2, 0.2, 0.65, w * 0.6, h - 0.6, 0.5, slate, Surf.stone); pane(w * 0.1, w / 2, 0.25, h - 0.4, 0.75)
  for (let y = 0.25; y < h - 1; y += 1.55) f.box(w * 0.3, y, 0.8, w * 0.4, 0.06, 0.07, dark, Surf.metal); for (let i = 0; i <= 3; i++) f.box(w * 0.1 + i * w * 0.4 / 3, 0.25, 0.8, 0.06, h - 0.65, 0.07, dark, Surf.metal)
  f.box(0, 3.5, 2, w + 0.4, 0.3, 3.2, white, Surf.plaster); for (const s of [-1, 1]) f.box(s * w * 0.44, 0.2, 3.2, 0.32, 3.3, 0.32, white, Surf.plaster)
  f.box(-w * 0.2, 0.25, 0.92, 2.4, 2.5, 0.04, dark, Surf.metal)
  signs.push({ text, position: f.p(-w * 0.2, h * 0.62, 0.92), yaw, width: w * 0.54, height: 0.5, color: '#e6e8e8' }); if (sub) signs.push({ text: sub, position: f.p(-w * 0.2, h * 0.62 - 0.6, 0.92), yaw, width: w * 0.3, height: 0.34, color: '#cfd3d4' })
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const q = f.p(s * (w / 2 + 1.6 + i * 1.1), 0, 1.6); beds.push({ species: i % 2 ? 'hedge' : 'croton', x: q[0], y: 0.17, z: q[2], height: 0.8, crown: 1.1 }) }
}

/** White steel frames with slats, standing against the wall the full height of the building. */
/** Where the posts of a slatted strip stand: along its outer edge. */
const stripPosts = ({ line, width }: { line: P2[]; width: number }) => line.slice(1).flatMap((b, i): P2[] => { const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 3.4), ox = -(b[1] - a[1]) / l, oz = (b[0] - a[0]) / l; return /* A short piece stands on its two ends, clear of the door behind it. */ Array.from({ length: n < 2 ? 2 : n }, (_, k) => { const t = n < 2 ? k * 0.84 + 0.08 : (k + 0.5) / n; return [a[0] + (b[0] - a[0]) * t + ox * (width / 2 - 0.15), a[1] + (b[1] - a[1]) * t + oz * (width / 2 - 0.15)] }) })
export function pergola({ ring, height, strip, canopy }: Amenities['pergolas'][number], solid: Mesher) {
  if (strip) {
    const { line, width } = strip
    line.slice(1).forEach((b, i) => {
      const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), ox = -(b[1] - a[1]) / l, oz = (b[0] - a[0]) / l, on = (s: number, o: number): P2 => [a[0] + (b[0] - a[0]) * s / l + ox * o, a[1] + (b[1] - a[1]) * s / l + oz * o]
      for (const o of [-1, 1]) { const [x, z] = on(l / 2, o * (width / 2 - 0.15)); solid.box(x, height, z, l + 0.3, 0.36, 0.3, white, Surf.plaster, yaw, { bottom: true }) }
      for (let s = 0.4; s < l; s += 0.7) { const [x, z] = on(s, 0); solid.box(x, height + 0.36, z, 0.12, 0.2, width, white, Surf.plaster, yaw, { bottom: true }) }
    })
    for (const [x, z] of stripPosts(strip)) solid.box(x, ground, z, 0.28, height - ground, 0.28, white, Surf.plaster)
    if (canopy) {
      const [a, b, c] = canopy.map(([x, z]): [number, number, number] => [x, height + 0.12, z]), low = (p: [number, number, number]): [number, number, number] => [p[0], height, p[2]], turn = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) > 0
      solid.quad(a, b, c, a, white, Surf.plaster, [0, 1, 0]); solid.quad(low(a), low(b), low(c), low(a), white, Surf.plaster, [0, -1, 0], [0.7, 0.7, 0.7, 0.7])
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { const l = Math.hypot(q[0] - p[0], q[2] - p[2]), k = turn ? 1 : -1; solid.quad(low(p), low(q), q, p, white, Surf.plaster, [(q[2] - p[2]) / l * k, 0, -(q[0] - p[0]) / l * k]) }
      solid.box(c[0] - 0.4, ground, c[2] - 0.25, 0.2, height - ground, 0.2, white, Surf.plaster)
    }
    return
  }
  const { w, d, at } = spread(ring, 0), f = frame(at, 0, solid)
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) f.box(x * (w / 2 - 0.2), ground, z * (d / 2 - 0.2), 0.3, height, 0.3, white, Surf.plaster)
  for (const z of [-1, 0, 1]) f.box(0, height, z * (d / 2 - 0.2), w, 0.4, 0.3, white, Surf.plaster); for (const x of [-1, 1]) f.box(x * (w / 2 - 0.2), height, 0, 0.3, 0.4, d, white, Surf.plaster)
  for (let z = -d / 2 + 0.8; z < d / 2 - 0.5; z += 0.7) f.box(0, height + 0.4, z, w, 0.22, 0.12, white, Surf.plaster)
}
export function skylights({ kind, at, size: [w, d] }: Amenities['skylights'][number], top: number, solid: Mesher) {
  for (const place of at) {
    const f = frame(place, 0, solid); f.box(0, top, 0, w + 0.3, 0.45, d + 0.3, white, Surf.plaster)
    if (kind === 'box') { f.box(0, top + 0.45, 0, w, 0.5, d, rgb('#e2e6e4'), Surf.metal); for (let i = 1; i < 5; i++) f.box(-w / 2 + i * w / 5, top + 0.95, 0, 0.07, 0.05, d, steel, Surf.metal); continue }
    // Barrel vaults of white sheet.
    const n = 8, r = w / 2; for (let i = 0; i < n; i++) { const a = Math.PI * i / n, b = Math.PI * (i + 1) / n, m = (a + b) / 2, y = (t: number) => top + 0.45 + Math.sin(t) * r * 0.75; solid.quad(f.p(-Math.cos(a) * r, y(a), d / 2), f.p(-Math.cos(b) * r, y(b), d / 2), f.p(-Math.cos(b) * r, y(b), -d / 2), f.p(-Math.cos(a) * r, y(a), -d / 2), white, Surf.metal, f.n(-Math.cos(m), Math.sin(m), 0)); for (const s of [-1, 1]) solid.quad(f.p(-Math.cos(a) * r, y(a), s * d / 2), f.p(-Math.cos(b) * r, y(b), s * d / 2), f.p(-Math.cos(b) * r, top + 0.45, s * d / 2), f.p(-Math.cos(a) * r, top + 0.45, s * d / 2), rgb('#cdd3d2'), Surf.metal, f.n(0, 0, s)) }
  }
}

/** Two rows of clipped hedge around the red court at SNU, open where the walks come in, with stone seats inside. */
export function hexagon({ at, outer, gaps }: Amenities['hexagon'], { solid, beds }: Sink) {
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]); if (gaps.includes(i)) return
    for (const k of [1, 0.8]) for (let t = 0.5; t < l * k; t += 0.74) { const s = t / (l * k), x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s; beds.push({ species: 'hedge', x: at[0] + (x - at[0]) * k, y: 0.2, z: at[1] + (z - at[1]) * k, height: k < 1 ? 0.45 : 0.7, crown: 0.95, yaw }) }
    const mx = at[0] + ((a[0] + b[0]) / 2 - at[0]) * 0.62, mz = at[1] + ((a[1] + b[1]) / 2 - at[1]) * 0.62; solid.box(mx, ground, mz, l * 0.42, 0.45, 0.45, rgb('#a9a59b'), Surf.stone, yaw)
  })
  solid.cylinder(at[0], ground, at[1], 0.9, 0.9, 0.05, 20, pale, Surf.stone)
}

/* ------------------------------------------------------------------ what blocks the way */

/** A knee-high plastered wall with a coping, or a wire fence, along each open line. */
export function edge({ kind, line, heightM }: Amenities['edges'][number], solid: Mesher) {
  if (kind === 'wire') { fence(line, solid, heightM); return }
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), f = frame([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], -Math.atan2(b[1] - a[1], b[0] - a[0]), solid)
    f.box(0, ground, 0, l + 0.1, heightM - 0.07, 0.24, pale, Surf.plaster); f.box(0, ground + heightM - 0.07, 0, l + 0.18, 0.07, 0.34, rgb('#bdbab0'), Surf.concrete)
  }
}

export function amenitySolids(a: Amenities): P2[][][] {
  const box = ([x, z]: P2, hw: number, hd: number, yaw = 0): P2[][] => { const c = Math.cos(yaw), s = Math.sin(yaw), p = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c]; const q = [p(-hw, -hd), p(hw, -hd), p(hw, hd), p(-hw, hd)]; return [[...q, q[0]]] }
  const { at: bed, radius } = a.gentsGround.island ?? { at: [0, 0] as P2, radius: 0 }
  return [
    ...benchSolids(a.towerBenches?.at ?? []), ...benchBoxes(a.gentsNine?.benches ?? []),
    ...radius ? [[Array.from({ length: 17 }, (_, i): P2 => [bed[0] + Math.cos(i % 16 * Math.PI / 8) * (radius + 0.2), bed[1] + Math.sin(i % 16 * Math.PI / 8) * (radius + 0.2)])]] : [],
    ...a.walls.map(({ from, to }) => box([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], Math.hypot(to[0] - from[0], to[1] - from[1]) / 2, 0.4, -Math.atan2(to[1] - from[1], to[0] - from[0]))),
    ...a.edges.flatMap(({ line }) => line.slice(1).map((b, i) => box(middle([line[i], b]), Math.hypot(b[0] - line[i][0], b[1] - line[i][1]) / 2, 0.2, -Math.atan2(b[1] - line[i][1], b[0] - line[i][0])))),
    ...a.pergolas.flatMap(({ strip, canopy }) => [...strip ? stripPosts(strip).map((p) => box(p, 0.14, 0.14)) : [], ...canopy ? [box([canopy[2][0] - 0.4, canopy[2][1] - 0.25], 0.1, 0.1)] : []]),
    ...a.cars.map(([x, z, yaw]) => box([x, z], 0.9, 2.1, yaw)),
    ...a.bikes.map(({ from, to }) => box(middle([from, to]), Math.hypot(to[0] - from[0], to[1] - from[1]) / 2, 0.95, -Math.atan2(to[1] - from[1], to[0] - from[0]))),
  ]
}
