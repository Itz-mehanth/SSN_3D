/**
 * The shaded ground between the clock tower and the CSE annexe: parasols, tables and string lights in front of the three shops, the flagpole and the tall light mast.
 * Students described it. The shops themselves are in food-places.ts, after a photograph. Positions come from data/campus/amenities.json.
 */
import { Float32BufferAttribute } from 'three'
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import type { Lamp } from './night.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

export interface FlagGround { clear: P2[]; mast: { at: P2 }; flagpole: { at: P2 }; parasols: P2[]; strings: P2[][]; seats: P2[] }
export interface Shopfront { id: string; name: string; ring: P2[]; yaw: number; colour: string; /** The covered way back to the hostel it belongs to: along x = `at`, starting at the hostel wall at z = `from`. */ joins?: { hostel: string; at: number; from: number } }

/** Sends sheet metal, plastic and cloth to a mesh with smooth paint; the campus material would draw tile lines and corrugation on them. */
export function painted(solid: Mesher, paint: Mesher): Mesher {
  const smooth = (surf: SurfId) => (surf === Surf.metal || surf === Surf.tile ? paint : solid), route = Object.create(solid) as Mesher
  route.box = ((...a: Parameters<Mesher['box']>) => smooth(a[7] as SurfId).box(...a)) as Mesher['box']
  route.cylinder = ((...a: Parameters<Mesher['cylinder']>) => smooth(a[8] as SurfId).cylinder(...a)) as Mesher['cylinder']
  route.quad = ((...a: Parameters<Mesher['quad']>) => smooth(a[5] as SurfId).quad(...a)) as Mesher['quad']
  return route
}

/** The campus shader unpacks its colours itself; an ordinary material needs them plain. */
export function paintGeometry(paint: Mesher) {
  // build() empties the lists, so the colours are copied first.
  const colours = new Float32BufferAttribute(paint.color, 3)
  return paint.build().setAttribute('color', colours)
}

const steel = rgb('#8f9699'), dark = rgb('#222427'), cream = rgb('#ebe5d6'), glow = rgb('#fff0cf'), ground = 0.17
function frame([x, z]: P2, yaw: number, solid: Mesher) {
  const c = Math.cos(yaw), s = Math.sin(yaw), p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  return { p, box: (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.metal) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw, { bottom: true }) },
    rod: (lx: number, y: number, lz: number, r: number, h: number, color: V3, sides = 8) => { const q = p(lx, y, lz); solid.cylinder(q[0], y, q[2], r, r, h, sides, color, Surf.metal) } }
}

/** A plain white parasol over a table: all that a small white roof two metres wide in the satellite picture allows us to say. */
export function parasol([x, z]: P2, solid: Mesher) {
  const white = rgb('#e9e7e0'), n = 8, r = 1.15, low = 2.25, q = (k: number): V3 => [x + Math.cos(k / n * Math.PI * 2) * r, low, z + Math.sin(k / n * Math.PI * 2) * r]
  solid.cylinder(x, ground, z, 0.26, 0.24, 0.07, 14, dark, Surf.metal); solid.cylinder(x, ground, z, 0.022, 0.022, 2.6, 8, steel, Surf.metal)
  for (let i = 0; i < n; i++) { const m = (i + 0.5) / n * Math.PI * 2, a = q(i), b = q(i + 1), top: V3 = [x, 2.78, z]; for (const s of [1, -1]) { solid.quad(top, a, b, top, white, Surf.tile, [Math.cos(m) * 0.42 * s, 0.9 * s, Math.sin(m) * 0.42 * s]); solid.quad([a[0], low - 0.16, a[2]], [b[0], low - 0.16, b[2]], b, a, white, Surf.tile, [Math.cos(m) * s, 0, Math.sin(m) * s]) } }
}

/** Plastic stools round low steel tables. */
export function seat(at: P2, solid: Mesher) {
  const [x, z] = at, own = Math.sin(x * 7 + z * 3); solid.cylinder(x, ground, z, 0.03, 0.03, 0.62, 6, steel, Surf.metal, false); solid.cylinder(x, ground, z, 0.22, 0.2, 0.03, 12, dark, Surf.metal); solid.cylinder(x, 0.79, z, 0.36, 0.36, 0.03, 16, rgb('#cdd1d1'), Surf.metal)
  for (let i = 0; i < 3; i++) { const a = own * 3 + i * 2.1, r = 0.72 + 0.12 * Math.sin(i * 5 + x); solid.cylinder(x + Math.cos(a) * r, ground, z + Math.sin(a) * r, 0.17, 0.13, 0.42, 10, rgb(['#a93a32', '#2f5f93', '#a93a32'][i]), Surf.tile) }
}

