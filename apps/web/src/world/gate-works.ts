/**
 * What has grown up around the main gate: the car lanes and their barriers, the turning into the car park, the car park
 * itself with the biometric shed under its trees, and the sheds south of the gate.
 * Positions come from data/campus/amenities.json. The extent of the car park, its islands and its rows, the crossing and the
 * roofs are read from satellite pictures. That the readers stand in a shed on the right of the car park, and that vehicles go in on one side of the gate and out on
 * the other, are told by a student; readers, booth and barriers have not been seen in a photograph, so they are kept plain.
 */
import { office } from './gents-nine.ts'
import type { Amenities, Parking } from './amenities.ts'
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { bar } from './utilities.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

const white = rgb('#e9ebe8'), steel = rgb('#a4abae'), dark = rgb('#22262a'), grey = rgb('#8d8f8c'), glass = rgb('#33424c'), yellow = rgb('#e2b11c'), black = rgb('#1d1c1a'), red = rgb('#c0352c')
const board = rgb('#f1f2ef')
const line = rgb('#d9d9d2'), earth = rgb('#6d4a33'), ground = 0.17, paved = 0.2

function frame([x, z]: P2, yaw: number, solid: Mesher) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const n = (nx: number, ny: number, nz: number): V3 => [nx * c + nz * s, ny, -nx * s + nz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.plaster) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw, { bottom: true }) }
  const post = (lx: number, y: number, lz: number, r: number, h: number, color: V3, sides = 8) => { const q = p(lx, y, lz); solid.cylinder(q[0], y, q[2], r, r, h, sides, color, Surf.metal, true) }
  return { p, n, box, post }
}
/** An outline turned about its middle, as a closed ring. */
export function turned([x, z]: P2, yaw: number, hw: number, hd: number): P2[][] {
  const c = Math.cos(yaw), s = Math.sin(yaw), q = ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as P2[]).map(([a, b]): P2 => [x + a * c + b * s, z - a * s + b * c])
  return [[...q, q[0]]]
}

/* ------------------------------------------------------------------ driving in */

/** Middle of each car lane across the gate, in the gate's own frame: India drives on the left. */
export const carLanes = { in: -12, out: 12 }
/** Roads that people on foot do not take. How students go on from the biometric shed in the car park is not known, so none is closed to them. */
const carsOnly: string[] = []
export const footData = <T extends { routes: { id: string }[] }>(data: T): T => ({ ...data, routes: data.routes.filter((r) => !carsOnly.includes(r.id)) })
const railing = [22.6, 29.6]
/** Flood lamps set into the underside of the two canopies, over the car lanes, in the gate's own frame. */
export const canopyLights: P2[] = [[-14.6, -1], [-8.6, -1], [8.6, -1], [14.6, -1]]
export const canopyLamps = ([x, z]: P2, yaw: number) => canopyLights.map(([lx, lz]) => ({ x: x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: z - lx * Math.sin(yaw) + lz * Math.cos(yaw), yaw, tall: true }))

