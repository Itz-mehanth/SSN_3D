import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher.ts'
import { fountainStone } from './fountain-stone.ts'
import { cap, raise, type P2, type Sign, type StyledBuilding } from './architecture.ts'
import type { Roofwork } from './roofs.ts'

const stone = rgb('#b9b3a6'), pale = rgb('#d8d4c9'), concrete = rgb('#c4c1b8'), white = rgb('#f2f0ea'), red = rgb('#b0503f')
const hedge = rgb('#3c5a22'), soil = rgb('#5a4028'), green = rgb('#1f6a4a'), yellow = rgb('#e8b723'), black = rgb('#1b1c1d'), steel = rgb('#c3c8cb'), slate = rgb('#6f8295')
const granite = rgb('#8d9493'), buff = rgb('#c9a56c')
const TAU = Math.PI * 2

/** Plants the landmark builders ask the foliage system to grow. */
export interface Bed { species: 'hedge' | 'bougainvillea' | 'flower' | 'croton' | 'cycad' | 'fan' | 'bedding' | 'scrub' | 'golden' | 'areca'; x: number; y: number; z: number; height: number; crown: number; yaw?: number }
/** `paint` takes what lies flat on a road, drawn so that the road never covers it. */
export interface Sink { solid: Mesher; glass: Mesher; signs: Sign[]; beds: Bed[]; paint?: Mesher }

export { clockTower, plazaHeight, plazaRadius, towerShaft, towerSolids, towerWalls, walkRadius, walkTile } from './clock-tower.ts'
export { vinayakarTemple } from './vinayakar-temple.ts'
export { cafeLamps, courtLamps, courtRoom, foodCourt, kiosk, metroCafe } from './food-places.ts'

/** The lit board over the fountain garden's north entry, facing the car park. `out` is its face, from the middle of the fountain. */
export const welcomeBoard = { text: 'Welcome to SSN College of Engineering', width: 2.3, height: 0.42, y: 2.56, out: 11.86 }