export const mastHeight = 20
/** The high mast: a tapering galvanised pole with a ring of eight floodlights. */
export function highMast([x, z]: P2, solid: Mesher) {
  const at = (r: number, a: number): P2 => [x + Math.cos(a) * r, z + Math.sin(a) * r]
  solid.box(x, 0.05, z, 1.3, 0.35, 1.3, rgb('#aaa69c'), Surf.concrete); solid.cylinder(x, 0.4, z, 0.3, 0.3, 0.05, 12, steel, Surf.metal)
  for (let i = 0; i < 5; i++) { const r = (t: number) => 0.23 - 0.13 * t; solid.cylinder(x, 0.42 + i * (mastHeight - 0.6) / 5, z, r(i / 5), r((i + 1) / 5), (mastHeight - 0.6) / 5, 12, steel, Surf.metal, i === 4) }
  solid.box(x + 0.21, 1, z, 0.06, 0.6, 0.18, dark, Surf.metal)
  for (let i = 0; i < 16; i++) { const [px, pz] = at(0.85, (i + 0.5) / 16 * Math.PI * 2); solid.box(px, mastHeight - 0.55, pz, 0.05, 0.05, 0.35, steel, Surf.metal, -(i + 0.5) / 16 * Math.PI * 2) }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, [ax, az] = at(0.45, a), [bx, bz] = at(1.12, a); if (i % 2 === 0) solid.box(ax, mastHeight - 0.54, az, 0.85, 0.04, 0.04, steel, Surf.metal, -a); solid.box(bx, mastHeight - 0.62, bz, 0.42, 0.16, 0.36, rgb('#5a5f62'), Surf.metal, -a, { bottom: true }); solid.box(bx + Math.cos(a) * 0.05, mastHeight - 0.645, bz + Math.sin(a) * 0.05, 0.34, 0.025, 0.3, glow, Surf.glow, -a, { bottom: true }) }
}
export const mastLamps = ([x, z]: P2): Lamp[] => [{ x, y: mastHeight - 0.6, z, color: '#f1f3f0', power: 2300, radius: 52, reach: 14 }]

/** A stepped round base, a white pole and the national flag, 3 to 2, hanging in light air. */
export function flagpole([x, z]: P2, solid: Mesher) {
  for (const [r, y] of [[1.5, 0.05], [1.1, 0.23], [0.7, 0.41]]) solid.cylinder(x, y, z, r, r, 0.18, 24, rgb('#dcd8cd'), Surf.stone)
  solid.cylinder(x, 0.59, z, 0.055, 0.032, 8.6, 10, rgb('#eceeed'), Surf.metal); solid.cylinder(x, 9.19, z, 0.07, 0.02, 0.14, 10, rgb('#c9a03a'), Surf.metal)
  const w = 1.8, h = 1.2, top = 9, n = 12, wave = (u: number, v: number): V3 => [x + 0.05 + u * w * 0.93, top - v * h - u * u * 0.22, z + Math.sin(u * 7 + v * 0.8) * 0.11 * u]
  const bands = [rgb('#e8792b'), rgb('#f2f1ea'), rgb('#1f7a3a')]
  for (let i = 0; i < n; i++) for (let b = 0; b < 3; b++) for (const s of [1, -1]) solid.quad(wave(i / n, (b + 1) / 3), wave((i + 1) / n, (b + 1) / 3), wave((i + 1) / n, b / 3), wave(i / n, b / 3), bands[b], Surf.tile, [-0.3 * Math.cos(i / n * 7) * s, 0, s])
  // The wheel, as a ring of 24 short strokes on both faces.
  for (let k = 0; k < 24; k++) for (const s of [1, -1]) { const a = k / 24 * Math.PI * 2, da = 0.13, q = (t: number, r: number): V3 => { const p = wave(0.5 + Math.cos(t) * r / w, 0.5 + Math.sin(t) * r / h); return [p[0], p[1], p[2] + s * 0.012] }; solid.quad(q(a, 0.15), q(a + da, 0.15), q(a + da, 0.18), q(a, 0.18), rgb('#1c2f7a'), Surf.tile, [0, 0, s]); if (k % 2 === 0) solid.quad(q(a, 0.02), q(a + 0.06, 0.02), q(a + 0.03, 0.15), q(a, 0.15), rgb('#1c2f7a'), Surf.tile, [0, 0, s]) }
}

