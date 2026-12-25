import type { Board } from './boards'
import { ShapeUtils, Vector2 } from 'three'
import { Mesher, Surf, rgb, type V3 } from './mesher'
import { raise, type P2, type Polygon, type Sign } from './architecture'
import { shops } from './shops'

const stone = rgb('#b9b3a6'), pale = rgb('#d8d4c9'), concrete = rgb('#c4c1b8'), white = rgb('#f2f0ea'), red = rgb('#b0503f')
const hedge = rgb('#3c5a22'), soil = rgb('#5a4028'), green = rgb('#1f6a4a'), yellow = rgb('#e8b723'), black = rgb('#1b1c1d'), steel = rgb('#c3c8cb'), slate = rgb('#6f8295')
const TAU = Math.PI * 2

/** Plants the landmark builders ask the foliage system to grow. */
export interface Bed { species: 'hedge' | 'bougainvillea' | 'flower' | 'croton' | 'cycad' | 'fan'; x: number; y: number; z: number; height: number; crown: number }
export interface Sink { solid: Mesher; glass: Mesher; signs: Sign[]; beds: Bed[] }

/** Three flights of six steps up to the pool. `walkHeight` in drive-scene.tsx reads the same list, so feet land on the steps. */
export const terraceRadii = [27, 26.35, 25.7, 25.05, 24.4, 23.75, 20.8, 20.15, 19.5, 18.85, 18.2, 17.55, 14.5, 13.85, 13.2, 12.55, 11.9, 11.25]
export const terraceHeight = (i: number) => 0.17 + (i === 0 ? 0.18 : 0.34 + (i - 1) * 0.16)
/** Outside of the pool and its floodlights: nobody walks closer to the tower than this. */
export const poolEdge = 7.2

/**
 * The tower: four slabs around an open core, each curving out at the foot into a leg that stands in the pool.
 * Proportions follow the user's photographs. The height and all sizes are estimates.
 */
export function clockTower([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink
  // The red walk fills the mapped plaza, from the bottom step out to the promenade.
  solid.ring(x, z, 0.215, 27, 36.7, 0, TAU, red, Surf.paving)
  solid.ring(x, z, 0.24, 36.7, 37.05, 0, TAU, pale, Surf.concrete, 0.12)
  terraceRadii.forEach((r, i) => solid.ring(x, z, terraceHeight(i), terraceRadii[i + 1] ?? 7.5, r, 0, TAU, i % 2 ? stone : pale, Surf.step, i ? 0.16 : 0.18))
  const top = terraceHeight(terraceRadii.length - 1)
  // Two rings of clipped hedge arcs, open on the four approaches.
  for (const [inner, outer, level, gap] of [[21.05, 23.45, 5, 0.2], [14.75, 17.25, 11, 0.26]] as const) {
    const y = terraceHeight(level)
    for (let q = 0; q < 8; q++) {
      const a0 = q * Math.PI / 4 + gap / 2, a1 = (q + 1) * Math.PI / 4 - gap / 2
      // The soil stops inside the kerb. Ending both at the same edge made the kerb flicker.
      solid.ring(x, z, y + 0.3, inner, outer - 0.06, a0, a1, soil, Surf.step, 0.3)
      solid.ring(x, z, y + 0.34, outer - 0.12, outer, a0, a1, pale, Surf.concrete, 0.34)
      for (let r = inner + 0.4; r < outer - 0.2; r += 0.78) for (let a = a0 + 0.4 / r; a < a1; a += 0.78 / r) {
        beds.push({ species: r > outer - 1 ? 'hedge' : (Math.floor(a * 9) + q) % 3 ? 'croton' : 'flower', x: x + Math.cos(a) * r, y: y + 0.26, z: z + Math.sin(a) * r, height: 0.62, crown: 1.05 })
      }
    }
  }
  // Pool: a dark band in the paving, a stone rim and still water.
  solid.ring(x, z, top, 6.95, 7.5, 0, TAU, rgb('#77746e'), Surf.step)
  solid.ring(x, z, top, 5.2, 6.95, 0, TAU, pale, Surf.step)
  solid.ring(x, z, top + 0.36, 6.05, 6.55, 0, TAU, rgb('#8b8780'), Surf.concrete, 0.36)
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * TAU, b = (i + 1) / 48 * TAU, m = (a + b) / 2, r = 6.05
    solid.quad([x + Math.cos(a) * r, top, z + Math.sin(a) * r], [x + Math.cos(b) * r, top, z + Math.sin(b) * r], [x + Math.cos(b) * r, top + 0.36, z + Math.sin(b) * r], [x + Math.cos(a) * r, top + 0.36, z + Math.sin(a) * r], rgb('#4a4c4d'), Surf.concrete, [-Math.cos(m), 0, -Math.sin(m)])
  }
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, b = (i + 1) / 48 * TAU, y = top + 0.08; solid.quad([x, y, z], [x + Math.cos(a) * 6.05, y, z + Math.sin(a) * 6.05], [x + Math.cos(b) * 6.05, y, z + Math.sin(b) * 6.05], [x, y, z], rgb('#5d7869'), Surf.metal, [0, 1, 0], undefined, [0, 0, 0, 0]) }
  // Planter under the tower, with frangipani and red-leaved shrubs between the legs.
  solid.cylinder(x, top, z, 2, 2, 0.5, 24, rgb('#3f4142'), Surf.brick)

  const shaft = 17, half = 0.95, face = 1.56, back = 1.05, facing = 0.155, render = rgb('#87847d'), foot = rgb('#9b958a'), tile = rgb('#4b4d4e')
  // Outside of a leg from the tip of the foot up to where the slab stands straight: distance from the axis, height.
  const leg: P2[] = [[4.8, 0.62], [4.1, 0.8], [3.5, 1.02], [2.95, 1.33], [2.48, 1.78], [2.12, 2.36], [1.86, 3.02], [1.68, 3.7], [1.59, 4.3], [face, 4.8]]
  const thick = leg.map((_, i) => 0.34 + (face - back - 0.34) * i / (leg.length - 1))
  const under = leg.map((p, i): P2 => {
    const a = leg[Math.max(0, i - 1)], b = leg[Math.min(leg.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [p[0] - (b[1] - a[1]) / l * thick[i], p[1] + (b[0] - a[0]) / l * thick[i]]
  })
  under[0] = [leg[0][0], leg[0][1] - 0.34]; under[under.length - 1] = [back, 4.8]
  for (let side = 0; side < 4; side++) {
    const turn = facing + side * Math.PI / 2, nx = Math.cos(turn), nz = Math.sin(turn)
    /** Out from the axis, up from the paving, and to the right of someone looking at this face. */
    const at = (out: number, up: number, right: number): V3 => [x + nx * out + nz * right, top + up, z + nz * out - nx * right]
    const dir = (out: number, up: number, right: number): V3 => [nx * out + nz * right, up, nz * out - nx * right]
    const slope = (a: P2, b: P2, sign: number, color: V3) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); solid.quad(at(a[0], a[1], -half), at(a[0], a[1], half), at(b[0], b[1], half), at(b[0], b[1], -half), color, Surf.concrete, dir((b[1] - a[1]) / l * sign, (a[0] - b[0]) / l * sign, 0)) }
    for (let i = 1; i < leg.length; i++) {
      slope(leg[i - 1], leg[i], 1, i < 8 ? foot : render)
      slope(under[i - 1], under[i], -1, render)
      for (const e of [-half, half]) solid.quad(at(leg[i - 1][0], leg[i - 1][1], e), at(leg[i][0], leg[i][1], e), at(under[i][0], under[i][1], e), at(under[i - 1][0], under[i - 1][1], e), render, Surf.concrete, dir(0, 0, Math.sign(e)))
    }
    solid.quad(at(4.8, 0.28, -half), at(4.8, 0.28, half), at(4.8, 0.62, half), at(4.8, 0.62, -half), render, Surf.concrete, dir(1, 0, 0))
    // The dark tiled block each foot rests on.
    const [bx, , bz] = at(4.42, 0, 0)
    solid.box(bx, top, bz, 0.72, 0.34, half * 2 - 0.06, tile, Surf.brick, -turn)
    // The straight part, in lifts so the light grades up it.
    for (let k = 0; k < 8; k++) {
      const y0 = 4.8 + (shaft - 4.8) * k / 8, y1 = 4.8 + (shaft - 4.8) * (k + 1) / 8
      slope([face, y0], [face, y1], 1, render); slope([back, y0], [back, y1], -1, render)
      for (const e of [-half, half]) solid.quad(at(back, y0, e), at(face, y0, e), at(face, y1, e), at(back, y1, e), render, Surf.concrete, dir(0, 0, Math.sign(e)))
    }
    solid.quad(at(back, shaft, -half), at(face, shaft, -half), at(face, shaft, half), at(back, shaft, half), render, Surf.concrete, [0, 1, 0])
    // Concrete ties close the corner slot in three places and just under the top. The rest is open.
    const corner = (y: number, h: number, w: number, color: V3, surf: typeof Surf.concrete | typeof Surf.glow | typeof Surf.metal) => { const [cx, , cz] = at(1, 0, 1); solid.box(cx, top + y, cz, w, h, w, color, surf, -turn, { bottom: true }) }
    for (const y of [3.7, 7.9, 12.6]) corner(y, 0.55, 0.13, render, Surf.concrete)
    corner(shaft - 0.6, 0.55, 0.11, render, Surf.concrete)
    // Lights in the slots: bright at the top, as seen at night, and softer all the way down. By day the long ones look like shadow.
    corner(shaft - 3, 2.4, 0.09, rgb('#2f6fe0'), Surf.glow)
    for (const [low, high] of [[2.6, 3.7], [4.25, 7.9], [8.45, 12.6], [13.15, shaft - 3]]) corner(low, high - low, 0.075, rgb('#12337c'), Surf.glow)
    // Clock: four bars and two open hands straight on the concrete, as they stand in the close-up.
    const bar = (x0: number, y0: number, angle: number, long0: number, wide0: number, depth: number) => {
      const big = 1.18, cx = x0 * big, cy = y0 * big, length = long0 * big, width = wide0 * big
      const s = Math.sin(angle), c = Math.cos(angle), y = shaft - 1.4
      const q = (l: number, w: number, o: number) => at(face + o, y + cy + l * c - w * s, cx + l * s + w * c)
      const l = length / 2, w = width / 2, ends: P2[] = [[-l, -w], [l, -w], [l, w], [-l, w]]
      solid.quad(q(-l, -w, depth), q(l, -w, depth), q(l, w, depth), q(-l, w, depth), black, Surf.metal, dir(1, 0, 0))
      ends.forEach((a, i) => { const b = ends[(i + 1) % 4], m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = Math.hypot(...m); solid.quad(q(...a, 0), q(...b, 0), q(...b, depth), q(...a, depth), black, Surf.metal, dir(0, (m[0] * c - m[1] * s) / n, (m[0] * s + m[1] * c) / n)) })
    }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; bar(Math.sin(a) * 0.57, Math.cos(a) * 0.57, a, 0.3, k % 2 ? 0.11 : 0.08, 0.07) }
    for (const [angle, long, short, gap] of [[-0.6, 0.52, 0.34, 0.075], [1.0, 0.36, 0.2, 0.09]]) for (const e of [-0.5, 0.5]) {
      const mid = (long - short) / 2
      bar(Math.sin(angle) * mid + Math.cos(angle) * gap * e, Math.cos(angle) * mid - Math.sin(angle) * gap * e, angle, long + short, 0.035, e > 0 ? 0.09 : 0.1)
    }
    // Planting between the legs, and a pair of floodlights in front of each foot.
    const between = turn + Math.PI / 4
    beds.push({ species: 'flower', x: x + Math.cos(between) * 1.55, y: top + 0.45, z: z + Math.sin(between) * 1.55, height: 1.9, crown: 1.7 }, { species: 'croton', x: x + Math.cos(between + 0.5) * 1.6, y: top + 0.45, z: z + Math.sin(between + 0.5) * 1.6, height: 1, crown: 1 })
    for (const e of [-0.22, 0.22]) { const [fx, , fz] = at(6.85, 0, e); solid.cylinder(fx, top, fz, 0.07, 0.07, 0.1, 6, black, Surf.metal, false); solid.cylinder(fx, top + 0.1, fz, 0.13, 0.15, 0.34, 10, rgb('#7f8b8b'), Surf.metal) }
  }
  // The maintenance ladder inside, seen through the slots.
  for (const e of [-0.2, 0.2]) solid.box(x + e, top + 0.5, z, 0.04, shaft - 1.2, 0.04, rgb('#3a3c3e'), Surf.metal)
  for (let y = 1; y < shaft - 1; y += 0.6) solid.box(x, top + y, z, 0.4, 0.035, 0.035, rgb('#3a3c3e'), Surf.metal, 0, { bottom: true })
}

