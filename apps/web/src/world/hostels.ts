import { Surf, rgb, type Mesher, type V3 } from './mesher.ts'
import type { Sink } from './landmarks.ts'

type P2 = [number, number]
/** One named doorway. `at` picks the wall it stands in and the spot along that wall. */
export interface Door { text: string; at: P2; color?: string }
/**
 * plain   most hostels: bare white walls, balconies cut in behind a solid upstand, tall slots with louvred lights, a stair of green glass
 * framed  the International Hostel: a white frame of uprights and floor bands over paired balconies
 */
export interface Hostel { look: 'plain' | 'framed'; floors?: number; roof?: 'red' | 'grey'; doors: Door[]; /** False where a front of stair glass would pass for one more entrance. */ stairFront?: boolean; /** White beams carried out over the eastern front. */ pergola?: boolean; /** Rows of solar water heaters. */ heaters?: boolean; /** A ridged sheet roof over the whole block, as [west, east, north, south] of each part; the ridge runs along the longer side. */ sheet?: [number, number, number, number][]; /** A white dome over an inner court, open at the top through an oval. */ atrium?: { at: P2; size: P2; eye: P2 } }

export const gents = '#24272d'
const ladies = '#2f3f63'
/**
 * What each hostel carries. The walls, doorways and terraces were studied in public photographs and in pictures from orbit; none is stored here.
 *
 * Read off a photograph: the doorway of Gents Hostel 8 and the International Hostel, the plain white fronts with their green stair glass, the tiled ladies' gatehouse.
 * Estimated: which wall every other doorway stands in;
 * which walls of Gents Hostel 9 the doors stand in (9A faces west and 9B faces Gents 7 and 8: the project's owner; floors 0 to 7: a student); Ladies Hostel 4, from a map pin in front of the long block.
 * What proves each name, and what is still unknown, is in data/campus/building-register/hostels.json.
 */
export const hostels: Record<string, Hostel> = {
  'relation/19682616': { look: 'plain', doors: [], pergola: true, heaters: true },
  'way/765619662': { look: 'plain', doors: [{ text: 'GENTS HOSTEL - 2', at: [268, 103.6] }], heaters: true },
  'way/765619661': { look: 'plain', floors: 4, doors: [{ text: 'GENTS HOSTEL - 3', at: [377, 187.4] }] },
  'way/765619660': { look: 'plain', doors: [{ text: 'GENTS HOSTEL - 4', at: [310.2, 172.2] }], heaters: true },
  'relation/19682615': { look: 'plain', doors: [{ text: 'GENTS HOSTEL - 6', at: [424.4, 182.8] }], pergola: true, heaters: true },
  'relation/19682648': { look: 'plain', doors: [{ text: 'GENTS HOSTEL - 5', at: [363, 237.5] }], heaters: true },
  'way/1435780747': { look: 'framed', doors: [{ text: 'INTERNATIONAL HOSTEL', at: [327.9, 348], color: '#1b76b8' }, { text: 'GENTS HOSTEL - 7 & 8', at: [381.8, 343] }], heaters: true },
  'orbit/south-block': { look: 'plain', doors: [{ text: 'GENTS HOSTEL - 9A', at: [261.7, 340.6] }, { text: 'GENTS HOSTEL - 9B', at: [310.4, 344.3] }], stairFront: false, atrium: { at: [280.2, 349], size: [19.6, 22], eye: [4.9, 7.6] } },
  'relation/19682651': { look: 'plain', doors: [{ text: 'LADIES HOSTEL', at: [-88, -173.9], color: ladies }], pergola: true, heaters: true },
  'relation/19682652': { look: 'plain', doors: [{ text: '', at: [-127.6, -162] }], pergola: true },
  'way/765619675': { look: 'plain', floors: 4, roof: 'red', doors: [{ text: 'LADIES HOSTEL - 4', at: [92.5, -167.9], color: ladies }], heaters: true },
  'way/765619676': { look: 'plain', floors: 4, roof: 'red', doors: [] },
  'way/765619677': { look: 'plain', floors: 4, roof: 'grey', doors: [], sheet: [[-17.7, -7.2, -169.9, -138.7], [-22.4, -1.7, -155.5, -146]] },
  'way/765619678': { look: 'plain', floors: 4, roof: 'red', doors: [{ text: 'LADIES HOSTEL - 3', at: [-55.5, -146], color: ladies }], pergola: true },
  'way/765619679': { look: 'plain', floors: 4, roof: 'red', doors: [{ text: 'LADIES HOSTEL - 2', at: [-70.6, -149], color: ladies }], pergola: true },
  'way/765619680': { look: 'plain', doors: [{ text: '', at: [-103.5, -120.4] }], heaters: true },
}
export const hostelOf = (id: string): Hostel | null => hostels[id] ?? null