/** Water Fountain garden, after photographs of it: column ring and hedge arcs share the walk-collision dimensions. */
export function fountainGarden([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink, g = 0.2, slab = rgb('#a4937c'), kerb = rgb('#cbdbe6'), rail = rgb('#1c8272'), block = rgb('#cfcfc6')
  const at = (a: number, r: number, y: number): V3 => [x + Math.cos(a) * r, y, z + Math.sin(a) * r]
  // One row of long slabs points at the basin; grass grows in the joints. Under the wall the ground is damp and dark.
  solid.ring(x, z, g + 0.004, 3.66, 3.9, 0, TAU, rgb('#5d5f45'), Surf.step)
  for (let i = 0; i < 44; i++) {
    const a0 = (i + 0.045) / 44 * TAU, a1 = (i + 0.955) / 44 * TAU, m = (a0 + a1) / 2, tone = 0.86 + ((i * 0.618) % 1) * 0.14
    solid.quad(at(a0, 3.8, g + 0.022), at(a1, 3.8, g + 0.022), at(a1, 5.28, g + 0.022), at(a0, 5.28, g + 0.022), slab, Surf.concrete, [0, 1, 0], [tone * 0.72, tone * 0.72, tone, tone])
    solid.quad(at(a0, 5.28, g - 0.03), at(a1, 5.28, g - 0.03), at(a1, 5.28, g + 0.022), at(a0, 5.28, g + 0.022), slab, Surf.concrete, [Math.cos(m), 0, Math.sin(m)], [0.6, 0.6, 0.85, 0.85])
  }
  solid.ring(x, z, g + 0.02, 10.2, 12.75, 0, TAU, stone, Surf.paving)
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a)
    for (let t = 5.68; t < 13.6; t += 0.72) solid.box(x + dx * t, g - 0.04, z + dz * t, 0.66, 0.075, 2.2, slab, Surf.concrete, -a)
    // Whitewashed kerbs, pale blue in the shade, along each path and round the front of the beds.
    for (const side of [-1, 1]) for (const [from, to] of [[5.45, 10.15], [12.8, 13.6]]) {
      const l = to - from, t = from + l / 2, px = x + dx * t - dz * side * 1.24, pz = z + dz * t + dx * side * 1.24
      solid.box(px, g - 0.03, pz, l, 0.13, 0.12, kerb, Surf.concrete, -a, { ao: 0.7 })
      solid.box(px, g + 0.1, pz, l, 0.022, 0.08, kerb, Surf.concrete, -a)
    }
    for (let i = 0; i < 12; i++) {
      const s0 = a + 0.235 + (Math.PI / 2 - 0.47) * i / 12, s1 = a + 0.235 + (Math.PI / 2 - 0.47) * (i + 1) / 12, m = (s0 + s1) / 2
      solid.quad(at(s0, 5.34, g + 0.115), at(s1, 5.34, g + 0.115), at(s1, 5.46, g + 0.115), at(s0, 5.46, g + 0.115), kerb, Surf.concrete, [0, 1, 0])
      solid.quad(at(s0, 5.34, g - 0.03), at(s1, 5.34, g - 0.03), at(s1, 5.34, g + 0.115), at(s0, 5.34, g + 0.115), kerb, Surf.concrete, [-Math.cos(m), 0, -Math.sin(m)], [0.65, 0.65, 0.95, 0.95])
    }
  }
  // The welcome board hangs between the two pillars of the north entry. `world.tsx` draws its lit face.
  const { width, height, y: middle, out } = welcomeBoard
  solid.box(x, middle - height / 2 - 0.05, z - out + 0.09, width + 0.1, height + 0.1, 0.12, rgb('#17181b'), Surf.metal, 0, { bottom: true })
  for (const side of [-0.8, 0.8]) solid.box(x + side, middle + height / 2, z - out + 0.07, 0.04, 3.1 - middle - height / 2, 0.04, rgb('#2a2c2f'), Surf.metal)
  fountainStone(x, z, solid)
  // Pale stone-block pillars on a plinth, each with a small lamp facing the water.
  for (let k = 0; k < 24; k++) {
    const a = (7.5 + k * 15) * Math.PI / 180, cx = x + Math.cos(a) * 11.55, cz = z + Math.sin(a) * 11.55, [lx, , lz] = at(a, 11.27, 0)
    solid.box(cx, 0.1, cz, 0.5, 0.2, 0.5, pale, Surf.concrete, -a, { ao: 0.6 })
    solid.box(cx, 0.3, cz, 0.42, 2.62, 0.42, block, Surf.brick, -a)
    solid.box(cx, 2.92, cz, 0.52, 0.1, 0.52, pale, Surf.concrete, -a, { bottom: true })
    solid.box(lx, 2.2, lz, 0.09, 0.2, 0.11, rgb('#e9fff4'), Surf.glow, -a, { bottom: true })
    solid.box(lx, 2.4, lz, 0.15, 0.035, 0.17, black, Surf.metal, -a, { bottom: true })
    solid.box(lx, 2.17, lz, 0.12, 0.03, 0.14, black, Surf.metal, -a, { bottom: true })
  }
  // Slim green rails carry the flowers. Every photograph shows an open ring, so there are no roofs over the entries.
  for (const r of [10.55, 11.55, 12.55]) solid.ring(x, z, 3.1, r - 0.05, r + 0.05, 0, TAU, rail, Surf.metal, 0.12)
  for (const r of [10.5, 12.5]) for (let i = 0; i < 72; i++) {
    const a = i / 72 * TAU, b = (i + 1) / 72 * TAU, m = (a + b) / 2
    solid.quad(at(a, r, 2.98), at(b, r, 2.98), at(b, r, 3.1), at(a, r, 3.1), rail, Surf.metal, [-Math.cos(m), 0, -Math.sin(m)])
  }
  for (let k = 0; k < 72; k++) { const a = k / 72 * TAU, [bx, , bz] = at(a, 11.55, 0); solid.box(bx, 3.1, bz, 2.5, 0.07, 0.05, rail, Surf.metal, -a, { bottom: true }) }
  // One unbroken mass of bougainvillea, heaped along the middle and hanging over both edges, thicker in places.
  for (const [r, count, low, tall, wide] of [[11.5, 64, 3.0, 1.5, 2.6], [10.65, 56, 2.86, 1.15, 2.0], [12.5, 64, 2.86, 1.15, 2.0], [9.95, 48, 2.72, 0.86, 1.6], [13.15, 58, 2.72, 0.86, 1.6]]) for (let k = 0; k < count; k++) {
    const odd = (n: number) => { const s = Math.sin(k * 12.9898 + n * 78.233 + r * 3.1) * 43758.5453; return s - Math.floor(s) }, a = (k + odd(1) * 0.8) / count * TAU, swell = 1 + 0.11 * Math.sin(a * 5 + 0.7) + 0.08 * Math.sin(a * 11 + 2) + odd(2) * 0.16, [bx, , bz] = at(a, r + (odd(3) - 0.5) * 0.3, 0)
    beds.push({ species: 'bougainvillea', x: bx, y: low + (odd(4) - 0.5) * 0.24, z: bz, height: tall * swell, crown: wide * (0.85 + odd(5) * 0.35) })
  }
  for (const [r0, r1, gap, h] of [[5.5, 6.2, 0.23, 0.5], [9.3, 10, 0.14, 0.62], [12.9, 13.6, 0.105, 0.72]]) for (let q = 0; q < 4; q++) {
    const a0 = q * Math.PI / 2 + gap, a1 = (q + 1) * Math.PI / 2 - gap
    for (let k = 0, rm = (r0 + r1) / 2, runs = Math.round((a1 - a0) * rm / 0.82); k <= runs; k++) { const a = a0 + (a1 - a0) * k / runs; beds.push({ species: r0 < 6 ? 'golden' : 'hedge', x: x + Math.cos(a) * rm, y: g, z: z + Math.sin(a) * rm, height: h, crown: 0.96, yaw: Math.PI / 2 - a }) }
    for (let k = 0; k < 34; k++) { const t = (k * 0.618) % 1, a = a0 + (a1 - a0) * t, low = k % 2 === 1, odd = (k * 0.37) % 1, r = low ? 6.75 + odd * 0.85 : 8.05 + odd * 0.75; beds.push({ species: low ? 'bedding' : Math.sin(t * 9 + q * 2) > -0.2 ? 'flower' : 'croton', x: x + Math.cos(a) * r, y: g, z: z + Math.sin(a) * r, height: low ? 0.3 + odd * 0.1 : 0.66 + odd * 0.28, crown: low ? 0.6 : 0.95 + ((k * 0.29) % 1) * 0.35 }) }
  }
}

