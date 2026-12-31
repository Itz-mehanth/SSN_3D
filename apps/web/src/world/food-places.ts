/**
 * Metro Cafe, Rishabh food court, Snow Cube and Fresh Crush, after photographs.
 * What each picture shows, and what is still a guess: docs/food-places-evidence.md. Lettering is our own; no logo is drawn.
 */
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import type { Lamp } from './night.ts'
import { rgb, Surf, type SurfId, type V3 } from './mesher.ts'

export const tones = {
  cafeRoof: '#d9d3c4', red: '#a81f2a', yellow: '#dba01a', olive: '#4c5f45', tileBlack: '#1a1a1d', leaf: '#2c5230',
  blueRoof: '#5f8fc2', blueSheet: '#2468a8', snowRoof: '#eceae4', snowNavy: '#1d2558', board: '#dcd99a', sideBoard: '#22315f', panel: '#dedcd0', basin: '#e9ebe9', stones: ['#8a6a4b', '#a5835f', '#6f553f', '#b89a74'],
  stripe: '#c8353b', crushGreen: '#579f58',
  chaiWall: '#d98a1f', chaiEdge: '#f0b428', counterBrown: '#5b3d2c', postYellow: '#e6b81e', fruitOrange: '#e98a24',
  snackCounter: '#dfe3e4', puff: '#d6a04c', pakoda: '#96571f', pizza: '#c4452b',
  nilBlue: '#3f6fb5', nilRed: '#c5382c', stoolBlue: '#2f62a3',
} as const
const T = Object.fromEntries(Object.entries(tones).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, rgb(v as string)])) as Record<Exclude<keyof typeof tones, 'stones'>, V3>
const stones = tones.stones.map(rgb), black = rgb('#1f2023'), white = rgb('#ecebe6'), steel = rgb('#b9bdbf'), marble = rgb('#dcdbd6'), grey = rgb('#b7b7b2'), glow = rgb('#fff1d2'), slab = rgb('#a9a59c'), post = rgb('#3c5a80')
/** The one plain surface: painted board, plastic, glazed tile. The others carry brick, tile or sheet patterns. */
const smooth = Surf.step
const ground = 0.17, odd = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v) }

/** Work in a frame of its own: x to the right and z towards someone standing in front. */
export function frame([x, z]: P2, yaw: number, { solid, glass, signs }: Sink) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const n = (nx: number, ny: number, nz: number): V3 => [nx * c + nz * s, ny, -nx * s + nz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.metal, turn = 0) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw + turn, { bottom: true }) }
  const rod = (lx: number, y: number, lz: number, r0: number, h: number, color: V3, sides = 8, r1 = r0, surf: SurfId = Surf.metal) => { const q = p(lx, y, lz); solid.cylinder(q[0], y, q[2], r0, r1, h, sides, color, surf) }
  /** An upright patch looking at the viewer. */
  const patch = (x0: number, x1: number, y0: number, y1: number, lz: number, color: V3, surf: SurfId = smooth) => solid.quad(p(x0, y0, lz), p(x1, y0, lz), p(x1, y1, lz), p(x0, y1, lz), color, surf, n(0, 0, 1))
  const pane = (x0: number, x1: number, y0: number, y1: number, lz: number, color = '#9fb6b8') => glass.quad(p(x0, y0, lz), p(x1, y0, lz), p(x1, y1, lz), p(x0, y1, lz), rgb(color), 200 as SurfId, n(0, 0, 1), [1, 1, 1, 1], [0, 0, x1 - x0, y1 - y0])
  const say = (text: string, lx: number, y: number, lz: number, width: number, height: number, color = '#ffffff', style?: 'sans') => signs.push({ text, position: p(lx, y, lz), yaw, width, height, color, ...style && { style } })
  /** Ribbed sheet between two eaves, given as [z, height]; ribs run down the slope and show as a wavy edge. */
  const sheet = (x0: number, x1: number, a: P2, b: P2, color: V3, under: V3, pitch = 0.3) => {
    const count = Math.max(4, Math.round((x1 - x0) / pitch)) * 2, step = (x1 - x0) / count, l = Math.hypot(b[0] - a[0], b[1] - a[1]), up = n(0, Math.abs(b[0] - a[0]) / l, (a[1] - b[1]) / l * Math.sign(b[0] - a[0])), rise = (i: number) => (i % 4 === 1 || i % 4 === 2 ? 0.045 : 0)
    for (let i = 0; i < count; i++) {
      const u0 = x0 + i * step, u1 = u0 + step
      solid.quad(p(u0, a[1] + rise(i), a[0]), p(u1, a[1] + rise(i + 1), a[0]), p(u1, b[1] + rise(i + 1), b[0]), p(u0, b[1] + rise(i), b[0]), color, Surf.metal, up)
      for (const [z, y, face] of [[a[0], a[1], Math.sign(a[0] - b[0])], [b[0], b[1], Math.sign(b[0] - a[0])]]) solid.quad(p(u0, y - 0.05 + rise(i), z), p(u1, y - 0.05 + rise(i + 1), z), p(u1, y + rise(i + 1), z), p(u0, y + rise(i), z), color, Surf.metal, n(0, 0, face))
    }
    solid.quad(p(x0, a[1] - 0.05, a[0]), p(x1, a[1] - 0.05, a[0]), p(x1, b[1] - 0.05, b[0]), p(x0, b[1] - 0.05, b[0]), under, Surf.metal, [-up[0], -up[1], -up[2]], [0.62, 0.62, 0.62, 0.62])
  }
  /** Upright ribbed sheet from one point to another, seen from both sides. */
  const ribs = (a: P2, b: P2, y0: number, y1: number, color: V3, inside = color) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), count = Math.max(2, Math.round(l / 0.13)), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l
    const at = (i: number, side: number): P2 => { const t = i / count, out = (i % 4 === 1 || i % 4 === 2 ? 0.035 : 0) + side * 0.012; return [a[0] + (b[0] - a[0]) * t + nx * out, a[1] + (b[1] - a[1]) * t + nz * out] }
    for (let i = 0; i < count; i++) for (const side of [1, -1]) { const u = at(i, side), v = at(i + 1, side), lit = i % 4 === 0 ? 0.8 : i % 4 === 2 ? 0.92 : 1; solid.quad(p(u[0], y0, u[1]), p(v[0], y0, v[1]), p(v[0], y1, v[1]), p(u[0], y1, u[1]), side > 0 ? color : inside, Surf.metal, n(nx * side, 0, nz * side), [lit * 0.9, lit * 0.9, lit, lit]) }
  }
  /** A round bar between two points. */
  const tube = (a: V3, b: V3, r: number, color: V3) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), e = d.map((v) => v / l), f = Math.abs(e[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    const cross = (g: number[], h: number[]) => [g[1] * h[2] - g[2] * h[1], g[2] * h[0] - g[0] * h[2], g[0] * h[1] - g[1] * h[0]], g0 = cross(e, f), gl = Math.hypot(...g0), g = g0.map((v) => v / gl), h = cross(e, g)
    const out = (k: number) => { const t = k / 6 * Math.PI * 2; return [0, 1, 2].map((i) => g[i] * Math.cos(t) + h[i] * Math.sin(t)) }, on = (q: V3, o: number[]) => p(q[0] + o[0] * r, q[1] + o[1] * r, q[2] + o[2] * r)
    for (let k = 0; k < 6; k++) { const m = out(k + 0.5); solid.quad(on(a, out(k)), on(a, out(k + 1)), on(b, out(k + 1)), on(b, out(k)), color, smooth, n(m[0], m[1], m[2])) }
  }
  return { p, n, box, rod, patch, pane, say, sheet, ribs, tube, solid }
}
export type Frame = ReturnType<typeof frame>
const spread = (ring: P2[], yaw: number) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = ring.map(([x, z]) => x * c - z * s), v = ring.map(([x, z]) => x * s + z * c), mx = (Math.min(...u) + Math.max(...u)) / 2, mz = (Math.min(...v) + Math.max(...v)) / 2
  return { w: Math.max(...u) - Math.min(...u), d: Math.max(...v) - Math.min(...v), at: [mx * c + mz * s, -mx * s + mz * c] as P2 }
}

/* ------------------------------------------------------------------ Metro Cafe */

/** Two steps of 17 cm. */
export const deck = 0.34
// Local frame of the cafe: z runs east from its map point. The cream roof from orbit is 13.6 by 8.5 m, its middle a little south of the point.
const cafe = { shift: -0.55, half: 4.2, back: -7.9, wall: -1.6, front: 4.7, eave: 5.55 }
/** Tables as [x, z, chair tone, on the ground in front]. */
export const cafeTables: [number, number, 'red' | 'yellow', boolean][] = [[-2.75, 3.45, 'red', false], [-2.75, 1.35, 'red', false], [2.75, 3.45, 'yellow', false], [2.75, 1.35, 'yellow', false], [-3.3, 6.5, 'red', true], [3.2, 6.6, 'yellow', true]]
/** Every chair of the cafe in its own frame: four round each table, a little out of line. */
const cafeSeats = cafeTables.flatMap(([tx, tz, tone, low], i) => ([[-0.33, 0.6], [0.33, 0.62], [-0.3, -0.6], [0.34, -0.58]] as P2[]).map(([a, b], k) => ({
  at: [tx + a, tz + b] as P2, y: low ? 0.21 : ground + deck, turn: (b > 0 ? Math.PI : 0) + (odd(i * 4 + k) - 0.5) * 0.7, tone: (i + k) % 4 === 1 ? 'olive' as const : tone,
})))
/** The railings of the deck, open at the steps. */
const cafeRails: [P2, P2][] = [-1, 1].flatMap((s): [P2, P2][] => [[[s * (cafe.half - 0.12), cafe.front - 0.1], [s * 1.35, cafe.front - 0.1]], [[s * (cafe.half - 0.05), cafe.front - 0.1], [s * (cafe.half - 0.05), 0.6]]])
/** The green bin beside the deck, on its square plinth. */
const cafeBin: P2 = [cafe.half + 0.5, 1.2]
const cafePlace = ([x, z]: P2) => ([a, b]: P2): P2 => [x + b, z - cafe.shift - a]
const block = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]
const round = ([x, z]: P2, r: number): P2[] => Array.from({ length: 13 }, (_, i) => [x + Math.cos(i * Math.PI / 6) * r, z + Math.sin(i * Math.PI / 6) * r])
/** Where people can sit at the cafe, in campus metres. */
export const cafeChairs = (at: P2) => cafeSeats.map(({ at: chairAt, y, turn }) => { const [x, z] = cafePlace(at)(chairAt); return { x, y: y + 0.465, z, yaw: Math.PI / 2 + turn } })
/** What nobody can walk through at the cafe: tables, chairs, railings and the bin. */
export const cafeSolids = (at: P2): P2[][][] => [
  ...cafeTables.map(([x, z]) => block(x - 0.63, z - 0.36, x + 0.63, z + 0.36)), ...cafeSeats.map(({ at: chairAt }) => round(chairAt, 0.3)),
  ...cafeRails.map(([a, b]) => block(Math.min(a[0], b[0]) - 0.05, Math.min(a[1], b[1]) - 0.05, Math.max(a[0], b[0]) + 0.05, Math.max(a[1], b[1]) + 0.05)),
  block(cafeBin[0] - 0.24, cafeBin[1] - 0.24, cafeBin[0] + 0.24, cafeBin[1] + 0.24),
].map((ring) => [ring.map(cafePlace(at))])
/** Height of the deck above the ground at an offset from the cafe's map point, so that people walk on it. */
export function cafeFloor(dx: number, dz: number) {
  const across = -dz - cafe.shift; if (Math.abs(across) > cafe.half || dx < cafe.back) return 0
  return dx < cafe.front ? ground + deck : dx < cafe.front + 0.32 ? ground + deck / 2 : 0
}

/** Light from the ceiling spots, seen in the picture of the front. */
export const cafeLamps = ([x, z]: P2): Lamp[] => [[-0.4, -2.4], [-0.4, 2.4], [3.1, -2.4], [3.1, 2.4], [4.6, 0]].map(([dx, dz]) => ({ x: x + dx, y: 3.4, z: z - cafe.shift + dz, color: '#ffe3b4', power: 30, radius: 9, reach: 4.5 }))