/** The lit board over the fountain garden's north entry, facing the car park. `out` is its face, from the middle of the fountain. */
export const welcomeBoard = { text: 'Welcome to SSN College of Engineering', width: 2.3, height: 0.42, y: 2.56, out: 11.86 }

/** Water Fountain garden: column ring and hedge arcs share the walk-collision dimensions. */
export function fountainGarden([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink, g = 0.2
  solid.ring(x, z, g + 0.02, 3.86, 5.3, 0, TAU, stone, Surf.paving)
  solid.ring(x, z, g + 0.02, 10.2, 12.75, 0, TAU, stone, Surf.paving)
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a)
    for (let t = 5.2; t < 13.6; t += 0.72) solid.box(x + dx * t, g - 0.04, z + dz * t, 0.66, 0.075, 2.3, stone, Surf.paving, -a)
    // Hipped green kiosk roofs over each entry.
    const cx = x + dx * 11.55, cz = z + dz * 11.55, r = 2.3, y = 3.15
    const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q2]): V3 => [cx + (dx * p - dz * q2) * r, y, cz + (dz * p + dx * q2) * r])
    corner.forEach((c, i) => solid.tri(c, corner[(i + 1) % 4], [cx, y + 1.25, cz], green, Surf.metal, true))
    solid.quad(corner[0], corner[1], corner[2], corner[3], rgb('#23483a'), Surf.wood, [0, -1, 0])
  }
  // The welcome board hangs between the two pillars of the north entry. `world.tsx` draws its lit face.
  const { width, height, y: middle, out } = welcomeBoard
  solid.box(x, middle - height / 2 - 0.05, z - out + 0.09, width + 0.1, height + 0.1, 0.12, rgb('#17181b'), Surf.metal, 0, { bottom: true })
  for (const side of [-0.8, 0.8]) solid.box(x + side, middle + height / 2, z - out + 0.07, 0.04, 3.1 - middle - height / 2, 0.04, rgb('#2a2c2f'), Surf.metal)
  // Basin: rubble-stone wall, painted blue inside, tiered pedestal.
  solid.ring(x, z, 0.82, 3.42, 3.86, 0, TAU, pale, Surf.concrete, 0.12)
  solid.ring(x, z, 0.7, 3.5, 3.72, 0, TAU, rgb('#8d8576'), Surf.brick, 0.55)
  for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, b = (i + 1) / 40 * TAU, m = (a + b) / 2, r = 3.43; solid.quad([x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r], [x + Math.cos(b) * r, 0.3, z + Math.sin(b) * r], [x + Math.cos(b) * r, 0.82, z + Math.sin(b) * r], [x + Math.cos(a) * r, 0.82, z + Math.sin(a) * r], rgb('#2f86c4'), Surf.concrete, [-Math.cos(m), 0, -Math.sin(m)]) }
  for (const [y, h, r0, r1] of [[0.6, 0.35, 0.62, 0.5], [0.95, 0.85, 0.32, 0.24], [1.8, 0.42, 0.24, 0.8], [2.22, 0.07, 0.83, 0.83], [2.24, 0.34, 0.16, 0.12], [2.58, 0.2, 0.24, 0.05]]) solid.cylinder(x, y, z, r0, r1, h, 18, stone, Surf.concrete)
  for (let k = 0; k < 24; k++) {
    const a = (7.5 + k * 15) * Math.PI / 180, cx = x + Math.cos(a) * 11.55, cz = z + Math.sin(a) * 11.55
    solid.box(cx, 0.1, cz, 0.5, 2.7, 0.5, rgb('#a59c8a'), Surf.brick, -a)
    solid.box(cx, 2.8, cz, 0.64, 0.12, 0.64, pale, Surf.concrete, -a)
  }
  for (const r of [10.55, 11.55, 12.55]) solid.ring(x, z, 3.08, r - 0.06, r + 0.06, 0, TAU, green, Surf.metal, 0.14)
  for (let k = 0; k < 96; k++) { const a = k / 96 * TAU; solid.box(x + Math.cos(a) * 11.55, 3.08, z + Math.sin(a) * 11.55, 2.9, 0.09, 0.06, green, Surf.metal, -a, { bottom: true }) }
  for (let k = 0; k < 150; k++) {
    const a = k * 2.39996, r = 10.35 + ((k * 0.618) % 1) * 2.5, q = Math.abs(((a / (Math.PI / 2)) % 1 + 1) % 1 - 0.5)
    if (q > 0.43) continue
    beds.push({ species: 'bougainvillea', x: x + Math.cos(a) * r, y: 2.85 + ((k * 0.37) % 1) * 0.35, z: z + Math.sin(a) * r, height: 1.35, crown: 2.2 })
  }
  for (const [r0, r1, gap, h] of [[5.5, 6.2, 0.23, 0.62], [9.3, 10, 0.14, 0.62], [12.9, 13.6, 0.105, 0.72]]) for (let q = 0; q < 4; q++) {
    const a0 = q * Math.PI / 2 + gap, a1 = (q + 1) * Math.PI / 2 - gap
    for (let a = a0; a < a1; a += 0.52 / r1) beds.push({ species: 'hedge', x: x + Math.cos(a) * (r0 + r1) / 2, y: g, z: z + Math.sin(a) * (r0 + r1) / 2, height: h, crown: 0.95 })
    for (let k = 0; k < 13; k++) { const a = a0 + (a1 - a0) * ((k * 0.618) % 1), r = 6.8 + ((k * 0.37) % 1) * 2.1; beds.push({ species: k % 3 ? 'croton' : 'flower', x: x + Math.cos(a) * r, y: g, z: z + Math.sin(a) * r, height: 0.7, crown: 1.2 }) }
  }
}

/** The OMR gate: slate pylons, winged canopies hung from raked masts, and the name wall. */
export function mainGate([x, z]: P2, yaw: number, sink: Sink) {
  const { solid, signs, beds } = sink, c = Math.cos(yaw), s = Math.sin(yaw)
  const p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: number = Surf.plaster) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf as 0, yaw, { bottom: true }) }
  const prism = (points: [number, number][], lz: number, depth: number, color: V3) => {
    // Extrude a silhouette drawn in local x/y through the depth of the gate.
    for (const d of [-depth / 2, depth / 2]) for (let i = 1; i < points.length - 1; i++) solid.quad(p(points[0][0], points[0][1], lz + d), p(points[i][0], points[i][1], lz + d), p(points[i + 1][0], points[i + 1][1], lz + d), p(points[0][0], points[0][1], lz + d), color, Surf.plaster, [s * Math.sign(d), 0, c * Math.sign(d)])
    points.forEach((a, i) => { const b = points[(i + 1) % points.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; solid.quad(p(a[0], a[1], lz - depth / 2), p(b[0], b[1], lz - depth / 2), p(b[0], b[1], lz + depth / 2), p(a[0], a[1], lz + depth / 2), color, Surf.plaster, [nx * c, ny, -nx * s]) })
  }
  for (const side of [-1, 1]) {
    const m = (pts: [number, number][]) => pts.map(([a, b]): [number, number] => [a * side, b])
    const ordered = (pts: [number, number][]) => side > 0 ? pts : pts.reverse()
    prism(ordered(m([[15.6, 0], [18.8, 0], [18.2, 6.4], [16.6, 6.4]])), 0, 4.2, slate)
    prism(ordered(m([[1.1, 0], [3.9, 0], [4.9, 7.6], [3.2, 7.6]])), -1.5, 3.4, slate)
    // Canopy: a shallow butterfly wing with a warm soffit.
    const a = p(3.4 * side, 6.7, -5.5), b = p(17.8 * side, 5.7, -6.6), d = p(17.8 * side, 5.7, 7.2), e = p(3.4 * side, 6.7, 5.8)
    solid.quad(a, b, d, e, rgb('#dcd8c8'), Surf.metal, [0, 1, 0])
    const low = (v: V3): V3 => [v[0], v[1] - 0.45, v[2]]
    solid.quad(low(a), low(b), low(d), low(e), rgb('#c9a13c'), Surf.metal, [0, -1, 0], [0.85, 0.85, 0.85, 0.85])
    for (const [u, v] of [[a, b], [b, d], [d, e], [e, a]]) solid.quad(low(u), low(v), v, u, rgb('#e6e2d3'), Surf.metal)
    // Raked mast with stays.
    for (const lz of [-3.6, 3.6]) {
      const foot = p(16.8 * side, 5.8, lz), head = p(19.6 * side, 13.4, lz)
      strut(solid, foot, head, 0.16, white)
      for (const reach of [5.5, 10, 14.5]) strut(solid, head, p(reach * side, 6.35 - reach * 0.03, lz), 0.035, white)
    }
    box(10 * side, 0.9, -2, 11.4, 0.12, 0.12, side > 0 ? red : white, Surf.metal)
    box(15.2 * side, 0.2, -2, 0.4, 1, 0.4, yellow, Surf.metal)
  }
  box(0, 0.2, -1.5, 3, 2.7, 6, white)
  box(0, 2.9, -1.5, 3.8, 0.2, 7, pale, Surf.concrete)
  // Name wall on the planted island facing Old Mahabalipuram Road.
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, q = p(Math.cos(a) * 2.6, 0.2, 9.7 + Math.sin(a) * 6.6); solid.box(q[0], 0.2, q[2], 1.35, 0.34, 0.28, i % 2 ? yellow : black, Surf.concrete, yaw - Math.atan2(Math.cos(a) * 6.6, -Math.sin(a) * 2.6)) }
  box(0, 0.4, 12.4, 5.2, 1.9, 0.5, black, Surf.metal)
  const label = p(0, 1.4, 12.67), back = p(0, 1.4, 12.13)
  signs.push({ text: 'SSN INSTITUTIONS', position: label, yaw, width: 4.8, height: 0.95, color: '#f3dc9a' }, { text: 'SSN INSTITUTIONS', position: back, yaw: yaw + Math.PI, width: 4.8, height: 0.95, color: '#f3dc9a' })
  for (let k = 0; k < 18; k++) { const q = p(((k * 0.618) % 1 - 0.5) * 3.6, 0, 6 + k * 0.38); beds.push({ species: k % 3 ? 'croton' : 'flower', x: q[0], y: 0.35, z: q[2], height: 0.7, crown: 1.1 }) }
}

function strut(m: Mesher, a: V3, b: V3, r: number, color: V3) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, h = Math.hypot(d[0], d[2]) || 1
  const u: V3 = [-d[2] / h * r, 0, d[0] / h * r], v: V3 = [u[1] * d[2] / l - u[2] * d[1] / l, u[2] * d[0] / l - u[0] * d[2] / l, u[0] * d[1] / l - u[1] * d[0] / l]
  const at = (p: V3, i: number): V3 => { const s = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i % 4]; return [p[0] + u[0] * s[0] + v[0] * s[1], p[1] + u[1] * s[0] + v[1] * s[1], p[2] + u[2] * s[0] + v[2] * s[1]] }
  for (let i = 0; i < 4; i++) { const n = [(at(a, i)[0] + at(a, i + 1)[0]) / 2 - a[0], (at(a, i)[1] + at(a, i + 1)[1]) / 2 - a[1], (at(a, i)[2] + at(a, i + 1)[2]) / 2 - a[2]], q = Math.hypot(...n) || 1; m.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color, Surf.metal, [n[0] / q, n[1] / q, n[2] / q]) }
}