/**
 * The OMR gate, from the photograph on the college's own site: two pairs of granite plates that
 * read as an M, canopies hung from leaning masts, slatted gates, and the name wall behind its island.
 * Solid parts stand on the mapped collision rectangles, so both lanes stay open.
 */
export function mainGate([x, z]: P2, yaw: number, sink: Sink) {
  const { solid, signs, beds, paint = solid } = sink, c = Math.cos(yaw), s = Math.sin(yaw)
  const p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const n = (nx: number, ny: number, nz: number): V3 => [nx * c + nz * s, ny, -nx * s + nz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.plaster) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw, { bottom: true }) }
  /** A plate cut from convex pieces drawn face on; `rim` is the outline that gets edges. */
  const plate = (pieces: [number, number][][], rim: [number, number][], lz: number, depth: number, color: V3, surf: SurfId) => {
    for (const d of [-1, 1]) for (const q of pieces) for (let i = 1; i < q.length - 1; i++) {
      const at = (k: number) => p(q[k][0], q[k][1], lz + d * depth / 2)
      solid.quad(at(0), at(i), at(i + 1), at(i + 1), color, surf, n(0, 0, d))
    }
    const area = rim.reduce((t, a, i) => { const b = rim[(i + 1) % rim.length]; return t + a[0] * b[1] - b[0] * a[1] }, 0), turn = Math.sign(area)
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      solid.quad(p(a[0], a[1], lz - depth / 2), p(b[0], b[1], lz - depth / 2), p(b[0], b[1], lz + depth / 2), p(a[0], a[1], lz + depth / 2), color, surf, n((b[1] - a[1]) / l * turn, -(b[0] - a[0]) / l * turn, 0))
    })
  }
  const g = 0.17, high = 6.7, lean = (y: number) => 5 - (y - g) / (high - g) * 3.7
  for (const side of [-1, 1]) {
    const m = (...q: [number, number][]) => q.map(([a, b]): [number, number] => [a * side, b])
    // Front plate: upright outside, sloping down to the middle, with a doorway cut under the slope.
    const slant = (y: number) => 7 - lean(y), door = 3.3
    plate([m([7, g], [6, g], [6, door], [7, door]), m([slant(g) + 2.6, g], [slant(g), g], [slant(door), door], [slant(door) + 2.1, door]), m([7, door], [slant(door), door], [slant(high), high], [7, high])],
      m([7, g], [6, g], [6, door], [slant(door) + 2.1, door], [slant(g) + 2.6, g], [slant(g), g], [slant(high), high], [7, high]), 0.5, 0.9, granite, Surf.stone)
    // Rear plate: upright inside, sloping away, so the four together read as an M.
    const back = (y: number) => 1.2 + lean(y)
    plate([m([1.2, g], [back(g), g], [back(high), high], [1.2, high])], m([1.2, g], [back(g), g], [back(high), high], [1.2, high]), -3.4, 0.8, granite, Surf.stone)
    box(3.5 * side, g, -1.5, 2.2, 4.4, 2.8, white)

    // Canopy: thick panelled edge, rising a little towards the road's centre line.
    const inner = 4.2, outer = 21, y0 = 8.3, y1 = 7.6, t = 0.95
    const edge = (lx: number) => y0 + (y1 - y0) * (lx - inner) / (outer - inner)
    const top = (lx: number, lz: number) => p(lx * side, edge(lx) + t, lz), low = (lx: number, lz: number) => p(lx * side, edge(lx), lz)
    solid.quad(top(inner, -6.2), top(outer, -6.2), top(outer, 4), top(inner, 4), rgb('#d6cfb2'), Surf.metal, [0, 1, 0])
    solid.quad(low(inner, -6.2), low(outer, -6.2), low(outer, 4), low(inner, 4), rgb('#b9b08a'), Surf.metal, [0, -1, 0], [0.8, 0.8, 0.8, 0.8])
    for (const lz of [-6.2, 4]) {
      solid.quad(low(inner, lz), low(outer, lz), top(outer, lz), top(inner, lz), rgb('#5d6469'), Surf.metal, n(0, 0, Math.sign(lz)))
      for (let k = 1; k < 12; k++) { const lx = inner + (outer - inner) * k / 12, d = lz + Math.sign(lz) * 0.012; solid.quad(low(lx - 0.02, d), low(lx + 0.02, d), top(lx + 0.02, d), top(lx - 0.02, d), slate, Surf.plaster, n(0, 0, Math.sign(lz))) }
    }
    for (const lx of [inner, outer]) solid.quad(low(lx, -6.2), low(lx, 4), top(lx, 4), top(lx, -6.2), rgb('#5d6469'), Surf.metal, n(lx === inner ? -side : side, 0, 0))

    // Leaning box masts through the canopy, stayed above and braced below.
    for (const [lz, tall] of [[1.4, 13.4], [-3.8, 12.6]] as const) {
      const at = (y: number) => 17 + (y - g) / (13.4 - g) * 3.1, h = 0.42
      const mast = m([at(g) - h, g], [at(g) + h, g], [at(tall) + h * 0.7, tall], [at(tall) - h * 0.7, tall])
      plate([mast], mast, lz, 0.7, white, Surf.plaster)
      strut(solid, p(at(tall - 0.9) * side, tall - 0.9, lz), p(9.4 * side, edge(9.4) + t, lz), 0.1, white)
      strut(solid, p(at(tall - 1.8) * side, tall - 1.8, lz), p(13.2 * side, edge(13.2) + t, lz), 0.07, steel)
      strut(solid, p(at(5.2) * side, 5.2, lz), p(11.6 * side, edge(11.6), lz), 0.1, white)
      box(17 * side, g, lz, 1.7, 0.25, 1.3, pale, Surf.concrete)
    }
    // Slatted gates, standing open along the lane.
    for (const lx of [7.7, 15.9]) {
      for (const lz of [-4.4, -8.2]) box(lx * side, g, lz, 0.14, 1.95, 0.14, slate, Surf.metal)
      for (let k = 0; k < 7; k++) box(lx * side, 0.4 + k * 0.24, -6.3, 0.05, 0.17, 3.7, white, Surf.metal)
    }
    // Guard cabin and its granite wedge outside the masts.
    box(20.6 * side, g, -3.2, 3.2, 3, 4, white); box(20.6 * side, 3.17, -3.2, 3.8, 0.2, 4.6, pale, Surf.concrete)
    const wedge = m([18.6, g], [21.4, g], [21.4, 4.1], [19.6, 4.1])
    plate([wedge], wedge, 0.2, 0.7, granite, Surf.stone)
    // Buff paving with red bands, spread in front of each lane.
    for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) {
      const x0 = 7.2 + i * 2.35, z0 = -4 + k * 2.35
      if (Math.hypot((x0 + 1) / 17.5, Math.max(0, z0 + 1) / 8) > 1) continue
      paint.quad(p(x0 * side, 0.27, z0), p((x0 + 2.35) * side, 0.27, z0), p((x0 + 2.35) * side, 0.27, z0 + 2.35), p(x0 * side, 0.27, z0 + 2.35), buff, Surf.paving, [0, 1, 0])
      paint.quad(p(x0 * side, 0.285, z0), p((x0 + 0.34) * side, 0.285, z0), p((x0 + 0.34) * side, 0.285, z0 + 2.35), p(x0 * side, 0.285, z0 + 2.35), red, Surf.paving, [0, 1, 0])
      paint.quad(p((x0 + 0.34) * side, 0.285, z0), p((x0 + 2.35) * side, 0.285, z0), p((x0 + 2.35) * side, 0.285, z0 + 0.34), p((x0 + 0.34) * side, 0.285, z0 + 0.34), red, Surf.paving, [0, 1, 0])
    }
  }
  // The island: a rounded bed in front of the name wall, edged in yellow and black.
  const rim: [number, number][] = [[-5.6, 5.9], [5.6, 5.9], [5.9, 7.6], [5.2, 10], [3.6, 12], [1.4, 13.2], [-1.4, 13.2], [-3.6, 12], [-5.2, 10], [-5.9, 7.6]]
  const fan = rim.slice(2).map((_, i) => [0, i + 1, i + 2]), flat = (grow: number) => rim.map(([a, b]): [number, number] => { const q = p(a * grow, 0, 9.4 + (b - 9.4) * grow); return [q[0], q[2]] })
  solid.polygon(flat(1), fan, 0.4, soil, Surf.step)
  paint.polygon(flat(1.34), fan, 0.265, rgb('#8d8b86'), Surf.paving)
  // Lime spider plants fill it, a fountain of narrow arching blades each.
  for (let k = 0; k < 96; k++) {
    const t = k * 2.39996, r = Math.sqrt((k + 0.5) / 96), lx = Math.cos(t) * r * 4.9, lz = 9.9 + Math.sin(t) * r * 2.7 - Math.abs(lx) * 0.1, tall = 0.5 + (k * 0.37 % 1) * 0.28
    if (lz < 7.3) continue
    for (let j = 0; j < 11; j++) {
      const a = j / 11 * TAU + k, out = 0.42 + (j * 0.61 % 1) * 0.2, cx = Math.cos(a), cz = Math.sin(a), wide = 0.035, tone = rgb(j % 3 ? '#a9bf4a' : '#d3d884')
      const at = (d: number, y: number, s: number) => p(lx + cx * d - cz * s, 0.4 + y, lz + cz * d + cx * s)
      for (const [d0, y0, d1, y1, w0, w1] of [[0.03, 0, out * 0.55, tall, wide, wide], [out * 0.55, tall, out, tall * 0.62, wide, 0.004]]) for (const s of [1, -1]) solid.quad(at(d0, y0, -w0 * s), at(d0, y0, w0 * s), at(d1, y1, w1 * s), at(d1, y1, -w1 * s), tone, Surf.plaster, n(-cx * 0.3, 0.95, -cz * 0.3), [0.55, 0.55, 1, 1])
    }
  }
  // White bars painted across the lanes where people cross to the bus stop.
  for (let i = -13; i < 13; i++) paint.quad(p(i + 0.2, 0.3, 17.6), p(i + 0.75, 0.3, 17.6), p(i + 0.75, 0.3, 20.2), p(i + 0.2, 0.3, 20.2), rgb('#dcdcd4'), Surf.concrete, [0, 1, 0])
  let run = 0
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), count = Math.max(1, Math.round(l / 0.8))
    for (let k = 0; k < count; k++) { const f = (k + 0.5) / count, q = p(a[0] + (b[0] - a[0]) * f, g, a[1] + (b[1] - a[1]) * f); solid.box(q[0], g, q[2], l / count, 0.33, 0.24, run++ % 2 ? yellow : black, Surf.concrete, yaw - Math.atan2(b[1] - a[1], b[0] - a[0])) }
  })
  box(0, 0.3, 6.6, 8.6, 1.85, 0.45, rgb('#191514'), Surf.stone)
  // English over Tamil towards the highway, as the photographs of 2026 show.
  signs.push({ text: 'SHIV NADAR UNIVERSITY', position: p(0, 1.78, 6.84), yaw, width: 7.8, height: 0.66, color: '#e8c65a' }, { text: 'சிவ் நாடார் பல்கலைக்கழகம்', position: p(0, 1.27, 6.84), yaw, width: 6.2, height: 0.46, color: '#e8c65a' }, { text: 'SHIV NADAR UNIVERSITY', position: p(0, 1.2, 6.36), yaw: yaw + Math.PI, width: 7.4, height: 1.05, color: '#e8c65a' })
  const grow = (lx: number, lz: number, species: Bed['species'], height: number, crown: number) => { const q = p(lx, 0, lz); beds.push({ species, x: q[0], y: 0.36, z: q[2], height, crown }) }
  for (const side of [-1, 1]) for (let lz = 30; lz < 62; lz += 1.5) { grow(9.6 * side, lz, 'hedge', 0.75, 1.5); if (lz % 6 < 1.5) grow(11.6 * side, lz, 'fan', 3, 2.8) }
  for (const side of [-1, 1]) for (const [lx, lz, height] of [[4.6, 1.7, 1.7], [5.8, 1.6, 0.8], [1, -1.4, 1.9]] as const) grow(lx * side, lz, height > 1 ? 'flower' : 'hedge', height, height * 1.05)
}

