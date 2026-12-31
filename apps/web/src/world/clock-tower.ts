/**
 * The clock tower and its stepped mound.
 * Radii, the three hedge sections and the way the tower is turned are measured on satellite pictures; steps, walls, legs,
 * clock marks and the night lights follow photographs of the place. The height of a step and of the shaft are estimates.
 */
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { Surf, rgb, type Mesher, type SurfId, type V3 } from './mesher.ts'

const TAU = Math.PI * 2, rad = Math.PI / 180
/** Brick-pink tile of the round walk. Beside the plaza's stone, the satellite and drone pictures both read about 1.03 / 0.72 / 0.70. */
export const walkTile = rgb('#b8877c')
const pale = rgb('#cfccc3'), granite = rgb('#bdbab1'), graniteB = rgb('#b3b0a7'), riser = rgb('#8f8e87'), joint = rgb('#8a8982'), concrete = rgb('#aaa69b'), shaftTone = rgb('#c6beae'), dark = rgb('#1c1d1e'), white = rgb('#e9e7e1'), soil = rgb('#5a4028')

/** The walk OpenStreetMap draws 38.6 m from the tower is the red ring; the stepped circle lies inside it. */
export const walkRadius = 39.7, plazaRadius = 31.6, discRadius = 12.9, poolRadius = 6.6
/** The tower's legs, and with them the front of the plaza, are turned this far from due east. */
export const towerTurn = 8.4 * rad
const base = 0.23, step = 0.15, rise = 7
/** Three flights of seven steps, outermost first, with a landing between each: outer radius, inner radius, half the width of the hedge section in it. */
export const flights = [{ out: 31.6, in: 27.4, half: 14.7 * rad }, { out: 24.8, in: 19.8, half: 19 * rad }, { out: 17.7, in: discRadius, half: 27 * rad }]
/** Middles of the three hedge sections. Everything between them is steps. */
export const hedgeSections = [69.5 * rad, 192 * rad, 308.5 * rad]
export const plazaTop = base + flights.length * rise * step
const level = (flight: number) => base + flight * rise * step
const away = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const treadEdge = ({ out, in: inner }: typeof flights[number], i: number) => out - (out - inner) * i / (rise - 1)

/** Metres above the ground plane at `dx, dz` from the tower: steps, or the ramps between the hedges. drive-scene.tsx walks on this too. */
export function plazaHeight(dx: number, dz: number) {
  const r = Math.hypot(dx, dz), a = Math.atan2(dz, dx)
  if (r > walkRadius) return 0
  let h = base
  for (const f of flights) {
    if (r > f.out) break
    if (r <= f.in) { h += rise * step; continue }
    if (hedgeSections.some((m) => away(a, m) < f.half)) h += rise * step * (f.out - r) / (f.out - f.in)
    else for (let i = 0; i < rise; i++) if (r <= treadEdge(f, i)) h += step
  }
  return h
}

export interface TowerWall { line: P2[]; foot: number; top: number }
const on = (r: number, a: number): P2 => [Math.cos(a) * r, Math.sin(a) * r]
/** In each section every flight has two L shaped walls that hook into each other, so the ramp between them zigzags. */
export const hedgeWalls: TowerWall[] = hedgeSections.flatMap((m) => flights.flatMap((f, k) => {
  const outer = f.out - 0.45, inner = f.in + 0.55, way = k % 2 ? -1 : 1, gap = 2.2
  const run = (r: number, from: number, to: number) => { const n = Math.max(3, Math.ceil(Math.abs(to - from) * r / 1.2)); return Array.from({ length: n + 1 }, (_, i) => on(r, from + (to - from) * i / n)) }
  const near = m - way * f.half, far = m + way * f.half
  return [
    { line: [...run(outer, near + way * gap / outer, far), on(inner, far)], foot: level(k) - 0.06, top: level(k) + 1.12 },
    { line: [...run(inner, far - way * gap / inner, near), on(outer, near)], foot: level(k) - 0.06, top: level(k + 1) + 0.42 },
  ]
}))
export const towerWalls: P2[][] = hedgeWalls.map(({ line }) => line)
const wallHalf = 0.3