type Box = readonly [x0: number, x1: number, z0: number, z1: number]
/** The library's layout, published by scripts/campus-buildings.mjs so that its walls and floors use the same one. */
export interface LibraryParts { main: P2[]; hall: P2[]; roofLights: Box[]; entry: { x: number; width: number; north: number; south: number }; posts: P2[] }

/** The library: a two-storey block of solar roofs, and a low red-roofed hall with two white roof lights in its corner. */
export function centralLibrary([x, z]: P2, sink: Sink, { main, hall, roofLights, entry, posts }: LibraryParts) {
  const { solid, glass, signs } = sink
  const block = (id: string, ring: P2[], floors: number, look: { solar?: boolean; plainRoof?: V3 }) => raise(
    { id, style: 'academic', floors, ...look, polygons: [[[...ring, ring[0]].map(([dx, dz]): P2 => [x + dx, z + dz])]] },
    solid, glass, signs, (w) => w.n[1] * 10 + w.length * 0.01)
  block('library-stack', main, 2, { solar: true })
  const top = block('library-hall', hall, 1, { plainRoof: rgb('#87413a') })
  for (const [x0, x1, z0, z1] of roofLights) solid.box(x + (x0 + x1) / 2, top, z + (z0 + z1) / 2, x1 - x0, 1.5, z1 - z0, white, Surf.plaster)
  const [[, west, z0, z1], [east]] = roofLights
  solid.box(x + (west + east) / 2, top, z + (z0 + z1) / 2, east - west, 1.05, z1 - z0 - 0.4, rgb('#4a545b'), Surf.metal)
  for (let i = 1; i < 9; i++) solid.box(x + (west + east) / 2, top + 1.05, z + z0 + (z1 - z0) * i / 9, east - west, 0.08, 0.14, white, Surf.metal)
  // Covered entry leading to the CSE walk.
  const ex = x + entry.x, middle = z + (entry.north + entry.south) / 2, depth = entry.south - entry.north
  solid.box(ex, 3.35, middle, entry.width, 0.32, depth, white, Surf.concrete, 0, { bottom: true })
  for (const [dx, dz] of posts) solid.box(x + dx, 0.17, z + dz, 0.42, 3.2, 0.42, white, Surf.plaster)
  solid.box(ex, 0.17, middle, entry.width, 0.22, depth, stone, Surf.paving)
  solid.box(ex, 3.67, z + entry.south - 0.1, 10, 0.95, 0.2, white, Surf.plaster)
  signs.push({ text: 'CENTRAL LIBRARY', position: [ex, 4.14, z + entry.south + 0.02], yaw: 0, width: 9, height: 0.75, color: '#1e2a44' })
}

/** Draws a landmark facing its usual way, then turns the finished piece about its centre. Positive yaw is anticlockwise from above. */
export function turned(centre: P2, yaw: number, sink: Sink, draw: (at: P2, sink: Sink) => void) {
  if (!yaw) return draw(centre, sink)
  const part: Sink = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] }, c = Math.cos(yaw), s = Math.sin(yaw)
  draw(centre, part)
  const spin = (x: number, z: number): P2 => [centre[0] + (x - centre[0]) * c + (z - centre[1]) * s, centre[1] - (x - centre[0]) * s + (z - centre[1]) * c]
  for (const key of ['solid', 'glass'] as const) {
    const from = part[key], to = sink[key], base = to.position.length / 3
    for (let i = 0; i < from.position.length; i += 3) {
      const [x, z] = spin(from.position[i], from.position[i + 2]), nx = from.normal[i], nz = from.normal[i + 2]
      to.position.push(x, from.position[i + 1], z)
      to.normal.push(nx * c + nz * s, from.normal[i + 1], -nx * s + nz * c)
    }
    for (const v of from.color) to.color.push(v)
    for (const v of from.uv) to.uv.push(v)
    for (const v of from.surf) to.surf.push(v)
    for (const v of from.index) to.index.push(base + v)
  }
  for (const sign of part.signs) { const [x, z] = spin(sign.position[0], sign.position[2]); sink.signs.push({ ...sign, position: [x, sign.position[1], z], yaw: sign.yaw + yaw }) }
  for (const bed of part.beds) { const [x, z] = spin(bed.x, bed.z); sink.beds.push({ ...bed, x, z }) }
}

export function metroCafe([x, z]: P2, sink: Sink) {
  const { solid, signs, glass } = sink
  solid.box(x, 0.17, z - 1.4, 11, 3, 4, rgb('#2c2f33'), Surf.metal)
  solid.box(x, 3.2, z + 0.8, 11.8, 0.16, 9, rgb('#3a3f45'), Surf.metal, 0, { bottom: true })
  for (const [e, dz] of shops['metro-cafe'].posts) solid.box(x + e, 0.17, z + dz, 0.14, 3.05, 0.14, black, Surf.metal)
  solid.box(x, 0.17, z + 0.9, 9, 1.05, 0.5, rgb('#d9d2c3'), Surf.brick)
  glass.quad([x - 4.4, 1.3, z + 0.62], [x + 4.4, 1.3, z + 0.62], [x + 4.4, 2.4, z + 0.62], [x - 4.4, 2.4, z + 0.62], rgb('#5a4630'), 200 as 0, [0, 0, 1], [1, 1, 1, 1], [0, 0, 1, 1])
  signs.push({ text: 'METRO CAFE', position: [x, 2.8, z + 5.32], yaw: 0, width: 5, height: 0.7, color: '#ffffff' })
  for (const [i, { at }] of shops['metro-cafe'].tables.entries()) { const cx = x + at[0], cz = z + at[1]; solid.cylinder(cx, 0.17, cz, 0.05, 0.05, 0.7, 6, black, Surf.metal, false); solid.cylinder(cx, 0.86, cz, 0.42, 0.42, 0.04, 12, rgb('#d8d2c4'), Surf.metal); for (const e of [-0.75, 0.75]) { solid.box(cx + e, 0.55, cz, 0.42, 0.05, 0.42, i % 2 ? rgb('#d24a2c') : yellow, Surf.metal, 0, { bottom: true }); solid.box(cx + e * 1.25, 0.58, cz, 0.05, 0.45, 0.42, i % 2 ? rgb('#d24a2c') : yellow, Surf.metal); for (const f of [-0.16, 0.16]) solid.box(cx + e + f, 0.17, cz, 0.04, 0.4, 0.34, black, Surf.metal) } }
}

/** Corrugated sheet: a flat panel with raised ribs running down the slope, from z0 to z1. */
function sheetRoof(solid: Mesher, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, top: V3, under: V3) {
  const at = (x: number, z: number, lift = 0): V3 => [x, y0 + (y1 - y0) * (z - z0) / (z1 - z0) + lift, z]
  solid.quad(at(x0, z0, 0.05), at(x1, z0, 0.05), at(x1, z1, 0.05), at(x0, z1, 0.05), top, Surf.metal, [0, 1, 0])
  solid.quad(at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1), under, Surf.metal, [0, -1, 0], [0.62, 0.62, 0.8, 0.8])
  for (const [a, b] of [[at(x0, z1), at(x1, z1)], [at(x0, z0), at(x1, z0)], [at(x0, z0), at(x0, z1)], [at(x1, z0), at(x1, z1)]]) solid.quad(a, b, [b[0], b[1] + 0.05, b[2]], [a[0], a[1] + 0.05, a[2]], top, Surf.metal)
  const ribs = Math.round((x1 - x0) / 0.42)
  for (let i = 0; i <= ribs; i++) {
    const x = x0 + 0.05 + (x1 - x0 - 0.1) * i / ribs
    solid.quad(at(x - 0.05, z0, 0.055), at(x, z0, 0.1), at(x, z1, 0.1), at(x - 0.05, z1, 0.055), top, Surf.metal, [-0.6, 0.8, 0])
    solid.quad(at(x, z0, 0.1), at(x + 0.05, z0, 0.055), at(x + 0.05, z1, 0.055), at(x, z1, 0.1), top, Surf.metal, [0.6, 0.8, 0], [0.86, 0.86, 0.86, 0.86])
  }
}

const shopBlue = rgb('#2467a8'), menuBlue = rgb('#232c66')