function strut(m: Mesher, a: V3, b: V3, r: number, color: V3) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, h = Math.hypot(d[0], d[2]) || 1
  const u: V3 = [-d[2] / h * r, 0, d[0] / h * r], v: V3 = [u[1] * d[2] / l - u[2] * d[1] / l, u[2] * d[0] / l - u[0] * d[2] / l, u[0] * d[1] / l - u[1] * d[0] / l]
  const at = (p: V3, i: number): V3 => { const s = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i % 4]; return [p[0] + u[0] * s[0] + v[0] * s[1], p[1] + u[1] * s[0] + v[1] * s[1], p[2] + u[2] * s[0] + v[2] * s[1]] }
  for (let i = 0; i < 4; i++) { const n = [(at(a, i)[0] + at(a, i + 1)[0]) / 2 - a[0], (at(a, i)[1] + at(a, i + 1)[1]) / 2 - a[1], (at(a, i)[2] + at(a, i + 1)[2]) / 2 - a[2]], q = Math.hypot(...n) || 1; m.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color, Surf.metal, [n[0] / q, n[1] / q, n[2] / q]) }
}

/** Where the library's columns stand, from the middle of the library: a corner group of four, then pairs along both sides. */
const columnGroups: { at: P2; posts: P2[]; size: P2 }[] = [
  { at: [-23.5, -12.5], posts: [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]], size: [1.7, 1.7] },
  ...[-16.4, -9.4, -3].map((x) => ({ at: [x, -12.6] as P2, posts: [[-0.4, 0], [0.4, 0]] as P2[], size: [1.7, 0.95] as P2 })),
  ...[-6.4, -1, 4].map((z) => ({ at: [-23.6, z] as P2, posts: [[0, -0.4], [0, 0.4]] as P2[], size: [0.95, 1.7] as P2 })),
]
/** The plinths under those columns, which nobody can walk through. */
export const libraryPlinths = ([x, z]: P2): P2[][][] => columnGroups.map(({ at: [a, b], size: [w, d] }) => { const r = ([[-w, -d], [w, -d], [w, d], [-w, d]] as P2[]).map(([p, q]): P2 => [x + a + p / 2, z + b + q / 2]); return [[...r, r[0]]] })
/**
 * The wing's outer edge, from the photograph taken over the fountain: a flat white fascia carried on groups of round columns, with palms growing up
 * through the open strip at the corner. The satellite picture of 2026 shows the roof wider than the mapped outline, as this makes it. How wide, and the spacing, are estimates.
 */