/** Strings of small bulbs slung between posts: where the bulbs hang, the wire between them, and the posts. */
export function festoon(lines: P2[][]) {
  const bulbs: V3[] = [], wires: V3[][] = [], high = 4.1
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(3, Math.round(l / 0.55)), sag = Math.min(1.1, l * 0.065)
    const wire = Array.from({ length: n + 1 }, (_, k): V3 => { const t = k / n; return [a[0] + (b[0] - a[0]) * t, high - 4 * sag * t * (1 - t), a[1] + (b[1] - a[1]) * t] })
    wires.push(wire); bulbs.push(...wire.slice(1, -1).map(([x, y, z]): V3 => [x, y - 0.07, z]))
  }
  return { bulbs, wires, posts: [...new Map(lines.flat().map((p) => [p.join(), p])).values()], high }
}
export function hangFestoon(lines: P2[][], solid: Mesher) {
  const { bulbs, wires, posts, high } = festoon(lines)
  for (const [x, z] of posts) { solid.cylinder(x, ground, z, 0.04, 0.035, high - ground + 0.08, 8, dark, Surf.metal); solid.cylinder(x, 0.05, z, 0.2, 0.16, 0.24, 10, rgb('#9d998f'), Surf.concrete) }
  for (const wire of wires) for (let i = 1; i < wire.length; i++) { const [a, b] = [wire[i - 1], wire[i]]; solid.quad([a[0], a[1] - 0.006, a[2]], [b[0], b[1] - 0.006, b[2]], [b[0], b[1] + 0.006, b[2]], [a[0], a[1] + 0.006, a[2]], dark, Surf.metal) }
  for (const [x, y, z] of bulbs) { solid.cylinder(x, y + 0.02, z, 0.014, 0.014, 0.05, 5, dark, Surf.metal, false); solid.cylinder(x, y - 0.035, z, 0.013, 0.03, 0.025, 7, glow, Surf.glow); solid.cylinder(x, y - 0.01, z, 0.03, 0.014, 0.034, 7, glow, Surf.glow) }
}

/** The room behind the front wall; the roofed ground before it is open to walk on. */
export const shopRoom = (ring: P2[]): P2[][] => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), (Math.min(...zs) + Math.max(...zs)) / 2]; return [[[a, c], [b, c], [b, d], [a, d], [a, c]]] }
/**
 * A shop in a hostel's low wing. After the listing's photograph of 14 July 2017, so it may have changed since: a white wall under a grey ribbed roof on blue steel trusses,
 * a wide opening with a glass counter and a red drinks fridge on the left, red boards over dark windows in the middle, a glass door on the right, a green band and a steel counter below.
 */