/** Rishabh: a blue steel shed with one long counter under a run of menu boards, and standing tables in the shade outside. */
export function rishabhFoodCourt([x, z]: P2, sink: Sink) {
  const { solid, signs } = sink, g = 0.17, cream = rgb('#d9d1bd'), sheet = rgb('#a9b1b6')
  solid.box(x, 0.12, z - 0.1, 13.4, 0.12, 9, rgb('#8f897d'), Surf.concrete)
  // Kitchen shell in corrugated blue sheet.
  solid.box(x, g, z - 4.44, 13.2, 2.95, 0.1, shopBlue, Surf.metal)
  for (const e of [-6.54, 6.54]) {
    solid.box(x + e, g, z - 2.2, 0.1, 2.95, 4.5, shopBlue, Surf.metal)
    for (let k = 0; k < 14; k++) solid.box(x + e * 1.012, g, z - 4.3 + k * 0.32, 0.05, 2.95, 0.09, shopBlue, Surf.metal)
  }
  for (let k = 0; k < 40; k++) solid.box(x - 6.4 + k * 0.328, g, z - 4.52, 0.09, 2.95, 0.05, shopBlue, Surf.metal)
  // Shelves of tins and steel along the back wall.
  for (const [i, y] of [1.15, 1.6, 2.05].entries()) {
    solid.box(x, y, z - 4.15, 12.4, 0.04, 0.42, shopBlue, Surf.metal, 0, { bottom: true })
    for (let k = 0; k < 34; k++) if ((k * 7 + i * 5) % 6) solid.box(x - 5.9 + k * 0.357, y + 0.04, z - 4.15, 0.2, 0.16 + ((k * 5 + i) % 4) * 0.045, 0.2, [steel, yellow, red, cream, white][(k + i * 2) % 5], Surf.metal)
  }
  solid.box(x, g, z - 2.4, 9.6, 0.88, 0.8, steel, Surf.metal)
  for (const e of [-3.2, -1.1, 1.4]) solid.cylinder(x + e, g + 0.88, z - 2.4, 0.26, 0.28, 0.34, 12, steel, Surf.metal)
  // Counter: pale tile front, black granite top.
  solid.box(x, g, z + 0.1, 12.6, 0.98, 0.56, cream, Surf.plaster)
  for (let k = 1; k < 28; k++) solid.box(x - 6.3 + k * 0.45, g, z + 0.382, 0.012, 0.98, 0.006, rgb('#a89f8a'), Surf.metal)
  solid.box(x, g + 0.98, z + 0.14, 12.8, 0.06, 0.78, black, Surf.metal, 0, { bottom: true })
  for (let k = 0; k < 9; k++) solid.cylinder(x - 5.4 + k * 1.31, g + 1.04, z - 0.05, 0.09, 0.09, 0.2 + (k % 3) * 0.05, 8, [red, steel, green][k % 3], Surf.metal)
  // Menu boards. The lines stand for text; the real dishes and prices are not copied.
  for (let k = 0; k < 6; k++) {
    const cx = x - 5.25 + k * 2.1
    solid.box(cx, 2.02, z - 0.12, 2.04, 0.92, 0.07, menuBlue, Surf.metal, 0, { bottom: true })
    for (const c of [-0.5, 0.5]) {
      solid.box(cx + c, 2.8, z - 0.08, 0.6, 0.055, 0.012, yellow, Surf.metal)
      for (let r = 0; r < 7; r++) solid.box(cx + c - 0.06 + ((r * 5 + k) % 3) * 0.02, 2.71 - r * 0.085, z - 0.08, 0.5 + ((r * 3 + k) % 4) * 0.06, 0.026, 0.012, white, Surf.metal)
    }
  }
  // Roof on blue steel, falling gently towards the front.
  sheetRoof(solid, x - 6.9, x + 6.9, z - 4.7, z + 4.7, 3.42, 2.92, sheet, rgb('#cfc8b6'))
  const under = (dz: number) => 3.42 - 0.5 * (dz + 4.7) / 9.4
  for (const e of [-6.6, -2.2, 2.2, 6.6]) {
    solid.box(x + e, g, z + 4.35, 0.11, under(4.35) - g - 0.05, 0.11, shopBlue, Surf.metal)
    strut(solid, [x + e, under(-4.5) - 0.07, z - 4.5], [x + e, under(4.6) - 0.07, z + 4.6], 0.05, shopBlue)
  }
  for (const dz of [1.2, 2.8, 4.4]) solid.box(x, under(dz) - 0.09, z + dz, 13.6, 0.07, 0.06, shopBlue, Surf.metal, 0, { bottom: true })
  for (const [e, dz] of [[-4, 1.9], [0, 1.9], [4, 1.9], [-3, -2.2], [3, -2.2]]) solid.box(x + e, under(dz) - 0.2, z + dz, 1.2, 0.05, 0.05, rgb('#f4f7ff'), Surf.glow, 0, { bottom: true })
  // Name board above the front edge.
  for (const e of [-2.3, 2.3]) solid.box(x + e, 2.9, z + 4.42, 0.07, 1.75, 0.07, shopBlue, Surf.metal)
  solid.box(x, 3.16, z + 4.5, 5.6, 1.42, 0.07, menuBlue, Surf.metal, 0, { bottom: true })
  solid.box(x, 3.16, z + 4.54, 5.6, 0.16, 0.02, yellow, Surf.metal)
  solid.box(x, 4.36, z + 4.54, 2.6, 0.09, 0.02, rgb('#c8352c'), Surf.metal)
  signs.push({ text: 'RISHABH FOOD COURT', position: [x, 3.84, z + 4.57], yaw: 0, width: 5.3, height: 0.62, color: '#f4d64e' })
  // Wash basin on the outside of the right-hand wall.
  const wall = x + 6.62
  solid.box(wall + 0.02, 0.92, z - 1.3, 0.03, 0.5, 0.64, white, Surf.metal)
  solid.box(wall + 0.2, 0.86, z - 1.3, 0.38, 0.16, 0.56, white, Surf.metal, 0, { bottom: true })
  solid.box(wall + 0.21, 1.021, z - 1.3, 0.28, 0.004, 0.44, steel, Surf.metal)
  solid.cylinder(wall + 0.14, g, z - 1.3, 0.03, 0.03, 0.7, 6, steel, Surf.metal, false)
  solid.box(wall + 0.1, 1.22, z - 1.3, 0.16, 0.035, 0.035, steel, Surf.metal, 0, { bottom: true })
  for (const { kind, at: [dx, dz] } of shops['rishabh-food-court'].tables) {
    if (kind === 'picnic') { picnicTable(solid, x + dx, z + dz); continue }
    solid.cylinder(x + dx, g, z + dz, 0.24, 0.24, 0.03, 12, black, Surf.metal)
    solid.cylinder(x + dx, g, z + dz, 0.035, 0.035, 0.95, 6, steel, Surf.metal, false)
    solid.cylinder(x + dx, 1.1, z + dz, 0.42, 0.42, 0.035, 18, steel, Surf.metal)
  }
}

/** Black mesh picnic table: a rounded top and two benches on bent tube frames, long side along x. */
function picnicTable(solid: Mesher, x: number, z: number) {
  const coat = rgb('#17181a'), mesh = rgb('#3b3e42'), g = 0.17
  const board = (cz: number, y: number, w: number, d: number, r: number) => {
    const rim: P2[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], k) => [0, 1, 2, 3].map((i): P2 => {
      const a = (k + i / 3) * Math.PI / 2
      return [x + sx * (w / 2 - r) + Math.cos(a) * r, cz + sz * (d / 2 - r) + Math.sin(a) * r]
    }))
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length], l = Math.hypot(q[0] - p[0], q[1] - p[1])
      solid.quad([p[0], y - 0.055, p[1]], [q[0], y - 0.055, q[1]], [q[0], y, q[1]], [p[0], y, p[1]], coat, Surf.metal, [(q[1] - p[1]) / l, 0, (p[0] - q[0]) / l])
      solid.tri([x, y, cz], [p[0], y, p[1]], [q[0], y, q[1]], coat, Surf.metal, true)
      solid.quad([x, y - 0.03, cz], [p[0], y - 0.03, p[1]], [q[0], y - 0.03, q[1]], [x, y - 0.03, cz], coat, Surf.metal, [0, -1, 0])
    })
    // The punched mesh, inside a plain rim.
    const hw = w / 2 - 0.05, hd = d / 2 - 0.05, line = (x0: number, x1: number, z0: number, z1: number) => solid.quad([x0, y + 0.004, z0], [x1, y + 0.004, z0], [x1, y + 0.004, z1], [x0, y + 0.004, z1], mesh, Surf.metal, [0, 1, 0])
    for (let k = 0, n = Math.round(hw * 2 / 0.06); k <= n; k++) { const at = x - hw + hw * 2 * k / n; line(at - 0.007, at + 0.007, cz - hd, cz + hd) }
    for (let k = 0, n = Math.round(hd * 2 / 0.06); k <= n; k++) { const at = cz - hd + hd * 2 * k / n; line(x - hw, x + hw, at - 0.007, at + 0.007) }
  }
  board(z, 0.93, 1.3, 0.78, 0.1)
  for (const s of [-1, 1]) board(z + s * 0.74, 0.62, 1.3, 0.27, 0.08)
  solid.cylinder(x, 0.93, z, 0.035, 0.035, 0.008, 10, black, Surf.metal)
  for (const e of [-0.42, 0.42]) {
    for (const s of [-1, 1]) {
      // One tube: down from the bench, along the ground, and up to the table.
      const outer = z + s * 0.74, inner = z + s * 0.22
      solid.cylinder(x + e, g + 0.12, outer, 0.026, 0.026, 0.28, 8, coat, Surf.metal, false)
      solid.cylinder(x + e, g + 0.12, inner, 0.026, 0.026, 0.59, 8, coat, Surf.metal, false)
      strut(solid, [x + e, g + 0.13, outer], [x + e, g + 0.03, outer - s * 0.1], 0.02, coat)
      strut(solid, [x + e, g + 0.03, outer - s * 0.09], [x + e, g + 0.03, inner + s * 0.09], 0.022, coat)
      strut(solid, [x + e, g + 0.03, inner + s * 0.1], [x + e, g + 0.13, inner], 0.02, coat)
    }
    solid.box(x + e, 0.5, z, 0.012, 0.1, 0.44, coat, Surf.metal)
    strut(solid, [x + e, 0.55, z], [x + e * 0.35, 0.87, z], 0.013, coat)
  }
  solid.box(x, 0.54, z, 0.84, 0.025, 0.025, coat, Surf.metal)
  solid.cylinder(x, 0.51, z, 0.035, 0.035, 0.08, 10, coat, Surf.metal)
}

/** A round table with a chair on either side. */
function seatedTable(solid: Mesher, x: number, z: number, top: V3, chair: V3) {
  solid.cylinder(x, 0.17, z, 0.04, 0.04, 0.71, 6, black, Surf.metal, false)
  solid.cylinder(x, 0.87, z, 0.42, 0.42, 0.04, 14, top, Surf.metal)
  for (const e of [-0.78, 0.78]) {
    solid.box(x, 0.58, z + e, 0.42, 0.05, 0.42, chair, Surf.metal, 0, { bottom: true })
    solid.box(x, 0.6, z + e * 1.25, 0.42, 0.45, 0.05, chair, Surf.metal)
    for (const f of [-0.17, 0.17]) solid.box(x + f, 0.17, z + e, 0.04, 0.43, 0.36, chair, Surf.metal)
  }
}

/** Ashwins: a white shop whose counter opens under a blue steel canopy. Drawn opening west; its yaw turns it to the hostel road. */
export function ashwinsStore([x, z]: P2, sink: Sink) {
  const { solid, signs } = sink, g = 0.17, west = x - 1.9, west90 = -Math.PI / 2, boardRed = rgb('#b3262b')
  solid.box(x - 5.2, 0.12, z + 0.6, 12.6, 0.1, 9.4, rgb('#8b8478'), Surf.paving)
  // Walls stand around a real opening, so the shelves can be seen from the forecourt.
  solid.box(x + 2.05, g, z - 2.93, 7.9, 3.75, 0.14, white, Surf.plaster)
  solid.box(x + 2.05, g, z + 2.93, 7.9, 3.75, 0.14, white, Surf.plaster)
  solid.box(x + 5.93, g, z, 0.14, 3.75, 5.72, white, Surf.plaster)
  solid.box(west + 0.07, g + 2.45, z, 0.14, 1.3, 5.72, white, Surf.plaster, 0, { bottom: true })
  for (const e of [-2.6, 2.6]) solid.box(west + 0.07, g, z + e, 0.14, 2.45, 0.52, white, Surf.plaster)
  solid.box(x + 2.05, 3.32, z, 7.7, 0.12, 5.8, concrete, Surf.concrete, 0, { bottom: true })
  // Laid 3 cm above the forecourt paving that runs under it. At the same height the two flicker.
  solid.box(x + 2.05, g, z, 7.7, 0.08, 5.7, pale, Surf.step)
  for (const s of [-1, 1]) solid.box(x + 2.05, 3.92, z + s * 2.93, 8, 0.07, 0.22, pale, Surf.concrete)
  for (const e of [west + 0.07, x + 5.93]) solid.box(e, 3.92, z, 0.22, 0.07, 5.72, pale, Surf.concrete)
  solid.box(x + 2.05, g, z + 3.02, 7.9, 0.34, 0.05, pale, Surf.concrete)
  // Shelves, the drinks fridge and the glass counter.
  for (let r = 0; r < 5; r++) {
    solid.box(x + 1.7, 0.55 + r * 0.46, z, 0.4, 0.04, 5.2, rgb('#8d6a48'), Surf.wood, 0, { bottom: true })
    for (let k = 0; k < 18; k++) solid.box(x + 1.66, 0.59 + r * 0.46, z - 2.45 + k * 0.288, 0.24, 0.2 + ((k * 3 + r) % 4) * 0.045, 0.21, [red, yellow, green, white, shopBlue, rgb('#d9772b')][(k * 5 + r * 2) % 6], Surf.metal)
  }
  solid.box(x + 1.95, g, z, 0.06, 2.9, 5.5, pale, Surf.plaster)
  solid.box(west + 0.75, g, z - 1.95, 0.62, 1.9, 0.72, boardRed, Surf.metal)
  solid.box(west + 0.43, 0.42, z - 1.95, 0.03, 1.4, 0.58, rgb('#dfe9ee'), Surf.glow)
  solid.box(west + 0.7, g, z + 0.75, 0.55, 0.95, 3, rgb('#a8623a'), Surf.wood)
  solid.box(west + 0.41, g + 0.2, z + 0.75, 0.03, 0.6, 2.8, rgb('#d9e4e6'), Surf.metal)
  for (let k = 0; k < 9; k++) solid.box(west + 0.385, g + 0.24, z - 0.5 + k * 0.31, 0.02, 0.5, 0.24, [red, yellow, green, rgb('#d9772b')][k % 4], Surf.metal)
  // Canopy: grey sheet on blue steel trusses over the forecourt.
  const c0 = x - 6.1, c1 = west, eave = 2.95
  solid.box((c0 + c1) / 2, eave + 0.12, z, c1 - c0, 0.05, 6.2, rgb('#9aa3a8'), Surf.metal, 0, { bottom: true })
  for (let k = 0; k <= 15; k++) solid.box((c0 + c1) / 2, eave + 0.17, z - 3.05 + k * 0.4067, c1 - c0, 0.045, 0.08, rgb('#aab3b8'), Surf.metal)
  // Frames at the two sides only: one in the middle would stand in front of the name.
  for (const e of [-2.95, 2.95]) {
    solid.box(c0 + 0.15, g, z + e, 0.11, eave - g + 0.06, 0.11, shopBlue, Surf.metal)
    solid.box((c0 + c1) / 2, eave + 0.04, z + e, c1 - c0, 0.07, 0.07, shopBlue, Surf.metal, 0, { bottom: true })
    solid.box((c0 + c1) / 2, eave - 0.36, z + e, c1 - c0, 0.05, 0.05, shopBlue, Surf.metal, 0, { bottom: true })
    for (let k = 0; k < 6; k++) { const a = c0 + (c1 - c0) * k / 6, b = c0 + (c1 - c0) * (k + 1) / 6; strut(solid, [a, k % 2 ? eave + 0.05 : eave - 0.34, z + e], [b, k % 2 ? eave - 0.34 : eave + 0.05, z + e], 0.02, shopBlue) }
  }
  // The outer two sit right up under the canopy, or they cut across the name.
  for (const [dx, y, dz] of [[-4, 3, -1.5], [-4, 3, 1.5], [-0.9, 2.78, 0]]) solid.box(x + dx, y, z + dz, 0.05, 0.05, 1.2, rgb('#f4f7ff'), Surf.glow, 0, { bottom: true })
  // One red board over the shopfront.
  solid.box(west - 0.04, 2.64, z, 0.06, 0.5, 4.4, boardRed, Surf.metal)
  signs.push({ text: 'ASHWINS', position: [west - 0.08, 2.89, z], yaw: west90, width: 2.2, height: 0.4, color: '#ffffff' })
  // Red plastic chairs around small tables.
  for (const { at: [dx, dz] } of shops['ashwins-store'].tables) seatedTable(solid, x + dx, z + dz, white, boardRed)
}