export const white = rgb('#eceae3'), screed = rgb('#a7a196'), teal = rgb('#36474a')
const dim = rgb('#d6d4cd'), wet = rgb('#7d776b'), red = rgb('#96452f'), black = rgb('#15171a'), bitumen = rgb('#5f4338'), steel = rgb('#c9cdd0'), drum = rgb('#d9dcdc'), collector = rgb('#141c2b')
export const gatehouseTile: V3 = red
/** Footprint of the low tiled gatehouse between the two eastern ladies' blocks, seen from orbit. */
export const ladiesGate = { west: -66.2, east: -55.2, north: -137, south: -127, post: -119.5 }
/** The covered way joining the two bars of Gents Hostel 1. */
/** Outlines a visitor walks round that no mapped building carries. */
export const hostelSolids = (): P2[][][] => { const { west, east, north, south } = ladiesGate; return [[[[west, north], [east, north], [east, south], [west, south], [west, north]]]] }
export const link = { west: 338.7, east: 356.3, north: 82.6, south: 95.8, height: 3.5 }

/** A terrace unit: two dark collectors leaning south under one insulated drum. */
export function heater(m: Mesher, x: number, y: number, z: number, simple: boolean) {
  m.quad([x - 1.05, y + 0.25, z + 0.9], [x + 1.05, y + 0.25, z + 0.9], [x + 1.05, y + 1.15, z - 0.6], [x - 1.05, y + 1.15, z - 0.6], collector, Surf.metal, [0, 0.86, 0.51])
  m.box(x, y + 1.12, z - 0.78, 2.3, 0.46, 0.46, drum, Surf.metal, 0, { bottom: true })
  if (simple) return
  m.box(x, y + 0.27, z + 0.89, 2.1, 0.06, 0.06, steel, Surf.metal)
  for (const e of [-0.95, 0.95]) { m.box(x + e, y, z - 0.78, 0.05, 1.12, 0.05, steel, Surf.metal); m.box(x + e, y, z + 0.85, 0.05, 0.26, 0.05, steel, Surf.metal) }
  for (let i = 1; i < 6; i++) { const s = x - 1.05 + i * 0.35; m.quad([s - 0.012, y + 0.262, z + 0.9], [s + 0.012, y + 0.262, z + 0.9], [s + 0.012, y + 1.162, z - 0.6], [s - 0.012, y + 1.162, z - 0.6], steel, Surf.metal, [0, 0.86, 0.51]) }
}
/** The short capped pipes that stand in rows over every line of bathrooms. */
export const vent = (m: Mesher, x: number, y: number, z: number) => { m.cylinder(x, y, z, 0.07, 0.07, 0.62, 5, white, Surf.concrete, false); m.box(x, y + 0.62, z, 0.24, 0.06, 0.24, white, Surf.concrete) }