export function vehicleLanes(at: P2, yaw: number, { solid, signs, paint = solid }: Sink) {
  const f = frame(at, yaw, solid)
  for (const [x, z] of canopyLights) { const y = 8.3 - 0.7 * (Math.abs(x) - 4.2) / 16.8; f.box(x, y - 0.1, z, 1.5, 0.08, 0.5, dark, Surf.metal); f.box(x, y - 0.13, z, 1.35, 0.04, 0.36, rgb('#fff1d2'), Surf.glow) }
  // Railing from the north cabin to the trees, so that nobody walks round the gate by the car park.
  for (let x = railing[0]; x < railing[1]; x += 0.14) f.box(x, ground, 0, 0.025, 1.6, 0.025, white, Surf.metal)
  for (const y of [0.4, 1.7]) f.box((railing[0] + railing[1]) / 2, y, 0, railing[1] - railing[0], 0.05, 0.05, white, Surf.metal)
  for (const [text, x] of [['IN', carLanes.in], ['OUT', carLanes.out]] as const) {
    // An arrow on the road, and a small plate facing whoever drives that way.
    const way = text === 'IN' ? -1 : 1, q = (lx: number, lz: number) => f.p(x + lx, 0.3, 12.4 + lz * way)
    paint.quad(q(-0.09, -1.2), q(0.09, -1.2), q(0.09, 0.5), q(-0.09, 0.5), line, Surf.concrete, [0, 1, 0])
    paint.quad(q(-0.36, 0.5), q(0.36, 0.5), q(0.01, 1.4), q(-0.01, 1.4), line, Surf.concrete, [0, 1, 0])
    const lx = 16.7 * Math.sign(x)
    f.box(lx, 1.6, 9.2, 0.8, 0.46, 0.04, rgb('#1d4f91'), Surf.metal)
    signs.push({ text, position: f.p(lx, 1.83, 9.2 - way * 0.07), yaw: way < 0 ? yaw : yaw + Math.PI, width: 0.62, height: 0.32, color: '#f7f7f2' })
  }
  // The two guard cabins get a window on three sides, a door and an air conditioner.
  for (const side of [-1, 1]) {
    const x = 20.6 * side
    for (const z of [-1, 1]) { f.box(x - 0.2 * side, 1.15, -3.2 + z * 2.01, 1.9, 1.15, 0.05, glass, Surf.metal); for (const e of [-1, 0, 1]) f.box(x - 0.2 * side + e * 0.95, 1.15, -3.2 + z * 2.03, 0.06, 1.15, 0.06, white, Surf.metal) }
    f.box(x - 1.61 * side, 1.15, -2.5, 0.05, 1.15, 1.7, glass, Surf.metal); f.box(x - 1.61 * side, ground, -4.3, 0.05, 2.1, 0.85, rgb('#5a6a70'), Surf.metal); f.box(x - 1.65 * side, 1.12, -4, 0.06, 0.04, 0.12, steel, Surf.metal)
    f.box(x - 1.72 * side, 2.52, -3.2, 0.5, 0.07, 3.6, grey, Surf.concrete); f.box(x + 0.6, 3.38, -3.6, 0.8, 0.6, 0.35, rgb('#d3d5d2'), Surf.metal)
    // A barrier for cars, its arm up, its post beside the mast; a number-plate camera looks at the lane.
    barrier(f, 16.35 * side, 7.4, side * 0.12)
    f.post(16.7 * side, ground, 9.2, 0.05, 2.5, white); f.box(16.6 * side, 2.55, 9.3, 0.16, 0.15, 0.34, dark, Surf.metal)
  }
}

/** A cabinet and a striped arm standing almost upright. */
function barrier(f: ReturnType<typeof frame>, x: number, z: number, lean: number) {
  f.box(x, ground, z, 0.55, 0.14, 0.5, grey, Surf.concrete); f.box(x, 0.31, z, 0.34, 0.95, 0.32, yellow, Surf.metal); f.box(x, 1.26, z, 0.38, 0.05, 0.36, dark, Surf.metal)
  for (let k = 0; k < 9; k++) f.box(x + lean * k * 0.4, 1.1 + k * 0.4, z + 0.22, 0.09, 0.42, 0.045, k % 2 ? red : white, Surf.metal)
}

/* ------------------------------------------------------------------ the car park */

/** Painted lines between bays, from the west edge out to the aisle. */
export function bayLines({ from, to, count, depth }: Parking['bays']): [P2, P2][] {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]), u = [(to[0] - from[0]) / l, (to[1] - from[1]) / l], v = [u[1], -u[0]]
  return Array.from({ length: count + 1 }, (_, i) => { const x = from[0] + u[0] * l * i / count, z = from[1] + u[1] * l * i / count; return [[x + v[0] * 0.1, z + v[1] * 0.1], [x + v[0] * depth, z + v[1] * depth]] })
}