/**
 * Shiva Gnana Valampuri Vinayakar Temple (near Main Gate, east-facing along +X).
 * Dimensions are visual estimates matching assets/source/sculta/landmarks/vinayakar-temple/architecture.sculta.
 * Interior deity intentionally omitted.
 */
export function vinayakarTemple([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink, g = 0.17, dh = 0.38
  const sx = x - 2.2, mx = x + 3.45
  const apron = rgb('#c2b89e'), plinth = rgb('#454c54'), pillar = rgb('#545c66'), wall = rgb('#9ec7dc')
  const pink = rgb('#e3a6b8'), pastelY = rgb('#f2de94'), cream = rgb('#f2ede0'), mint = rgb('#8ac29e')
  const peach = rgb('#e8a87a'), gold = rgb('#d4a946'), brass = rgb('#b89442'), roofTop = rgb('#807a70'), pipe = rgb('#858c94')

  // Continuous 360-deg Pradakshina Pathway (circumambulation loop) + stone kerb border
  solid.box(x + 0.9, g, z, 16.6, 0.055, 10.6, stone, Surf.paving)
  solid.box(x + 0.9, g, z + 5.21, 16.6, 0.08, 0.18, plinth, Surf.concrete)
  solid.box(x + 0.9, g, z - 5.21, 16.6, 0.08, 0.18, plinth, Surf.concrete)
  solid.box(x - 7.31, g, z, 0.18, 0.08, 10.6, plinth, Surf.concrete)

  // Elevated Sacred Stone Terrace & 3 East Approach Steps (+0.38 m above pradakshina path)
  solid.box(x + 0.7, g + 0.05, z, 12.2, 0.34, 6.6, plinth, Surf.concrete)
  solid.box(x + 0.7, g + 0.37, z, 12.0, 0.08, 6.4, apron, Surf.paving)
  solid.box(x + 7.74, g + 0.05, z, 0.42, 0.14, 3.8, apron, Surf.step)
  solid.box(x + 7.34, g + 0.05, z, 0.42, 0.26, 3.8, apron, Surf.step)
  solid.box(x + 6.94, g + 0.05, z, 0.42, 0.39, 3.8, apron, Surf.step)

  // Sanctum stepped charcoal plinth (elevated by dh)
  solid.box(sx, g + 0.06 + dh, z, 4.9, 0.26, 4.9, plinth, Surf.concrete)
  solid.box(sx, g + 0.30 + dh, z, 4.55, 0.44, 4.55, plinth, Surf.concrete)
  solid.box(sx, g + 0.72 + dh, z, 4.85, 0.18, 4.85, plinth, Surf.concrete)
  solid.cylinder(sx + 2.38, g + 0.08 + dh, z + 2.05, 0.035, 0.035, 0.96, 6, pipe, Surf.metal)
  // Pastel horizontal molding bands & light-blue sanctum body
  solid.box(sx, g + 0.88 + dh, z, 4.62, 0.14, 4.62, pink, Surf.plaster)
  solid.box(sx, g + 1.00 + dh, z, 4.46, 0.16, 4.46, pastelY, Surf.plaster)
  solid.box(sx, g + 1.14 + dh, z, 4.56, 0.14, 4.56, cream, Surf.plaster)
  solid.box(sx, g + 1.26 + dh, z, 4.2, 2.05, 4.2, wall, Surf.plaster)
  // Pilasters & wall niches on north, south, and west faces
  for (const d of [-1.55, -0.58, 0.58, 1.55]) {
    for (const side of [-1, 1]) {
      solid.box(sx + d, g + 1.30 + dh, z + side * 2.06, 0.22, 1.95, 0.22, pink, Surf.plaster)
      solid.box(sx + d, g + 3.18 + dh, z + side * 2.06, 0.30, 0.12, 0.30, pastelY, Surf.plaster)
    }
    solid.box(sx - 2.06, g + 1.30 + dh, z + d, 0.22, 1.95, 0.22, pink, Surf.plaster)
    solid.box(sx - 2.06, g + 3.18 + dh, z + d, 0.30, 0.12, 0.30, pastelY, Surf.plaster)
  }
  for (const side of [-1, 1]) {
    solid.box(sx, g + 1.80 + dh, z + side * 2.08, 0.76, 0.96, 0.16, cream, Surf.plaster)
    solid.box(sx, g + 1.88 + dh, z + side * 2.13, 0.46, 0.72, 0.10, wall, Surf.plaster)
    solid.box(sx, g + 2.72 + dh, z + side * 2.09, 0.92, 0.22, 0.22, pastelY, Surf.plaster)
  }
  solid.box(sx - 2.08, g + 1.80 + dh, z, 0.16, 0.96, 0.76, cream, Surf.plaster)
  solid.box(sx - 2.13, g + 1.88 + dh, z, 0.10, 0.72, 0.46, wall, Surf.plaster)
  solid.box(sx - 2.09, g + 2.72 + dh, z, 0.22, 0.22, 0.92, pastelY, Surf.plaster)
  // East (+X) doorway frame & dark recess (no invented interior deity)
  solid.box(sx + 2.09, g + 1.08 + dh, z, 0.16, 2.02, 1.56, brass, Surf.metal)
  solid.box(sx + 2.14, g + 1.08 + dh, z, 0.12, 1.82, 1.24, rgb('#1a1c21'), Surf.metal)
  solid.box(sx + 2.38, g + 0.14 + dh, z, 0.60, 0.78, 1.65, plinth, Surf.concrete)
  // Cornice & parapet crest teeth
  solid.box(sx, g + 3.26 + dh, z, 4.56, 0.14, 4.56, pink, Surf.plaster)
  solid.box(sx, g + 3.38 + dh, z, 4.78, 0.24, 4.78, mint, Surf.plaster)
  solid.box(sx, g + 3.60 + dh, z, 4.62, 0.22, 4.62, cream, Surf.plaster)
  for (const d of [-1.5, -0.5, 0.5, 1.5]) {
    for (const side of [-1, 1]) solid.box(sx + d, g + 3.80 + dh, z + side * 2.16, 0.28, 0.30, 0.24, pink, Surf.plaster)
    solid.box(sx - 2.16, g + 3.80 + dh, z + d, 0.24, 0.30, 0.28, pink, Surf.plaster)
  }
  // Multi-tier pastel vimana tower + dome + gold kalasam finial
  solid.box(sx, g + 3.78 + dh, z, 3.25, 0.30, 3.25, pink, Surf.plaster)
  solid.box(sx, g + 4.06 + dh, z, 2.65, 0.68, 2.65, pastelY, Surf.plaster)
  solid.box(sx, g + 4.70 + dh, z, 2.90, 0.20, 2.90, mint, Surf.plaster)
  for (const [dx, dz] of [[-1.42, -1.42], [1.42, -1.42], [-1.42, 1.42], [1.42, 1.42], [0, -1.48], [0, 1.48], [-1.48, 0], [1.48, 0]]) {
    solid.box(sx + dx, g + 3.82 + dh, z + dz, 0.42, 0.52, 0.42, gold, Surf.plaster)
  }
  solid.box(sx, g + 4.86 + dh, z, 2.18, 0.52, 2.18, pink, Surf.plaster)
  solid.box(sx, g + 5.34 + dh, z, 1.88, 0.22, 1.88, wall, Surf.plaster)
  solid.cylinder(sx, g + 5.52 + dh, z, 1.12, 1.12, 0.24, 8, cream, Surf.plaster)
  solid.cylinder(sx, g + 5.72 + dh, z, 1.06, 0.96, 0.42, 10, cream, Surf.plaster)
  solid.cylinder(sx, g + 6.14 + dh, z, 0.96, 0.68, 0.38, 10, cream, Surf.plaster)
  solid.cylinder(sx, g + 6.52 + dh, z, 0.68, 0.28, 0.34, 10, cream, Surf.plaster)
  solid.box(sx, g + 5.72 + dh, z, 2.10, 0.55, 0.40, pink, Surf.plaster)
  solid.box(sx, g + 5.72 + dh, z, 0.40, 0.55, 2.10, pink, Surf.plaster)
  solid.cylinder(sx, g + 6.84 + dh, z, 0.20, 0.16, 0.16, 8, gold, Surf.metal)
  solid.cylinder(sx, g + 7.00 + dh, z, 0.16, 0.16, 0.22, 8, gold, Surf.metal)
  solid.cylinder(sx, g + 7.22 + dh, z, 0.12, 0.02, 0.34, 8, gold, Surf.metal)
  // Slim connecting neck beam (leaves full open gap around all 4 freestanding pillars)
  for (const side of [-1, 1]) solid.box(x + 0.22, g + 0.14 + dh, z + side * 2.08, 0.32, 3.05, 0.28, plinth, Surf.concrete)
  solid.box(x + 0.45, g + 3.10 + dh, z, 0.95, 0.34, 4.95, plinth, Surf.concrete, 0, { bottom: true })
  // Longer open 4-pillar mandapam on elevated terrace
  solid.box(mx, g + 0.41, z, 5.70, 0.05, 5.20, apron, Surf.paving)
  for (const [dx, dz] of [[2.35, 2.15], [2.35, -2.15], [-2.35, 2.15], [-2.35, -2.15]]) {
    const px = mx + dx, pz = z + dz
    solid.box(px, g + 0.44, pz, 0.60, 0.32, 0.60, pillar, Surf.concrete)
    solid.box(px, g + 0.36 + dh, pz, 0.46, 0.36, 0.46, pillar, Surf.concrete)
    solid.box(px, g + 0.70 + dh, pz, 0.30, 0.72, 0.30, pillar, Surf.concrete)
    solid.box(px, g + 1.40 + dh, pz, 0.40, 0.32, 0.40, pillar, Surf.concrete)
    solid.box(px, g + 1.70 + dh, pz, 0.28, 0.66, 0.28, pillar, Surf.concrete)
    solid.box(px, g + 2.34 + dh, pz, 0.40, 0.30, 0.40, pillar, Surf.concrete)
    solid.box(px, g + 2.62 + dh, pz, 0.56, 0.24, 0.56, pillar, Surf.concrete)
    solid.box(px, g + 2.84 + dh, pz, 0.68, 0.18, 0.44, pillar, Surf.concrete)
  }
  // Overhanging mandapam slab roof, bright cream soffit, peach/yellow fascia, weathered concrete top
  solid.box(mx, g + 3.02 + dh, z, 6.25, 0.30, 5.75, cream, Surf.concrete, 0, { bottom: true })
  solid.box(mx, g + 3.14 + dh, z, 6.55, 0.16, 6.05, peach, Surf.plaster, 0, { bottom: true })
  solid.box(mx, g + 3.28 + dh, z, 6.70, 0.10, 6.20, pastelY, Surf.plaster)
  solid.box(mx, g + 3.36 + dh, z, 6.10, 0.14, 5.60, plinth, Surf.concrete)
  solid.box(mx, g + 3.48 + dh, z, 5.55, 0.06, 5.05, roofTop, Surf.concrete)
  // Arched white parapet crests (east, north, south) & corner figures
  const archCrest = (cx: number, cz: number, alongX: boolean) => {
    const [sx0, sz0] = alongX ? [0.96, 0.24] : [0.24, 0.96]
    const [sx1, sz1] = alongX ? [0.74, 0.24] : [0.24, 0.74]
    const [sx2, sz2] = alongX ? [0.44, 0.24] : [0.24, 0.44]
    solid.box(cx, g + 3.48 + dh, cz, sx0, 0.36, sz0, cream, Surf.plaster)
    solid.box(cx, g + 3.82 + dh, cz, sx1, 0.18, sz1, cream, Surf.plaster)
    solid.box(cx, g + 3.98 + dh, cz, sx2, 0.14, sz2, cream, Surf.plaster)
  }
  archCrest(mx + 2.86, z, false)
  archCrest(mx, z + 2.62, true)
  archCrest(mx, z - 2.62, true)
  for (const [dx, dz] of [[2.65, 2.38], [2.65, -2.38], [-2.65, 2.38], [-2.65, -2.38]]) {
    solid.box(mx + dx, g + 3.48 + dh, z + dz, 0.38, 0.38, 0.38, cream, Surf.plaster)
  }

  // Narrow footpath (~1.4 m wide, 2-person width, estimated) from main road north kerb to east pradakshina entrance.
  const pathPts: P2[] = [[753.9, 12.1], [755.3, 2.0], [755.1, -12.0], [753.6, -12.0]]
  const pathW = 1.4
  const segDist = (px0: number, pz0: number, [ax, az]: P2, [bx, bz]: P2) => {
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz
    const t = l ? Math.max(0, Math.min(1, ((px0 - ax) * dx + (pz0 - az) * dz) / l)) : 0
    return Math.hypot(px0 - ax - dx * t, pz0 - az - dz * t)
  }
  const distToPath = (px0: number, pz0: number) => Math.min(...pathPts.slice(1).map((b, i) => segDist(px0, pz0, pathPts[i], b)))
  const inPrad = (px0: number, pz0: number, pad: number) =>
    px0 > x - 7.4 - pad && px0 < x + 9.2 + pad && pz0 > z - 5.3 - pad && pz0 < z + 5.3 + pad

  const bushPalette: Bed['species'][] = ['hedge', 'croton', 'bougainvillea', 'flower']
  let seed = 4219
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 1; i < pathPts.length; i++) {
    const [ax, az] = pathPts[i - 1], [bx, bz] = pathPts[i]
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1
    const nx = -dz / len, nz = dx / len, yaw = -Math.atan2(dz, dx)
    const count = Math.max(1, Math.round(len / 0.85))
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count, px = ax + dx * t, pz = az + dz * t
      solid.box(px, g - 0.01, pz, len / count + 0.08, 0.055, pathW, k % 2 ? apron : stone, Surf.paving, yaw)
    }
    // Irregular, unorganised bushes placed strictly ASIDE from the narrow walkway & pradakshina loop.
    const bushStep = Math.max(1, Math.round(len / 2.4))
    for (let k = 1; k < bushStep; k++) {
      const t = (k + (rand() - 0.5) * 0.5) / bushStep
      if (t < 0.08 || t > 0.94) continue
      const cx = ax + dx * t, cz = az + dz * t
      for (const side of [-1, 1]) {
        if (rand() < 0.34) continue
        const crown = 0.62 + rand() * 0.72
        const off = pathW / 2 + crown / 2 + 0.65 + rand() * 1.15
        const bx0 = cx + nx * side * off, bz0 = cz + nz * side * off
        if (bz0 > 10.2) continue // stay clear of main road kerb
        if (distToPath(bx0, bz0) < pathW / 2 + crown / 2 + 0.55) continue
        if (inPrad(bx0, bz0, crown / 2 + 0.55)) continue
        const roll = rand()
        const species = roll < 0.52 ? bushPalette[0] : roll < 0.72 ? bushPalette[1] : roll < 0.88 ? bushPalette[3] : bushPalette[2]
        beds.push({ species, x: bx0, y: g, z: bz0, height: 0.42 + rand() * 0.58, crown })
      }
    }
  }
  // A few irregular shrubs set cleanly outside the pradakshina perimeter (never on the loop).
  for (const [ox, oz, s, h, cr] of [
    [-8.6, -4.4, 'hedge', 0.72, 0.95], [-8.5, 3.6, 'croton', 0.58, 0.85], [-2.8, -6.5, 'bougainvillea', 0.92, 1.12],
    [4.4, 6.6, 'hedge', 0.64, 0.88], [8.8, 6.5, 'flower', 0.55, 0.82],
  ] as const) {
    beds.push({ species: s, x: x + ox, y: g, z: z + oz, height: h, crown: cr })
  }
}