/** Offsets a line of points to one side, mitred at the corners. */
function beside(line: P2[], by: number): P2[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], u = (q: P2, r: P2): P2 => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[0] - q[0]) / l, (r[1] - q[1]) / l] }
    const d = i ? u(a, p) : u(p, b), e = i < line.length - 1 ? u(p, b) : u(a, p), nx = -d[1] - e[1], nz = d[0] + e[0], k = by * 2 / Math.max(0.6, nx * nx + nz * nz)
    return [p[0] + nx * k, p[1] + nz * k]
  })
}

export interface Sector { r0: number; r1: number; a0: number; a1: number }
/** Kerbed beds with three small fan palms each, on the inner side of the red walk. None stands in front of the promenade. */
export const palmBeds: Sector[] = [33, 71, 104, 135, 168, 215, 249, 278, 308.5].map((d) => ({ r0: 33.4, r1: 35.8, a0: d * rad - 0.14, a1: d * rad + 0.14 }))
const arc = ([x, z]: P2, r: number, a0: number, a1: number) => { const n = Math.max(2, Math.ceil((a1 - a0) * r / 0.9)); return Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + (a1 - a0) * i / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r] }) }

/**
 * A low slab of pale stone runs round the outer edge of the red walk, and people sit on it. It opens wherever a path comes in, and
 * its ends curve out along the path. Two drone photographs show it and the project's owner describes it; its height and width are estimates.
 */
export const ringSeat = { r0: 39.72, r1: 40.24, top: base + 0.44 }
/** Where the paths come in, in degrees from east: north-west, north-east, the promenade, south-east and south-west. */
export const ringOpenings: P2[] = [[-115.9, -108.7], [-55.9, -48.3], [-13.2, 34.2], [68.2, 74.8], [126.3, 132.3]]
const seatMiddle = (ringSeat.r0 + ringSeat.r1) / 2, seatHalf = (ringSeat.r1 - ringSeat.r0) / 2, curl = 1.1
/** Middle line of each stretch between two openings, about the tower; `from` and `to` bound its straight run, where the seats are. */
const ringRuns = ringOpenings.map(([, end], i) => {
  const next = i + 1 < ringOpenings.length ? ringOpenings[i + 1][0] : ringOpenings[0][0] + 360, turn = (curl + seatHalf) / (seatMiddle + curl), from = end * rad + turn, to = next * rad - turn
  const n = Math.ceil((to - from) * seatMiddle / 0.9), run = Array.from({ length: n + 1 }, (_, k) => on(seatMiddle, from + (to - from) * k / n))
  // A quarter turn outwards at each end, about a point just outside the ring.
  const bend = (a: number, way: number) => [1, 2, 3, 4].map((k): P2 => { const [cx, cz] = on(seatMiddle + curl, a), t = k / 4 * Math.PI / 2, out = -Math.cos(t) * curl, side = Math.sin(t) * curl * way; return [cx + Math.cos(a) * out - Math.sin(a) * side, cz + Math.sin(a) * out + Math.cos(a) * side] })
  return { from, to, line: [...bend(from, -1).reverse(), ...run, ...bend(to, 1)] }
})
export const ringSolids = (at: P2): P2[][][] => ringRuns.map(({ line }) => { const ring = [...beside(line, seatHalf), ...beside(line, -seatHalf).reverse()].map(([x, z]): P2 => [x + at[0], z + at[1]]); return [[...ring, ring[0]]] })
/** Places to sit, looking in at the tower. Someone who comes from outside the ring sits looking out. */
export const ringSeats = (at: P2) => ringRuns.flatMap(({ from, to }) => { const n = Math.floor((to - from) * seatMiddle / 1.5); return Array.from({ length: n }, (_, k) => { const a = from + (to - from) * (k + 0.5) / n, [x, z] = on(seatMiddle, a); return { x: x + at[0], y: ringSeat.top, z: z + at[1], yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), backless: true } }) })

/** Four floodlights stand at the corners of the pool, one between each pair of legs. */
export const floods = [0, 1, 2, 3].map((k) => { const a = towerTurn + (k + 0.5) * Math.PI / 2; return { x: Math.cos(a) * 8.1, y: plazaTop + 0.62, z: Math.sin(a) * 8.1, a } })

