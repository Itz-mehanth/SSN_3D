import { Mesher, Surf, rgb, type V3 } from './mesher'
import { raise, type P2, type Sign } from './architecture'

const stone = rgb('#b9b3a6'), pale = rgb('#d8d4c9'), concrete = rgb('#c4c1b8'), white = rgb('#f2f0ea'), red = rgb('#b0503f')
const hedge = rgb('#3c5a22'), soil = rgb('#5a4028'), green = rgb('#1f6a4a'), yellow = rgb('#e8b723'), black = rgb('#1b1c1d'), steel = rgb('#c3c8cb'), slate = rgb('#6f8295')
const TAU = Math.PI * 2

/** Plants the landmark builders ask the foliage system to grow. */
export interface Bed { species: 'hedge' | 'bougainvillea' | 'flower' | 'croton' | 'cycad' | 'fan'; x: number; y: number; z: number; height: number; crown: number }
export interface Sink { solid: Mesher; glass: Mesher; signs: Sign[]; beds: Bed[] }

/** Terrace radii and rises must match `walkHeight` in drive-scene.tsx, so feet land on the steps. */
export const terraceRadii = [27, 26.35, 25.7, 25.05, 24.4, 23.75, 20.8, 20.15, 19.5, 18.85, 18.2, 17.55, 14.5, 13.85, 13.2, 12.55, 11.9, 11.25]
export const terraceHeight = (i: number) => 0.17 + (i === 0 ? 0.18 : 0.34 + (i - 1) * 0.16)

export function clockTower([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink
  solid.ring(x, z, 0.215, 27, 31.4, 0, TAU, red, Surf.paving)
  solid.ring(x, z, 0.24, 31.4, 31.75, 0, TAU, pale, Surf.concrete, 0.12)
  terraceRadii.forEach((r, i) => solid.ring(x, z, terraceHeight(i), terraceRadii[i + 1] ?? 5.2, r, 0, TAU, i % 2 ? stone : pale, Surf.step, i ? 0.16 : 0.18))
  const top = terraceHeight(terraceRadii.length - 1)
  // Three tiers of clipped hedge arcs, open on the four approaches.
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
  // Reflecting pool and the curved fins that cup the base of the shaft.
  solid.ring(x, z, top + 0.42, 5.7, 6.2, 0, TAU, pale, Surf.concrete, 0.42)
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * TAU, b = (i + 1) / 48 * TAU, m = (a + b) / 2
    solid.quad([x + Math.cos(a) * 5.7, top, z + Math.sin(a) * 5.7], [x + Math.cos(b) * 5.7, top, z + Math.sin(b) * 5.7], [x + Math.cos(b) * 5.7, top + 0.42, z + Math.sin(b) * 5.7], [x + Math.cos(a) * 5.7, top + 0.42, z + Math.sin(a) * 5.7], pale, Surf.concrete, [-Math.cos(m), 0, -Math.sin(m)])
  }
  const shaft = 21, profile = (t: number) => 1 + 1.15 * Math.pow(1 - Math.min(1, t / 0.2), 2.2)
  for (const s of [-1, 1]) {
    // Two tall concrete blades cupped around a lit slot that looks straight down the promenade.
    const rows = 20, outline: [number, number][] = [[-1.5, 0.24], [-1.62, 1.02], [-1.12, 1.34], [0, 1.44], [1.12, 1.34], [1.62, 1.02], [1.5, 0.24]]
    const at = (t: number, k: number): V3 => { const f = profile(t); return [x + outline[k][0] * f, top + t * shaft, z + s * (0.24 + (outline[k][1] - 0.24) * f)] }
    for (let i = 0; i < rows; i++) for (let k = 0; k < outline.length - 1; k++) {
      const [ax, az] = outline[k], [bx, bz] = outline[k + 1], l = Math.hypot(bx - ax, bz - az), n: V3 = [-(bz - az) / l * 1, 0, (bx - ax) / l * s]
      const t0 = i / rows, t1 = (i + 1) / rows, lean = t0 < 0.2 ? 0.3 : 0, q = Math.hypot(n[0], lean, n[2])
      solid.quad(at(t0, k), at(t0, k + 1), at(t1, k + 1), at(t1, k), pale, Surf.plaster, [n[0] / q, lean / q, n[2] / q], t0 === 0 ? [0.7, 0.7, 1, 1] : undefined)
    }
    const f0 = profile(0)
    solid.quad([x - 1.5 * f0, top, z + s * 0.24], [x + 1.5 * f0, top, z + s * 0.24], [x + 1.5, top + shaft, z + s * 0.24], [x - 1.5, top + shaft, z + s * 0.24], concrete, Surf.plaster, [0, 0, -s], [0.5, 0.5, 0.75, 0.75])
    for (let k = 0; k < outline.length - 1; k++) solid.tri([x, top + shaft, z + s * 0.24], at(1, k), at(1, k + 1), pale, Surf.concrete, true)
  }
  solid.box(x, top, z, 0.16, shaft - 0.4, 0.16, rgb('#ffe3a6'), Surf.glow)
  solid.box(x, top + shaft * 0.8, z, 1.9, 3, 0.5, rgb('#3a3d42'), Surf.metal)
  // Clock faces near the crown.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cx = x + dx * 1.64, cz = z + dz * 1.5, y = top + shaft * 0.87, n: V3 = [dx, 0, dz], u: V3 = [-dz, 0, dx]
    const disc = (r: number, d: number, color: V3, surf: typeof Surf.metal | typeof Surf.glow) => { for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU; const p = (t: number): V3 => [cx + dx * d + u[0] * Math.cos(t) * r, y + Math.sin(t) * r, cz + dz * d + u[2] * Math.cos(t) * r]; const o: V3 = [cx + dx * d, y, cz + dz * d]; solid.quad(o, p(a), p(b), o, color, surf, n) } }
    disc(0.92, 0, black, Surf.metal); disc(0.82, 0.02, rgb('#f7f3e4'), Surf.glow)
    const hand = (angle: number, l: number, w: number) => { const c = Math.cos(angle), s = Math.sin(angle), p = (a: number, b: number): V3 => [cx + dx * 0.04 + u[0] * (c * a - s * b), y + s * a + c * b, cz + dz * 0.04 + u[2] * (c * a - s * b)]; solid.quad(p(-0.08, -w), p(l, -w), p(l, w), p(-0.08, w), black, Surf.metal, n) }
    hand(0.95, 0.42, 0.045); hand(-0.42, 0.66, 0.03)
  }
}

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