/** Gents Hostel 1: a brown felted roof on white columns between the bars, its fascia lettered towards the lane. */
export function coveredWay(m: Mesher, simple: boolean) {
  const { west, east, north, south, height } = link, x = (west + east) / 2, z = (north + south) / 2, sx = east - west, sz = south - north
  m.box(x, height, z, sx, 0.62, sz, white, Surf.plaster, 0, { bottom: true, ao: 1 })
  m.box(x, height + 0.62, z, sx - 0.5, 0.05, sz - 0.5, bitumen, Surf.roof)
  m.box(x, 0.17, z, 9.2, 0.12, sz, rgb('#8d8c85'), Surf.step)
  if (!simple) for (const cx of [343.3, 351.5]) for (let cz = north + 0.6; cz < south; cz += 3.9) m.box(cx, 0.17, cz, 0.36, height - 0.17, 0.36, white, Surf.plaster)
}

/** The forecourt of the ladies' gatehouse: white walls to either side, and a black grille whose leaves stand open. The high wall it stands in is drawn from data/campus/boundaries.json. */
export function ladiesForecourt(m: Mesher, simple: boolean) {
  const { west, east, south, post } = ladiesGate, mid = (west + east) / 2
  for (const [a, b] of [[-73.8, west], [east, -52.9]]) { m.box((a + b) / 2, 0.1, south - 1.2, b - a, 2.75, 0.24, white, Surf.plaster); m.box((a + b) / 2, 2.85, south - 1.2, b - a, 0.1, 0.36, white, Surf.concrete) }
  for (const s of [-1, 1]) {
    m.box(mid + s * 2.7, 0.1, post, 0.62, 2.7, 0.62, white, Surf.plaster); m.box(mid + s * 2.7, 2.8, post, 0.78, 0.12, 0.78, white, Surf.concrete)
    const x = mid + s * 2.34, z0 = post - 0.3, long = 2.2
    for (const y of [0.25, 1.2, 2.35]) m.box(x, y, z0 - long / 2, 0.05, 0.06, long, black, Surf.metal)
    if (simple) { m.box(x, 0.25, z0 - long / 2, 0.02, 2.1, long, black, Surf.metal); continue }
    for (let i = 0; i <= 16; i++) m.box(x, 0.2, z0 - long * i / 16, 0.025, i % 8 ? 2.35 : 2.45, 0.025, black, Surf.metal)
  }
}

const sheeting = rgb('#8b8b86'), ivory = rgb('#e4e2da')
/** Two slopes of ribbed sheet with closed ends. `ridge` tells which way the crest runs. */
function gable(m: Mesher, [x0, x1, z0, z1]: [number, number, number, number], y: number, rise: number, color: V3, ridge: 'x' | 'z', lip = 0.35) {
  const along = ridge === 'z', mid = along ? (x0 + x1) / 2 : (z0 + z1) / 2, half = (along ? x1 - x0 : z1 - z0) / 2 + lip, a = (along ? z0 : x0) - lip, b = (along ? z1 : x1) + lip, k = Math.hypot(half, rise)
  const p = (side: number, h: number, t: number): V3 => along ? [mid + side, h, t] : [t, h, mid + side], n = (side: number, up: number): V3 => along ? [side, up, 0] : [0, up, side]
  for (const s of [-1, 1]) {
    m.quad(p(s * half, y, a), p(s * half, y, b), p(0, y + rise, b), p(0, y + rise, a), color, Surf.metal, n(s * rise / k, half / k))
    m.quad(p(s * half, y - 0.03, a), p(s * half, y - 0.03, b), p(0, y + rise - 0.03, b), p(0, y + rise - 0.03, a), color, Surf.metal, n(-s * rise / k, -half / k), [0.5, 0.5, 0.5, 0.5])
  }
  for (const [t, s] of [[a + lip, -1], [b - lip, 1]]) m.quad(p(-half + lip, y, t), p(half - lip, y, t), p(0, y + rise - 0.03, t), p(0, y + rise - 0.03, t), ivory, Surf.plaster, along ? [0, 0, s] : [s, 0, 0])
}
/** The ribbed roof of the hall among the ladies' blocks: one long ridge, crossed by a lower one. */
export function sheetRoof(m: Mesher, parts: NonNullable<Hostel['sheet']>, top: number) {
  parts.forEach((r, i) => gable(m, r, top + 1.16 - i * 0.02, i ? 0.9 : 1.3, sheeting, r[1] - r[0] > r[3] - r[2] ? 'x' : 'z', 0.1))
}
/**
 * Gents Hostel 9: a white dome over the inner court, cut off at the top. A student: it starts like half a ball, the top is cut, rain falls to the ground in the middle and the floors round it stay dry.
 * The satellite picture looks straight down through the oval to the floor and a dark strip in its middle. The dome's height, the size of the court and the drain are estimates.
 */