export function chair({ box, p, solid }: Frame, x: number, y: number, z: number, turn: number, tone: V3) {
  const c = Math.cos(turn), s = Math.sin(turn), at = (a: number, b: number): P2 => [x + a * c + b * s, z - a * s + b * c]
  for (const [a, b] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) { const [u, v] = at(a, b), [m, k] = at(a * 1.22, b * 1.22), f = p(m, y, k), t = p(u, y + 0.44, v), w = 0.022; for (const [ex, ez] of [[1, 0], [0, 1]]) for (const o of [1, -1]) solid.quad([f[0] - ex * w, f[1], f[2] - ez * w], [f[0] + ex * w, f[1], f[2] + ez * w], [t[0] + ex * w, t[1], t[2] + ez * w], [t[0] - ex * w, t[1], t[2] - ez * w], tone, smooth, [ez * o, 0, ex * o]) }
  box(x, y + 0.43, z, 0.44, 0.035, 0.42, tone, smooth, turn)
  // One bent rail makes the arms and the back.
  for (let i = 0; i < 7; i++) { const a = Math.PI + (i - 3) * 0.42 , [u, v] = at(Math.sin(a) * 0.27, Math.cos(a) * 0.25); box(u, y + 0.68 + (i > 0 && i < 6 ? 0.03 : 0), v, 0.13, i > 1 && i < 5 ? 0.09 : 0.055, 0.03, tone, smooth, turn + a) }
  for (const [a, b] of [[-0.2, -0.13], [0.2, -0.13], [0, -0.24]]) { const [u, v] = at(a, b); box(u, y + 0.45, v, 0.035, 0.27, 0.035, tone, smooth, turn) }
}
function table({ box }: Frame, x: number, y: number, z: number) {
  box(x, y, z, 0.5, 0.035, 0.42, black); box(x, y, z, 0.09, 0.72, 0.09, black); box(x, y + 0.72, z, 1.25, 0.035, 0.72, marble, smooth)
}
/** A strip of black and white tiles: a white four-leaf on a black round, side by side. */
function tiles({ p, n, solid }: Frame, x0: number, x1: number, y: number, z: number, size = 0.17) {
  const count = Math.round((x1 - x0) / size), step = (x1 - x0) / count, out = n(0, 0, 1)
  solid.quad(p(x0, y, z), p(x1, y, z), p(x1, y + size, z), p(x0, y + size, z), white, smooth, out)
  for (let i = 0; i < count; i++) {
    const cx = x0 + (i + 0.5) * step, cy = y + size / 2, r = size * 0.49, at = (a: number, k: number, o: number): V3 => p(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k, z + o)
    for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; solid.quad(at(a, 0.12, 0.004), at(a - 0.62, 0.8, 0.004), at(a, 1, 0.004), at(a + 0.62, 0.8, 0.004), T.tileBlack, smooth, out) }
  }
}

export function metroCafe([x, z]: P2, sink: Sink) {
  // Turned a quarter: the counter looks east. Its middle lies south of the map point.
  const f = frame([x, z - cafe.shift], Math.PI / 2, sink), { box, rod, patch, pane, say, sheet, p, n, solid } = f, { half: hw, back, wall, front, eave } = cafe, top = ground + deck
  const brown = rgb('#7b4a35'), dark = rgb('#2b2326'), band = rgb('#24232b'), pavement = rgb('#666762'), line = rgb('#4a4b48'), under = rgb('#a9aaa8')
  // Dark paving in front, two tiled steps and the deck.
  box(0, 0.12, front + 2.55, hw * 2 + 3.2, 0.09, 4.9, pavement, smooth)
  // Pressed tiles: quarter rings about opposite corners, tile by tile.
  for (let i = 0; i < 17; i++) for (let k = 0; k < 7; k++) {
    const s = 0.67, a0 = -hw - 1.55 + i * s, b0 = front + 0.36 + k * s; for (const [cx, cz, t0] of (i + k) % 2 ? [[0, 0, 0], [1, 1, 2]] : [[1, 0, 1], [0, 1, 3]]) for (const r of [0.32, 0.6]) for (let j = 0; j < 4; j++) { const at = (t: number, q: number): V3 => p(a0 + (cx + Math.cos(t) * q) * s, 0.2115, b0 + (cz + Math.sin(t) * q) * s), u = (t0 + j / 4) * Math.PI / 2, v = (t0 + (j + 1) / 4) * Math.PI / 2; solid.quad(at(u, r), at(u, r + 0.03), at(v, r + 0.03), at(v, r), line, smooth, [0, 1, 0]) }
  }
  box(0, 0.05, (back + front) / 2, hw * 2, 0.12 + deck - 0.005, front - back, brown, Surf.wood)
  box(0, 0.05, front + 0.16, hw * 2, 0.12 + deck / 2 - 0.004, 0.32, brown, smooth)
  tiles(f, -hw, hw, ground, front + 0.325); tiles(f, -hw, hw, ground + deck / 2, front + 0.005)
  // The strip of small tiles before the counter.
  for (let i = 0; i < 52; i++) for (let k = 0; k < 6; k++) if ((i + k) % 2) { const a = -hw + 0.5 + i * 0.142, b = 0.75 + k * 0.14; solid.quad(p(a, top + 0.004, b), p(a + 0.142, top + 0.004, b), p(a + 0.142, top + 0.004, b + 0.14), p(a, top + 0.004, b + 0.14), k % 3 ? rgb('#c9c6bd') : T.tileBlack, smooth, [0, 1, 0]) }
  // The kitchen behind, then the back wall with its door, hatch and clock.
  box(0, top, (back + wall) / 2 - 0.1, hw * 2 - 0.1, 2.75, wall - back - 0.3, rgb('#4a4b4e'), Surf.metal); patch(-hw, hw, top, 3.35, wall, rgb('#a7a6a2'), smooth)
  patch(-1.2, -0.35, top, top + 2.05, wall + 0.01, rgb('#97979a')); patch(-1.24, -1.2, top, top + 2.08, wall + 0.012, dark); patch(-0.35, -0.31, top, top + 2.08, wall + 0.012, dark); patch(-1.24, -0.31, top + 2.05, top + 2.09, wall + 0.012, dark)
  patch(0.5, 1.2, top + 1.05, top + 1.6, wall + 0.01, rgb('#1b1f2a')); patch(-2.75, -2.1, top + 1.05, top + 1.6, wall + 0.01, rgb('#26292e'))
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, b = a + Math.PI / 8, at = (t: number, r: number, o: number): V3 => p(0.02 + Math.cos(t) * r, top + 1.86 + Math.sin(t) * r, wall + o); solid.tri(at(0, 0, 0.03), at(a, 0.24, 0.03), at(b, 0.24, 0.03), dark, Surf.metal); solid.tri(at(0, 0, 0.035), at(a, 0.19, 0.035), at(b, 0.19, 0.035), white, smooth) }
  box(0.02, top + 1.86, wall + 0.045, 0.018, 0.15, 0.01, black); box(-0.04, top + 1.85, wall + 0.045, 0.12, 0.018, 0.01, black)
  // Menu boards on a dark band, with the words under them.
  const bandZ = wall + 0.55
  box(0, 2.6, bandZ, hw * 2 - 1, 1.1, 0.12, band)
  for (const [bx, seed] of [[-2.75, 1], [-1.25, 2], [1.15, 3], [2.62, 4]]) {
    patch(bx - 0.6, bx + 0.6, 2.84, 3.62, bandZ + 0.07, rgb('#b88f68'), smooth)
    for (let i = 0; i < 14; i++) { const lx = bx - 0.5 + (i % 2) * 0.52, ly = 3.53 - Math.floor(i / 2) * 0.075; if (!(seed % 2 ? i > 10 : i < 3)) patch(lx, lx + 0.26 + odd(i * seed) * 0.16, ly, ly + 0.018, bandZ + 0.075, rgb('#5d4030'), smooth) }
    const at = (a: number, r: number): V3 => p(bx + 0.25 + Math.cos(a) * r * 1.5, 2.98 + Math.sin(a) * r, bandZ + 0.076); for (let i = 0; i < 10; i++) solid.tri(at(0, 0), at(i * 0.628, 0.075), at((i + 1) * 0.628, 0.075), rgb(['#c9782f', '#40577a', '#b7532c', '#d59a45'][seed - 1]), smooth)
  }
  const disc = (cx: number, cy: number, cz: number, r: number) => { for (let i = 0; i < 28; i++) { const at = (a: number, k: number, o: number): V3 => p(cx + Math.cos(a) * k, cy + Math.sin(a) * k, cz + o), a = i / 28 * Math.PI * 2, b = (i + 1) / 28 * Math.PI * 2; for (const o of [1, -1]) solid.quad(at(0, 0, o * 0.03), at(a, r, o * 0.03), at(b, r, o * 0.03), at(0, 0, o * 0.03), white, smooth, n(0, 0, o)); solid.quad(at(a, r, -0.03), at(b, r, -0.03), at(b, r, 0.03), at(a, r, 0.03), white, smooth); solid.quad(at(a, r * 0.86, 0.032), at(b, r * 0.86, 0.032), at(b, r * 0.9, 0.032), at(a, r * 0.9, 0.032), band, smooth, n(0, 0, 1)) } }
  // Hanging name: white letters under the first beam, a plain disc beside them, and the small board.
  const nameZ = front - 0.15
  say('METRO CAFE', 0.3, 3.0, nameZ + 0.02, 2.35, 0.44)
  box(0.3, 3.26, nameZ, 2.5, 0.03, 0.03, black); for (const a of [-1.35, -0.8, 0.3, 1.4]) box(a, 3.2, nameZ, 0.025, 0.5, 0.025, black)
  disc(-1.35, 2.96, nameZ, 0.36); box(0.85, 2.6, nameZ, 1.24, 0.16, 0.04, white, smooth); say('A Unit of Brew Lounge Cafe', 0.85, 2.68, nameZ + 0.026, 1.12, 0.1, '#2b2326')
  disc(-0.03, 3.22, bandZ + 0.1, 0.29)
  for (const [text, tx, w] of [['BILLING', -2.95, 0.5], ['SNACKS', -0.98, 0.52], ['BAKERY PRODUCTS', 0.05, 1.05], ['JUICE', 1.1, 0.36], ['TEA', 2.1, 0.26], ['COFFEE', 2.85, 0.5]] as const) say(text, tx, 2.73, bandZ + 0.075, w, 0.12)
  // Counters: ribbed fronts with pale tops either side of a three-part cake case on a tiled base.
  const cz = 0.15
  for (const [a, b, h] of [[-hw + 0.75, -2.0, 1.08], [1.85, hw - 0.6, 1.08]]) { box((a + b) / 2, top, cz, b - a, h, 0.55, dark, Surf.wood); for (let u = a + 0.05; u < b; u += 0.09) box(u, top + 0.02, cz + 0.285, 0.035, h - 0.04, 0.02, rgb('#3d2f31'), Surf.wood); box((a + b) / 2, top + h, cz, b - a + 0.08, 0.07, 0.66, white, smooth) }
  box(1.8, top, cz + 0.05, 0.08, 1.15, 0.66, white, smooth)
  box(-0.15, top, cz, 3.5, 0.18, 0.7, dark, Surf.wood); tiles(f, -1.9, 1.6, top + 0.005, cz + 0.36, 0.17); box(-0.15, top + 0.18, cz, 3.5, 0.22, 0.68, dark, Surf.wood); box(-0.15, top + 0.4, cz, 3.6, 0.06, 0.74, white, smooth)
  for (const [i, x0] of [-1.75, -0.6, 0.55].entries()) {
    box(x0 + 0.54, top + 0.46, cz - 0.27, 1.08, 0.72, 0.03, rgb('#8d9391')); for (const u of [0.01, 1.08]) box(x0 + u, top + 0.46, cz, 0.03, 0.74, 0.56, steel); box(x0 + 0.54, top + 1.18, cz, 1.12, 0.035, 0.6, black)
    for (let k = 0; k < 3; k++) { const y = top + 0.5 + k * 0.23; box(x0 + 0.54, y, cz, 1.04, 0.015, 0.5, rgb('#c3cccb')); for (let j = 0; j < 7; j++) box(x0 + 0.13 + j * 0.137, y + 0.015, cz + 0.05, 0.095, 0.05 + odd(i * 9 + k * 5 + j) * 0.05, 0.2, rgb(i === 0 ? ['#d8c36a', '#e6e1d0', '#c9d2cf'][k] : ['#8c5a33', '#a4703f', '#6f4527'][(k + i) % 3]), smooth) }
    box(x0 + 0.54, top + 0.46, cz + 0.28, 1.08, 0.03, 0.02, steel); box(x0 + 0.54, top + 1.13, cz + 0.2, 0.98, 0.02, 0.04, glow, Surf.glow)
  }
  // Leaf-covered columns at both ends of the counter.
  for (const s of [-1, 1]) { const lx = s * (hw - 0.42); box(lx, top, bandZ + 0.05, 0.5, 3.0, 0.5, rgb('#1d3320'), smooth); for (let i = 0; i < 230; i++) { const u = (odd(i + s * 3) - 0.5) * 0.66, y = top + 0.08 + odd(i * 1.7 + 5) * 2.9, r = 0.05 + odd(i * 2.3) * 0.05, t = odd(i * 3.1) * 3, v = bandZ + 0.31 + odd(i * 0.7) * 0.07, a = p(lx + u - Math.cos(t) * r, y - Math.sin(t) * r, v), b = p(lx + u + Math.sin(t) * r * 0.6, y - Math.cos(t) * r * 0.6, v + 0.05), c = p(lx + u + Math.cos(t) * r, y + Math.sin(t) * r, v + 0.02), d = p(lx + u - Math.sin(t) * r * 0.6, y + Math.cos(t) * r * 0.6, v); solid.quad(a, b, c, d, i % 3 ? T.leaf : rgb('#3f6b35'), smooth, n(0, 0.3, 0.95)) } }
  // Black steel frame. The sheet is cream above and grey below, and rises a little to the front.
  const high = (v: number) => 3.42 + (v - back) / (eave - back) * 0.42
  for (const s of [-1, 1]) { box(s * (hw - 0.05), top - 0.1, front - 0.12, 0.2, high(front) - top, 0.2, black); solid.quad(p(s * (hw + 0.08), high(back) - 0.18, back), p(s * (hw + 0.08), high(eave) - 0.22, eave), p(s * (hw + 0.08), high(eave) + 0.1, eave), p(s * (hw + 0.08), high(back) + 0.08, back), black, Surf.metal, n(s, 0, 0)) }
  box(0, high(eave) - 0.24, eave, hw * 2 + 0.2, 0.36, 0.05, black); box(0, high(back) - 0.18, back, hw * 2 + 0.2, 0.27, 0.05, black)
  for (let v = 0; v < 6; v++) { const at = 0.1 + v * 1.02; box(0, high(at) - 0.13, at, hw * 2, 0.09, 0.05, black); for (let i = 0; i < 4; i++) { const u = -3 + i * 2 + (v % 2) * 0.35; rod(u, high(at) - 0.26, at + 0.12, 0.05, 0.16, black, 10); rod(u, high(at) - 0.265, at + 0.12, 0.035, 0.006, glow, 8, 0.035, Surf.glow) } }
  for (const u of [-1.4, 1.4]) solid.quad(p(u - 0.04, high(wall) - 0.15, wall), p(u + 0.04, high(wall) - 0.15, wall), p(u + 0.04, high(eave) - 0.15, eave), p(u - 0.04, high(eave) - 0.15, eave), black, Surf.metal, [0, -1, 0])
  sheet(-hw - 0.05, hw + 0.05, [back, high(back)], [-1.24, high(-1.24)], T.cafeRoof, under, 0.36); sheet(-hw - 0.05, hw + 0.05, [-1.16, high(-1.16)], [eave, high(eave)], T.cafeRoof, under, 0.36)
  box(0, high(-1.2) - 0.05, -1.2, hw * 2 + 0.1, 0.06, 0.22, black)
  // Railings: square tube with three rails, open at the steps.
  const rail = (a: P2, b: P2) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], along = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]); for (const y of [0.22, 0.5, 0.88]) box(m[0], top + y, m[1], along ? l : 0.05, 0.05, along ? 0.05 : l, black); const count = Math.max(1, Math.round(l / 1.35)); for (let i = 0; i <= count; i++) box(a[0] + (b[0] - a[0]) * i / count, top, a[1] + (b[1] - a[1]) * i / count, 0.055, 0.92, 0.055, black) }
  for (const [a, b] of cafeRails) rail(a, b)
  // Tables, each with chairs of its side's colour and an olive one.
  for (const [tx, tz, , low] of cafeTables) table(f, tx, low ? 0.21 : top, tz)
  for (const { at: [cx, cz], y, turn, tone } of cafeSeats) chair(f, cx, y, cz, turn, T[tone])
  box(cafeBin[0], 0.17, cafeBin[1], 0.42, 0.62, 0.42, rgb('#2f8a7a'), smooth); box(cafeBin[0], 0.79, cafeBin[1], 0.46, 0.06, 0.46, rgb('#276f63'), smooth)
}