const tiers = { count: 9, first: 8.4, depth: 1.35, rise: 0.32, from: Math.PI * 0.08, to: Math.PI * 0.92 }
const tierTop = (i: number) => 0.35 + i * tiers.rise
const stage = { x: 11, front: -6.5, back: -15.5, top: 1.12 }
const arc = (r: number, from = tiers.from, to = tiers.to, n = 24): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [Math.cos(a) * r, Math.sin(a) * r] })
/** The canopy from above: a straight front over the stage, and a back that curves round. */
const canopy: P2[] = [[-13.2, -6], [13.2, -6], [13.2, -10], [10.5, -14.8], [5.6, -18.2], [0, -19.4], [-5.6, -18.2], [-10.5, -14.8], [-13.2, -10]]
const canopyPosts: P2[] = [[-12.4, -6.8], [12.4, -6.8], [-10, -14.4], [10, -14.4], [-4, -18], [4, -18]]

/** Drawn with the stage to the north. Its yaw turns the seats to where they are on campus. */
export function openAirTheatre([x, z]: P2, { solid }: Sink) {
  for (let i = 0; i < tiers.count; i++) {
    const r0 = tiers.first + i * tiers.depth, r1 = r0 + tiers.depth, y = tierTop(i), shade = i % 2 ? stone : pale, base = i ? tierTop(i - 1) : 0.17
    // Only the last step shows its back. Each step's front faces the stage.
    solid.ring(x, z, y, r0, r1, tiers.from, tiers.to, shade, Surf.step, i === tiers.count - 1 ? y - 0.17 : 0)
    const front = arc(r0)
    front.slice(1).forEach((b, k) => {
      const a = front[k], l = r0
      solid.quad([x + a[0], base, z + a[1]], [x + b[0], base, z + b[1]], [x + b[0], y, z + b[1]], [x + a[0], y, z + a[1]], concrete, Surf.step, [-(a[0] + b[0]) / 2 / l, 0, -(a[1] + b[1]) / 2 / l], [0.75, 0.75, 1, 1])
    })
    for (const [t, side] of [[tiers.from, -1], [tiers.to, 1]] as const) {
      const c = Math.cos(t), s = Math.sin(t)
      solid.quad([x + c * r0, 0.17, z + s * r0], [x + c * r1, 0.17, z + s * r1], [x + c * r1, y, z + s * r1], [x + c * r0, y, z + s * r0], concrete, Surf.concrete, [-s * side, 0, c * side], [0.7, 0.7, 1, 1])
    }
  }
  solid.ring(x, z, 0.22, 0, tiers.first, 0, TAU, stone, Surf.paving)
  solid.box(x, 0.17, z + (stage.front + stage.back) / 2, stage.x * 2, stage.top - 0.17, stage.front - stage.back, pale, Surf.concrete)
  solid.box(x, stage.top, z + stage.back + 0.2, stage.x * 2, 5.6, 0.4, white, Surf.plaster)
  for (const [dx, dz] of canopyPosts) solid.box(x + dx, 0.17, z + dz, 0.36, 7, 0.36, white, Surf.metal)
  // A pale sheet roof, highest at the front.
  const height = (dz: number) => 7.2 + (dz + 19.4) * 0.09, at = ([dx, dz]: P2, lift = 0): V3 => [x + dx, height(dz) + lift, z + dz], sheet = rgb('#e4e2da')
  canopy.forEach((a, i) => {
    const b = canopy[(i + 1) % canopy.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: V3 = [(b[1] - a[1]) / l, 0, (a[0] - b[0]) / l]
    const out = n[0] * (a[0] + b[0]) + n[2] * (a[1] + b[1] + 24) < 0 ? -1 : 1
    solid.quad(at(a, -0.3), at(b, -0.3), at(b), at(a), white, Surf.metal, [n[0] * out, 0, n[2] * out])
    solid.quad(at([0, -12]), at(a), at(b), at([0, -12]), sheet, Surf.metal, [0, 0.996, -0.09])
    solid.quad(at([0, -12], -0.3), at(a, -0.3), at(b, -0.3), at([0, -12], -0.3), sheet, Surf.metal, [0, -1, 0], [0.6, 0.7, 0.7, 0.6])
  })
  for (let e = -10; e <= 10; e += 4) solid.quad(at([e - 0.07, -6.1], 0.04), at([e + 0.07, -6.1], 0.04), at([e * 0.8 + 0.07, -15], 0.04), at([e * 0.8 - 0.07, -15], 0.04), steel, Surf.metal, [0, 0.996, -0.09])
}
/** What people cannot walk through at the theatre, and the steps they can stand on. */
export function theatreFittings([x, z]: P2, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), place = (ring: P2[]): P2[] => [...ring, ring[0]].map(([dx, dz]) => [x + dx * c + dz * s, z - dx * s + dz * c])
  const outer = tiers.first + tiers.count * tiers.depth, post = ([dx, dz]: P2): P2[] => [[dx - 0.18, dz - 0.18], [dx + 0.18, dz - 0.18], [dx + 0.18, dz + 0.18], [dx - 0.18, dz + 0.18]]
  // The back and the raised ends of the seats drop to the ground, so they are walls.
  const end = (t: number): P2[] => { const r0 = tiers.first + tiers.depth, u: P2 = [Math.cos(t), Math.sin(t)], n: P2 = [-u[1] * 0.1, u[0] * 0.1]; return [[u[0] * r0 - n[0], u[1] * r0 - n[1]], [u[0] * outer - n[0], u[1] * outer - n[1]], [u[0] * outer + n[0], u[1] * outer + n[1]], [u[0] * r0 + n[0], u[1] * r0 + n[1]]] }
  return {
    solids: [[[-stage.x, stage.back], [stage.x, stage.back], [stage.x, stage.front], [-stage.x, stage.front]] as P2[], [...arc(outer - 0.1), ...arc(outer + 0.1).reverse()], end(tiers.from), end(tiers.to), ...canopyPosts.map(post)].map(place),
    floors: Array.from({ length: tiers.count }, (_, i) => ({ height: tierTop(i), polygons: [[place([...arc(tiers.first + i * tiers.depth), ...arc(tiers.first + (i + 1) * tiers.depth).reverse()])]] })),
  }
}