export function parkingWorks(a: Amenities, { solid, signs, beds, paint = solid }: Sink) {
  const { bays, islands, fence, sign, booth, boom } = a.parking, lines = bayLines(bays)
  const stroke = (p: P2, q: P2, width = 0.1, color = line) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), x = -(q[1] - p[1]) / l * width / 2, z = (q[0] - p[0]) / l * width / 2; paint.quad([p[0] + x, 0.215, p[1] + z], [q[0] + x, 0.215, q[1] + z], [q[0] - x, 0.215, q[1] - z], [p[0] - x, 0.215, p[1] - z], color, Surf.concrete, [0, 1, 0]) }
  for (const [p, q] of lines) stroke(p, q)
  // A concrete stop in every bay.
  for (let i = 1; i < lines.length; i++) {
    const [p, q] = lines[i - 1], r = lines[i][0], d = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + r[0]) / 2 + (q[0] - p[0]) / d * 0.42, z = (p[1] + r[1]) / 2 + (q[1] - p[1]) / d * 0.42
    solid.box(x, paved, z, 1.7, 0.11, 0.16, i % 2 ? yellow : line, Surf.concrete, -Math.atan2(r[1] - p[1], r[0] - p[0]))
  }
  // Rows for two-wheelers: a line along each end of the stands, a stroke every five.
  for (const row of a.bikes.filter((b) => b.from[0] > 780)) {
    const l = Math.hypot(row.to[0] - row.from[0], row.to[1] - row.from[1]), u = [(row.to[0] - row.from[0]) / l, (row.to[1] - row.from[1]) / l], v = [u[1], -u[0]]
    const side = (d: number, t: number): P2 => [row.from[0] + u[0] * t + v[0] * d, row.from[1] + u[1] * t + v[1] * d]
    stroke(side(1.08, 0), side(1.08, l), 0.09)
    for (let k = 0; k <= row.count; k += 5) stroke(side(-1, l * k / row.count), side(1.08, l * k / row.count), 0.07)
  }
  // Arrows down the aisle: in at the gate end, out again the same way.
  for (const [x, z, way] of [[826.9, -4, -1], [824.4, 8, 1], [819, 26.5, -1]]) {
    const h = 0.21, at = (lx: number, lz: number): P2 => [x + lx * Math.cos(h) - lz * way * Math.sin(h), z + lx * Math.sin(h) + lz * way * Math.cos(h)]
    stroke(at(0, -0.9), at(0, 0.5), 0.14); stroke(at(0, 1.05), at(0.36, 0.35), 0.14); stroke(at(0, 1.05), at(-0.36, 0.35), 0.14)
  }
  for (const ring of islands) {
    const turn = ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + p[0] * q[1] - q[0] * p[1] }, 0), order = turn > 0 ? ring : [...ring].reverse()
    solid.polygon(order, order.slice(2).map((_, i) => [0, i + 1, i + 2]), 0.31, earth, Surf.step)
    let run = 0
    order.forEach((p, i) => { const q = order[(i + 1) % order.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / 0.9)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; solid.box(p[0] + (q[0] - p[0]) * t, 0.1, p[1] + (q[1] - p[1]) * t, l / n + 0.02, 0.26, 0.16, run++ % 2 ? yellow : black, Surf.concrete, -Math.atan2(q[1] - p[1], q[0] - p[0])) } })
    const [x, z] = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length), long = Math.max(...ring.map((p) => p[1])) - Math.min(...ring.map((p) => p[1]))
    const lean = (ring[2][0] - ring[1][0]) / (ring[2][1] - ring[1][1])
    for (let t = -long / 2 + 0.9; t < long / 2 - 0.7; t += 0.9) if (Math.abs(t) > 0.8) beds.push({ species: 'croton', x: x + t * lean, y: 0.31, z: z + t, height: 0.7, crown: 0.85 })
  }
  // Chain-link along the east side, on concrete posts.
  for (let i = 1; i < fence.length; i++) {
    const [p, q] = [fence[i - 1], fence[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), yaw = -Math.atan2(q[1] - p[1], q[0] - p[0]), n = Math.round(l / 2.6)
    for (let k = 0; k <= n; k++) solid.box(p[0] + (q[0] - p[0]) * k / n, ground - 0.05, p[1] + (q[1] - p[1]) * k / n, 0.11, 1.75, 0.11, rgb('#b3b0a6'), Surf.concrete, yaw)
    for (let y = 0.35; y < 1.8; y += 0.34) solid.box((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2, l, 0.016, 0.016, steel, Surf.metal, yaw)
    for (let k = 0; k < l / 0.5; k++) solid.box(p[0] + (q[0] - p[0]) * k * 0.5 / l, 0.3, p[1] + (q[1] - p[1]) * k * 0.5 / l, 0.012, 1.42, 0.012, steel, Surf.metal, yaw)
  }
  // Booth, barrier and a blue sign where the drive turns off the gate forecourt.
  const b = frame(booth, sign.yaw, solid)
  b.box(0, 0.1, 0, 1.9, 0.14, 1.9, grey, Surf.concrete); b.box(0, 0.24, 0, 1.6, 0.95, 1.6, white); b.box(0, 1.19, 0, 1.5, 1, 1.5, glass, Surf.metal); b.box(0, 2.19, 0, 2.1, 0.12, 2.1, rgb('#4d555a'), Surf.metal)
  for (const x of [-0.77, 0.77]) for (const z of [-0.77, 0.77]) b.box(x, 1.19, z, 0.07, 1, 0.07, white, Surf.metal)
  barrier(frame(boom, 0.17, solid), 0, 0, 0.1)
  const f = frame(sign.at, sign.yaw, solid)
  for (const x of [-0.95, 0.95]) f.post(x, 0.1, 0, 0.045, 3, steel)
  f.box(0, 1.95, 0, 2.3, 1.1, 0.06, rgb('#1d4f91'), Surf.metal)
  for (const d of [-1, 1]) {
    const back = d < 0 ? Math.PI : 0
    signs.push({ text: sign.text, position: f.p(0, 2.72, d * 0.045), yaw: sign.yaw + back, width: 1.8, height: 0.4, color: '#f7f7f2' }, { text: 'CARS · TWO-WHEELERS', position: f.p(0, 2.25, d * 0.045), yaw: sign.yaw + back, width: 2, height: 0.24, color: '#f7f7f2' })
  }
  vehicleBarriers(a.barricades, { solid, signs })
}

/** Yellow crowd barriers before the gate, from its photograph: a yellow sheet above, a white board with the college's blue letters below. */
export function vehicleBarriers(barricades: Amenities['barricades'], { solid, signs }: Pick<Sink, 'solid' | 'signs'>) {
  for (const [x, z, yaw] of barricades) {
    const k = frame([x, z], yaw, solid)
    for (const s of [-1, 1]) { k.box(s * 0.95, ground, 0, 0.05, 1.1, 0.05, yellow, Surf.metal); bar(solid, k.p(s * 0.95, ground, -0.3), k.p(s * 0.95, 1.2, 0), 0.045, yellow); bar(solid, k.p(s * 0.95, ground, 0.3), k.p(s * 0.95, 1.2, 0), 0.045, yellow); k.box(s * 0.95, ground, 0, 0.05, 0.05, 0.6, yellow, Surf.metal) }
    for (const y of [0.35, 1.22]) k.box(0, y, 0, 1.95, 0.045, 0.045, yellow, Surf.metal)
    k.box(0, 0.94, 0, 1.88, 0.28, 0.025, yellow, Surf.metal); k.box(0, 0.4, 0, 1.88, 0.53, 0.025, board, Surf.metal)
    for (const d of [-1, 1]) signs.push({ text: 'ssn', position: k.p(0, 0.665, d * 0.02), yaw: yaw + (d < 0 ? Math.PI : 0), width: 1, height: 0.5, color: '#1b6fb5', style: 'logo' })
  }
}

/** What walkers and cars must go round. */
export function gateSolids(a: Amenities, at: P2, yaw: number): P2[][][] {
  const f = frame(at, yaw, null as unknown as Mesher), spot = (lx: number, lz: number): P2 => { const q = f.p(lx, 0, lz); return [q[0], q[2]] }
  return [
    ...a.sheds.filter((s) => s.as === 'entry').flatMap(entrySolids), turned(spot((railing[0] + railing[1]) / 2, 0), yaw, (railing[1] - railing[0]) / 2, 0.08),
    ...[-1, 1].flatMap((s) => [turned(spot(20.6 * s, -3.2), yaw, 1.65, 2.05), turned(spot(16.35 * s, 7.4), yaw, 0.28, 0.25)]),
    turned(a.parking.booth, a.parking.sign.yaw, 0.95, 0.95), turned(a.parking.boom, 0.17, 0.28, 0.25), turned(a.parking.sign.at, a.parking.sign.yaw, 1.05, 0.12),
    ...a.barricades.map(([x, z, y]) => turned([x, z], y, 1, 0.3)),
    ...a.parking.fence.slice(1).map((q, i) => { const p = a.parking.fence[i]; return turned([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], -Math.atan2(q[1] - p[1], q[0] - p[0]), Math.hypot(q[0] - p[0], q[1] - p[1]) / 2, 0.08) }),
    ...a.parking.islands.map((r) => [[...r, r[0]]]),
  ]
}

/* ------------------------------------------------------------------ south of the gate */

/** Cabinets between the walking lanes, across the shed. */
const cabinets = [-1.15, 0, 1.15], readersAt = 1.6, sideWall = 1.95
/** The shed seen along the way people walk: +z towards the road outside, -z towards the campus. */
function entryFrame(ring: P2[], solid: Mesher) {
  const [a, b, c, d] = ring, p = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], q = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], yaw = Math.atan2(q[0] - p[0], q[1] - p[1])
  return { f: frame([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], yaw, solid), yaw, long: Math.hypot(q[0] - p[0], q[1] - p[1]) }
}
/** Half walls, reader cabinets and side rails. The arms of the turnstiles give way, so the two lanes stay open. */
function entrySolids({ ring }: { ring: P2[] }): P2[][][] {
  const { f, yaw, long } = entryFrame(ring, null as unknown as Mesher), at = (x: number, z: number, hw: number, hd: number) => { const q = f.p(x, 0, z); return turned([q[0], q[2]], yaw, hw, hd) }
  return [-1, 1].flatMap((s) => [at(s * sideWall, 0, 0.08, long / 2 - 0.2), at(s * (sideWall + 1.15) / 2, readersAt, (sideWall - 1.15) / 2, 0.05)]).concat(cabinets.map((x) => at(x, readersAt, 0.13, 0.75)))
}