/* ------------------------------------------------------------------ Rishabh food court */

/** Round steel tables to stand at, as [across, out from the edge of the roof]: two in the shade, three on the sand. */
export const courtTables: P2[] = [[-2.1, -1.1], [1.4, -1.3], [-1.6, 2.6], [1.7, 3.1], [-8.2, 1.2]]
/** Black mesh tables with a bench on either side, on the sand: two beside the left-hand side, one at the corner in front. */
export const courtPicnics: P2[] = [[-9.2, -1.7], [-9.7, -5.4], [-4.4, 5.1]]
const columns = 11, rows = 3
/** Pictures on the long board in front, leaving room for the name in the top row. */
export const boardPictures = columns * rows - 4
/** The counter stands this far behind the edge of the roof; the dark blue bins and a basin on each side wall. */
const counter = 4.1, /** How far the roof on the left-hand side reaches out. */ porch = 2.5, courtBins = [0.6, 1.35], basinAt = 1.1, /** The basin on the left-hand wall, from the back of the shop. */ sideBasin = 1.15, /** Where the person who takes orders stands: across, and behind the counter. */ keeper: P2 = [1.55, 0.95]
/** A point across and out from the edge of the roof, on the campus. */
const courtPlace = (ring: P2[]) => { const { w, d, at } = spread(ring, Math.PI / 2); return { half: w / 2, to: ([u, out]: P2): P2 => [at[0] + d / 2 + out, at[1] - u], deep: d } }
/** The kitchen. The ground under the lean-to is open to walk on. */
export const courtRoom = (ring: P2[]): P2[][] => { const { half, to, deep } = courtPlace(ring); return [block(-half, -deep, half, -counter + 0.42).map(to)] }
/** The posts of the side roof, as distances back from the front edge. */
const sidePosts = (deep: number) => [-0.2, -deep / 3, -deep * 2 / 3, -deep + 0.2]
/** What nobody can walk through: tables, posts, bins and the two basins. */
export const courtSolids = (ring: P2[]): P2[][][] => {
  const { half, to, deep } = courtPlace(ring), posts = [-half + 0.12, -half / 3, half / 3, half - 0.12]
  const side = sidePosts(deep).map((out) => block(-half - porch + 0.02, out - 0.08, -half - porch + 0.18, out + 0.08).map(to))
  return [...side, ...courtTables.map((t) => round(to(t), 0.5)), ...courtPicnics.map(([u, out]) => block(u - 0.68, out - 0.88, u + 0.68, out + 0.88).map(to)), ...posts.map((u) => block(u - 0.08, 0.02, u + 0.08, 0.18).map(to)),
    ...courtBins.map((u) => block(half - u - 0.28, -0.78, half - u + 0.28, -0.32).map(to)), block(half - 0.12, -counter - basinAt - 0.3, half + 0.34, -counter - basinAt + 0.3).map(to), block(-half - 0.4, -deep + sideBasin - 0.3, -half + 0.12, -deep + sideBasin + 0.3).map(to)].map((r) => [r])
}
/** The slab under the roof in front and the one on the left-hand side. */
export const courtFloor = (ring: P2[]): P2[][] => { const { half, to, deep } = courtPlace(ring); return [([[-half - porch, 0], [half, 0], [half, -counter + 0.4], [-half, -counter + 0.4], [-half, -deep], [-half - porch, -deep], [-half - porch, 0]] as P2[]).map(to)] }
/** Who takes the orders, behind the open corner on the left, and the floor of the kitchen under them. */
export const courtKeeper = (ring: P2[]) => { const { half, to } = courtPlace(ring), [x, z] = to([-half + keeper[0], -counter - keeper[1]]); return { x, z, yaw: Math.PI / 2 } }
export const kitchenFloor = (ring: P2[]): P2[][] => { const { half, to, deep } = courtPlace(ring); return [block(-half, -deep, half, -counter + 0.4).map(to)] }
/** Four places at every black table, looking across it. */
export const courtSeats = (ring: P2[]) => { const { to } = courtPlace(ring); return courtPicnics.flatMap(([u, out]) => [-1, 1].flatMap((side) => [-0.33, 0.33].map((a) => { const [x, z] = to([u + a, out + side * 0.74]); return { x, y: 0.62, z, yaw: Math.PI / 2 + (side > 0 ? Math.PI : 0) } }))) }

/** A round steel table with a thick rim, to stand at. */
function standing({ rod }: Frame, x: number, y: number, z: number) {
  rod(x, y, z, 0.26, 0.04, black, 12, 0.22); rod(x, y, z, 0.035, 1.0, steel, 8); rod(x, y + 0.98, z, 0.49, 0.07, rgb('#8c9091'), 24, 0.49, smooth); rod(x, y + 1.05, z, 0.47, 0.006, rgb('#a3a7a8'), 24, 0.47, smooth)
}
/** A black mesh table with a rounded top and two benches on bent tube frames; its long side runs across the frame. */
function picnic({ p, n, box, rod, tube, solid }: Frame, x: number, z: number) {
  const coat = rgb('#17181a'), mesh = rgb('#3b3e42'), g = ground
  const board = (cz: number, y: number, w: number, d: number, r: number) => {
    const rim = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], k) => [0, 1, 2, 3].map((i): P2 => { const a = (k + i / 3) * Math.PI / 2; return [x + sx * (w / 2 - r) + Math.cos(a) * r, cz + sz * (d / 2 - r) + Math.sin(a) * r] }))
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      solid.quad(p(a[0], y - 0.055, a[1]), p(b[0], y - 0.055, b[1]), p(b[0], y, b[1]), p(a[0], y, a[1]), coat, smooth, n((b[1] - a[1]) / l, 0, (a[0] - b[0]) / l))
      solid.quad(p(x, y, cz), p(a[0], y, a[1]), p(b[0], y, b[1]), p(x, y, cz), coat, smooth, [0, 1, 0]); solid.quad(p(x, y - 0.03, cz), p(a[0], y - 0.03, a[1]), p(b[0], y - 0.03, b[1]), p(x, y - 0.03, cz), coat, smooth, [0, -1, 0])
    })
    // The punched mesh inside a plain rim.
    const hw = w / 2 - 0.05, hd = d / 2 - 0.05, line = (x0: number, x1: number, z0: number, z1: number) => solid.quad(p(x0, y + 0.004, z0), p(x1, y + 0.004, z0), p(x1, y + 0.004, z1), p(x0, y + 0.004, z1), mesh, smooth, [0, 1, 0])
    for (let k = 0, m = Math.round(hw * 2 / 0.06); k <= m; k++) { const u = x - hw + hw * 2 * k / m; line(u - 0.007, u + 0.007, cz - hd, cz + hd) }
    for (let k = 0, m = Math.round(hd * 2 / 0.06); k <= m; k++) { const v = cz - hd + hd * 2 * k / m; line(x - hw, x + hw, v - 0.007, v + 0.007) }
  }
  board(z, 0.93, 1.3, 0.78, 0.1); for (const s of [-1, 1]) board(z + s * 0.74, 0.62, 1.3, 0.27, 0.08)
  for (const e of [-0.42, 0.42]) {
    // One tube on each side: down from the bench, along the ground and up to the table.
    for (const s of [-1, 1]) { const o = z + s * 0.74, i = z + s * 0.22, way: V3[] = [[x + e, 0.57, o], [x + e, g + 0.12, o], [x + e, g + 0.03, o - s * 0.1], [x + e, g + 0.03, i + s * 0.1], [x + e, g + 0.12, i], [x + e, 0.88, i]]; way.slice(1).forEach((b, k) => tube(way[k], b, 0.024, coat)) }
    box(x + e, 0.5, z, 0.012, 0.1, 0.44, coat, smooth); tube([x + e, 0.55, z], [x + e * 0.35, 0.87, z], 0.013, coat)
  }
  box(x, 0.54, z, 0.84, 0.025, 0.025, coat, smooth); rod(x, 0.51, z, 0.035, 0.08, coat, 10, 0.035, smooth)
}
/** A litter bin with a sloping lid. */
function bin({ box }: Frame, x: number, y: number, z: number, tone: V3) { box(x, y, z, 0.46, 0.8, 0.42, tone, smooth); box(x, y + 0.8, z, 0.52, 0.08, 0.48, tone.map((v) => v * 0.7) as V3, smooth); box(x, y + 0.6, z + 0.212, 0.3, 0.1, 0.01, black, smooth) }
/** Brown stacked-stone facing: courses of uneven thin blocks. */
function stoneFacing({ box, p, n, solid }: Frame, a: number, b: number, z: number, y0: number, high: number) {
  box((a + b) / 2, y0, z - 0.09, b - a, high, 0.16, stones[2], Surf.stone)
  for (let y = y0, r = 0; y < y0 + high - 0.02; r++) { const h = Math.min(0.05 + odd(r * 3.3) * 0.045, y0 + high - y); for (let u = a, k = 0; u < b - 0.01; k++) { const w = Math.min(0.14 + odd(r * 7 + k * 1.9) * 0.3, b - u), o = odd(r * 5 + k) * 0.025; solid.quad(p(u + 0.004, y + 0.004, z + o), p(u + w - 0.004, y + 0.004, z + o), p(u + w - 0.004, y + h - 0.004, z + o), p(u + 0.004, y + h - 0.004, z + o), stones[Math.floor(odd(r * 2.7 + k * 4.1) * 4)], Surf.stone, n(0, 0, 1)); u += w } y += h }
}