/** Kerbs: painted yellow and black along the main avenue, plain cast stone elsewhere. */
export function kerbs(roads: P2[][][], painted: (x: number, z: number) => boolean, solid: Mesher) {
  for (const polygon of roads) for (const ring of polygon) {
    let run = 0
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], l = Math.hypot(bx - ax, bz - az)
      if (l < 0.05) continue
      const paint = painted((ax + bx) / 2, (az + bz) / 2), parts = paint ? Math.max(1, Math.round(l / 1.1)) : Math.max(1, Math.ceil(l / 60))
      const yaw = -Math.atan2(bz - az, bx - ax)
      for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts
        const color = paint ? (Math.floor((run + t * l) / 1.1) % 2 ? yellow : black) : rgb('#a9a69c')
        solid.box(ax + (bx - ax) * t, 0.14, az + (bz - az) * t, l / parts + 0.02, paint ? 0.27 : 0.18, 0.17, color, Surf.concrete, yaw)
      }
      run += l
    }
  }
}

/** Tube lights under the shop roofs, for the night light map: offsets from each shop's position. */
export const shopLights: Record<string, P2[]> = {
  'rishabh-food-court': [[-4, 1.6], [0, 1.6], [4, 1.6], [-3, -2.2], [3, -2.2]],
  'ashwins-store': [[-4, -1.2], [-4, 1.2], [-0.9, 0]],
}

export interface LampPoint { x: number; z: number; yaw: number; tall: boolean }
export function lamp(solid: Mesher, { x, z, yaw, tall }: LampPoint) {
  if (tall) {
    solid.cylinder(x, 0.15, z, 0.11, 0.06, 8.2, 7, steel, Surf.metal, false)
    solid.cylinder(x, 0.15, z, 0.2, 0.2, 0.5, 8, concrete, Surf.concrete)
    const c = Math.cos(yaw), s = -Math.sin(yaw)
    solid.box(x + c * 0.75, 8.3, z + s * 0.75, 1.6, 0.07, 0.07, steel, Surf.metal, yaw)
    solid.box(x + c * 1.5, 8.22, z + s * 1.5, 0.75, 0.1, 0.28, rgb('#8c9296'), Surf.metal, yaw)
    solid.quad([x + c * 1.15 - s * 0.12, 8.21, z + s * 1.15 + c * 0.12], [x + c * 1.85 - s * 0.12, 8.21, z + s * 1.85 + c * 0.12], [x + c * 1.85 + s * 0.12, 8.21, z + s * 1.85 - c * 0.12], [x + c * 1.15 + s * 0.12, 8.21, z + s * 1.15 - c * 0.12], rgb('#ffe2ac'), Surf.glow, [0, -1, 0])
  } else {
    solid.cylinder(x, 0.15, z, 0.055, 0.045, 3.2, 6, black, Surf.metal, false)
    solid.cylinder(x, 3.35, z, 0.09, 0.2, 0.34, 8, rgb('#fff1cf'), Surf.glow)
    solid.cylinder(x, 3.69, z, 0.27, 0.05, 0.13, 8, black, Surf.metal)
  }
}

/** Cast-concrete ends with orange slats, as in the campus photographs. */
export function bench(solid: Mesher, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), slat = rgb('#c8512a')
  const p = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c]
  for (const e of [-0.72, 0.72]) { const a = p(e, 0), b = p(e, -0.24); solid.box(a[0], 0.17, a[1], 0.1, 0.42, 0.5, pale, Surf.concrete, yaw); solid.box(b[0], 0.55, b[1], 0.1, 0.52, 0.12, pale, Surf.concrete, yaw) }
  for (let i = 0; i < 4; i++) { const a = p(0, 0.19 - i * 0.125); solid.box(a[0], 0.6, a[1], 1.62, 0.04, 0.1, slat, Surf.wood, yaw, { bottom: true }) }
  for (let i = 0; i < 3; i++) { const a = p(0, -0.2 - i * 0.012); solid.box(a[0], 0.72 + i * 0.13, a[1], 1.62, 0.1, 0.035, slat, Surf.wood, yaw) }
}

/** A 12 m college coach with a glazed band. */
export function coach(solid: Mesher, glass: Mesher, x: number, z: number, yaw: number, body: V3 = rgb('#e9b51f')) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  solid.box(x, 0.62, z, 11, 0.95, 2.45, body, Surf.metal, yaw, { bottom: true })
  solid.box(x, 1.57, z, 10.9, 0.95, 2.34, rgb('#22252a'), Surf.metal, yaw)
  solid.box(x, 2.52, z, 11, 0.5, 2.45, body, Surf.metal, yaw)
  solid.box(x, 3.02, z, 10.6, 0.1, 2.2, white, Surf.metal, yaw)
  solid.box(x, 0.95, z, 11.03, 0.12, 2.48, rgb('#1c5fa0'), Surf.metal, yaw)
  for (const side of [-1, 1]) glass.quad(at(-5.2, 1.6, side * 1.19), at(5.2, 1.6, side * 1.19), at(5.2, 2.48, side * 1.19), at(-5.2, 2.48, side * 1.19), rgb('#1b242b'), 90 as 0, [s * side, 0, c * side], undefined, [0, 0, 1, 1])
  for (const end of [-1, 1]) glass.quad(at(end * 5.47, 1.45, -1.05), at(end * 5.47, 1.45, 1.05), at(end * 5.47, 2.6, 1.05), at(end * 5.47, 2.6, -1.05), rgb('#1b242b'), 80 as 0, [c * end, 0, -s * end], undefined, [0, 0, 1, 1])
  for (const lx of [-3.4, 3.5]) for (const side of [-1, 1]) wheel(solid, at(lx, 0.65, side * 1.12), yaw, 0.48, 0.28)
}
function wheel(solid: Mesher, [x, y, z]: V3, yaw: number, r: number, w: number, sides = 12) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (a: number, d: number, k = r): V3 => [x + Math.cos(a) * k * c + d * s, y + Math.sin(a) * k, z - Math.cos(a) * k * s + d * c]
  for (let i = 0; i < sides; i++) { const a = i / sides * TAU, b = (i + 1) / sides * TAU; solid.quad(at(a, -w / 2), at(b, -w / 2), at(b, w / 2), at(a, w / 2), black, Surf.concrete); for (const d of [-1, 1]) { solid.quad(at(a, d * w / 2, r * 0.55), at(a, d * w / 2), at(b, d * w / 2), at(b, d * w / 2, r * 0.55), black, Surf.concrete, [s * d, 0, c * d]); solid.quad(at(a, d * w / 2, 0), at(a, d * w / 2, r * 0.55), at(b, d * w / 2, r * 0.55), at(b, d * w / 2, 0), steel, Surf.metal, [s * d, 0, c * d]) } }
}
void hedge