function libraryEdge([x, z]: P2, { solid, beds }: Sink) {
  const low = 3.05, high = 4.45, x0 = x - 24.2, z0 = z - 13.2, wall = x - 21, back = z - 10, x1 = x - 1, z1 = z + 5
  const beam = (a: number, b: number, c: number, d: number) => solid.box((a + c) / 2, low, (b + d) / 2, c - a, high - low, d - b, white, Surf.concrete, 0, { bottom: true })
  beam(x0, z0, x1, z0 + 0.35); beam(x0, z0 + 0.35, x0 + 0.35, z1)
  // Roofed again beyond the open corner.
  for (const [a, b, c, d] of [[x - 12.5, z0 + 0.35, x1, back], [x0 + 0.35, z - 4, wall, z1]]) solid.box((a + c) / 2, 3.75, (b + d) / 2, c - a, 0.2, d - b, white, Surf.concrete, 0, { bottom: true })
  for (const [a, b, c, d] of [[x - 12.7, z0 + 0.35, x - 12.5, back], [x0 + 0.35, z - 4.2, wall, z - 4]]) beam(a, b, c, d)
  for (const { at: [a, b], posts, size: [w, d] } of columnGroups) {
    solid.box(x + a, 0.1, z + b, w, 0.42, d, white, Surf.plaster, 0, { ao: 0.7 })
    for (const [p, q] of posts) { solid.cylinder(x + a + p, 0.52, z + b + q, 0.25, 0.22, low - 0.52, 18, white, Surf.concrete, false); solid.box(x + a + p, 0.52, z + b + q, 0.6, 0.12, 0.6, white, Surf.plaster); solid.box(x + a + p, low - 0.12, z + b + q, 0.56, 0.12, 0.56, white, Surf.plaster, 0, { bottom: true }) }
  }
  for (let i = 0; i < 13; i++) { const north = i < 7, t = north ? -21.6 + i * 1.35 : -10.4 + (i - 7) * 1.05, o = Math.sin(i * 7.3) * 0.45; beds.push({ species: 'areca', x: north ? x + t : x - 22.4 + o, y: 0.17, z: north ? z - 11.4 + o : z + t, height: 7 + Math.sin(i * 3.1) * 1.1, crown: 3.1 }, { species: i % 3 ? 'scrub' : 'croton', x: north ? x + t + 0.5 : x - 22.3 - o, y: 0.17, z: north ? z - 11.5 - o : z + t + 0.4, height: 1.3, crown: 1.4 }) }
}