/** A white wash basin on a wall, with its waste pipe and a steel tap. */
function washBasin({ box, rod }: Frame, y: number) {
  box(0, y + 0.63, 0.24, 0.5, 0.05, 0.36, T.basin, smooth); for (const [x, z, w, d] of [[0, 0.41, 0.54, 0.04], [0, 0.07, 0.54, 0.04], [0.25, 0.24, 0.04, 0.38], [-0.25, 0.24, 0.04, 0.38]]) box(x, y + 0.65, z, w, 0.12, d, T.basin, smooth)
  rod(0, y, 0.24, 0.045, 0.64, T.basin, 8, 0.045, smooth); rod(0, y + 0.76, 0.1, 0.014, 0.14, steel); box(0, y + 0.88, 0.15, 0.025, 0.025, 0.12, steel)
}

/** The two strip lights under the roof in front, seen in the picture, and one over the counter on the side. */
export const courtLamps = (ring: P2[]): Lamp[] => { const { w, d, at } = spread(ring, Math.PI / 2); return [-0.25, 0.22].map((k) => ({ x: at[0] + d / 2 - 0.7, y: 2.6, z: at[1] + k * w, color: '#eef4ff', power: 34, radius: 10, reach: 4 })).concat({ x: at[0] + d / 2 - 6.4, y: 2.6, z: at[1] + w / 2 + 0.9, color: '#eef4ff', power: 34, radius: 10, reach: 4 }) }
/**
 * The left-hand side, from a contributor's photographs: a roof on posts along the whole length, the navy name board on its edge,
 * and an open counter over a cream panel, with a stone-pattern wall under blue sheet beyond it. x runs from the back to the front.
 */
function courtSide(f: Frame, { back, shop, front, floor, eaves, under, low }: Record<'back' | 'shop' | 'front' | 'floor' | 'eaves' | 'low', number> & { under: V3 }) {
  const { box, rod, sheet, ribs, say, patch } = f, inside = rgb('#8f9597'), wall = -0.1, cut = back + (shop - back) * 0.42, edge = porch + 0.35, top = (z: number) => 2.98 - z * 0.12, mid = (back + front) / 2, long = front - back
  box(mid, 0.05, porch / 2, long, floor - 0.05, porch, slab, Surf.concrete)
  // The wall: stone pattern and blue sheet towards the back, then the counter.
  stoneFacing(f, back + 0.1, cut, wall + 0.06, floor, 1.02); ribs([cut, wall], [back + 0.1, wall], floor + 1.02, eaves + 0.06, T.blueSheet, inside)
  const m = (cut + shop) / 2, w = shop - cut
  box(m, floor, wall, w, 0.95, 0.1, T.panel, smooth); box(m, floor + 0.95, wall + 0.08, w + 0.1, 0.05, 0.6, steel)
  box(m, 2.42, wall, w, eaves + 0.06 - 2.42, 0.08, T.blueSheet, smooth); for (const x of [cut + 0.04, shop - 0.04]) box(x, floor, wall, 0.09, eaves - floor, 0.09, post)
  // Navy menu boards over the counter, without any words.
  for (let i = 0; i < 4; i++) patch(cut + 0.1 + i * w / 4, cut + (i + 1) * w / 4 - 0.02, 2.46, 2.86, wall + 0.045, T.sideBoard)
  for (const [k, r, h] of [[0.2, 0.17, 0.3], [0.34, 0.13, 0.22], [0.78, 0.2, 0.26]]) rod(cut + w * k, floor + 1, wall - 0.02, r, h, steel, 12, r * 0.94)
  // The roof, its posts and a strip light.
  sheet(back - 0.2, front + 0.55, [-0.02, top(0)], [edge, top(edge)], T.blueRoof, under)
  for (const x of sidePosts(long).map((out) => front + out)) { box(x, floor, porch - 0.1, 0.1, top(porch) - floor - 0.08, 0.1, post); box(x, top(porch) - 0.2, porch / 2, 0.06, 0.1, porch, post) }
  box(mid, top(porch) - 0.13, porch - 0.1, long, 0.07, 0.06, post); box(front - 6.4, top(0.9) - 0.17, 0.9, 1.25, 0.05, 0.06, glow, Surf.glow)
  // Where this roof stands a little above the one in front.
  box((shop + front + 0.55) / 2, low - 0.02, -0.2, front + 0.55 - shop, top(0) - low + 0.04, 0.04, T.blueRoof)
  const y = top(porch) + 0.02, bx = m + 0.2, z = porch + 0.1
  box(bx, y, z, 4.6, 1.3, 0.06, T.sideBoard, smooth); for (const x of [-1.9, 1.9]) box(bx + x, y - 0.05, z - 0.1, 0.07, 1.22, 0.07, post)
  say('RISHABH FOOD COURT', bx, y + 0.65, z + 0.036, 4.2, 0.6, '#e4e9e8', 'sans')
}
export function foodCourt(ring: P2[], sink: Sink) {
  const yaw = Math.PI / 2, { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, say, sheet, ribs, p, n, solid, pane } = f
  const inside = rgb('#8f9597'), under = rgb('#6d747a'), red = rgb('#b3202a'), floor = 0.27, front = d / 2, back = -d / 2, lean = front - 3.9, shop = lean - 0.2, hw = w / 2, eaves = 3.05, ridge = 3.75
  box(0, 0.05, 0, w, floor - 0.05, d, slab, Surf.concrete)
  // Blue ribbed sheet outside, grey within.
  ribs([-hw + 0.1, back + 0.1], [hw - 0.1, back + 0.1], floor, eaves + 0.03, T.blueSheet, inside)
  ribs([hw - 0.1, back + 0.1], [hw - 0.1, shop], floor, eaves + 0.06, T.blueSheet, inside)
  // The ridge runs from the back to the lean-to over the front.
  for (const s of [-1, 1]) {
    const count = Math.round((lean - back) / 0.3) * 2, step = (lean - back + 0.3) / count, l = Math.hypot(hw + 0.25, ridge - eaves), up = n(s * (ridge - eaves) / l, (hw + 0.25) / l, 0), rise = (i: number) => (i % 4 === 1 || i % 4 === 2 ? 0.045 : 0)
    for (let i = 0; i < count; i++) { const v0 = back - 0.3 + i * step, v1 = v0 + step; solid.quad(p(s * (hw + 0.25), eaves + rise(i), v0), p(s * (hw + 0.25), eaves + rise(i + 1), v1), p(0, ridge + rise(i + 1), v1), p(0, ridge + rise(i), v0), i < count * 0.42 ? rgb('#86abc9') : T.blueRoof, Surf.metal, up) }
    solid.quad(p(s * (hw + 0.25), eaves - 0.04, back - 0.3), p(s * (hw + 0.25), eaves - 0.04, lean), p(0, ridge - 0.05, lean), p(0, ridge - 0.05, back - 0.3), under, Surf.metal, [-up[0], -up[1], -up[2]], [0.6, 0.6, 0.6, 0.6])
    for (const v of [back + 0.09, lean]) for (const face of [1, -1]) solid.quad(p(0, eaves - 0.05, v), p(s * hw, eaves - 0.05, v), p(0, ridge - 0.03, v), p(0, eaves - 0.05, v), T.blueSheet, Surf.metal, n(0, 0, face))
  }
  box(0, ridge + 0.03, (back + lean) / 2 - 0.15, 0.34, 0.04, lean - back + 0.3, T.blueRoof)
  // The lean-to: a wavy blue edge on blue-grey square posts, strip lights under it.
  const low = (v: number) => 3.12 - (v - lean) / (front + 0.55 - lean) * 0.42
  sheet(-hw - 0.2, hw + 0.2, [lean - 0.1, low(lean - 0.1)], [front + 0.55, low(front + 0.55)], T.blueRoof, under)
  for (const x of [-hw + 0.12, -hw / 3, hw / 3, hw - 0.12]) { box(x, floor, front + 0.1, 0.11, low(front) - floor - 0.12, 0.11, post); box(x, low(lean) - 0.36, (lean + front) / 2, 0.06, 0.1, front - lean, post) }
  for (const v of [lean + 0.9, front - 0.3]) box(0, low(v) - 0.13, v, w, 0.07, 0.06, post)
  for (const x of [-hw * 0.5, hw * 0.45]) box(x, low(front - 0.7) - 0.17, front - 0.7, 1.25, 0.05, 0.06, glow, Surf.glow)
  // The board stands on the edge of the roof: pale yellow, three rows of food pictures, the name in the top row.
  const bz = front + 0.12, bw = w - 0.5, y0 = low(front) + 0.02, bh = 1.32, cw = bw / columns, ch = bh / rows
  box(0, y0, bz, bw, bh, 0.05, T.board, smooth)
  for (let i = 0; i < 5; i++) box(-bw / 2 + 0.2 + i * (bw - 0.4) / 4, y0 - 0.05, bz - 0.3, 0.05, bh * 0.75, 0.05, post)
  const ground2 = ['#4f7a45', '#d8d2c0', '#77563a', '#c7b48c', '#5d7f55', '#a4b3ae'].map(rgb), meal = ['#e8dfc4', '#b9682c', '#7b3a22', '#d6a646', '#6d8c3c', '#efe9da'].map(rgb)
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    if (r === rows - 1 && c >= 4 && c <= 7) continue
    k++; const x0 = -bw / 2 + c * cw + 0.035, x1 = x0 + cw - 0.07, a = y0 + r * ch + 0.03, b = a + ch - 0.06, mx = (x0 + x1) / 2, my = (a + b) / 2
    patch(x0, x1, a, b, bz + 0.029, ground2[Math.floor(odd(k * 1.3) * 6)], smooth)
    const blob = (ox: number, oy: number, rx: number, ry: number, lift: number, color: V3, sides = 8) => { const o = p(mx + ox, my + oy, bz + lift), q = (t: number): V3 => p(mx + ox + Math.cos(t) * rx, my + oy + Math.sin(t) * ry, bz + lift); for (let i = 0; i < sides; i++) solid.quad(o, q(i / sides * 6.2832), q((i + 1) / sides * 6.2832), o, color, smooth, n(0, 0, 1)) }
    // A plate off centre with a heap of small irregular dabs: read as a photograph of food, never as a real dish.
    const plate = odd(k * 7.7), px = (odd(k * 3.9) - 0.5) * 0.12, py = (odd(k * 5.3) - 0.5) * 0.05, hue = Math.floor(odd(k * 2.1) * 6)
    blob(px, py, 0.2 + plate * 0.07, 0.13 + plate * 0.03, 0.031, plate > 0.75 ? rgb('#3f6b35') : rgb(plate > 0.4 ? '#cfcabb' : '#a9a08c'), 14)
    for (let i = 0; i < 9; i++) blob(px + (odd(k * 11 + i) - 0.5) * 0.24, py + (odd(k * 13 + i * 2.1) - 0.5) * 0.14, 0.03 + odd(k + i * 1.7) * 0.05, 0.022 + odd(k + i * 2.9) * 0.028, 0.0325 + i * 0.0006, meal[(hue + (i % 3 ? 0 : 1 + i)) % 6], 6)
  }
  say('RISHABH FOOD COURT', (4 + 2) * cw - bw / 2, y0 + bh - ch / 2, bz + 0.032, cw * 3.8, 0.26, '#2c3a2a')
  // Front of the kitchen, open from end to end: on the left, where orders are taken, the counter stands on the stone pattern and turns the corner; the door is at the back.
  const split = -hw * 0.18, turn = -hw + 0.1
  box((split + hw) / 2, floor, shop, hw - split - 0.2, 0.92, 0.55, rgb('#8d8a80'), smooth); box((turn + split) / 2, floor, shop - 0.08, split - turn, 0.92, 0.39, rgb('#8d8a80'), smooth); stoneFacing(f, turn, split + 0.1, shop + 0.24, floor, 0.92)
  box((turn + hw) / 2, floor + 0.92, shop + 0.04, hw - turn, 0.05, 0.72, steel)
  box((turn + hw) / 2, 2.55, shop, hw - turn, 0.5, 0.08, rgb('#2b3342')); box(turn, floor + 0.97, shop, 0.1, 2.58 - floor, 0.1, post)
  // A small till and a glass of straws where the orders are taken.
  box(turn + 0.62, floor + 0.97, shop + 0.02, 0.34, 0.1, 0.3, black, smooth); box(turn + 0.62, floor + 1.07, shop + 0.1, 0.3, 0.2, 0.04, rgb('#2c3036'), smooth); rod(turn + 2.15, floor + 0.97, shop + 0.02, 0.05, 0.16, rgb('#dfe9ee'), 10, 0.05, smooth)
  const door = turn + 0.95; box(door, floor, back + 0.05, 1.02, 2.1, 0.06, rgb('#1f73bd')); box(door - 0.38, floor + 1, back + 0.01, 0.05, 0.16, 0.05, steel)
  courtSide(frame(((q: V3): P2 => [q[0], q[2]])(p(-hw, 0, 0)), yaw - Math.PI / 2, sink), { back, shop, front, floor, eaves, under, low: low(front) })
  // A wash basin hangs outside on either side wall, over a piece of the same stone pattern: near the front on the right, near the back on the left.
  for (const [x, z, side, y] of [[hw - 0.05, shop - basinAt, 1, ground], [-hw + 0.05, back + sideBasin, -1, floor]]) {
    const wall = frame(((q: V3): P2 => [q[0], q[2]])(p(x, 0, z)), yaw + side * Math.PI / 2, sink)
    if (side > 0) stoneFacing(wall, -0.75, 0.75, 0.1, y, 1.12); washBasin(wall, y)
  }
  // Kitchen, from the picture of its inside: shelves of packets with a small drinks fridge between, a red freezer, steel pots.
  const goods = ['#d9a21b', '#b8252b', '#2a5fa8', '#3c8a46', '#7a3b8c', '#e06a1f'].map(rgb)
  for (const x of [0.4, 2.9]) { for (const h of [1.25, 1.72, 2.19]) { box(x, h, back + 0.42, 1.7, 0.05, 0.42, T.blueSheet); for (let i = 0; i < 6; i++) box(x - 0.68 + i * 0.27, h + 0.05, back + 0.42, 0.22, 0.18 + odd(i + h * 7 + x) * 0.16, 0.2, goods[Math.floor(odd(i * 5 + h * 4 + x) * 6)], smooth) } for (const s of [-0.85, 0.85]) box(x + s, 1, back + 0.42, 0.05, 1.6, 0.42, T.blueSheet) }
  box(1.65, 1.2, back + 0.45, 0.55, 0.85, 0.5, rgb('#c9ced1')); pane(1.43, 1.87, 1.27, 1.98, back + 0.71)
  box(-0.8, floor, back + 1.6, 1.6, 0.85, 0.7, red, smooth); box(-0.8, floor + 0.85, back + 1.6, 1.6, 0.05, 0.7, rgb('#cfd8dc'))
  for (const [x, r, h] of [[0.4, 0.3, 0.42], [1.3, 0.2, 0.26], [2.9, 0.24, 0.32]]) rod(x, floor + 0.97, shop - 0.02, r, h, steel, 14, r * 0.94)
  for (const [i, [x, dz]] of courtTables.entries()) { const y = dz < 0 ? floor : ground, z = front + dz; standing(f, x, y, z); if (i % 2 === 0) { rod(x + 0.12, y + 1.055, z, 0.035, 0.17, rgb('#1f7f48'), 8, 0.03, smooth); rod(x + 0.12, y + 1.225, z, 0.022, 0.08, white, 6, 0.005, smooth) } }
  for (const [x, dz] of courtPicnics) picnic(f, x, front + dz)
  for (const x of courtBins.map((u) => hw - u)) { box(x, floor, front - 0.55, 0.5, 0.72, 0.4, rgb('#23356f'), smooth); box(x, floor + 0.72, front - 0.55, 0.54, 0.04, 0.44, rgb('#1b2958'), smooth) }
}