/** A stand with a lit panel, a card plate and a small face camera on a stalk, facing someone walking in. */
function reader(f: ReturnType<typeof frame>, x: number, z: number, face: number) {
  f.box(x, 1.16, z, 0.05, 0.3, 0.05, dark, Surf.metal)
  f.box(x, 1.4, z + face * 0.02, 0.15, 0.25, 0.04, dark, Surf.metal)
  f.box(x, 1.44, z + face * 0.045, 0.115, 0.15, 0.012, rgb('#7fb9d8'), Surf.glow)
  f.box(x, 1.605, z + face * 0.045, 0.03, 0.02, 0.012, rgb('#3c5a66'))
}

/** The biometric entry: a covered way, open at both ends, with two lanes of readers. Told by a student; its look is an estimate. */
function biometricEntry(ring: P2[], roof: string, solid: Mesher, signs: Sink['signs']) {
  const { f, yaw, long } = entryFrame(ring, solid), half = long / 2, wall = rgb('#d6cfbd'), z = readersAt
  f.box(0, 0.02, 0, sideWall * 2 + 0.3, 0.18, long, rgb('#b9b4a8'), Surf.concrete)
  const bays = Math.round(long / 3), height = (x: number) => 2.95 - x * 0.09
  for (const s of [-1, 1]) {
    f.box(s * sideWall, 0.2, 0, 0.14, 0.95, long - 0.4, wall); f.box(s * sideWall, 1.15, 0, 0.2, 0.05, long - 0.4, grey, Surf.concrete)
    for (let i = 0; i <= bays; i++) f.post(s * sideWall, 0.2, -half + 0.2 + i * (long - 0.4) / bays, 0.05, height(s * sideWall) - 0.2, steel)
    f.box(s * (sideWall + 1.15) / 2, 0.98, z, sideWall - 1.15, 0.05, 0.05, steel, Surf.metal); f.box(s * (sideWall + 1.15) / 2, 0.6, z, sideWall - 1.15, 0.04, 0.04, steel, Surf.metal)
  }
  cabinets.forEach((x, i) => {
    // Brushed steel cabinet with a dark top, rounded nose and a green lamp towards the road.
    f.box(x, paved, z, 0.24, 0.88, 1.35, steel, Surf.metal); f.box(x, paved + 0.88, z, 0.27, 0.05, 1.42, dark, Surf.metal)
    for (const e of [-0.68, 0.68]) f.post(x, paved, z + e, 0.12, 0.88, steel, 10)
    f.box(x, 0.78, z + 0.805, 0.08, 0.08, 0.01, rgb('#4fd07a'), Surf.glow)
    if (i === cabinets.length - 1) return
    reader(f, x, z + 0.52, 1); reader(f, x + 0.001, z - 0.52, -1)
    // Three arms from a tilted hub; one bars the lane, two hang back beside the cabinet.
    f.box(x + 0.17, 0.92, z, 0.12, 0.13, 0.13, dark, Surf.metal); f.box(x + 0.5, 0.965, z, 0.6, 0.036, 0.036, steel, Surf.metal)
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) f.box(x + 0.2 + k * 0.012, 0.9 - k * 0.09, z + s * (0.05 + k * 0.05), 0.036, 0.1, 0.05, steel, Surf.metal)
  })
  for (const e of [-half + 2, -2, z, half - 2]) f.box(0, 2.72, e, 0.1, 0.05, 1.2, rgb('#fff1d2'), Surf.glow)
  for (const s of [-1, 1]) {
    f.box(0, 2.3, s * (half - 0.1), sideWall * 2 + 0.2, 0.4, 0.07, rgb('#1d4f91'), Surf.metal)
    signs.push({ text: 'BIOMETRIC ENTRY', position: f.p(0, 2.5, s * (half - 0.055)), yaw: s > 0 ? yaw : yaw + Math.PI, width: 2.7, height: 0.3, color: '#f7f7f2' })
  }
  // Ribbed sheet: one colour.
  const ribs = Math.round(long / 0.34), pale = rgb(roof)
  for (let i = 0; i < ribs; i++) {
    const t = i / ribs, z0 = -half - 0.15 + (long + 0.3) * t, z1 = z0 + (long + 0.3) / ribs, lift = i % 2 * 0.045, tone = pale, x0 = -sideWall - 0.35, x1 = sideWall + 0.35
    for (const up of [1, -1]) solid.quad(f.p(x0, height(x0) + lift + up * 0.01, z0), f.p(x1, height(x1) + lift + up * 0.01, z0), f.p(x1, height(x1) + lift + up * 0.01, z1), f.p(x0, height(x0) + lift + up * 0.01, z1), tone, Surf.metal, [0, up, 0])
    // The step between two ribs, closed, or the sky shows through from the side.
    for (const s of [1, -1]) solid.quad(f.p(x0, height(x0) - 0.01, z0), f.p(x1, height(x1) - 0.01, z0), f.p(x1, height(x1) + 0.055, z0), f.p(x0, height(x0) + 0.055, z0), tone, Surf.metal, f.n(0, 0, s))
  }
}