/** The library's two parts, from its middle, in the shape the buildings on the map have. */
export const libraryParts = ([x, z]: P2): StyledBuilding[] => ([['library-hall', -21, -1, -10, 5, 1], ['library-stack', -1, 21, -13, 21, 2]] as const).map(([id, x0, x1, z0, z1, floors]) => (
  { id, style: 'academic', floors, roof: id === 'library-stack' ? 'red' : undefined, polygons: [[[[x + x0, z + z0], [x + x1, z + z0], [x + x1, z + z1], [x + x0, z + z1], [x + x0, z + z0]]]] }))
/** Low white library pavilion with a deep verandah, laid out on its existing collision boxes. */
export function centralLibrary([x, z]: P2, sink: Sink, roofs: Record<string, Roofwork>) {
  const { solid, glass, signs } = sink
  for (const part of libraryParts([x, z])) raise({ ...part, roofwork: roofs[part.id] }, solid, glass, signs, (w) => w.n[1] * 10 + w.length * 0.01)
  libraryEdge([x, z], sink)
  // Covered entry leading to the CSE walk.
  solid.box(x - 11, 3.3, z + 7.6, 18.5, 0.32, 5.6, white, Surf.concrete, 0, { bottom: true })
  for (let i = 0; i < 5; i++) solid.box(x - 19 + i * 4, 0.17, z + 9.8, 0.42, 3.15, 0.42, white, Surf.plaster)
  solid.box(x - 11, 0.2, z + 7.5, 20, 0.19, 5, stone, Surf.paving)
  signs.push({ text: 'CENTRAL LIBRARY', position: [x - 11, 3.95, z + 10.45], yaw: 0, width: 9, height: 0.75, color: '#1e2a44' })
}