export function shopfront({ name, ring, yaw, colour, joins }: Shopfront, { solid, glass, signs }: Sink) {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = ring.map(([x, z]) => x * c - z * s), v = ring.map(([x, z]) => x * s + z * c), w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v), mx = (Math.max(...u) + Math.min(...u)) / 2, mz = (Math.max(...v) + Math.min(...v)) / 2
  const f = frame([mx * c + mz * s, -mx * s + mz * c], yaw, solid), wall = rgb('#e8e6df'), tone = rgb(colour), blue = rgb('#4a83b8'), sheet = rgb('#a9aca9'), rib = rgb('#878b89'), wood = rgb('#8b6a47'), room = -d / 2, high = 3.3, base = 0.32
  const n = (a: number, b: number): V3 => [a * s, b, a * c], pane = (x0: number, x1: number, y0: number, y1: number, z: number) => glass.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), rgb('#31424a'), Surf.concrete, n(1, 0))
  f.box(0, 0.05, 0.2, w + 0.5, base - 0.05, d + 0.5, rgb('#8f7f78'), Surf.paving); f.box(0, base, room + 0.1, w, high, 0.2, wall, Surf.concrete); for (const k of [-1, 1]) f.box(k * (w / 2 - 0.1), base, room / 2, 0.2, high, d / 2, wall, Surf.concrete)
  // The front wall, from left to right: opening, white pier, windows under the boards, white pier, door.
  const L = -w / 2, open = [L + 0.7, L + 4.2], win = [L + 5.7, L + 8.1], door = [L + 9.5, L + 10.6]
  for (const [a, b] of [[L, open[0]], [open[1], win[0]], [win[1], door[0]], [door[1], w / 2]]) f.box((a + b) / 2, base, 0, b - a, high, 0.24, wall, Surf.concrete)
  for (const [[a, b], y] of [[open, 2.85], [win, 3.25], [door, 2.75]] as [number[], number][]) f.box((a + b) / 2, y, 0, b - a, base + high - y, 0.24, wall, Surf.concrete)
  f.box((open[0] + open[1]) / 2, 2.62, 0, 3.5, 0.24, 0.2, blue)
  f.box((win[0] + win[1]) / 2, base, 0, 2.4, 0.95, 0.24, wall, Surf.concrete); pane(win[0], win[1], base + 0.95, 2.5, 0.02); for (const x of [win[0], (win[0] + win[1]) / 2, win[1]]) f.box(x, base + 0.95, 0.06, 0.07, 1.25, 0.07, dark)
  pane(door[0] + 0.08, door[1] - 0.08, 1.35, 2.7, 0.02); f.box((door[0] + door[1]) / 2, base, 0.02, 0.98, 1.03, 0.05, wood, Surf.wood); for (const x of door) f.box(x, base, 0.05, 0.07, 2.42, 0.08, steel)
  // Glass counter with jars, the fridge and the shelves behind.
  f.box((open[0] + open[1]) / 2, base, -0.35, 3.3, 0.12, 0.6, rgb('#2f6f6a')); for (const x of [open[0] + 0.12, (open[0] + open[1]) / 2, open[1] - 0.12]) f.box(x, base, -0.07, 0.09, 0.95, 0.06, rgb('#2f6f6a')); f.box((open[0] + open[1]) / 2, base + 0.95, -0.35, 3.4, 0.05, 0.66, rgb('#2f6f6a')); pane(open[0] + 0.1, open[1] - 0.1, base + 0.1, base + 0.95, -0.06)
  const goods = ['#8f5048', '#4f6580', '#b7a573', '#cfcac0', '#66806c'].map((k) => rgb(k)), own = (k: number) => Math.abs(Math.sin(k * 12.9898) * 437.58) % 1
  for (let i = 0; i < 14; i++) f.rod(open[0] + 0.25 + i * 0.23, base + 1, -0.3 - own(i) * 0.2, 0.075, 0.2 + own(i + 40) * 0.08, goods[Math.floor(own(i + 9) * 5)], 9)
  for (const y of [0.55, 0.78]) for (let i = 0; i < 12; i++) f.box(open[0] + 0.3 + i * 0.27, y, -0.38, 0.2, 0.15, 0.3, goods[Math.floor(own(i + y * 50) * 5)], Surf.tile)
  f.box(open[0] + 2.1, base, room + 0.75, 1.3, 1.95, 0.7, rgb('#a5252b')); f.box(open[0] + 2.1, base + 0.3, room + 1.11, 1.16, 1.3, 0.02, rgb('#dfe6e6'), Surf.glow); for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) f.box(open[0] + 1.6 + i * 0.125, base + 0.36 + k * 0.32, room + 1.14, 0.07, 0.22, 0.04, goods[Math.floor(own(i + k * 9) * 5)], Surf.tile)
  for (const y of [0.7, 1.15, 1.6, 2.05]) { f.box(0, y, room + 0.42, w - 0.8, 0.03, 0.4, rgb('#2f6f6a'), Surf.wood); for (let i = 0; i < (w - 1) / 0.4; i++) { const k = own(i + y * 31); if (Math.abs(L + 0.6 + i * 0.4 - open[0] - 2.1) > 0.8) f.box(L + 0.6 + i * 0.4, y + 0.03, room + 0.42, 0.24 + k * 0.12, 0.16 + k * 0.18, 0.26, goods[Math.floor(k * 4.99)], Surf.tile) } }
  f.box(open[0] + 1.7, 3.1, room / 2, 1.5, 0.05, 0.09, glow, Surf.glow); f.box(open[0] + 1.7, 3.28, 0.2, 2.4, 0.06, 0.09, glow, Surf.glow)
  // The painted band and the steel serving counter under the windows.
  f.box((open[1] + door[0]) / 2, base, 0.135, door[0] - open[1], 0.8, 0.02, rgb('#6a7f58'), Surf.concrete); f.box(win[0] + 1.3, base, 0.85, 2.7, 0.9, 0.7, rgb('#b9bdbd'))
  const boards: [string, number, number][] = [[name.toUpperCase(), win[0] + 0.55, 1.75], ['&', win[0] + 1.85, 0.62], ['FOOD COURT', win[0] + 3.1, 1.65]]
  for (const [text, x, wide] of boards) { f.box(x, 2.56, 0.16, wide + 0.12, 0.62, 0.05, dark); f.box(x, 2.6, 0.19, wide, 0.54, 0.05, tone, Surf.tile); signs.push({ text, position: f.p(x, 2.87, 0.225), yaw, width: wide * 0.82, height: 0.26, color: '#ffffff' }) }
  // The roof: ribbed sheet over the room and the open ground before it, on lattice trusses.
  const eave = base + high + 0.1, crest = eave + 0.75, back = room - 0.3, fore = d / 2 + 0.3, half = (fore - back) / 2, mid = (fore + back) / 2, k = Math.hypot(half, crest - eave), edge = w / 2 + 0.4
  for (const [z, e] of [[back, -1], [fore, 1]]) {
    for (const up of [1, -1]) solid.quad(f.p(-edge, eave + up * 0.015, z), f.p(edge, eave + up * 0.015, z), f.p(edge, crest + up * 0.015, mid), f.p(-edge, crest + up * 0.015, mid), sheet, Surf.concrete, n(up * e * (crest - eave) / k, up * half / k), up > 0 ? [1, 1, 1, 1] : [0.62, 0.62, 0.62, 0.62])
    for (let i = 0; i * 0.4 <= 2 * edge; i++) { const x = -edge + i * 0.4; for (const up of [1, -1]) solid.quad(f.p(x - 0.05, eave + up * 0.035, z), f.p(x + 0.05, eave + up * 0.035, z), f.p(x + 0.05, crest + up * 0.035, mid), f.p(x - 0.05, crest + up * 0.035, mid), rib, Surf.concrete, n(up * e * (crest - eave) / k, up * half / k), up > 0 ? [1, 1, 1, 1] : [0.6, 0.6, 0.6, 0.6]) }
  }
  for (const z of [0.3, fore - 0.12]) { for (const y of [eave - 0.42, eave - 0.1]) f.box(0, y, z, 2 * edge - 0.2, 0.08, 0.06, blue); for (let i = 0; i <= 12; i++) f.box((i / 12 - 0.5) * (2 * edge - 0.3), eave - 0.35, z, 0.06, 0.26, 0.05, blue) }
  for (let i = 0; i <= 4; i++) { const x = (i / 4 - 0.5) * (w - 0.3); f.box(x, eave - 0.1, mid, 0.06, 0.08, fore - back - 0.2, blue); }
  for (const x of [L + 0.15, open[1] + 0.75, door[0] - 0.7, w / 2 - 0.15]) f.rod(x, 0.1, fore - 0.12, 0.05, eave - 0.45, blue)
  if (joins) {
    const { at, from } = joins, to = Math.min(...ring.map((p) => p[1])) - 0.35, long = to - from
    solid.box(at, 0.1, from + long / 2, 3, 0.1, long, rgb('#a7a196'), Surf.paving); solid.box(at, 2.95, from + long / 2, 3.6, 0.06, long, sheet, Surf.concrete, 0, { bottom: true })
    for (let i = 0; i * 0.6 <= 3.5; i++) solid.box(at - 1.7 + i * 0.6, 3.01, from + long / 2, 0.08, 0.04, long, rgb('#8d918f'), Surf.concrete)
    for (let i = 0; i <= 5; i++) { const z = from + 0.3 + (long - 0.6) * i / 5; solid.box(at, 2.82, z, 3.4, 0.12, 0.08, blue, Surf.metal, 0, { bottom: true }); for (const e of [-1.55, 1.55]) solid.cylinder(at + e, 0.1, z, 0.05, 0.05, 2.75, 8, blue, Surf.metal, false) }
  }
}

export function shopSolids(g: FlagGround): P2[][][] {
  const round = ([x, z]: P2, r: number): P2[][] => [Array.from({ length: 9 }, (_, i): P2 => [x + Math.cos(i % 8 * Math.PI / 4) * r, z + Math.sin(i % 8 * Math.PI / 4) * r])]
  return [round(g.mast.at, 0.75), round(g.flagpole.at, 1.55), ...g.parasols.map((p) => round(p, 0.3)), ...g.seats.map((p) => round(p, 0.4))]
}