/** The long shed south of the gate. A student says it is a shop, not the biometric entry. Roof colours are read from orbit; the row of shutters is an estimate. */
function longShed(ring: P2[], roof: string, solid: Mesher) {
  const { f, long } = entryFrame(ring, solid), half = long / 2, wall = rgb('#cfc8b8'), hw = 1.95, height = (x: number) => 3.05 - x * 0.09
  f.box(0, 0.02, 0, hw * 2 + 0.7, 0.18, long + 0.3, rgb('#a9a396'), Surf.concrete); f.box(0, 0.2, 0, hw * 2, 2.55, long - 0.4, wall); f.box(0, 0.2, 0, hw * 2 + 0.06, 0.4, long - 0.34, rgb('#a09886'), Surf.concrete)
  const bays = Math.round(long / 2.9)
  for (let i = 0; i < bays; i++) { const z = -half + (i + 0.5) * long / bays, shut = i % 3 !== 1; f.box(hw + 0.02, 0.35, z, 0.06, 2.05, long / bays - 0.6, shut ? grey : dark, Surf.metal); if (shut) for (let k = 0; k < 9; k++) f.box(hw + 0.06, 0.45 + k * 0.21, z, 0.02, 0.05, long / bays - 0.64, rgb('#777b7b'), Surf.metal); f.box(hw + 0.55, 2.5, z, 1.2, 0.05, long / bays - 0.35, rgb(roof), Surf.metal) }
  const ribs = Math.round(long / 0.34), brick = rgb('#a8705f'), green = rgb('#5d8a78'), pale = rgb(roof)
  for (let i = 0; i < ribs; i++) { const t = i / ribs, z = -half - 0.15 + (long + 0.3) * (i + 0.5) / ribs, tone = t > 0.66 && t < 0.79 ? brick : t >= 0.79 ? green : pale, w = (long + 0.3) / ribs, y = (x: number) => height(x) + i % 2 * 0.04
    for (const up of [1, -1]) solid.quad(f.p(-hw - 0.35, y(-hw) - (up < 0 ? 0.03 : 0), z - w / 2), f.p(hw + 0.35, y(hw) - (up < 0 ? 0.03 : 0), z - w / 2), f.p(hw + 0.35, y(hw) - (up < 0 ? 0.03 : 0), z + w / 2), f.p(-hw - 0.35, y(-hw) - (up < 0 ? 0.03 : 0), z + w / 2), tone, Surf.metal, [0, up, 0])
    for (const s of [1, -1]) solid.quad(f.p(-hw - 0.35, height(-hw) - 0.03, z - w / 2), f.p(hw + 0.35, height(hw) - 0.03, z - w / 2), f.p(hw + 0.35, height(hw) + 0.05, z - w / 2), f.p(-hw - 0.35, height(-hw) + 0.05, z - w / 2), tone, Surf.metal, f.n(0, 0, s)) }
}