export function atriumRoof(m: Mesher, { at: [x, z], size: [sx, sz], eye: [rx, rz] }: NonNullable<Hostel['atrium']>, top: number, simple: boolean) {
  const rows = simple ? 3 : 10, y = top + 0.9, rise = 3.6, cut = 1.02, bx = sx / 2 - 0.9, bz = sz / 2 - 0.8, hx = sx / 2, hz = sz / 2
  // Even steps round the oval, plus the four corners of the flat edge, so nothing is cut off there.
  const corner = Math.atan2(hz, hx), turns = [...Array.from({ length: simple ? 20 : 60 }, (_, i) => i / (simple ? 20 : 60) * Math.PI * 2), corner, Math.PI - corner, Math.PI + corner, Math.PI * 2 - corner].sort((a, b) => a - b), n = turns.length
  const turn = (i: number) => Number.isInteger(i) ? turns[i % n] : (turns[Math.floor(i)] + (Math.floor(i) + 1 === n ? Math.PI * 2 : turns[Math.floor(i) + 1])) / 2, on = (i: number, a: number, b: number, h: number): V3 => [x + Math.cos(turn(i)) * a, h, z + Math.sin(turn(i)) * b]
  const rim = (i: number, h: number): V3 => { const c = Math.cos(turn(i)), s = Math.sin(turn(i)), k = Math.min(hx / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s))); return [x + c * k, h, z + s * k] }
  // Low walls carry a flat white edge; the shell springs from it.
  for (const s of [-1, 1]) { m.box(x + s * (hx - 0.6), top, z, 0.3, 0.9, sz - 1.2, white, Surf.plaster); m.box(x, top, z + s * (hz - 0.6), sx - 1.2, 0.9, 0.3, white, Surf.plaster); m.box(x + s * hx, y - 0.12, z, 0.12, 0.32, sz + 0.12, white, Surf.concrete, 0, { bottom: true }); m.box(x, y - 0.12, z + s * hz, sx + 0.12, 0.32, 0.12, white, Surf.concrete, 0, { bottom: true }) }
  const arc = (r: number) => { const t = r / rows * cut, u = (Math.cos(t) - Math.cos(cut)) / (1 - Math.cos(cut)); return { a: rx + (bx - rx) * u, b: rz + (bz - rz) * u, h: y + 0.12 + Math.sin(t) / Math.sin(cut) * rise, slope: t } }, lift = (r: number) => 0.12 * (1 - r / rows)
  for (let i = 0; i < n; i++) {
    const w = turn(i + 0.5), out: V3 = [Math.cos(w), 0, Math.sin(w)], back: V3 = [-out[0], 0, -out[2]]
    for (const [h, q] of [[y + 0.12, 1], [y, -1]] as const) if (q > 0 || !simple) m.quad(rim(i, h), rim(i + 1, h), on(i + 1, bx, bz, h), on(i, bx, bz, h), white, Surf.concrete, [0, q, 0])
    for (let r = 0; r < rows; r++) {
      const p = arc(r), q = arc(r + 1), t = (p.slope + q.slope) / 2, up: V3 = [out[0] * Math.cos(t), Math.sin(t), out[2] * Math.cos(t)]
      m.quad(on(i, p.a, p.b, p.h), on(i + 1, p.a, p.b, p.h), on(i + 1, q.a, q.b, q.h), on(i, q.a, q.b, q.h), white, Surf.plaster, up)
      if (!simple) m.quad(on(i, p.a - lift(r), p.b - lift(r), p.h - 0.14), on(i + 1, p.a - lift(r), p.b - lift(r), p.h - 0.14), on(i + 1, q.a - lift(r + 1), q.b - lift(r + 1), q.h - 0.14), on(i, q.a - lift(r + 1), q.b - lift(r + 1), q.h - 0.14), dim, Surf.plaster, [-up[0], -up[1], -up[2]])
    }
    // The cut edge: a rounded lip that throws the water inwards, clear of the floors.
    const e = arc(rows).h
    m.quad(on(i, rx + 0.22, rz + 0.22, e - 0.1), on(i + 1, rx + 0.22, rz + 0.22, e - 0.1), on(i + 1, rx + 0.22, rz + 0.22, e + 0.16), on(i, rx + 0.22, rz + 0.22, e + 0.16), white, Surf.plaster, out)
    m.quad(on(i, rx + 0.22, rz + 0.22, e + 0.16), on(i + 1, rx + 0.22, rz + 0.22, e + 0.16), on(i + 1, rx, rz, e + 0.16), on(i, rx, rz, e + 0.16), white, Surf.plaster, [0, 1, 0])
    m.quad(on(i, rx, rz, e + 0.16), on(i + 1, rx, rz, e + 0.16), on(i + 1, rx, rz, e - 0.2), on(i, rx, rz, e - 0.2), white, Surf.plaster, back)
    // Below: a kerb round the part that gets wet, darker paving inside it.
    if (!simple) m.quad(on(i, rx + 0.75, rz + 0.75, 0.3), on(i + 1, rx + 0.75, rz + 0.75, 0.3), on(i + 1, rx + 0.5, rz + 0.5, 0.3), on(i, rx + 0.5, rz + 0.5, 0.3), white, Surf.concrete, [0, 1, 0])
    if (!simple) m.quad(on(i, rx + 0.75, rz + 0.75, 0.19), on(i + 1, rx + 0.75, rz + 0.75, 0.19), on(i + 1, rx + 0.75, rz + 0.75, 0.3), on(i, rx + 0.75, rz + 0.75, 0.3), white, Surf.concrete, out)
    if (!simple) m.quad(on(i, rx + 0.5, rz + 0.5, 0.3), on(i + 1, rx + 0.5, rz + 0.5, 0.3), on(i + 1, rx + 0.5, rz + 0.5, 0.2), on(i, rx + 0.5, rz + 0.5, 0.2), white, Surf.concrete, back)
    m.quad(on(i, 0, 0, 0.205), on(i + 1, 0, 0, 0.205), on(i + 1, rx + 0.5, rz + 0.5, 0.205), on(i, rx + 0.5, rz + 0.5, 0.205), wet, Surf.tile, [0, 1, 0])
  }
  m.box(x, 0.05, z, sx - 7, 0.145, sz - 4.6, rgb('#b9b4a8'), Surf.concrete)
  // The planted bed and its benches in the middle are drawn by gents-nine.ts.
}