/* ------------------------------------------------------------------ Snow Cube */

const snowSize = ({ w, d }: { w: number; d: number }) => ({ hw: Math.min(w / 2, 2) - 0.15, front: d / 2 - 0.55, back: -d / 2 + 0.75 })
/** Standing tables before Snow Cube and its bins, as [across, out from its counter]. */
export const snowTables: P2[] = [[-3.6, 4], [-1.3, 5.3], [-3.2, 6.7]]
const snowBins: P2[] = [[2.4, 2.6], [3, 2.6]], snowPosts: P2[] = [[-1.45, 2.25], [1.45, 2.25]], gas: P2 = [-4.75, 0.35]
export const snowSolids = (ring: P2[]): P2[][][] => {
  const b = spread(ring, Math.PI / 2), { front } = snowSize(b), to = ([u, out]: P2): P2 => [b.at[0] + front + out, b.at[1] - u], square = ([u, v]: P2, r: number) => block(u - r, v - r, u + r, v + r).map(to)
  return [...snowTables.map((t) => round(to(t), 0.5)), ...snowBins.map((t) => square(t, 0.27)), ...snowPosts.map((t) => square(t, 0.07)), round(to(gas), 0.2)].map((r) => [r])
}
/** The navy kiosk north of Rishabh, after photographs from a student: a white hipped roof, a steel counter, and its name on a board over a blue awning on two posts. Sizes are estimates. */
export function kiosk(ring: P2[], sink: Sink) {
  const yaw = Math.PI / 2, size = spread(ring, yaw), f = frame(size.at, yaw, sink), { box, rod, say, sheet, p, n, solid } = f, { hw, front, back } = snowSize(size), floor = 0.25, high = 2.85, mid = (front + back) / 2
  box(0, 0.05, mid, hw * 2 + 0.3, floor - 0.05, front - back + 0.3, slab, Surf.concrete)
  box(0, floor, back + 0.05, hw * 2, high - floor, 0.1, T.snowNavy, smooth); for (const e of [-1, 1]) { box(e * (hw - 0.05), floor, mid, 0.1, high - floor, front - back, T.snowNavy, smooth); box(e * (hw - 0.2), floor, front - 0.06, 0.4, high - floor, 0.12, T.snowNavy, smooth) }
  box(0, 2.35, front - 0.06, hw * 2, high - 2.35, 0.12, T.snowNavy, smooth)
  // Pale wall and steel lids behind, the counter in front.
  box(0, floor + 0.1, back + 0.13, hw * 2 - 0.3, 2.35, 0.05, rgb('#e9e6de'), smooth); for (let k = 0; k < 7; k++) { const c = p(-1.2 + k * 0.4, 1.65 + (k % 2) * 0.25, back + 0.165), at = (a: number): V3 => p(-1.2 + k * 0.4 + Math.cos(a) * 0.13, 1.65 + (k % 2) * 0.25 + Math.sin(a) * 0.13, back + 0.165); for (let i = 0; i < 12; i++) solid.quad(c, at(i * 0.5236), at((i + 1) * 0.5236), c, steel, smooth, n(0, 0, 1)) }
  box(0.7, floor, back + 0.6, 1.3, 0.9, 0.6, rgb('#dfe2e0'), smooth)
  box(0, floor, front - 0.27, hw * 2 - 0.2, 0.92, 0.46, T.snowNavy, smooth); box(0, floor + 0.92, front - 0.2, hw * 2 - 0.1, 0.05, 0.7, steel)
  for (const [x, tone] of [[-1.2, '#f0efe9'], [-0.9, '#d98a94'], [1.1, '#f0efe9']] as const) rod(x, floor + 0.97, front - 0.2, 0.12, 0.2, rgb(tone), 12, 0.1, smooth)
  say('snow cube', 0, floor + 0.46, front + 0.01, 2.5, 0.6, '#ffffff', 'sans')
  // The white hipped roof.
  const e = hw + 0.32, z0 = back - 0.32, z1 = front + 0.32, corners = [[-e, z0], [e, z0], [e, z1], [-e, z1]] as P2[], roof = (q: P2, y: number) => p(q[0], y, q[1])
  corners.forEach((a, i) => { const b = corners[(i + 1) % 4], out: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - mid], l = Math.hypot(...out, 1.8); solid.quad(roof(a, high), roof(b, high), p(0, high + 0.85, mid), roof(a, high), T.snowRoof, smooth, n(out[0] / l, 1.8 / l, out[1] / l)); solid.quad(roof(a, high - 0.08), roof(b, high - 0.08), roof(b, high), roof(a, high), T.snowRoof, smooth, n(Math.sign(Math.round(out[0])), 0, Math.sign(Math.round(out[1])))) })
  solid.quad(roof(corners[0], high - 0.08), roof(corners[1], high - 0.08), roof(corners[2], high - 0.08), roof(corners[3], high - 0.08), rgb('#cfc8b6'), smooth, [0, -1, 0], [0.7, 0.7, 0.8, 0.8])
  // Its board stands over a blue awning of its own.
  sheet(-1.62, 1.62, [front + 0.1, 2.74], [front + 2.4, 2.58], T.blueRoof, rgb('#7d8790'))
  for (const [x, v] of snowPosts) box(x, ground, front + v, 0.09, 2.4, 0.09, post)
  box(0, 2.66, front + 2.3, 3.2, 0.95, 0.08, T.snowNavy, smooth); say('snow cube', 0, 3.13, front + 2.345, 2.8, 0.75, '#ffffff', 'sans')
  for (const [x, v] of snowTables) standing(f, x, ground, front + v)
  for (const [i, [x, v]] of snowBins.entries()) bin(f, x, ground, front + v, rgb(i ? '#b23a34' : '#2f8a5a'))
  rod(gas[0], ground, front + gas[1], 0.17, 0.62, rgb('#c8402f'), 14, 0.17, smooth); rod(gas[0], ground + 0.62, front + gas[1], 0.16, 0.12, rgb('#c8402f'), 14, 0.06, smooth)
}

/* ------------------------------------------------------------------ Fresh Crush */