/** Only the roofs of these are seen from orbit. What holds them up is the plain local way of building. */
export function southShed({ ring, roof, as }: Pick<Amenities['sheds'][number], 'ring' | 'roof' | 'as'>, solid: Mesher, signs: Sink['signs']) {
  if (as === 'entry') { biometricEntry(ring, roof, solid, signs); return }
  if (as === 'office') { office(ring, { solid, signs }); return }
  if (as === 'shops') { longShed(ring, roof, solid); return }
  const [a, b] = ring, yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(yaw), s = Math.sin(yaw), xs = ring.map(([x, z]) => x * c - z * s), zs = ring.map(([x, z]) => x * s + z * c)
  const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs), mx = (Math.max(...xs) + Math.min(...xs)) / 2, mz = (Math.max(...zs) + Math.min(...zs)) / 2
  const f = frame([mx * c + mz * s, -mx * s + mz * c], yaw, solid), wall = rgb('#d6cfbd'), stained = rgb('#a9a08c'), rim = rgb(roof)
  // A plain room under a flat roof with a low rim; on the block the middle of the roof is dark.
  f.box(0, 0.05, 0, w - 0.3, 2.9, d - 0.3, wall); f.box(0, 0.05, 0, w - 0.24, 0.45, d - 0.24, stained, Surf.concrete); f.box(0, 2.95, 0, w, 0.14, d, as === 'block' ? rgb('#5b5350') : rim, Surf.concrete)
  for (const e of [-1, 1]) { f.box(0, 3.09, e * (d / 2 - 0.12), w, 0.22, 0.24, rim, Surf.concrete); f.box(e * (w / 2 - 0.12), 3.09, 0, 0.24, 0.22, d - 0.48, rim, Surf.concrete) }
  f.box(w * 0.18, 0.2, d / 2 - 0.14, 0.95, 2.05, 0.05, rgb('#3e5a6b'), Surf.metal); f.box(-w * 0.22, 1.3, d / 2 - 0.14, 1, 0.8, 0.04, dark, Surf.metal)
  for (let k = 0; k < 5; k++) f.box(-w * 0.22 - 0.4 + k * 0.2, 1.3, d / 2 - 0.1, 0.025, 0.8, 0.025, white, Surf.metal)
}