export const laundryId = 'way/765619665'
/** Lines of washing east of the laundry, as [x, from z, to z]: white strips in the picture of 2026-06-30. */
export const dryingYard: [number, number, number][] = [[391.6, 141, 145.6], [393.2, 141, 145.6], [388.7, 148, 153.4], [390.1, 148, 153.4]]
/** Nothing else about the laundry was guessed: no board, window, machine or shelf is drawn, because no picture shows one. */
export const laundryGuesses = ['heights', 'plain walls', 'doorway']
/**
 * The hostel laundry. Seen: a pale sheet roof in two slopes with its ridge north to south, a narrow lean-to along the south end of
 * the east side, washing on lines to the east (picture of 2026-06-30), and folded clothes in coloured bags on a bare concrete floor
 * (listing photograph of January 2026).
 */
export function laundry(ring: P2[], { solid: m }: Sink, simple: boolean) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs) + 0.3, x1 = Math.max(...xs) - 1.6, z0 = Math.min(...zs) + 0.3, z1 = Math.max(...zs) - 0.3, mid = (x0 + x1) / 2, wide = x1 - x0, deep = z1 - z0, eave = 4.4, gap = 1.7, plaster = rgb('#cfc9ba')
  const wall = (x: number, z: number, sx: number, sz: number, y = 0.17, sy = eave - 0.17) => m.box(x, y, z, sx, sy, sz, plaster, Surf.plaster, 0, { ao: 0.8 })
  m.box((x0 + x1 + 1.3) / 2, 0.1, (z0 + z1) / 2, wide + 2.5, 0.14, deep + 1.6, rgb('#9d988d'), Surf.concrete)
  gable(m, [x0, x1, z0, z1], eave, 1.15, rgb('#b3b1a8'), 'z', 0.6)
  wall(mid, z0, wide, 0.2); wall(x0, (z0 + z1) / 2, 0.2, deep); wall(x1, (z0 + z1) / 2, 0.2, deep)
  wall((x0 + mid - gap) / 2, z1, mid - gap - x0, 0.2); wall((mid + gap + x1) / 2, z1, x1 - mid - gap, 0.2); wall(mid, z1, gap * 2, 0.2, 3.05, eave - 3.05)
  const lean = z0 + deep * 0.5
  for (const [y, up] of [[2.95, 1], [2.91, -1]] as const) m.quad([x1, y, lean], [x1 + 1.55, y - 0.35, lean], [x1 + 1.55, y - 0.35, z1], [x1, y, z1], rgb(up > 0 ? '#aeb0ac' : '#8f9496'), Surf.metal, [0.2 * up, 0.97 * up, 0])
  for (let i = 0; i <= 3; i++) m.cylinder(x1 + 1.42, 0.2, lean + 0.15 + (z1 - lean - 0.3) * i / 3, 0.04, 0.04, 2.42, simple ? 4 : 8, steel, Surf.metal)
  const sheets = ['#e6e4dd', '#dedcd4', '#e9e8e3', '#cfd6dc', '#d8cdb6', '#e3dfd5', '#b9c3cf'].map((c) => rgb(c))
  for (const [x, north, south] of dryingYard) {
    for (const z of [north - 0.3, south + 0.3]) { m.cylinder(x, 0.05, z, 0.04, 0.04, 2.15, simple ? 4 : 8, steel, Surf.metal); m.box(x, 2.1, z, 0.7, 0.05, 0.05, steel, Surf.metal) }
    if (simple) continue
    for (const e of [-0.3, 0.3]) {
      m.box(x + e, 2.13, (north + south) / 2, 0.012, 0.012, south - north + 0.6, black, Surf.metal)
      for (let z = north; z < south - 0.5;) {
        const own = Math.abs(Math.sin(z * 12.9 + x * 7.3 + e)), w = 0.55 + own * 0.75, long = 0.7 + (own * 7.7 % 1) * 0.75, sway = (own - 0.5) * 0.14, rows = 4, fold = (k: number, t: number) => sway * t * t + Math.sin(k * 2.1 + own * 9) * 0.03 * t
        for (const s of [-1, 1]) for (let k = 0; k < rows; k++) { const a = k / rows, b = (k + 1) / rows; m.quad([x + e + fold(k, 0) + s * 0.006, 2.12, z + w * a], [x + e + fold(k + 1, 0) + s * 0.006, 2.12, z + w * b], [x + e + fold(k + 1, 1) + s * 0.006, 2.12 - long, z + w * b], [x + e + fold(k, 1) + s * 0.006, 2.12 - long, z + w * a], sheets[Math.floor(own * 97) % sheets.length], Surf.concrete, [s, 0.05, 0], [1, 1, 0.86, 0.86]) }
        z += w + 0.1
      }
    }
  }
  if (simple) return
  // Folded clothes in coloured cloth bags, set down in rows on the bare floor.
  const bags = ['#7c3f4d', '#3c5a7d', '#8a7a4a', '#4f6b52', '#a0563f', '#5d4c78', '#c2b8a4', '#2f3e52'].map((c) => rgb(c))
  for (let i = 0; i < 6; i++) for (let k = 0; k < 9; k++) {
    const own = Math.abs(Math.sin(i * 7.1 + k * 3.7)); if (own < 0.18) continue
    const x = x0 + 1.4 + i * (wide - 2.8) / 5 + own * 0.3, z = z0 + 1.2 + k * (deep - 3.4) / 8, h = 0.24 + own * 0.2
    m.box(x, 0.24, z, 0.62, h, 0.46, bags[(i * 3 + k * 5) % 8], Surf.concrete, own - 0.5, { bottom: true }); m.box(x, 0.24 + h, z, 0.46, 0.07, 0.32, sheets[(i + k) % 7], Surf.concrete, own - 0.4, { bottom: true })
  }
}