/** The sugarcane juice stall: a green post frame under a ribbed sheet, a green cabin, a notice board and slab paving. */
export function freshCrush({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, pane, say, sheet, p, solid } = f, g = T.crushGreen, hw = w / 2, front = d / 2, back = -d / 2, floor = 0.25
  box(0, 0.05, 0.25, w + 0.4, floor - 0.05, d + 0.5, rgb('#aaa498'), Surf.concrete)
  for (let i = 1; i < 8; i++) box(-hw - 0.2 + i * (w + 0.4) / 8, floor - 0.003, 0.25, 0.015, 0.006, d + 0.5, rgb('#77736a'), Surf.concrete); for (let i = 1; i < 6; i++) box(0, floor - 0.003, back + i * (d + 0.5) / 6, w + 0.4, 0.006, 0.015, rgb('#77736a'), Surf.concrete)
  const top = (v: number) => 3.15 + (v - back) / d * 0.35, mid = -hw * 0.2
  for (const x of [-hw + 0.08, mid, hw - 0.08]) box(x, floor, front, 0.12, top(front) - floor - 0.05, 0.12, g); for (const x of [-hw + 0.08, hw - 0.08]) box(x, floor, back + 0.08, 0.12, top(back) - floor - 0.05, 0.12, g)
  for (const v of [front, back + 0.08]) box(0, top(v) - 0.16, v, w, 0.12, 0.08, g); for (const x of [-hw + 0.08, mid, hw - 0.08]) box(x, top(0) - 0.17, 0, 0.07, 0.1, d, g)
  sheet(-hw - 0.25, hw + 0.25, [back - 0.25, top(back - 0.25)], [front + 0.6, top(front + 0.6)], rgb('#a7aba9'), rgb('#7a807c'))
  // Name board between the first two posts.
  const bx = (-hw + mid) / 2 + 0.04, bw = mid + hw - 0.28
  box(bx, 2.25, front + 0.09, bw, 0.92, 0.1, rgb('#2aa566'), smooth); box(bx, 2.12, front, bw + 0.2, 0.1, 0.1, g); say('FRESH CRUSH', bx, 2.82, front + 0.15, bw * 0.86, 0.3); say('Pure Sugarcane Juice', bx, 2.45, front + 0.15, bw * 0.78, 0.14, '#f0d23c')
  // Dark back with a white notice board, three water cans, then the green cabin.
  box(bx, floor, back + 0.3, bw + 0.2, 2.4, 0.06, rgb('#25272a')); box(bx, 1.15, back + 0.36, bw * 0.95, 1.0, 0.04, white, smooth)
  for (const [x, y, a, b, tone] of [[-0.55, 1.65, 0.24, 0.32, '#9fc28a'], [-0.27, 1.65, 0.24, 0.32, '#c4cf8e'], [0.05, 1.68, 0.24, 0.34, '#d9d6cc'], [-0.5, 1.22, 0.26, 0.3, '#a33a2f'], [-0.15, 1.2, 0.34, 0.4, '#8bb14c']] as [number, number, number, number, string][]) patch(bx + x, bx + x + a, y, y + b, back + 0.39, rgb(tone), smooth)
  for (const x of [-0.55, -0.12, 0.3]) { rod(bx + x, floor, back + 0.72, 0.14, 0.36, rgb('#8fa9b3'), 12, 0.14, smooth); rod(bx + x, floor + 0.36, back + 0.72, 0.13, 0.08, rgb('#8fa9b3'), 12, 0.04, smooth) }
  const c0 = mid + 0.25, c1 = hw - 0.2, cz = 0.35, cm = (c0 + c1) / 2, cw = c1 - c0
  for (const x of [c0, c1]) for (const v of [cz, back + 0.3]) box(x, floor, v, 0.12, 2.3, 0.12, g); box(cm, 2.38, (cz + back) / 2 + 0.1, cw + 0.4, 0.3, cz - back + 0.2, g); box(cm, floor, back + 0.28, cw, 2.2, 0.06, rgb('#c8cbc6'))
  box(cm, floor, cz, cw, 0.92, 0.07, rgb('#dfe2b0'), smooth); box(cm, floor, cz + 0.02, cw, 0.1, 0.08, g); box(cm, floor + 0.92, cz - 0.15, cw, 0.05, 0.5, g)
  patch(c0 + 0.1, c0 + 0.62, 0.62, 0.98, cz + 0.04, rgb('#2f8f52'), smooth); patch(c0 + 0.12, c0 + 0.6, 0.45, 0.58, cz + 0.04, rgb('#c03a6c'), smooth); patch(cm + 0.1, cm + 0.32, 0.42, 0.95, cz + 0.04, rgb('#d8a72c'), smooth)
  for (const k of [0, 1, 2]) box(cm + 0.35, floor + 1.0 + k * 0.24, cz - 0.15, 0.95, 0.02, 0.36, steel); for (const s of [-0.13, 0.83]) box(cm + s, floor + 0.97, cz - 0.15, 0.03, 0.76, 0.4, black); box(cm + 0.35, floor + 1.72, cz - 0.15, 0.98, 0.04, 0.42, black); for (let i = 0; i < 10; i++) box(cm - 0.02 + (i % 5) * 0.18, floor + 1.02 + Math.floor(i / 5) * 0.24, cz - 0.12, 0.12, 0.08, 0.18, rgb(['#b9793a', '#cf9a4c', '#8a5328'][i % 3]), smooth)
  box(c0 + 0.35, floor + 0.97, cz - 0.2, 0.36, 0.34, 0.34, rgb('#33363a')); rod(c0 + 0.35, floor + 1.31, cz - 0.2, 0.15, 0.3, rgb('#cfd6d4'), 12, 0.15, smooth)
  // Two white cup-shaped lamps.
  for (const x of [bx + 0.15, c0 + 0.3]) { box(x, 2.32, front - 0.75, 0.012, top(front - 0.75) - 2.4, 0.012, black); rod(x, 2.06, front - 0.75, 0.17, 0.28, white, 14, 0.1, smooth); rod(x, 2.055, front - 0.75, 0.14, 0.01, glow, 12, 0.14, Surf.glow); const h = p(x + 0.17, 2.13, front - 0.75); solid.box(h[0], 2.13, h[2], 0.08, 0.13, 0.025, white, smooth, yaw) }
}

/* ------------------------------------------------------------------ its two neighbours in the same photograph */

/** Left of Fresh Crush: a black name board with a yellow edge, orange walls, a wall fan and a brown ribbed counter. */
export function chaiTruck({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, say, sheet } = f, hw = w / 2, front = d / 2, back = -d / 2, floor = 0.25, dark = rgb('#17181a')
  box(0, 0.05, 0.25, w, floor - 0.05, d + 0.5, rgb('#8f959b'), Surf.concrete)
  box(0, floor, back + 0.06, w - 0.1, 2.6, 0.1, T.chaiWall, smooth); for (const x of [-hw + 0.06, hw - 0.06]) box(x, floor, -0.3, 0.1, 2.6, d - 0.7, T.chaiWall, smooth)
  for (const x of [-hw + 0.07, hw - 0.07]) box(x, floor, front - 0.05, 0.11, 2.2, 0.11, dark)
  sheet(-hw, hw, [back - 0.2, 3.1], [front, 3.4], rgb('#5b88ad'), rgb('#7a807c'))
  box(0, 2.72, 0, w - 0.1, 0.05, d - 0.2, rgb('#8a6748'), smooth); for (const x of [-1.5, 0, 1.5]) for (const z of [-0.7, 0.7]) rod(x, 2.705, z, 0.09, 0.012, glow, 12, 0.09, Surf.glow)
  box(0, 2.3, front + 0.1, w - 0.1, 1.2, 0.12, dark, smooth); for (const x of [-hw + 0.03, hw - 0.03]) box(x, 2.3, front + 0.1, 0.07, 1.2, 0.14, T.chaiEdge, smooth); box(0, 3.5, front + 0.1, w, 0.05, 0.14, T.chaiEdge, smooth)
  say('CHAI TRUCK', 0, 2.92, front + 0.17, w * 0.72, 0.42)
  // Counter with upright ribs, its dark top, and what stands on it.
  const cw = w * 0.7, cx = hw - 0.15 - cw / 2, cz = 0.45
  box(cx, floor, cz, cw, 0.98, 0.5, T.counterBrown, smooth); for (let i = 0; i < 42; i++) box(cx - cw / 2 + (i + 0.5) * cw / 42, floor, cz + 0.26, cw / 84, 0.98, 0.03, rgb('#7a553d'), smooth); box(cx, floor + 0.98, cz, cw + 0.08, 0.05, 0.62, dark, smooth)
  box(cx - 1.1, floor + 1.03, cz, 0.5, 0.1, 0.36, dark); rod(cx - 1.1, floor + 1.13, cz, 0.15, 0.2, steel, 14, 0.1); for (let i = 0; i < 6; i++) rod(cx - 0.4 + i * 0.2, floor + 1.03, cz + 0.05, 0.07, 0.19, rgb(['#c98a3d', '#d9c69a', '#8d3b2a'][i % 3]), 10, 0.07, smooth)
  box(cx, floor, back + 0.4, cw, 0.9, 0.5, rgb('#cfd1cf'), smooth); for (const y of [1.6, 2]) box(cx, y, back + 0.26, cw * 0.8, 0.03, 0.3, dark)
  for (let i = 0; i < 14; i++) box(cx - cw * 0.37 + (i % 7) * 0.42, 1.63 + Math.floor(i / 7) * 0.4, back + 0.26, 0.2, 0.22, 0.2, rgb(['#c9a24a', '#a8412f', '#e4ded0', '#5a4632'][i % 4]), smooth)
  // Wall fan.
  box(-hw + 0.3, 2.05, back + 0.2, 0.06, 0.06, 0.2, dark); for (let i = 0; i < 3; i++) { const a = i * 2.094; box(-hw + 0.3 + Math.cos(a) * 0.1, 2.05 + Math.sin(a) * 0.1, back + 0.32, 0.16, 0.12, 0.015, rgb('#3a3c3e'), smooth) }
}

/** Right of Fresh Crush only a yellow post, a dark board of fruit and juice glasses, slabs and a ribbed roof are in the picture. The rest stays plain, and it has no name. */
export function juiceCoffee({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, sheet } = f, hw = w / 2, front = d / 2, back = -d / 2, floor = 0.25
  box(0, 0.05, 0.25, w, floor - 0.05, d + 0.5, rgb('#aaa498'), Surf.concrete)
  for (const x of [-hw + 0.08, hw - 0.08]) for (const z of [front, back + 0.08]) box(x, floor, z, 0.12, 2.85, 0.12, T.postYellow, smooth); for (const z of [front, back + 0.08]) box(0, 3, z, w, 0.1, 0.08, T.postYellow, smooth)
  sheet(-hw, hw, [back - 0.2, 3.1], [front + 0.6, 3.4], rgb('#a7aba9'), rgb('#7a807c'))
  box(0, floor, back + 0.12, w - 0.2, 2.6, 0.08, rgb('#c8cbc6'), smooth); box(0.2, floor, 0.4, w * 0.66, 0.95, 0.5, rgb('#c3c4be'), smooth); box(0.2, floor + 0.95, 0.4, w * 0.7, 0.05, 0.6, rgb('#33363a'), smooth)
  const bw = w * 0.62, z = front + 0.17, disc = (x: number, y: number, r: number, color: V3) => { const n = 14, q = (k: number): V3 => f.p(x + Math.cos(k / n * Math.PI * 2) * r, y + Math.sin(k / n * Math.PI * 2) * r, z), c = f.p(x, y, z); for (let i = 0; i < n; i++) f.solid.quad(c, q(i), q(i + 1), c, color, smooth, f.n(0, 0, 1)) }
  box(0, 2.35, front + 0.12, bw, 0.95, 0.07, rgb('#201d1e'), smooth)
  for (const [i, tone] of ['#e07a5a', '#e8a02c', '#b52a3a', '#efb53a'].entries()) patch(-bw * 0.32 + i * 0.3, -bw * 0.32 + 0.21 + i * 0.3, 2.62, 3.12, z, rgb(tone))
  for (const [x, y, r, tone] of [[-1.25, 2.56, 0.13, '#c8372e'], [-0.95, 2.5, 0.12, tones.fruitOrange], [-0.6, 2.52, 0.13, '#d8482f'], [-0.28, 2.49, 0.11, tones.fruitOrange], [0.05, 2.51, 0.12, '#b9302f'], [0.36, 2.52, 0.12, '#7fae3a'], [0.98, 2.78, 0.26, '#e9e4da'], [0.98, 2.78, 0.2, '#5a3522']] as [number, number, number, string][]) disc(x, y, r, rgb(tone))
  for (const x of [-0.8, 0.9]) rod(x, 2.86, 0, 0.12, 0.02, glow, 12, 0.12, Surf.glow)
}

/* ------------------------------------------------------------------ Snow Cube's snack stall */