/** Kerbs: painted yellow and black along the main avenue, plain cast stone elsewhere, and dropped where people cross. */
export function kerbs(roads: P2[][][], painted: (x: number, z: number) => boolean, solid: Mesher, dropped: (x: number, z: number) => boolean = () => false) {
  for (const polygon of roads) for (const ring of polygon) {
    let run = 0
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], l = Math.hypot(bx - ax, bz - az)
      if (l < 0.05) continue
      const paint = painted((ax + bx) / 2, (az + bz) / 2), low = (t: number) => dropped(ax + (bx - ax) * t, az + (bz - az) * t)
      const yaw = -Math.atan2(bz - az, bx - ax)
      const lay = (from: number, to: number, down: boolean) => {
        const parts = paint && !down ? Math.max(1, Math.round((to - from) / 1.1)) : Math.max(1, Math.ceil((to - from) / 60)), each = (to - from) / parts
        for (let k = 0; k < parts; k++) {
          const s = from + (k + 0.5) * each, t = s / l
          const color = down ? rgb('#8f8c83') : paint ? (Math.floor((run + s) / 1.1) % 2 ? yellow : black) : rgb('#a9a69c')
          solid.box(ax + (bx - ax) * t, 0.14, az + (bz - az) * t, each + 0.02, paint ? 0.27 : 0.18, down ? 0.075 : 0.17, color, Surf.concrete, yaw)
        }
      }
      const steps = Math.max(1, Math.ceil(l / 0.3))
      let from = 0, state = low(0.5 / steps)
      for (let k = 1; k < steps; k++) { const now = low((k + 0.5) / steps); if (now !== state) { lay(from, k / steps * l, state); from = k / steps * l; state = now } }
      lay(from, l, state)
      run += l
    }
  }
}

/** Coaches stand side by side across the bay, a little out of line with one another. */
export function coachPlaces({ from, to, count, at }: { from: P2; to: P2; count: number; at?: [number, number, number][] }): { x: number; z: number; yaw: number }[] {
  if (at) return at.map(([x, z, yaw]) => ({ x, z, yaw })) // Each read from the satellite picture.
  const across = Math.atan2(to[0] - from[0], to[1] - from[1]) // The line runs along z; a coach lies square to it.
  return Array.from({ length: count }, (_, i) => { const t = i / (count - 1); return { x: from[0] + (to[0] - from[0]) * t + (i % 5 === 3 ? 1.1 : 0), z: from[1] + (to[1] - from[1]) * t, yaw: across + Math.PI + Math.sin(i * 7.3) * 0.015 } })
}