export const ruinId = 'way/765619663'
/** Where the roof has fallen in: three dark holes in the picture of 2026-06-30. */
export const ruinHoles: P2[] = [[344.2, 147.6], [345.7, 151.4], [351, 146.3]]
const holeSize = [1.15, 1.9, 1.3]
/** The abandoned building west of the laundry. Its outline, the red tiled part, the sunken part, the grey slab and the holes are seen from above; the walls, their height and the empty openings are estimates. */
export function ruin({ solid: m }: Pick<Sink, 'solid'>, simple: boolean) {
  const stain = [rgb('#8d8576'), rgb('#7a7365'), rgb('#9a917f')], moss = rgb('#5e6148'), rust = [rgb('#8a4a3c'), rgb('#77443a'), rgb('#95594a'), rgb('#6d5a4e')], grey = [rgb('#7d7b75'), rgb('#6f6d67')], top = 3.05
  const chance = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v) }
  // Staining drifts across a roof; it never comes in squares.
  const drift = (x: number, z: number, size: number) => { const u = x / size, v = z / size, i = Math.floor(u), k = Math.floor(v), f = u - i, g = v - k, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), c = (p: number, q: number) => chance(i + p, k + q); return (c(0, 0) * (1 - a) + c(1, 0) * a) * (1 - b) + (c(0, 1) * (1 - a) + c(1, 1) * a) * b }
  const mix = (p: V3, q: V3, t: number): V3 => [0, 1, 2].map((i) => p[i] + (q[i] - p[i]) * t) as V3, wear = (x: number, z: number) => 0.62 + 0.5 * (drift(x, z, 3.1) * 0.65 + drift(x + 9, z, 1.1) * 0.35)
  m.box(350.6, 0.08, 151.5, 16, 0.12, 13.6, rgb('#6d675b'), Surf.concrete); m.box(349.1, 0.08, 137.4, 9.2, 0.12, 14.2, rgb('#6d675b'), Surf.concrete)
  // Walls in stretches, broken where a door or window frame once stood; the tops are ragged under the sunken part.
  const wall = (a: P2, b: P2, broken: boolean) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.max(1, Math.round(l / 1.6)), piece = l / n
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, own = chance(x, z), h = broken ? top - own * 0.5 : top, tone = stain[Math.floor(own * 3)], gap = i % 3 === 1
      const put = (y: number, sy: number, wide = piece + 0.01) => m.box(x, y, z, wide, sy, 0.22, tone, Surf.plaster, yaw, { ao: 0.75 })
      if (!gap) put(0.12, h - 0.12); else if (i % 6 === 1) put(2.3, h - 2.3); else { put(0.12, 0.95); put(2.3, h - 2.3) }
      if (!gap) m.box(x, 0.12, z, piece, 0.35 + own * 0.5, 0.235, moss, Surf.plaster, yaw)
    }
  }
  wall([344.6, 130.4], [353.6, 130.4], false); wall([344.6, 130.4], [344.6, 144.6], false); wall([353.6, 130.4], [353.6, 144.6], false)
  wall([342.7, 144.8], [344.6, 144.8], true); wall([353.6, 144.8], [358.6, 146.6], false); wall([358.6, 146.6], [358.6, 157], false); wall([342.7, 144.8], [342.7, 158.2], true); wall([342.7, 158.2], [352.4, 158.2], true); wall([352.4, 158.2], [358.6, 157], false); wall([349.6, 146], [349.6, 157.8], true)
  const patch = (x0: number, x1: number, z0: number, z1: number, step: number, y: (x: number, z: number) => number, tone: (x: number, z: number) => V3, surf: typeof Surf.tile | typeof Surf.concrete, whole: (x: number, z: number) => boolean) => {
    const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const a = x0 + i * sx, c = a + sx, b = z0 + k * sz, d = b + sz, x = (a + c) / 2, z = (b + d) / 2; if (!whole(x, z)) continue
      const n: V3 = [-(y(c, z) - y(a, z)) / sx, 1, -(y(x, d) - y(x, b)) / sz], l = Math.hypot(...n), up: V3 = [n[0] / l, n[1] / l, n[2] / l], q = (o: number): [V3, V3, V3, V3] => [[a, y(a, d) - o, d], [c, y(c, d) - o, d], [c, y(c, b) - o, b], [a, y(a, b) - o, b]]
      m.quad(...q(0), tone(x, z), surf, up, [wear(a, d), wear(c, d), wear(c, b), wear(a, b)]); m.quad(...q(0.09), stain[1], Surf.concrete, [-up[0], -up[1], -up[2]], [0.4, 0.4, 0.4, 0.4])
    }
  }
  const step = simple ? 1.3 : 0.65, sound = (x: number, z: number) => !ruinHoles.some(([hx, hz], i) => Math.hypot(x - hx, z - hz) < holeSize[i] + step * 0.72 + chance(x, z) * 0.25)
  // Tiles north, their ridge running north to south, a few courses slipped.
  patch(343.9, 354.3, 129.8, 144.9, step, (x) => top + 1.75 - Math.abs(x - 349.1) * 0.336, (x, z) => mix(rust[0], stain[1], drift(x, z, 2.6) ** 2 * 0.8), Surf.tile, (x, z) => sound(x, z) && chance(x + 3, z) > 0.03)
  for (const [z, a, b] of [[130.4, 353.6, 344.6], [144.6, 344.6, 353.6]]) m.tri([a, top, z], [b, top, z], [349.1, top + 1.72, z], stain[0], Surf.plaster)
  // South: the west half sags towards its holes, the east half is a slab still flat.
  patch(342.5, 349.6, 144.9, 158.4, step, (x, z) => top + 0.06 - 0.75 * Math.exp(-Math.min(...ruinHoles.map(([hx, hz]) => Math.hypot(x - hx, z - hz))) / 2.2), (x, z) => mix(rust[1], rust[3], drift(x, z, 3.4)), Surf.concrete, sound)
  patch(349.6, 358.8, 145.2, 157.6, step, () => top + 0.1, (x, z) => mix(grey[0], moss, drift(x, z, 3.8) ** 3 * 0.6), Surf.concrete, (x, z) => sound(x, z) && z > 145 + Math.max(0, x - 353.8) * 0.36 && z < 158.2 - Math.max(0, x - 352.4) * 0.2)
  // What fell in lies under the holes.
  if (!simple) for (const [hx, hz] of ruinHoles) for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt(i / 16) * 1.7, x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r, own = chance(x, z); if (x < 343.1 || z < 145.2 || Math.abs(x - 349.6) < 0.5) continue; m.box(x, 0.18, z, 0.35 + own * 0.6, 0.08 + (1 - r / 1.9) * 0.35 * own, 0.3 + own * 0.4, rust[i % 4], Surf.concrete, a) }
}