/** The small stall joined to Snow Cube: its counter looks at Rishabh, and a lit glass case of snacks looks east. Told by a student; sizes are estimates. */
export function snowSnacks({ ring }: { ring: P2[] }, sink: Sink) {
  const { w, d, at } = spread(ring, 0), { box, rod, ribs, sheet } = frame(at, 0, sink), hw = w / 2, back = -d / 2, front = d / 2, floor = 0.25
  box(0, 0.05, 0, w, floor - 0.05, d, slab, Surf.concrete)
  // The back runs on to Snow Cube's own wall, which stands a little inside its plot.
  ribs([-hw + 0.1, back - 0.4], [-0.2, back - 0.4], floor, 2.85, T.blueSheet, white); ribs([-hw + 0.1, front - 0.5], [-hw + 0.1, back - 0.4], floor, 2.85, T.blueSheet, white)
  for (const x of [-hw + 0.1, hw - 0.1]) rod(x, floor, front - 0.06, 0.035, 2.5, steel)
  rod(hw - 0.1, floor, back + 0.06, 0.035, 2.65, steel)
  sheet(-hw - 0.15, hw + 0.35, [back - 0.4, 2.93], [front + 0.45, 2.69], rgb('#e4e0d6'), rgb('#9aa0a3'))
  box(-0.35, floor, front - 0.4, w - 0.9, 0.9, 0.5, T.snackCounter, smooth); box(-0.35, floor + 0.9, front - 0.38, w - 0.8, 0.04, 0.6, steel)
  box(-0.7, floor + 0.94, front - 0.42, 0.36, 0.3, 0.3, steel) // a small oven
  // The case, in a frame that looks east: x runs along it from Rishabh's end to Snow Cube's.
  const c = frame([at[0] + hw - 0.32, at[1]], Math.PI / 2, sink), half = d / 2 - 0.1, top = floor + 1.45, tray = (k: number) => floor + 0.86 + k * 0.28
  c.box(0, floor, 0, half * 2, 0.8, 0.56, T.snackCounter, smooth); c.box(0, top, 0, half * 2, 0.05, 0.56, steel); c.box(0, top - 0.03, 0.16, half * 1.9, 0.02, 0.04, glow, Surf.glow)
  // A red and white striped awning over the case, seen in the same photographs as the kiosk.
  const stripes = 9, step = half * 2 / stripes
  for (let i = 0; i < stripes; i++) {
    const x0 = -half + i * step, x1 = x0 + step, tone = i % 2 ? white : T.stripe, over = (up: number): [V3, V3, V3, V3] => [c.p(x0, 2.6 + up, 0.55), c.p(x1, 2.6 + up, 0.55), c.p(x1, 2.26 + up, 1.75), c.p(x0, 2.26 + up, 1.75)]
    c.solid.quad(...over(0), tone, smooth, c.n(0, 0.96, 0.27)); c.solid.quad(...over(-0.02), tone, smooth, c.n(0, -0.96, -0.27), [0.7, 0.7, 0.8, 0.8]); c.box((x0 + x1) / 2, 2.08, 1.75, step, 0.19, 0.02, tone, smooth)
  }
  for (const x of [-half * 0.98, half * 0.98]) c.tube([x, 2.25, 1.7], [x, 1.75, 0.28], 0.016, steel)
  for (const x of [-half, half]) for (const z of [-0.26, 0.26]) c.box(x * 0.985, floor + 0.8, z, 0.03, 0.65, 0.03, steel)
  // No pane: clear glass this small is all but invisible, and the glass of this world is solid. Its polished edges stand for it.
  c.box(0, floor + 0.8, 0.27, half * 2, 0.025, 0.02, steel)
  for (const k of [0, 1]) c.box(0, tray(k) - 0.03, 0, half * 1.94, 0.02, 0.48, steel)
  for (let i = 0; i < 10; i++) for (const z of [-0.12, 0.06]) c.box(-half + 0.12 + i * 0.1, tray(1), z, 0.085, 0.045, 0.13, T.puff, smooth, (odd(i + z) - 0.5) * 0.3)
  for (let i = 0; i < 26; i++) c.box(0.2 + odd(i) * (half - 0.32), tray(1) + (i > 16 ? 0.035 : 0), -0.14 + odd(i + 40) * 0.26, 0.05, 0.04, 0.05, T.pakoda, smooth, odd(i + 9) * 3)
  for (const x of [-0.72, -0.24, 0.24, 0.72]) { c.rod(x, tray(0), 0, 0.17, 0.02, T.puff, 18, 0.17, smooth); c.rod(x, tray(0) + 0.02, 0, 0.145, 0.008, T.pizza, 18, 0.145, smooth); for (let i = 0; i < 6; i++) c.box(x + Math.cos(i * 2.4) * 0.09 * (0.4 + odd(i)), tray(0) + 0.027, Math.sin(i * 2.4) * 0.09, 0.04, 0.008, 0.03, T.yellow, smooth, i) }
}

/* ------------------------------------------------------------------ Nilavan's, beside the laundry */

/** A blue sheet roof with a red canopy over its open side, seen from orbit in 2026. The long fruit counter, menu boards and tiled ceiling follow a listing photograph; walls and heights are estimates. */
export function nilavans({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, say, sheet } = f, hw = w / 2 - 0.25, back = -d / 2 + 0.3, front = d / 2 - 1.15, floor = 0.28, wall = rgb('#f2efe6'), wood = rgb('#7b5234'), ceiling = 2.95
  box(0, 0.05, 0, w, floor - 0.05, d, slab, Surf.concrete); box(0, floor, (back + front) / 2, hw * 2 - 0.1, 0.012, front - back, rgb('#cfcac0'), Surf.step)
  box(0, floor, back, hw * 2, 3.05, 0.16, wall, Surf.concrete); for (const s of [-1, 1]) box(s * hw, floor, (back + front) / 2, 0.16, 3.05, front - back, wall, Surf.concrete)
  for (const x of [-hw, 0, hw]) box(x, floor, front, 0.22, 2.67, 0.22, wall, Surf.concrete); box(0, 2.95, front, hw * 2 + 0.2, 0.75, 0.16, rgb('#1f3f2c'), smooth); say("NILAVAN'S", 0, 3.4, front + 0.1, hw * 1.05, 0.36, '#f5d66a'); say('Fresh Juices  |  Snacks', 0, 3.1, front + 0.1, hw * 0.9, 0.15)
  // Roof: blue ribbed sheet falling to the back, on a steel edge.
  sheet(-w / 2 - 0.2, w / 2 + 0.2, [back - 0.45, 3.32], [front + 0.35, 3.95], T.nilBlue, rgb('#8d9499')); box(0, 3.76, front + 0.3, w + 0.3, 0.1, 0.06, steel)
  // Red canopy over the people who wait, stretched on two posts.
  const lip = d / 2 + 0.05; for (const x of [-hw + 0.2, hw - 0.2]) rod(x, floor, lip - 0.1, 0.035, 2.25, steel)
  for (let i = 0; i < 10; i++) { const x0 = -hw + i * hw / 5, x1 = x0 + hw / 5, sag = (x: number) => -0.1 * Math.cos(x / hw * Math.PI / 2) * 0.8; for (const s of [1, -1]) f.solid.quad(f.p(x0, 2.92 + s * 0.008, front + 0.1), f.p(x1, 2.92 + s * 0.008, front + 0.1), f.p(x1, 2.5 + sag(x1) + s * 0.008, lip), f.p(x0, 2.5 + sag(x0) + s * 0.008, lip), T.nilRed, smooth, f.n(0, s, 0.35 * s), i % 2 ? [1, 1, 1, 1] : [0.93, 0.93, 0.93, 0.93]); patch(x0, x1, 2.28 + sag(x0), 2.5 + sag(x0), lip, T.nilRed) }
  // False ceiling of pale tiles with four lights let in.
  box(0, ceiling, (back + front) / 2, hw * 2 - 0.16, 0.03, front - back - 0.1, rgb('#e6e6e1'), smooth); for (let i = 1; i < hw * 2 / 0.6; i++) box(-hw + i * 0.6, ceiling - 0.005, (back + front) / 2, 0.025, 0.006, front - back, grey, smooth); for (let i = 1; i < (front - back) / 0.6; i++) box(0, ceiling - 0.005, back + i * 0.6, hw * 2 - 0.2, 0.006, 0.025, grey, smooth)
  for (const x of [-hw * 0.5, hw * 0.5]) for (const z of [back + 1.2, front - 1.2]) box(x, ceiling - 0.012, z, 0.56, 0.012, 0.56, glow, Surf.glow)
  // Menu boards in a row over shelves of packets and jars.
  for (let i = 0; i < 5; i++) { const x = -hw * 0.78 + i * hw * 0.39, tone = ['#7a1f2a', '#1f5a3a', '#c98a1c', '#1f5a3a', '#7a1f2a'][i]; box(x, 2.12, back + 0.12, hw * 0.36, 0.66, 0.05, rgb(tone), smooth); for (let k = 0; k < 6; k++) { patch(x - hw * 0.15, x + hw * (0.02 + odd(i * 7 + k) * 0.05), 2.2 + k * 0.08, 2.23 + k * 0.08, back + 0.15, white); patch(x + hw * 0.1, x + hw * 0.15, 2.2 + k * 0.08, 2.23 + k * 0.08, back + 0.15, T.yellow) } }
  for (const y of [1.0, 1.42, 1.82]) { box(0, y, back + 0.24, hw * 1.8, 0.03, 0.3, wood, Surf.wood); for (let i = 0; i < 24; i++) if (odd(i + y * 9) > 0.12) { const x = -hw * 0.87 + i * hw * 0.0757; if (y < 1.2) rod(x, y + 0.03, back + 0.24, 0.07, 0.22, rgb(['#c98a3d', '#d9c69a', '#8d3b2a', '#6f7f3a'][i % 4]), 9, 0.065, smooth); else box(x, y + 0.03, back + 0.24, 0.17, 0.2 + odd(i) * 0.07, 0.07, rgb(['#d99a2b', '#a83226', '#2d5e9c', '#e3dcc8', '#5a4632', '#3c7a45'][Math.floor(odd(i * 3 + y) * 6)]), smooth, (odd(i) - 0.5) * 0.2) } }
  // The long counter: fruit in heaps, glasses, blenders.
  const cz = front - 0.75, cw = hw * 1.62, cx = -hw * 0.12
  box(cx, floor, cz, cw, 0.92, 0.55, white, smooth); box(cx, floor + 0.92, cz, cw + 0.1, 0.05, 0.66, marble, smooth); for (let i = 0; i < 6; i++) box(cx - cw / 2 + (i + 0.5) * cw / 6, floor + 0.14, cz + 0.28, cw / 6 - 0.1, 0.66, 0.015, rgb('#dcd8cc'), smooth)
  const fruit = (x: number, y: number, z: number, r: number, color: V3) => { rod(x, y, z, r * 0.62, r * 0.55, color, 9, r, smooth); rod(x, y + r * 0.55, z, r, r * 0.6, color, 9, r * 0.9, smooth); rod(x, y + r * 1.15, z, r * 0.9, r * 0.5, color, 9, r * 0.35, smooth) }
  const top = floor + 0.97; for (const [x, tone, r] of [[-0.43, T.fruitOrange, 0.05], [-0.3, rgb('#b5232a'), 0.05], [-0.17, rgb('#8fae36'), 0.055], [-0.04, rgb('#e2b13a'), 0.06]] as [number, V3, number][]) for (let i = 0; i < 10; i++) { const k = i < 6 ? 0 : i < 9 ? 1 : 2, n = i - [0, 6, 9][k], row = 3 - k; fruit(cx + x * cw + (n % row - (row - 1) / 2) * r * 2.05, top + k * r * 1.5, cz + 0.05 + (k === 0 ? (n < 3 ? 1 : -1) * r : k === 1 ? 0.01 : 0), r, tone) }
  for (const x of [0.06, 0.13]) { const px = cx + x * cw; f.solid.box(...f.p(px, top, cz), 0.44, 0.02, 0.3, wood, Surf.wood, yaw); fruit(px, top + 0.02, cz, 0.13, rgb('#2f5f2c')) }
  for (const [x, tone] of [[0.24, '#7fae3a'], [0.31, '#e98a24']] as const) { const px = cx + x * cw; box(px, top, cz, 0.18, 0.16, 0.2, rgb('#2a2c2f'), smooth); rod(px, top + 0.16, cz, 0.065, 0.24, rgb(tone), 10, 0.085, smooth); rod(px, top + 0.4, cz, 0.088, 0.035, black, 10, 0.08, smooth) }
  for (let i = 0; i < 12; i++) rod(cx + cw * (0.38 + (i % 6) * 0.018), top, cz - 0.08 + Math.floor(i / 6) * 0.09, 0.03, 0.12, rgb('#cfd9da'), 8, 0.036, smooth)
  box(hw - 0.55, floor, back + 0.75, 0.66, 1.9, 0.62, rgb('#b3202b'), smooth); patch(hw - 0.82, hw - 0.28, floor + 0.2, floor + 1.55, back + 1.07, rgb('#33424a')); for (let i = 0; i < 20; i++) rod(hw - 0.76 + (i % 5) * 0.105, floor + 0.28 + Math.floor(i / 5) * 0.32, back + 1.1, 0.035, 0.22, rgb(['#c33227', '#e98a24', '#3b2a22', '#3c7a45', '#dfe4e4'][i % 5]), 7, 0.02, smooth)
}

/* ------------------------------------------------------------------ PR Canteen */