/** A 12 m college coach with a glazed band. */
export function coach(solid: Mesher, glass: Mesher, x: number, z: number, yaw: number, body: V3 = rgb('#e9b51f')) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c], first = solid.uv.length
  solid.box(x, 0.62, z, 11, 0.95, 2.45, body, Surf.metal, yaw, { bottom: true })
  solid.box(x, 1.57, z, 10.9, 0.95, 2.34, rgb('#22252a'), Surf.metal, yaw)
  solid.box(x, 2.52, z, 11, 0.5, 2.45, body, Surf.metal, yaw)
  solid.box(x, 3.02, z, 10.6, 0.1, 2.2, white, Surf.metal, yaw)
  solid.box(x, 0.95, z, 11.03, 0.12, 2.48, rgb('#1c5fa0'), Surf.metal, yaw)
  for (const side of [-1, 1]) glass.quad(at(-5.2, 1.6, side * 1.19), at(5.2, 1.6, side * 1.19), at(5.2, 2.48, side * 1.19), at(-5.2, 2.48, side * 1.19), rgb('#1b242b'), 90 as 0, [s * side, 0, c * side], undefined, [0, 0, 1, 1])
  for (const end of [-1, 1]) glass.quad(at(end * 5.47, 1.45, -1.05), at(end * 5.47, 1.45, 1.05), at(end * 5.47, 2.6, 1.05), at(end * 5.47, 2.6, -1.05), rgb('#1b242b'), 80 as 0, [c * end, 0, -s * end], undefined, [0, 0, 1, 1])
  const part = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3) => { const [px, , pz] = at(lx, y, lz); solid.box(px, y, pz, sx, sy, sz, color, Surf.metal, yaw, { bottom: true }) }
  for (const side of [-1, 1]) {
    // Window posts, dark wheel arches, luggage doors, lamps and mirrors: what tells a coach from a box.
    for (let i = 0; i <= 6; i++) part(-5.2 + i * 10.4 / 6, 1.57, side * 1.2, 0.11, 0.95, 0.03, rgb('#15181b'))
    for (const lx of [-3.4, 3.5]) part(lx, 0.62, side * 1.215, 1.24, 0.56, 0.03, rgb('#0d0e10'))
    for (const lx of [-1.6, 0, 1.6]) part(lx, 0.68, side * 1.225, 1.5, 0.24, 0.015, body.map((v) => v * 0.88) as V3)
    part(5.51, 0.8, side * 0.92, 0.04, 0.2, 0.42, rgb('#f4f1e2')); part(-5.51, 0.86, side * 1.02, 0.04, 0.34, 0.2, rgb('#a3161c'))
    part(5.62, 1.9, side * 1.36, 0.1, 0.42, 0.2, black); part(5.55, 2.3, side * 1.26, 0.18, 0.05, 0.24, black)
  }
  for (const end of [-1, 1]) part(end * 5.54, 0.44, 0, 0.14, 0.26, 2.42, rgb('#26292d'))
  part(-1.2, 3.12, 0, 2.6, 0.22, 1.5, rgb('#d9dcdd'))
  for (const lx of [-3.4, 3.5]) for (const side of [-1, 1]) wheel(solid, at(lx, 0.65, side * 1.12), yaw, 0.48, 0.28)
  // Pressed panels are smooth: without this the metal pattern draws them corrugated.
  solid.uv.fill(0, first)
}
function wheel(solid: Mesher, [x, y, z]: V3, yaw: number, r: number, w: number, sides = 12) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (a: number, d: number, k = r): V3 => [x + Math.cos(a) * k * c + d * s, y + Math.sin(a) * k, z - Math.cos(a) * k * s + d * c]
  for (let i = 0; i < sides; i++) { const a = i / sides * TAU, b = (i + 1) / sides * TAU; solid.quad(at(a, -w / 2), at(b, -w / 2), at(b, w / 2), at(a, w / 2), black, Surf.concrete); for (const d of [-1, 1]) { solid.quad(at(a, d * w / 2, r * 0.55), at(a, d * w / 2), at(b, d * w / 2), at(b, d * w / 2, r * 0.55), black, Surf.concrete, [s * d, 0, c * d]); solid.quad(at(a, d * w / 2, 0), at(a, d * w / 2, r * 0.55), at(b, d * w / 2, r * 0.55), at(b, d * w / 2, 0), steel, Surf.metal, [s * d, 0, c * d]) } }
}
void hedge