/** What stands on the ground at the front of buildings: raised floors, planters and low garden walls. */
export interface Frontages {
  terraces: { id: string; ring: P2[]; rise: number; tone: 'slab' | 'granite' | 'concrete' }[]
  planters: { id: string; center?: P2; radius?: P2; ring?: P2[]; rise: number; band: 'pale' | 'granite'; plants: 'hedge' | 'cycad' | 'croton'; plantHeightM?: number }[]
  lowWalls: { id: string; line: P2[]; rise: number; blue?: boolean }[]
  /** Grass joints in circles and spokes round one point. */
  radialPaving: { center: P2; from: number; to: number; rings: number; spokes: number; within: P2[][] }[]
  /** Clipped rows along a line. People cannot walk through them. */
  hedges: { id: string; line: P2[]; heightM: number; plant?: 'croton' }[]
  /** A stone ball on a dish and a foot. */
  spheres: { id: string; at: P2; radius: number }[]
  boards: Board[]
  /** A sloping walk. `rise` is its height at each end, `rail` how far right of the middle a handrail stands. */
  ramps: { id: string; from: P2; to: P2; widthM: number; rise: [number, number]; rail?: number[] }[]
  bins: { id: string; at: P2; yaw: number; color: 'red' | 'green' }[]
}
const dish = (radius: number) => radius * 2.6
const planterRing = ({ center, radius, ring }: Frontages['planters'][number]): P2[] => ring ?? Array.from({ length: 24 }, (_, i): P2 => [center![0] + Math.cos(i * TAU / 24) * radius![0], center![1] + Math.sin(i * TAU / 24) * radius![1]])
const halfWall = 0.2
const closed = (ring: P2[]) => [...ring, ring[0]]
/** A point `t` of the way up a ramp and `across` metres right of its middle. */
const rampSpot = ({ from: [ax, az], to: [bx, bz] }: Frontages['ramps'][number]) => { const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; return (t: number, across: number): P2 => [ax + ux * l * t - uz * across, az + uz * l * t + ux * across] }
const boardPosts = ({ at: [x, z], yaw, width }: Board): [P2, P2] => { const d = width * 0.3; return [[x - Math.cos(yaw) * d, z + Math.sin(yaw) * d], [x + Math.cos(yaw) * d, z - Math.sin(yaw) * d]] }
/** Walk collisions and floor heights, from the same list the drawing uses. */
export function frontageFittings({ terraces, planters, lowWalls, hedges, spheres, boards, ramps, bins }: Frontages) {
  const solids = planters.map((p) => closed(planterRing(p)))
  for (const [line, half] of [...lowWalls.map(({ line }) => [line, halfWall] as const), ...hedges.map(({ line }) => [line, 0.4] as const)]) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * half, nz = (bx - ax) / l * half
    solids.push(closed([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]]))
  }
  for (const { at: [x, z], radius } of spheres) solids.push(closed(Array.from({ length: 16 }, (_, i): P2 => [x + Math.cos(i * TAU / 16) * dish(radius), z + Math.sin(i * TAU / 16) * dish(radius)])))
  for (const board of boards) { const [[ax, az], [bx, bz]] = boardPosts(board), [ux, uz] = [Math.cos(board.yaw) * 0.12, -Math.sin(board.yaw) * 0.12]; solids.push(closed([[ax - ux - uz, az - uz + ux], [bx + ux - uz, bz + uz + ux], [bx + ux + uz, bz + uz - ux], [ax - ux + uz, az - uz - ux]])) }
  for (const { at: [x, z] } of bins) solids.push(closed([[x - 0.32, z - 0.32], [x + 0.32, z - 0.32], [x + 0.32, z + 0.32], [x - 0.32, z + 0.32]]))
  const floors = terraces.map(({ ring, rise }) => ({ height: 0.17 + rise, polygons: [[ring]] as Polygon[] }))
  for (const ramp of ramps) {
    const { rise: [low, high], widthM, rail = [] } = ramp, spot = rampSpot(ramp), n = Math.max(1, Math.ceil(Math.abs(high - low) / 0.03))
    for (let i = 0; i < n; i++) floors.push({ height: 0.17 + low + (high - low) * (i + 0.5) / n, polygons: [[closed([spot(i / n, -widthM / 2), spot((i + 1) / n, -widthM / 2), spot((i + 1) / n, widthM / 2), spot(i / n, widthM / 2)])]] })
    for (const t of rail) solids.push(closed([spot(0, t - 0.05), spot(1, t - 0.05), spot(1, t + 0.05), spot(0, t + 0.05)]))
  }
  return { solids, floors }
}
const flatTop = (solid: Mesher, ring: P2[], y: number, color: V3, surf: number) => solid.polygon(ring, ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []), y, color, surf as 0)
const sides = (solid: Mesher, ring: P2[], low: number, high: number, color: V3, surf: number) => {
  const area = ring.reduce((sum, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return sum + ax * bz - bx * az }, 0)
  ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az) || 1, out = Math.sign(area); solid.quad([ax, low, az], [bx, low, bz], [bx, high, bz], [ax, high, az], color, surf as 0, [(bz - az) / l * out, 0, (ax - bx) / l * out], [0.85, 0.85, 1, 1]) })
}
const wallBlue = rgb('#9db8d6'), granite = rgb('#3b3c40'), coping = rgb('#cfc8b8')
export function frontages({ terraces, planters, lowWalls, radialPaving, hedges, spheres, boards, ramps, bins }: Frontages, sinkAt: (p: P2) => Sink) {
  const g = 0.17
  for (const { ring, rise, tone } of terraces) {
    const { solid } = sinkAt(ring[0]), edge = ring.slice(0, -1), color = { granite, slab: stone, concrete: rgb('#aeaca5') }[tone]
    flatTop(solid, edge, g + rise, color, tone === 'slab' ? Surf.paving : Surf.concrete)
    sides(solid, edge, g - 0.1, g + rise, color, Surf.concrete)
  }
  for (const planter of planters) {
    const ring = planterRing(planter), [cx, cz] = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length), { solid, beds } = sinkAt([cx, cz])
    const top = g + planter.rise, inner = ring.map(([x, z]): P2 => { const l = Math.hypot(x - cx, z - cz); return [x - (x - cx) / l * 0.24, z - (z - cz) / l * 0.24] }), stoneTone = planter.band === 'pale' ? coping : granite
    sides(solid, ring, g - 0.1, top, planter.band === 'pale' ? white : granite, Surf.concrete)
    ring.forEach((a, i) => { const k = (i + 1) % ring.length; solid.quad([a[0], top, a[1]], [ring[k][0], top, ring[k][1]], [inner[k][0], top, inner[k][1]], [inner[i][0], top, inner[i][1]], stoneTone, Surf.concrete, [0, 1, 0]) })
    flatTop(solid, inner, top - 0.05, soil, Surf.step)
    const xs = inner.map(([x]) => x), zs = inner.map(([, z]) => z), within = (x: number, z: number) => inner.reduce((hit, [bx, bz], i) => { const [ax, az] = inner[(i + inner.length - 1) % inner.length]; return (az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az) ? !hit : hit }, false)
    const gap = planter.plants === 'cycad' ? 1.15 : 0.62
    let n = 0
    for (let x = Math.min(...xs) + gap / 2; x < Math.max(...xs); x += gap) for (let z = Math.min(...zs) + gap / 2; z < Math.max(...zs); z += gap) if (within(x, z)) {
      n++
      const tall = planter.plantHeightM ?? 0.55
      beds.push(planter.plants === 'croton' ? { species: 'croton', x, y: top - 0.1, z, height: tall, crown: 1.05 } : planter.plants === 'cycad' ? { species: n % 3 ? 'cycad' : 'croton', x, y: top - 0.1, z, height: n % 3 ? 1 : 0.8, crown: n % 3 ? 1.5 : 1 } : { species: 'hedge', x, y: top - 0.1, z, height: tall, crown: 0.95 })
    }
  }
  for (const paving of radialPaving) grassJoints(sinkAt(paving.center), paving)
  for (const ramp of ramps) {
    const { rise: [low, high], widthM, rail = [] } = ramp, spot = rampSpot(ramp), { solid } = sinkAt(ramp.from), h = widthM / 2, grey = rgb('#aeaca5'), [a, b, c, d] = [spot(0, -h), spot(1, -h), spot(1, h), spot(0, h)], length = Math.hypot(ramp.to[0] - ramp.from[0], ramp.to[1] - ramp.from[1])
    solid.quad([a[0], g + low, a[1]], [b[0], g + high, b[1]], [c[0], g + high, c[1]], [d[0], g + low, d[1]], grey, Surf.concrete, [0, 1, 0])
    for (const [p, q, side] of [[a, b, -1], [d, c, 1]] as const) { const n = rampSpot(ramp)(0, side), o = rampSpot(ramp)(0, 0); solid.quad([p[0], g - 0.1, p[1]], [q[0], g - 0.1, q[1]], [q[0], g + high, q[1]], [p[0], g + low, p[1]], grey, Surf.concrete, [n[0] - o[0], 0, n[1] - o[1]], [0.85, 0.85, 1, 1]) }
    for (const t of rail) {
      const posts = Math.max(1, Math.round(length / 1.2)), at = (k: number, up: number): V3 => { const [x, z] = spot(k, t); return [x, g + low + (high - low) * k + up, z] }
      for (let i = 0; i <= posts; i++) { const [x, y, z] = at(i / posts, 0); solid.cylinder(x, y - 0.02, z, 0.022, 0.022, 0.92, 8, steel, Surf.metal) }
      for (const up of [0.5, 0.9]) for (const [dx, dy] of [[0.025, 0], [0, 0.025]] as const) { const [p, q] = [at(0, up), at(1, up)], s = spot(0, t + dx), o = spot(0, t), ox = s[0] - o[0], oz = s[1] - o[1]; solid.quad([p[0] - ox, p[1] - dy, p[2] - oz], [q[0] - ox, q[1] - dy, q[2] - oz], [q[0] + ox, q[1] + dy, q[2] + oz], [p[0] + ox, p[1] + dy, p[2] + oz], steel, Surf.metal); solid.quad([q[0] - ox, q[1] - dy, q[2] - oz], [p[0] - ox, p[1] - dy, p[2] - oz], [p[0] + ox, p[1] + dy, p[2] + oz], [q[0] + ox, q[1] + dy, q[2] + oz], steel, Surf.metal) }
    }
  }
  for (const { at, yaw, color } of bins) litterBin(sinkAt(at).solid, at, yaw, color)
  for (const { line, heightM, plant = 'hedge' } of hedges) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.62)), { beds } = sinkAt([ax, az])
    for (let k = 0; k <= n; k++) beds.push({ species: plant, x: ax + (bx - ax) * k / n, y: 0.12, z: az + (bz - az) * k / n, height: heightM, crown: 1 })
  }
  for (const { at: [x, z], radius: r } of spheres) {
    const { solid } = sinkAt([x, z]), wide = dish(r), sand = rgb('#a79b87')
    solid.cylinder(x, g - 0.05, z, r * 1.5, r * 0.75, 0.42, 14, sand, Surf.concrete)
    solid.cylinder(x, g + 0.35, z, r * 1.1, wide, 0.2, 22, sand, Surf.concrete, false)
    solid.cylinder(x, g + 0.55, z, wide, wide, 0.07, 22, sand, Surf.concrete)
    const cy = g + 0.6 + r * 0.9, at = (i: number, j: number): V3 => { const a = i * TAU / 24, b = j * Math.PI / 14; return [x + Math.cos(a) * Math.sin(b) * r, cy + Math.cos(b) * r, z + Math.sin(a) * Math.sin(b) * r] }
    for (let i = 0; i < 24; i++) for (let j = 0; j < 13; j++) { const a = (i + 0.5) * TAU / 24, b = (j + 0.5) * Math.PI / 14; solid.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), sand, Surf.concrete, [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]) }
  }
  for (const board of boards) {
    const { at: [x, z], yaw, width, height, low, shows } = board, { solid } = sinkAt([x, z]), thick = shows === 'map' ? 0.28 : 0.08, back = -thick / 2 - 0.012, body = shows === 'map' ? white : rgb('#1f62c0')
    for (const [px, pz] of boardPosts(board)) solid.cylinder(px, 0.1, pz, shows === 'map' ? 0.085 : 0.05, shows === 'map' ? 0.085 : 0.05, g + low, 10, body, Surf.metal)
    solid.box(x + Math.sin(yaw) * back, g + low, z + Math.cos(yaw) * back, width + 0.06, height + 0.06, thick, body, Surf.metal, yaw, { bottom: true })
  }
  for (const { line, rise, blue } of lowWalls) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), yaw = -Math.atan2(bz - az, bx - ax), x = (ax + bx) / 2, z = (az + bz) / 2, { solid } = sinkAt([x, z])
    solid.box(x, 0.1, z, l + halfWall * 1.2, g + rise - 0.17, halfWall * 2, blue ? wallBlue : white, Surf.plaster, yaw)
    solid.box(x, g + rise - 0.07, z, l + halfWall * 1.6, 0.07, halfWall * 2 + 0.1, coping, Surf.concrete, yaw, { bottom: true })
  }
}
/** A plastic bin with a rounded lid. */
export function litterBin(solid: Mesher, [x, z]: P2, yaw: number, color: 'red' | 'green', floor = 0.17) {
  const body = rgb(color === 'red' ? '#b8323c' : '#2f7d46'), c = Math.cos(yaw), s = Math.sin(yaw), put = (dx: number, dz: number): P2 => [x + dx * c + dz * s, z - dx * s + dz * c]
  solid.box(x, floor, z, 0.5, 0.72, 0.5, body, Surf.metal, yaw)
  solid.box(x, floor + 0.72, z, 0.53, 0.06, 0.53, rgb('#26282b'), Surf.metal, yaw)
  const lid = (a: number): [number, number] => [-Math.cos(a) * 0.29, floor + 0.76 + Math.sin(a) * 0.26], n = 8
  for (let i = 0; i < n; i++) {
    const [d0, y0] = lid(i / n * Math.PI), [d1, y1] = lid((i + 1) / n * Math.PI), at = (dx: number, y: number, d: number): V3 => { const [px, pz] = put(dx, d); return [px, y, pz] }, m = (i + 0.5) / n * Math.PI, [ox, oz] = put(0, -Math.cos(m))
    if (i !== n - 2) solid.quad(at(-0.27, y0, d0), at(0.27, y0, d0), at(0.27, y1, d1), at(-0.27, y1, d1), body, Surf.metal, [ox - x, Math.sin(m), oz - z])
    for (const side of [-0.27, 0.27]) { const [nx, nz] = put(side, 0); solid.quad(at(side, floor + 0.76, d0), at(side, floor + 0.76, d1), at(side, y1, d1), at(side, y0, d0), body, Surf.metal, [(nx - x) / 0.27, 0, (nz - z) / 0.27]) }
  }
}
/** Thin green lines a hair above the paving, broken off at its edge. */
function grassJoints({ solid }: Sink, { center: [cx, cz], from, to, rings, spokes, within }: Frontages['radialPaving'][number]) {
  const inside = (x: number, z: number) => within.some((ring) => ring.reduce((hit, [bx, bz], i) => { const [ax, az] = ring[(i + ring.length - 1) % ring.length]; return (az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az) ? !hit : hit }, false))
  const y = 0.235, half = 0.045, grass = rgb('#6d7a45')
  const piece = (ax: number, az: number, bx: number, bz: number) => {
    if (!inside(ax, az) || !inside(bx, bz)) return
    const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * half, nz = (bx - ax) / l * half
    solid.quad([ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz], grass, Surf.concrete, [0, 1, 0])
  }
  for (let r = from; r <= to; r += rings) { const n = Math.ceil(r * 7); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; piece(cx + Math.cos(a) * r, cz + Math.sin(a) * r, cx + Math.cos(b) * r, cz + Math.sin(b) * r) } }
  for (let k = 0; k < spokes; k++) { const c = Math.cos(k / spokes * TAU), s = Math.sin(k / spokes * TAU); for (let r = from; r < to; r += 0.5) piece(cx + c * r, cz + s * r, cx + c * (r + 0.5), cz + s * (r + 0.5)) }
}
/** Bougainvillea spilling over the edge of the Administrative Block's roof and out of its open well. */
export const adminFlowers: [P2, number, number][] = [[[-66.6, 28], 1.5, 2.6], [[-66.5, 31], 1.7, 3], [[-66.4, 34.2], 1.3, 2.4], [[-99.5, 66.4], 1.5, 2.8], [[-97.2, 66.4], 1.2, 2.3], [[-79, 45], 2.2, 4], [[-81.5, 47.6], 1.8, 3.4], [[-85.6, 46.8], 1.7, 3], [[-83.5, 45], 1.4, 2.6], [[-79.2, 48], 1.6, 3]]