/** A small roadside canteen as they are built round here: plastered kitchen, tiled sheet over a sitting place, steel vessels, long tables. No picture of PR Canteen was found, so all of this is a guess but its name and spot. */
export function smallCanteen({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, say, sheet } = f, hw = w / 2 - 0.3, back = -d / 2 + 0.3, mid = -0.3, front = d / 2 - 0.25, floor = 0.3, wall = rgb('#d9cfb2'), dado = rgb('#8d4a35'), red = rgb('#b5452f')
  box(0, 0.05, 0, w, floor - 0.05, d, slab, Surf.concrete); box(0, floor, (mid + front) / 2, hw * 2, 0.012, front - mid, rgb('#9c5a43'), Surf.step)
  // Kitchen: back and sides, a door, and a wide serving window with its shutter rolled up.
  box(0, floor, back, hw * 2, 2.9, 0.2, wall, Surf.concrete); for (const s of [-1, 1]) box(s * hw, floor, (back + mid) / 2, 0.2, 2.9, mid - back, wall, Surf.concrete)
  const hatch = [-hw * 0.45, hw * 0.92], door = [-hw * 0.88, -hw * 0.62]
  for (const [a, b] of [[-hw, door[0]], [door[1], hatch[0]], [hatch[1], hw]]) box((a + b) / 2, floor, mid, b - a, 2.9, 0.18, wall, Surf.concrete)
  box(0, 2.45, mid, hw * 2, 0.75, 0.18, wall, Surf.concrete); box((hatch[0] + hatch[1]) / 2, floor, mid, hatch[1] - hatch[0], 0.95, 0.18, wall, Surf.concrete); box((hatch[0] + hatch[1]) / 2, floor + 0.95, mid + 0.12, hatch[1] - hatch[0] + 0.1, 0.05, 0.6, rgb('#4a4d50'), smooth)
  for (const [a, b] of [[-hw, door[0]], [door[1], hw]]) patch(a, b, floor, floor + 0.55, mid + 0.095, dado); patch(door[0], door[1], floor, 2.45, mid - 0.02, rgb('#3f5f57')); for (const y of [0.7, 1.7]) patch(door[0] + 0.1, door[1] - 0.1, floor + y - 0.25, floor + y + 0.5, mid - 0.015, rgb('#4d7067'))
  rod(hatch[0], 2.36, mid + 0.02, 0.001, 0.001, steel, 3); box((hatch[0] + hatch[1]) / 2, 2.25, mid + 0.02, hatch[1] - hatch[0], 0.22, 0.22, rgb('#8d9396')); for (const x of hatch) box(x, floor + 0.95, mid + 0.06, 0.05, 1.3, 0.08, steel)
  box(0, 2.72, front + 0.6, 4.2, 0.56, 0.06, red, smooth); for (const x of [-1.7, 1.7]) box(x, 2.55, front + 0.56, 0.04, 0.6, 0.04, steel); say('PR CANTEEN', 0, 3.0, front + 0.65, 3.4, 0.34, '#fff3d0')
  // On the counter and behind it.
  const top = floor + 1.0, vessel = (x: number, y: number, z: number, r: number, h: number) => { rod(x, y, z, r * 0.94, h, steel, 14, r); rod(x, y + h, z, r * 1.06, 0.03, rgb('#d3d7d8'), 14, r * 0.9); rod(x, y + h + 0.03, z, 0.03, 0.04, black, 6) }
  vessel(0.1, top, mid + 0.1, 0.2, 0.24); vessel(0.65, top, mid + 0.1, 0.17, 0.2); vessel(1.15, top, mid + 0.12, 0.22, 0.3)
  box(2.5, top, mid + 0.12, 1.0, 0.03, 0.42, steel); box(2.5, top + 0.24, mid + 0.12, 1.0, 0.02, 0.36, steel); for (const x of [2.02, 2.98]) for (const z of [-0.18, 0.18]) box(x, top, mid + 0.12 + z, 0.025, 0.46, 0.025, steel); box(2.5, top + 0.46, mid + 0.12, 1.04, 0.03, 0.44, steel)
  for (let i = 0; i < 18; i++) box(2.1 + (i % 9) * 0.1, top + 0.03 + (i > 8 ? 0.23 : 0), mid + 0.08 + odd(i) * 0.08, 0.075, 0.05, 0.1, i % 3 ? T.puff : T.pakoda, smooth, odd(i + 5))
  for (let i = 0; i < 8; i++) rod(-0.95 + (i % 4) * 0.12, top, mid + 0.02 + Math.floor(i / 4) * 0.12, 0.035, 0.09, steel, 8, 0.042)
  box(0.6, floor, back + 0.5, hw * 1.4, 0.85, 0.6, rgb('#6d6f70'), Surf.concrete); for (const x of [-0.8, 0.5, 1.8]) { rod(x, floor + 0.85, back + 0.5, 0.18, 0.05, black, 12); vessel(x, floor + 0.9, back + 0.5, 0.24, 0.32) } rod(hw - 0.5, floor, back + 0.5, 0.16, 0.6, rgb('#b3202b'), 12, 0.16); rod(hw - 0.5, floor + 0.6, back + 0.5, 0.15, 0.09, rgb('#b3202b'), 12, 0.06)
  box(-hw * 0.28, 1.75, mid + 0.11, 0.9, 0.62, 0.03, rgb('#1f2a26'), smooth); for (let k = 0; k < 6; k++) { patch(-hw * 0.28 - 0.38, -hw * 0.28 - 0.38 + 0.3 + odd(k) * 0.16, 1.82 + k * 0.085, 1.85 + k * 0.085, mid + 0.13, white); patch(-hw * 0.28 + 0.24, -hw * 0.28 + 0.36, 1.82 + k * 0.085, 1.85 + k * 0.085, mid + 0.13, white) }
  // Sitting place under the same long sheet, on steel posts.
  for (const x of [-hw, -hw / 3, hw / 3, hw]) rod(x, floor, front, 0.045, 2.35, rgb('#5b6468'), 10); box(0, 2.62, front, hw * 2 + 0.2, 0.08, 0.06, steel)
  sheet(-w / 2 - 0.15, w / 2 + 0.15, [back - 0.4, 3.5], [front + 0.55, 2.68], rgb('#8a5a44'), rgb('#77706a'))
  for (const [i, x] of [-hw * 0.6, hw * 0.05, hw * 0.68].entries()) {
    const z = (mid + front) / 2 + 0.55; box(x, floor + 0.7, z, 1.5, 0.045, 0.7, rgb('#e2e0d8'), smooth); box(x, floor + 0.66, z, 1.4, 0.04, 0.6, steel); for (const a of [-0.62, 0.62]) for (const b of [-0.27, 0.27]) rod(x + a, floor, z + b, 0.02, 0.68, steel, 6)
    for (const a of [-0.42, 0.42]) for (const b of [-0.72, 0.72]) { const sx = x + a + (odd(i + a) - 0.5) * 0.14, sz = z + b; box(sx, floor + 0.42, sz, 0.32, 0.04, 0.32, T.stoolBlue, smooth); for (const u of [-0.12, 0.12]) for (const v of [-0.12, 0.12]) rod(sx + u, floor, sz + v, 0.022, 0.43, T.stoolBlue, 6, 0.018, smooth) }
    rod(x + 0.2, floor + 0.745, z, 0.05, 0.2, rgb('#8fb7c9'), 10, 0.045, smooth); rod(x - 0.25, floor + 0.745, z + 0.1, 0.11, 0.012, steel, 14, 0.12)
  }
  for (const x of [-hw * 0.5, hw * 0.5]) { box(x, 2.78, 1.0, 1.1, 0.04, 0.06, white, smooth); box(x, 2.755, 1.0, 1.05, 0.025, 0.035, glow, Surf.glow) }
  rod(-hw + 0.45, floor, mid + 0.5, 0.26, 0.8, T.stoolBlue, 14, 0.28, smooth); rod(-hw + 0.45, floor + 0.8, mid + 0.5, 0.29, 0.04, T.stoolBlue, 14, 0.27, smooth)
}

/* ------------------------------------------------------------------ the Food Park on the highway */

/** From the street photographs of May 2026: a blue sheet shed shut with grey sheets, a red striped awning, its name in white on a frame over the roof. */
export function foodPark({ ring, yaw }: { ring: P2[]; yaw: number }, sink: Sink) {
  const { w, d, at } = spread(ring, yaw), f = frame(at, yaw, sink), { box, rod, patch, say, sheet, p, solid } = f, hw = w / 2, front = d / 2 - 0.9, back = -d / 2 + 0.2, blue = rgb('#2f6fae'), zinc = rgb('#8f979b'), post = rgb('#c99a25'), lime = rgb('#a9c07a'), red = rgb('#b23a32'), white = rgb('#e6e3da')
  box(0, 0.05, 0.4, w + 0.6, 0.16, d + 1.6, rgb('#8f887b'), Surf.concrete)
  box(0, 0.2, back, w, 2.8, 0.1, blue); for (const s of [-1, 1]) box(s * (hw - 0.05), 0.2, (front + back) / 2, 0.1, 2.7, front - back, blue)
  sheet(-hw - 0.4, hw + 0.4, [back - 0.4, 3.45], [front + 0.9, 3], rgb('#6f9ac0'), rgb('#55606a'))
  // Left of the middle, the way in is shut with two corrugated sheets; the rest is timber and netting behind the poster.
  const s0 = -hw + 0.15, s1 = s0 + 5, mid = (s0 + s1) / 2
  for (let x = s0; x < s1 - 0.05; x += 0.16) box(x + 0.08, 0.22, front + (Math.round(x / 0.16) % 2 ? 0.02 : 0), 0.16, 2.05, 0.03, zinc)
  box(mid, 0.22, front + 0.05, 0.05, 2.05, 0.04, rgb('#5d6366')); box((s1 + hw) / 2, 0.22, front, hw - s1, 2.4, 0.06, rgb('#7a4d22'), Surf.wood)
  for (const x of [s0, s1, hw - 0.1]) rod(x, 0.2, front + 0.95, 0.04, 2.75, post)
  // The awning: red and white stripes over the left half, with a scalloped edge.
  for (let i = 0; i < 14; i++) { const a = s0 - 0.1 + i * 0.27, b = a + 0.27, tone = i % 2 ? white : red; for (const q of [1, -1]) solid.quad(p(a, 2.95 + q * 0.006, front + 0.02), p(b, 2.95 + q * 0.006, front + 0.02), p(b, 2.42 + q * 0.006, front + 1.15), p(a, 2.42 + q * 0.006, front + 1.15), tone, Surf.concrete, f.n(0, 0.9 * q, 0.42 * q)); box((a + b) / 2, 2.24, front + 1.15, 0.27, 0.19, 0.02, tone, Surf.concrete) }
  for (let i = 0; i < 16; i++) { const x = s0 + i * (hw - s0) / 15; rod(x, 2.18 - (i % 3) * 0.05, front + 1.05, 0.035, 0.08, rgb('#efe6c4'), 6) }
  // The name, on an open black frame standing on the roof.
  for (const x of [s0, s0 + 1.8, s0 + 3.6, s0 + 5.4]) box(x, 3.05, front + 0.2, 0.05, 1.75, 0.05, rgb('#1d1f21')); for (const y of [3.55, 3.95, 4.35, 4.75]) box(s0 + 2.7, y, front + 0.2, 5.6, 0.04, 0.04, rgb('#1d1f21'))
  say('FOOD PARK', s0 + 2.6, 4.18, front + 0.26, 4.9, 0.95)
  // To the right: the peeling white board with a red end, and the poster under it.
  box(hw + 0.3, 2.5, front + 0.5, 3.6, 0.95, 0.06, white); box(hw + 1.75, 2.5, front + 0.535, 0.75, 0.95, 0.02, red)
  box(s1 + 1.35, 0.75, front + 0.6, 2.2, 0.95, 0.05, rgb('#c07f92')); say('FOOD PARK', s1 + 1.4, 1.32, front + 0.64, 1.7, 0.34); say('RESTAURANT', s1 + 1.4, 0.98, front + 0.64, 1.3, 0.18)
  // Low lime green walls open out to the road, two steel tables between them.
  for (const [x, turn, l] of [[s0 - 0.5, 0.35, 2.4], [s1 + 1.3, -1.2, 2.6]] as const) box(x, 0.05, front + 2.1, 0.16, 0.6, l, lime, Surf.concrete, turn)
  for (const x of [s0 + 1.1, s1 - 0.5]) { box(x, 0.85, front + 1.9, 1.1, 0.04, 0.6, zinc); for (const a of [-0.48, 0.48]) for (const b of [-0.24, 0.24]) box(x + a, 0.2, front + 1.9 + b, 0.035, 0.65, 0.035, zinc) }
  // The red menu board on its own legs, nearer the turning.
  for (const a of [-0.5, 0.5]) box(hw + 2.6 + a, 0.05, front + 1.8, 0.06, 2.9, 0.06, rgb('#5b2a26')); box(hw + 2.6, 1.25, front + 1.82, 1.15, 1.7, 0.06, red); say('FOOD PARK', hw + 2.6, 2.72, front + 1.86, 0.9, 0.18); for (let i = 0; i < 7; i++) patch(hw + 2.15, hw + 2.5 + (i % 3) * 0.12, 2.3 - i * 0.14, 2.37 - i * 0.14, front + 1.856, white)
}