/** Outlines a visitor walks round. */
export const towerSolids = (at: P2): P2[][][] => [
  [[...arc(at, poolRadius, 0, TAU).slice(0, -1)]].map((r) => [...r, r[0]]),
  ...floods.map((f) => { const ring = arc([at[0] + f.x, at[1] + f.z], 0.35, 0, TAU); return [[...ring.slice(0, -1), ring[0]]] }),
  ...palmBeds.map(({ r0, r1, a0, a1 }) => { const ring = [...arc(at, r1, a0, a1), ...arc(at, r0, a0, a1).reverse()]; return [[...ring, ring[0]]] }),
  ...towerWalls.map((line) => { const ring = [...beside(line, wallHalf), ...beside(line, -wallHalf).reverse()].map(([x, z]): P2 => [x + at[0], z + at[1]]); return [[...ring, ring[0]]] })]

/** A kerbed bed in the shape of part of a ring. */
function planter(at: P2, { r0, r1, a0, a1 }: Sector, y: number, solid: Mesher) {
  const [x, z] = at, foot = 0.17, rim = 0.16
  const wall = (a: P2, b: P2, n: V3) => solid.quad([a[0], foot, a[1]], [b[0], foot, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], white, Surf.concrete, n, [0.72, 0.72, 1, 1])
  for (const [r, way] of [[r1, 1], [r0, -1]] as const) { const line = arc(at, r, a0, a1); for (let i = 1; i < line.length; i++) { const m = [(line[i][0] + line[i - 1][0]) / 2 - x, (line[i][1] + line[i - 1][1]) / 2 - z], l = Math.hypot(m[0], m[1]); wall(line[i - 1], line[i], [m[0] / l * way, 0, m[1] / l * way]) } }
  for (const [a, way] of [[a0, 1], [a1, -1]] as const) wall([x + Math.cos(a) * r0, z + Math.sin(a) * r0], [x + Math.cos(a) * r1, z + Math.sin(a) * r1], [Math.sin(a) * way, 0, -Math.cos(a) * way])
  const inset = rim / ((r0 + r1) / 2)
  for (const [ra, rb, aa, ab] of [[r1 - rim, r1, a0, a1], [r0, r0 + rim, a0, a1], [r0 + rim, r1 - rim, a0, a0 + inset], [r0 + rim, r1 - rim, a1 - inset, a1]]) solid.ring(x, z, y, ra, rb, aa, ab, white, Surf.concrete)
  solid.ring(x, z, y - 0.05, r0 + rim, r1 - rim, a0 + inset, a1 - inset, soil, Surf.step)
}

/* ------------------------------------------------------------------ the shaft */

const shaft = 21, face = 1.5, wide = 2.16, thick = 0.46, bend = 0.2, reach = 5.05
/** Where blocks tie the slabs together across a corner slot, as parts of the shaft's height. */
const ties = [0.21, 0.55, 0.856, 0.975]
/** Strips of blue light stand in the corner slots, between the blocks: brighter beside the clock. They are only there once it is dark. */
export const slotLights: { from: number; to: number; bright: boolean }[] = ties.slice(1).map((to, i) => ({ from: ties[i] * shaft + 0.44, to: to * shaft - 0.02, bright: i === ties.length - 2 }))
/** One of the four slabs, foot first: how far its face stands from the middle, how high, half its width, and the way the face looks. */
export const slabProfile = (rows = 26) => Array.from({ length: rows + 1 }, (_, i) => {
  const cut = 14, t = i <= cut ? bend * i / cut : bend + (1 - bend) * (i - cut) / (rows - cut), s = Math.max(0, 1 - t / bend), out = face + (reach - face) * s ** 2.3
  const slope = t < bend ? (reach - face) * 2.3 * s ** 1.3 / (bend * shaft) : 0, l = Math.hypot(1, slope)
  return { out, y: t * shaft, half: wide / 2 * (1 + 0.16 * s ** 2), n: [1 / l, slope / l] as P2 }
})
/** Visits each slab with a function that turns its own frame (outwards, up, sideways) into places in the world. */
export const slabs = ([x, z]: P2) => [0, 1, 2, 3].map((k) => {
  const a = towerTurn + k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a)
  return { p: (o: number, y: number, v: number): V3 => [x + c * o - s * v, plazaTop + y, z + s * o + c * v], n: (o: number, y: number, v: number): V3 => [c * o - s * v, y, s * o + c * v], yaw: -a }
})