/** Low white library pavilion with a deep verandah, laid out on its existing collision boxes. */
export function centralLibrary([x, z]: P2, sink: Sink) {
  const { solid, glass, signs } = sink
  const block = (id: string, x0: number, x1: number, z0: number, z1: number, floors: number, name?: string) => raise(
    { id, style: 'academic', floors, solar: true, name, polygons: [[[[x + x0, z + z0], [x + x1, z + z0], [x + x1, z + z1], [x + x0, z + z1], [x + x0, z + z0]]]] },
    solid, glass, signs, (w) => w.n[1] * 10 + w.length * 0.01)
  block('library-hall', -21, -1, -10, 5, 1)
  block('library-stack', -1, 21, -13, 21, 2)
  // Covered entry leading to the CSE walk.
  solid.box(x - 11, 3.3, z + 7.6, 18.5, 0.32, 5.6, white, Surf.concrete, 0, { bottom: true })
  for (let i = 0; i < 5; i++) solid.box(x - 19 + i * 4, 0.17, z + 9.8, 0.42, 3.15, 0.42, white, Surf.plaster)
  solid.box(x - 11, 0.2, z + 7.5, 20, 0.19, 5, stone, Surf.paving)
  signs.push({ text: 'CENTRAL LIBRARY', position: [x - 11, 3.95, z + 10.45], yaw: 0, width: 9, height: 0.75, color: '#1e2a44' })
}

export function metroCafe([x, z]: P2, sink: Sink) {
  const { solid, signs, glass } = sink
  solid.box(x, 0.17, z - 1.4, 11, 3, 4, rgb('#2c2f33'), Surf.metal)
  solid.box(x, 3.2, z + 0.8, 11.8, 0.16, 9, rgb('#3a3f45'), Surf.metal, 0, { bottom: true })
  for (const e of [-5.5, 0, 5.5]) solid.box(x + e, 0.17, z + 5, 0.14, 3.05, 0.14, black, Surf.metal)
  solid.box(x, 0.17, z + 0.9, 9, 1.05, 0.5, rgb('#d9d2c3'), Surf.brick)
  glass.quad([x - 4.4, 1.3, z + 0.62], [x + 4.4, 1.3, z + 0.62], [x + 4.4, 2.4, z + 0.62], [x - 4.4, 2.4, z + 0.62], rgb('#5a4630'), 200 as 0, [0, 0, 1], [1, 1, 1, 1], [0, 0, 1, 1])
  signs.push({ text: 'METRO CAFE', position: [x, 2.8, z + 5.32], yaw: 0, width: 5, height: 0.7, color: '#ffffff' })
  for (let i = 0; i < 6; i++) { const cx = x - 4.4 + (i % 3) * 4.2, cz = z + 3 + Math.floor(i / 3) * 3.4; solid.cylinder(cx, 0.17, cz, 0.05, 0.05, 0.7, 6, black, Surf.metal, false); solid.cylinder(cx, 0.86, cz, 0.42, 0.42, 0.04, 12, rgb('#d8d2c4'), Surf.metal); for (const e of [-0.75, 0.75]) { solid.box(cx + e, 0.55, cz, 0.42, 0.05, 0.42, i % 2 ? rgb('#d24a2c') : yellow, Surf.metal, 0, { bottom: true }); solid.box(cx + e * 1.25, 0.58, cz, 0.05, 0.45, 0.42, i % 2 ? rgb('#d24a2c') : yellow, Surf.metal); for (const f of [-0.16, 0.16]) solid.box(cx + e + f, 0.17, cz, 0.04, 0.4, 0.34, black, Surf.metal) } }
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

export function openAirTheatre(center: P2, radius: number, sink: Sink) {
  const { solid } = sink, [x, z] = center
  for (let i = 0; i < 9; i++) solid.ring(x, z, 0.35 + i * 0.32, 8.4 + i * 1.35, 9.75 + i * 1.35, Math.PI * 0.08, Math.PI * 0.92, i % 2 ? stone : pale, Surf.step, 0.34)
  for (let i = 0; i < 9; i++) solid.ring(x, z, 0.35 + i * 0.32, 8.4 + i * 1.35, 8.42 + i * 1.35, Math.PI * 0.08, Math.PI * 0.92, concrete, Surf.step)
  solid.ring(x, z, 0.22, 0, 8.4, 0, TAU, stone, Surf.paving)
  solid.box(x, 0.17, z - 10.5, 17, 0.95, 8, pale, Surf.concrete)
  for (const e of [-7.6, 7.6]) solid.box(x + e, 1.1, z - 11.5, 1.1, 6, 6, white, Surf.plaster)
  solid.box(x, 1.1, z - 14.2, 16.4, 6, 0.4, white, Surf.plaster)
  solid.box(x, 7.1, z - 10.8, 18, 0.4, 7.6, white, Surf.concrete, 0, { bottom: true })
  void radius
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