/** The upright part of the shaft from above and how high it reaches: what a name standing behind it is hidden by. */
export const towerShaft = (at: P2) => ({ ring: slabs(at).flatMap(({ p }) => [-1, 1].map((side): P2 => { const [x, , z] = p(face, 0, side * wide / 2); return [x, z] })), top: plazaTop + shaft })

export function clockTower([x, z]: P2, sink: Sink, low = false) {
  const { solid, beds } = sink
  solid.ring(x, z, base, plazaRadius, walkRadius, 0, TAU, walkTile, Surf.paving)
  solid.ring(x, z, base + 0.012, plazaRadius, plazaRadius + 0.3, 0, TAU, pale, Surf.concrete)
  // Broad granite floor, then landings, each edged with a dark joint.
  solid.ring(x, z, plazaTop, poolRadius + 0.9, discRadius, 0, TAU, granite, Surf.stone)
  solid.ring(x, z, plazaTop, poolRadius, poolRadius + 0.9, 0, TAU, pale, Surf.stone)
  for (const r of [poolRadius + 0.9, discRadius - 0.62]) solid.ring(x, z, plazaTop + 0.008, r, r + 0.05, 0, TAU, joint, Surf.stone)
  flights.slice(0, -1).forEach((f, k) => { solid.ring(x, z, level(k + 1), flights[k + 1].out, f.in, 0, TAU, graniteB, Surf.stone); solid.ring(x, z, level(k + 1) + 0.008, flights[k + 1].out + 0.02, flights[k + 1].out + 0.07, 0, TAU, joint, Surf.stone) })
  flights.forEach((f, k) => {
    const middles = [...hedgeSections].sort((a, b) => a - b)
    middles.forEach((m, j) => {
      // Steps from this hedge section to the next one.
      const a0 = m + f.half, a1 = (middles[j + 1] ?? middles[0] + TAU) - f.half
      for (let i = 0; i < rise; i++) {
        const r = treadEdge(f, i), y = level(k) + step * (i + 1)
        if (i < rise - 1) solid.ring(x, z, y, treadEdge(f, i + 1), r, a0, a1, i % 2 ? granite : pale, Surf.stone)
        const n = Math.max(6, Math.ceil((a1 - a0) * Math.sqrt(r) * 2.6))
        for (let q = 0; q < n; q++) {
          const b = a0 + (a1 - a0) * q / n, c = a0 + (a1 - a0) * (q + 1) / n, g = (b + c) / 2, o: V3 = [Math.cos(g), 0, Math.sin(g)], e = (t: number, h: number, d = 0): V3 => [x + Math.cos(t) * (r + d), h, z + Math.sin(t) * (r + d)]
          solid.quad(e(b, y - step), e(c, y - step), e(c, y), e(b, y), riser, Surf.stone, o, [0.5, 0.5, 0.86, 0.86])
          // The rounded lip of each tread stands a little proud of its riser.
          if (!low) { solid.quad(e(b, y - 0.045, 0.03), e(c, y - 0.045, 0.03), e(c, y + 0.004, 0.03), e(b, y + 0.004, 0.03), pale, Surf.stone, o); solid.quad(e(b, y + 0.004, 0.03), e(c, y + 0.004, 0.03), e(c, y + 0.004, -0.05), e(b, y + 0.004, -0.05), pale, Surf.stone, [0, 1, 0]) }
        }
      }
    })
    // Between the hedges the ground climbs as a ramp.
    for (const m of hedgeSections) {
      const n = Math.ceil(f.half * 2 * f.out / 1.6), tilt = rise * step / (f.out - f.in), rows = 3
      for (let q = 0; q < n; q++) for (let i = 0; i < rows; i++) {
        const b = m - f.half + f.half * 2 * q / n, c = m - f.half + f.half * 2 * (q + 1) / n, g = (b + c) / 2, r0 = f.in + (f.out - f.in) * i / rows, r1 = f.in + (f.out - f.in) * (i + 1) / rows, y = (r: number) => level(k) + (f.out - r) * tilt, l = Math.hypot(1, tilt)
        solid.quad([x + Math.cos(b) * r0, y(r0), z + Math.sin(b) * r0], [x + Math.cos(b) * r1, y(r1), z + Math.sin(b) * r1], [x + Math.cos(c) * r1, y(r1), z + Math.sin(c) * r1], [x + Math.cos(c) * r0, y(r0), z + Math.sin(c) * r0], graniteB, Surf.stone, [Math.cos(g) * tilt / l, 1 / l, Math.sin(g) * tilt / l])
      }
    }
  })
  for (const { line, foot, top } of hedgeWalls) {
    const [l, r] = [beside(line, wallHalf), beside(line, -wallHalf)], p = (q: P2, h: number): V3 => [x + q[0], h, z + q[1]]
    for (let i = 1; i < line.length; i++) {
      const dx = line[i][0] - line[i - 1][0], dz = line[i][1] - line[i - 1][1], d = Math.hypot(dx, dz), n: V3 = [-dz / d, 0, dx / d]
      for (const [side, way] of [[l, 1], [r, -1]] as const) solid.quad(p(side[i - 1], foot), p(side[i], foot), p(side[i], top), p(side[i - 1], top), concrete, Surf.concrete, [n[0] * way, 0, n[2] * way], [0.62, 0.62, 1, 1])
      solid.quad(p(l[i - 1], top), p(l[i], top), p(r[i], top), p(r[i - 1], top), pale, Surf.concrete, [0, 1, 0])
    }
    for (const [i, k] of [[0, 1], [line.length - 1, line.length - 2]]) { const dx = line[i][0] - line[k][0], dz = line[i][1] - line[k][1], d = Math.hypot(dx, dz); solid.quad(p(l[i], foot), p(r[i], foot), p(r[i], top), p(l[i], top), concrete, Surf.concrete, [dx / d, 0, dz / d], [0.62, 0.62, 1, 1]) }
    // Clipped hedge along the wall top; in patches it has grown down over the outer face.
    let next = 0.36, count = 0
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, d = Math.hypot(dx, dz)
      for (; next < d; next += 0.74) {
        const px = ax + dx * next / d, pz = az + dz * next / d, away = Math.hypot(px, pz), yaw = -Math.atan2(dz, dx)
        beds.push({ species: 'hedge', x: x + px, y: top - 0.06, z: z + pz, height: 0.5, crown: 0.98, yaw })
        if (!low && Math.sin(count++ * 0.55 + line[0][0]) > 0.15) beds.push({ species: 'hedge', x: x + px * (away + 0.26) / away, y: top - 0.5 - 0.2 * Math.abs(Math.sin(count * 1.7)), z: z + pz * (away + 0.26) / away, height: 0.75, crown: 0.92, yaw })
      }
      next -= d
    }
  }
  for (const { line } of ringRuns) {
    const lip = ringSeat.top - 0.07, p = (q: P2, h: number): V3 => [x + q[0], h, z + q[1]], body = [beside(line, seatHalf - 0.03), beside(line, 0.03 - seatHalf)], cap = [beside(line, seatHalf), beside(line, -seatHalf)]
    for (let i = 1; i < line.length; i++) {
      const dx = line[i][0] - line[i - 1][0], dz = line[i][1] - line[i - 1][1], d = Math.hypot(dx, dz), n: V3 = [-dz / d, 0, dx / d]
      for (const [k, way] of [[0, 1], [1, -1]] as const) {
        const side: V3 = [n[0] * way, 0, n[2] * way]
        solid.quad(p(body[k][i - 1], 0.02), p(body[k][i], 0.02), p(body[k][i], lip), p(body[k][i - 1], lip), concrete, Surf.concrete, side, [0.6, 0.6, 0.86, 0.86])
        solid.quad(p(cap[k][i - 1], lip), p(cap[k][i], lip), p(cap[k][i], ringSeat.top), p(cap[k][i - 1], ringSeat.top), pale, Surf.stone, side)
      }
      solid.quad(p(cap[0][i - 1], ringSeat.top), p(cap[0][i], ringSeat.top), p(cap[1][i], ringSeat.top), p(cap[1][i - 1], ringSeat.top), i % 2 ? pale : granite, Surf.stone, [0, 1, 0])
    }
    for (const [i, k] of [[0, 1], [line.length - 1, line.length - 2]]) { const dx = line[i][0] - line[k][0], dz = line[i][1] - line[k][1], d = Math.hypot(dx, dz); solid.quad(p(cap[0][i], 0.02), p(cap[1][i], 0.02), p(cap[1][i], ringSeat.top), p(cap[0][i], ringSeat.top), pale, Surf.stone, [dx / d, 0, dz / d], [0.6, 0.6, 1, 1]) }
  }
  for (const bed of palmBeds) {
    const { r0, r1, a0, a1 } = bed
    planter([x, z], bed, 0.36, solid)
    for (const k of [-1, 0, 1]) { const a = (a0 + a1) / 2 + k * (a1 - a0) * 0.33, r = (r0 + r1) / 2, own = Math.sin(a * 37 + k); beds.push({ species: 'fan', x: x + Math.cos(a) * r, y: 0.32, z: z + Math.sin(a) * r, height: 3.3 + own * 0.5, crown: 3 + own * 0.3, yaw: a * 5 }) }
    for (let k = 0; k < 14; k++) { const t = (k + 0.5) / 14, a = a0 + (a1 - a0) * (0.05 + t * 0.9), r = (r0 + r1) / 2 + Math.sin(k * 2.4) * 0.65, own = Math.sin(k * 5.1 + a0 * 9); beds.push({ species: 'hedge', x: x + Math.cos(a) * r, y: 0.32, z: z + Math.sin(a) * r, height: 0.5 + own * 0.12, crown: 0.8 + own * 0.12, yaw: -a - Math.PI / 2 }) }
  }
  // The pool lies almost level with the floor; world.tsx lays the water in it.
  solid.ring(x, z, plazaTop - 0.42, 0, poolRadius, 0, TAU, rgb('#262b29'), Surf.stone)
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, b = (i + 1) / 48 * TAU, m = (a + b) / 2, q = (t: number, h: number): V3 => [x + Math.cos(t) * poolRadius, h, z + Math.sin(t) * poolRadius]; solid.quad(q(a, plazaTop - 0.42), q(b, plazaTop - 0.42), q(b, plazaTop), q(a, plazaTop), riser, Surf.stone, [-Math.cos(m), 0, -Math.sin(m)], [0.5, 0.5, 0.8, 0.8]) }
  // Small frangipani trees stand in the angles between the legs.
  for (const f of floods) { const g = 2.75 / 8.1; solid.cylinder(x + f.x * g, plazaTop - 0.42, z + f.z * g, 0.8, 0.8, 0.6, 14, concrete, Surf.concrete); beds.push({ species: 'scrub', x: x + f.x * g, y: plazaTop + 0.12, z: z + f.z * g, height: 2.5, crown: 2.5, yaw: f.a * 3 }) }

  // Four slabs, one to each side, with a narrow dark slot at every corner. Each sweeps out into a leg that stands in the pool.
  const rows = slabProfile(low ? 18 : 26), foot = -0.42
  for (const { p, n, yaw } of slabs([x, z])) {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i], y0 = i === 1 ? foot : a.y, inner = (q: typeof a) => ({ o: Math.max(face - thick, q.out - q.n[0] * thick), y: q.y - q.n[1] * thick }), ia = inner(a), ib = inner(b), shade: [number, number, number, number] | undefined = i < 3 ? [0.7, 0.7, 1, 1] : undefined
      solid.quad(p(a.out, y0, a.half), p(a.out, y0, -a.half), p(b.out, b.y, -b.half), p(b.out, b.y, b.half), shaftTone, Surf.plaster, n((a.n[0] + b.n[0]) / 2, (a.n[1] + b.n[1]) / 2, 0), shade)
      for (const s of [-1, 1]) solid.quad(p(a.out, y0, s * a.half), p(ia.o, i === 1 ? foot : ia.y, s * a.half), p(ib.o, ib.y, s * b.half), p(b.out, b.y, s * b.half), shaftTone, Surf.plaster, n(0, 0, s), [0.86, 0.62, 0.62, 0.86])
      if (a.y < bend * shaft) solid.quad(p(ia.o, i === 1 ? foot : ia.y, -a.half), p(ia.o, i === 1 ? foot : ia.y, a.half), p(ib.o, ib.y, b.half), p(ib.o, ib.y, -b.half), shaftTone, Surf.plaster, n(-(a.n[0] + b.n[0]) / 2, -(a.n[1] + b.n[1]) / 2, 0), [0.45, 0.45, 0.45, 0.45])
    }
    solid.quad(p(face, shaft, wide / 2), p(face, shaft, -wide / 2), p(face - thick, shaft, -wide / 2), p(face - thick, shaft, wide / 2), shaftTone, Surf.concrete, [0, 1, 0])
    // Blocks tie the slabs together across the slots.
    for (const t of ties) { const q = p(face - 0.3, t * shaft, face - 0.3); solid.box(q[0], q[1], q[2], 0.56, t > 0.9 ? 0.5 : 0.42, 0.56, shaftTone, Surf.concrete, yaw, { bottom: true }) }
    // Clock: four dark bars and two hands, straight on the concrete.
    const y = shaft - 1.62, bar = (cx: number, cy: number, angle: number, l: number, w: number) => { const c = Math.cos(angle), s = Math.sin(angle), g = (u: number, v: number): V3 => p(face + 0.11, y + cy + s * u + c * v, -(cx + c * u - s * v)); solid.quad(g(-l / 2, -w / 2), g(l / 2, -w / 2), g(l / 2, w / 2), g(-l / 2, w / 2), dark, Surf.metal, n(1, 0, 0)) }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; bar(Math.cos(a) * 0.72, Math.sin(a) * 0.72, a, 0.36, 0.085) }
    for (const [a, l, w] of [[2.2, 0.44, 0.1], [-0.35, 0.62, 0.075]]) bar(Math.cos(a) * l * 0.36, Math.sin(a) * l * 0.36, a, l, w)
  }
  solid.box(x, plazaTop + 0.9, z, wide - 0.14, shaft - 1.2, wide - 0.14, rgb('#17181a'), Surf.concrete, -towerTurn)
  for (const f of floods) {
    solid.box(x + f.x, plazaTop, z + f.z, 0.5, 0.1, 0.5, riser, Surf.concrete, -f.a); solid.cylinder(x + f.x, plazaTop, z + f.z, 0.04, 0.04, 0.45, 6, dark, Surf.metal, false)
    solid.box(x + f.x, plazaTop + 0.42, z + f.z, 0.26, 0.42, 0.56, rgb('#4a4e51'), Surf.metal, -f.a, { bottom: true }); solid.box(x + f.x - Math.cos(f.a) * 0.135, plazaTop + 0.46, z + f.z - Math.sin(f.a) * 0.135, 0.02, 0.34, 0.48, white, Surf.glow as SurfId, -f.a)
  }
}
/** Small lamps let into the risers, in rays about 8.5 degrees apart: radius, height, bearing. They only shine once it is dark. */
export const stepLamps = (): V3[] => flights.flatMap((f, k) => {
  const middles = [...hedgeSections].sort((a, b) => a - b)
  return middles.flatMap((m, j) => {
    const a0 = m + f.half, a1 = (middles[j + 1] ?? middles[0] + TAU) - f.half, rays = Math.max(2, Math.round((a1 - a0) / (8.5 * rad)))
    return Array.from({ length: rise }, (_, i) => Array.from({ length: rays }, (_, q): V3 => [treadEdge(f, i), level(k) + step * (i + 1) - 0.075, a0 + (a1 - a0) * (q + 0.5) / rays])).flat()
  })
})
