import { BufferGeometry, Float32BufferAttribute } from 'three'
import { Mesher, Surf, rgb, type V3 } from './mesher.ts'

/**
 * The near neighbourhood outside the wall: the highway and its junction, power lines, the cinema and flats, bus stops and houses.
 * Where things stand comes from OpenStreetMap and outlines seen from orbit (data/campus/locality.json); how they look is an estimate.
 * Everything here is plain arithmetic, so tests can check it without a browser.
 */
export type P2 = [number, number]
export interface Road { id: string; name?: string; kind: string; half: number; line: P2[] }
export interface PowerLine { id: string; kv: number; cables: number; line: P2[] }
export interface Stop { name: string; side: 'east' | 'west'; at: P2; lengthM: number; depthM: number }
export interface Locality {
  roads: Road[]; power: PowerLine[]; mast: { at: P2; heightM: number }
  cinema: { name: string; heightM: number; outline: P2[] }; flats: { id: string; floors: number; outline: P2[] }[]; empty: EmptyFlats
  rising: { blocks: { ring: P2[]; floors: number; court?: boolean; bare?: boolean }[]; shed: P2[] }
  wonderla: { outline: P2[]; coaster: { line: P2[]; heightM: number }; wheel: { at: P2; towerM: number; wheelM: number }; spin: { at: P2; heightM: number }; halls: P2[][]; green: P2[][] }
  busStops: Stop[]; shops: { name: string; at: P2 }[]; detail: { center: P2; radiusM: number }; opening: [number, number]
}
/** Bare flats seen from orbit. Each mass is a box in its wing: from and to along the front, from and to in depth, floors short of the full height, and 1 for a tiled terrace. */
export interface EmptyFlats { id: string; name: string | null; floors: number; wings: { ring: P2[]; masses: number[][]; blank: 'south' | 'east' }[] }
export interface Words { text: string; position: V3; yaw: number; width: number; height: number; color: string }
export type House = [number, number, number, number, number]
/** x, y of the base, z, size x, y, z, yaw, colour */
export type Part = [number, number, number, number, number, number, number, string]

const OMR_WEST = 'way/829077055', OMR_EAST = 'way/829077056', ROUND = 'way/1595477472'
const hash = (x: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v) }
const road = (l: Locality, id: string) => l.roads.find((r) => r.id === id)!
export function nearest([x, z]: P2, line: P2[]) {
  let best = { d: Infinity, at: line[0], dir: [0, 1] as P2 }
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, len = Math.hypot(dx, dz) || 1
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz)
    if (d < best.d) best = { d, at: [px, pz], dir: [dx / len, dz / len] }
  }
  return best
}
function walkLine(line: P2[], step: number) {
  const out: P2[] = [line[0]]
  for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]) }
  return out
}

// ---------------------------------------------------------------- roads
/** Painted edges, left out where another road joins or crosses. Pairs of points. */
export function edgeLines(l: Locality): [P2, P2][] {
  const out: [P2, P2][] = []
  for (const r of l.roads) {
    const others = l.roads.filter((o) => o !== r), pts = walkLine(r.line, 6)
    for (const side of [-1, 1]) for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = side * (r.half - 0.3), nx = -(b[1] - a[1]) / len * o, nz = (b[0] - a[0]) / len * o
      const p: P2 = [a[0] + nx, a[1] + nz], q: P2 = [b[0] + nx, b[1] + nz]
      if (!others.some((other) => nearest(p, other.line).d < other.half || nearest(q, other.line).d < other.half)) out.push([p, q])
    }
  }
  return out
}
/** The parts of a campus kerb that do not run across the highway, so the way out of the gate is open. */
export function offHighway(l: Locality, a: P2, b: P2): [P2, P2][] {
  if (Math.max(a[0], b[0]) < 850) return [[a, b]]
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))), at = (k: number): P2 => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], out: [P2, P2][] = []
  let from = -1
  for (let k = 0; k <= n; k++) {
    // A kerb that runs along the highway closes the mouth of the junction, so it goes from further off.
    const crosses = (r: Road) => { const q = nearest(at(k + 0.5), r.line), along = Math.abs(q.dir[0] * (b[0] - a[0]) + q.dir[1] * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); return q.d < r.half + (along > 0.8 ? 9 : 1) }
    const clear = k < n && !l.roads.some((r) => crosses(r))
    if (clear && from < 0) from = k
    if (!clear && from >= 0) { out.push([at(from), at(k)]); from = -1 }
  }
  return out
}
/** Tar between the end of the campus apron and the near side of the highway. */
export const mouth: [V3, V3, V3, V3] = [[870, 0.2, 51], [901, 0.2, 48], [891, 0.2, 70], [889, 0.2, 76]]
/** Dashes between the lanes. */
export function laneDashes(l: Locality, reach: number): [P2, P2][] {
  const out: [P2, P2][] = [], [cx, cz] = l.detail.center
  for (const r of l.roads) if (r.half > 4) for (const o of [-r.half / 3, r.half / 3]) {
    const pts = walkLine(r.line, 4.5)
    for (let i = 1; i < pts.length; i += 2) {
      const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len * o, nz = (b[0] - a[0]) / len * o
      if (Math.hypot(a[0] - cx, a[1] - cz) < reach && r.id !== ROUND && !l.roads.some((q) => q !== r && nearest(a, q.line).d < q.half + 1)) out.push([[a[0] + nx, a[1] + nz], [a[0] + nx + (b[0] - a[0]) * 0.67, a[1] + nz + (b[1] - a[1]) * 0.67]])
    }
  }
  return out
}
/** The concrete divider between the two sides of the highway, in runs: it stops for the gate and the roundabout. */
export function divider(l: Locality): P2[][] {
  const west = road(l, OMR_WEST).line, runs: P2[][] = [[]]
  for (const p of walkLine(road(l, OMR_EAST).line, 6)) {
    const q = nearest(p, west), mid: P2 = [(p[0] + q.at[0]) / 2, (p[1] + q.at[1]) / 2]
    if (q.d > 7 && q.d < 16 && !(mid[1] > l.opening[0] && mid[1] < l.opening[1]) && mid[1] > -82) runs.at(-1)!.push(mid)
    else if (runs.at(-1)!.length) runs.push([])
  }
  return runs.filter((r) => r.length > 1)
}

/** Ground beyond the wall that a visitor may walk on: out of the gate, across the gap in the divider, and along both verges to the bus stops. */
/** The road between the main gate and the highway: outside the wall, open to walkers and to cars. */
export const forecourt: P2[] = [[796, 40], [829, 53], [861, 70], [882, 66], [876, 98], [829, 101], [800, 82], [796, 40]]
export function roadside(l: Locality): { walk: P2[][]; solid: P2[][][] } {
  const at = (line: P2[], z: number, o: number): P2 => {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]]
      if ((a[1] - z) * (b[1] - z) <= 0 && a[1] !== b[1]) { const t = (z - a[1]) / (b[1] - a[1]), dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), s = -dz / len > 0 ? 1 : -1; return [a[0] + dx * t + s * -dz / len * o, z + s * dx / len * o] }
    }
    throw new Error(`the highway does not reach z ${z}`)
  }
  const west = road(l, OMR_WEST).line, east = road(l, OMR_EAST).line
  const strip = (line: P2[], z0: number, z1: number, o0: number, o1: number) => { const zs = Array.from({ length: Math.ceil((z1 - z0) / 8) + 1 }, (_, i, ) => Math.min(z1, z0 + i * 8)); return shut([...zs.map((z) => at(line, z, o0)), ...zs.reverse().map((z) => at(line, z, o1))]) }
  const [open, shutAt] = l.opening
  const walk = [
    forecourt,
    shut([[838, 84], [850, 60], at(west, open + 4, 0), at(west, 92, 0), [872, 94]]),
    shut([at(west, open + 1, -3), at(east, open + 1, 3), at(east, shutAt - 1, 3), at(west, shutAt - 1, -3)]),
    strip(west, open + 2, 146, -8.2, 3.2), strip(west, 127, 146, -11.4, -5), strip(east, open - 4, 144, -3.2, 12.4),
  ]
  const solid: P2[][][] = divider(l).flatMap((run) => run.slice(1).map((b, i) => [band(run[i], b, 0.34)])).filter(([r]) => Math.abs(r[0][1] - 100) < 90)
  for (const stop of l.busStops) { const f = stopFrame(l, stop), h = stop.lengthM / 2; solid.push([shut([f.p(-h, -stop.depthM / 2 - 0.1), f.p(h, -stop.depthM / 2 - 0.1), f.p(h, -stop.depthM / 2 + 0.95), f.p(-h, -stop.depthM / 2 + 0.95)])]) }
  return { walk, solid }
}
const shut = (r: P2[]): P2[] => [...r, r[0]]
const band = (a: P2, b: P2, half: number): P2[] => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len * half, nz = (b[0] - a[0]) / len * half; return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz], [a[0] + nx, a[1] + nz]] }

/** Local axes at a place: `u` along the front, `out` towards the road. */
function frame([x, z]: P2, out: P2) {
  const u: P2 = [out[1], -out[0]], yaw = Math.atan2(out[0], out[1])
  return { yaw, u, out, p: (a: number, b: number): P2 => [x + u[0] * a + out[0] * b, z + u[1] * a + out[1] * b] }
}
function stopFrame(l: Locality, stop: Stop) {
  const n = nearest(stop.at, road(l, stop.side === 'east' ? OMR_EAST : OMR_WEST).line)
  return frame(stop.at, [(n.at[0] - stop.at[0]) / n.d, (n.at[1] - stop.at[1]) / n.d])
}

// ---------------------------------------------------------------- power
/** Height, half width at the foot, and for each level its height and arm reach. */
const towerOf = (kv: number) => kv < 150 ? { h: 28, foot: 2.6, arms: [[18.6, 3.5], [21.9, 3.2], [25.2, 2.8]] } : { h: 39, foot: 3.9, arms: [[24.5, 6.2], [29.4, 6.6], [34.3, 5.6]] }
const DROP = 1.9
/** Which arm ends carry a cable: a single circuit staggers left, right, left. */
const ends = (cables: number) => [0, 1, 2].flatMap((k) => cables > 3 ? [[k, -1], [k, 1]] : [[k, k % 2 ? 1 : -1]])

/** Every mapped pylon. Two map layers disagree by a metre or two, so a foot that would touch a carriageway is moved to its edge. */
export function pylons(l: Locality, reach: number) {
  const [cx, cz] = l.detail.center
  const clear = (at: P2, foot: number): P2 => { for (const r of l.roads) { const n = nearest(at, r.line), need = r.half + foot + 0.3; if (n.d > 0.5 && n.d < need) return [n.at[0] + (at[0] - n.at[0]) / n.d * need, n.at[1] + (at[1] - n.at[1]) / n.d * need] } return at }
  return l.power.flatMap((w) => w.line.map((at, i) => {
    const a = w.line[Math.max(0, i - 1)], b = w.line[Math.min(w.line.length - 1, i + 1)]
    const turn = (p: P2, q: P2): P2 => { const n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / n, (q[1] - p[1]) / n] }
    const u = turn(a, at), v = turn(at, b), d: P2 = [u[0] + v[0], u[1] + v[1]]
    return { line: w.id, index: i, kv: w.kv, cables: w.cables, at: clear(at, towerOf(w.kv).foot), yaw: Math.atan2(d[0], d[1]), d: Math.hypot(at[0] - cx, at[1] - cz) }
  })).filter((p) => p.d < reach)
}
/** Towers nearer to the middle of the detail than this are drawn in full. Beyond it nobody can walk up to one. */
export const NEAR_TOWERS = 1150
/** One lattice tower, arms along local x: angle-iron legs on concrete feet, braced panels that shorten as the body narrows, and a peak that carries the earth wire. */
export function pylon(kv: number, cables: number, simple: boolean) {
  const m = new Mesher(), { h, foot, arms } = towerOf(kv), zinc = rgb('#a9b0b2'), dull = rgb('#90989a'), cast = rgb('#a8a297'), glass = rgb('#6d8a80'), leg = simple ? 0.16 : 0.115, thin = simple ? 0.08 : 0.042
  const bar = (a: V3, b: V3, r: number, tone = zinc) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], up = Math.abs(d[1]) > Math.hypot(d[0], d[2]) * 4 ? [1, 0, 0] : [0, 1, 0]
    const u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], ul = Math.hypot(...u) || 1, w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], wl = Math.hypot(...w) || 1
    const at = (p: V3, i: number): V3 => { const t = i * 2.0944, c = Math.cos(t) * r / ul, s = Math.sin(t) * r / wl; return [p[0] + u[0] * c + w[0] * s, p[1] + u[1] * c + w[1] * s, p[2] + u[2] * c + w[2] * s] }
    for (let i = 0; i < 3; i++) { const t = (i + 0.5) * 2.0944, c = Math.cos(t) / ul, s = Math.sin(t) / wl; m.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), tone, Surf.metal, [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s]) }
  }
  const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  const waist = h * 0.56, cage = kv < 150 ? 0.72 : 0.95, crown = arms[2][0] + 1.5
  const wide = (y: number) => y < waist ? foot + (cage - foot) * (y / waist) : y < crown ? cage - cage * 0.18 * (y - waist) / (crown - waist) : cage * 0.82 + (0.09 - cage * 0.82) * (y - crown) / (h - crown)
  const corner = (y: number, i: number): V3 => { const w = wide(y); return [i === 0 || i === 3 ? -w : w, y, i < 2 ? -w : w] }
  // A panel is about as high as the body is wide there.
  const levels = [0.7]; while (levels[levels.length - 1] < h - 0.6) { const y = levels[levels.length - 1], next = y + Math.max(simple ? 4.4 : 1.55, wide(y) * (simple ? 2.6 : 1.75)); levels.push(next > h - 0.8 ? h : y < waist && next > waist - 0.7 ? Math.max(waist, y + 1) : next) }
  for (let k = 1; k < levels.length; k++) for (let i = 0; i < 4; i++) {
    const [y0, y1] = [levels[k - 1], levels[k]], j = (i + 1) % 4, tall = y1 - y0 > 3.2
    const [a, b, c, d] = [corner(y0, i), corner(y0, j), corner(y1, i), corner(y1, j)]
    bar(a, c, leg * (y0 < waist ? 1 : 0.75)); bar(a, d, thin, dull)
    if (simple) continue
    bar(b, c, thin, dull); if (k % 2 === 1 || tall) bar(c, d, thin)
    // Short stays hold the long legs of the lower panels against buckling.
    if (tall) { const s = mix(a, d, 0.25), t = mix(b, c, 0.25); bar(s, mix(a, c, 0.36), thin * 0.75, dull); bar(t, mix(b, d, 0.36), thin * 0.75, dull); bar(mix(c, b, 0.25), mix(a, c, 0.68), thin * 0.75, dull); bar(mix(d, a, 0.25), mix(b, d, 0.68), thin * 0.75, dull) }
  }
  for (let i = 0; i < 4; i++) {
    const [x, , z] = corner(0.4, i)
    m.box(x, -0.4, z, 0.95, 0.72, 0.95, cast, Surf.concrete); m.box(x, 0.32, z, 0.6, 0.5, 0.6, cast, Surf.concrete)
  }
  for (const [k, side] of ends(cables)) {
    const [y, reach] = arms[k], tip: V3 = [side * reach, y, 0], up = 1.45, low = wide(y), high = wide(y + up)
    for (const z of [-1, 1]) {
      const under: V3 = [side * low, y, z * low], over: V3 = [side * high, y + up, z * high]
      bar(under, tip, thin * 1.35); bar(over, tip, thin * 1.2)
      if (!simple) for (const [t, q] of [[0.3, 0], [0.62, 0.3]]) { bar(mix(under, tip, t), mix(over, tip, t), thin * 0.8, dull); bar(mix(under, tip, t), mix(over, tip, q), thin * 0.8, dull) }
    }
    if (!simple) for (const t of [0.3, 0.62]) bar(mix([side * low, y, -low], tip, t), mix([side * low, y, low], tip, t), thin * 0.8, dull)
    // Glass discs on a rod, and the clamp the cable lies in.
    if (simple) bar(tip, [tip[0], y - DROP, 0], 0.09, glass)
    else {
      bar(tip, [tip[0], y - DROP, 0], 0.035, dull)
      for (let i = 0; i < 9; i++) m.cylinder(tip[0], y - 0.38 - i * 0.155, 0, 0.135, 0.05, 0.075, 6, glass, Surf.metal)
      m.box(tip[0], y - DROP - 0.05, 0, 0.09, 0.12, 0.42, dull, Surf.metal)
    }
  }
  if (!simple) {
    // Spikes against climbing, and the yellow danger plate every line carries.
    const y = 3.2; for (let i = 0; i < 4; i++) { const a = corner(y, i), b = corner(y, (i + 1) % 4), out = (p: V3, r: number, up: number): V3 => [p[0] * (1 + r / wide(y)), p[1] + up, p[2] * (1 + r / wide(y))]; for (const [r, up] of [[0.12, 0], [0.3, 0.16], [0.48, 0.32]]) bar(out(a, r, up), out(b, r, up), 0.012, dull); bar(a, out(a, 0.5, 0.34), 0.025, dull) }
    const w = wide(2.5); m.box(0, 2.2, w + 0.05, 0.42, 0.5, 0.02, rgb('#d9b21f'), Surf.metal); bar([-w, 2.45, w], [w, 2.45, w], 0.03, dull)
  }
  return m
}
/** Cables hanging between the arms, as pairs of points for one line-segment batch. */
export function wires(l: Locality, reach: number, steps: number) {
  const out: number[] = [], all = pylons(l, reach)
  for (const a of all) {
    const b = all.find((p) => p.line === a.line && p.index === a.index + 1); if (!b) continue
    const { h, arms } = towerOf(a.kv), span = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]), sag = Math.min(8.5, span * 0.026)
    const end = (p: typeof a, side: number, r: number, y: number): V3 => [p.at[0] + Math.cos(p.yaw) * side * r, y, p.at[1] - Math.sin(p.yaw) * side * r]
    for (const [k, side] of [...ends(a.cables), [-1, 0]]) {
      const [y, r] = k < 0 ? [h, 0] : [arms[k][0] - DROP, arms[k][1]], p = end(a, side, r, y), q = end(b, side, r, y), low = k < 0 ? sag * 0.7 : sag
      const at = (t: number): V3 => [p[0] + (q[0] - p[0]) * t, y - 4 * low * t * (1 - t), p[2] + (q[2] - p[2]) * t]
      for (let i = 0; i < steps; i++) out.push(...at(i / steps), ...at((i + 1) / steps))
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(out, 3))
}

/** Slanted concrete divider; `uv.x` counts three-metre panels so one painted picture covers it. */
export function dividerMesh(l: Locality) {
  const m = new Mesher(), white: V3 = [1, 1, 1]
  for (const run of divider(l)) {
    let walked = 0
    for (let i = 1; i < run.length; i++) {
      const [a, b] = [run[i - 1], run[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: P2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], u0 = walked / 3, u1 = u0 + len / 3
      for (const s of [-1, 1]) m.quad([a[0] + n[0] * 0.3 * s, 0.18, a[1] + n[1] * 0.3 * s], [b[0] + n[0] * 0.3 * s, 0.18, b[1] + n[1] * 0.3 * s], [b[0] + n[0] * 0.12 * s, 1.05, b[1] + n[1] * 0.12 * s], [a[0] + n[0] * 0.12 * s, 1.05, a[1] + n[1] * 0.12 * s], white, 0, [n[0] * s, 0.2, n[1] * s], undefined, [u0, 0, u1, 0.86])
      m.quad([a[0] - n[0] * 0.12, 1.05, a[1] - n[1] * 0.12], [b[0] - n[0] * 0.12, 1.05, b[1] - n[1] * 0.12], [b[0] + n[0] * 0.12, 1.05, b[1] + n[1] * 0.12], [a[0] + n[0] * 0.12, 1.05, a[1] + n[1] * 0.12], white, 0, [0, 1, 0], undefined, [u0, 0.92, u1, 0.98])
      walked += len
    }
    for (const [p, q] of [[run[0], run[1]], [run.at(-1)!, run.at(-2)!]]) { const yaw = Math.atan2(p[0] - q[0], p[1] - q[1]); m.box(p[0], 0.18, p[1], 0.62, 0.87, 0.1, white, 0, yaw) }
  }
  return m
}

// ---------------------------------------------------------------- landmarks beside the road
interface Sink { solid: Mesher; glass: Mesher; signs: Words[] }

export function mast(l: Locality, m: Mesher) {
  const [x, z] = l.mast.at, h = l.mast.heightM, steel = rgb('#b9bfc1')
  m.cylinder(x, 0.17, z, 0.9, 0.9, 0.5, 12, rgb('#a7a297'), Surf.concrete)
  m.cylinder(x, 0.6, z, 0.3, 0.13, h - 0.6, 10, steel, Surf.metal, false)
  m.cylinder(x, h - 0.5, z, 1.15, 1.15, 0.12, 16, steel, Surf.metal)
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, px = x + Math.cos(a) * 1.35, pz = z + Math.sin(a) * 1.35; m.box(px, h - 0.72, pz, 0.62, 0.24, 0.46, rgb('#4b5053'), Surf.metal, -a); m.box(px, h - 0.76, pz, 0.5, 0.05, 0.36, rgb('#fff1d2'), Surf.glow, -a, { bottom: true }) }
  // Kerb of the island, painted in turns.
  const ring = road(l, ROUND), xs = ring.line.map((p) => p[0]), zs = ring.line.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, r = (Math.max(...xs) - Math.min(...xs)) / 2 - ring.half - 0.3
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; m.box(cx + Math.cos(a) * r, 0.17, cz + Math.sin(a) * r, 0.28, 0.3, r * Math.PI / 36 * 1.01, rgb(i % 2 ? '#1d1e1f' : '#e3b92a'), Surf.concrete, -a) }
}

/** Both shelters as in the street photographs of May 2026: a raised floor of red and cream squares, plastered posts, a sheet roof, a long blue board, pipe rails to sit on and posters hung at the back. The small print is left out. */
export function busStop(l: Locality, stop: Stop, { solid, signs }: Sink, low = false) {
  const f = stopFrame(l, stop), L = stop.lengthM, D = stop.depthM, steel = rgb('#a9b0b2'), blue = rgb('#1f4f9c'), light = rgb('#3f8fcf'), post = rgb('#b3aa9b'), red = rgb('#8c3a2c'), cream = rgb('#e0d6bf'), line = road(l, stop.side === 'east' ? OMR_EAST : OMR_WEST)
  const box = (a: number, y: number, b: number, sx: number, sy: number, sz: number, c: V3, s: typeof Surf[keyof typeof Surf], o = {}) => { const [x, z] = f.p(a, b); solid.box(x, y, z, sx, sy, sz, c, s, f.yaw, o) }, at = (a: number, b: number, y: number): V3 => { const [x, z] = f.p(a, b); return [x, y, z] }
  // Bare earth between the tarmac and the floor.
  const bay = nearest(stop.at, line.line).d - line.half - D / 2
  box(0, 0.12, D / 2 + bay / 2, L + 9, 0.05, Math.max(0.6, bay - 0.4), rgb('#9a7a5e'), Surf.concrete)
  const W = L + 1.2, d = D + 0.9, y = 0.52; box(0, 0.1, 0, W, y - 0.1, d, rgb('#b7aa97'), Surf.concrete); box(L * 0.22, 0.1, d / 2 + 0.3, 3.2, 0.2, 0.6, red, Surf.concrete)
  const nx = low ? 10 : 30, nz = low ? 3 : 10
  for (let i = 0; i < nx; i++) { for (let k = 0; k < nz; k++) { const u0 = -W / 2 + W * i / nx, u1 = u0 + W / nx, v0 = -d / 2 + d * k / nz, v1 = v0 + d / nz; solid.quad(at(u0, v0, y + 0.004), at(u1, v0, y + 0.004), at(u1, v1, y + 0.004), at(u0, v1, y + 0.004), (i + k) % 2 ? red : cream, Surf.tile, [0, 1, 0]) } box(-W / 2 + W * (i + 0.5) / nx, 0.18, d / 2 + 0.01, W / nx, y - 0.2, 0.02, i % 2 ? red : cream, Surf.tile) }
  const bays = 4
  for (let i = 0; i <= bays; i++) { const a = -L / 2 + 0.35 + i * (L - 0.7) / bays; box(a, y, -D / 2 + 0.25, 0.24, 2.6, 0.24, post, Surf.plaster); if (i % 2 === 0) box(a, y, D / 2 - 0.45, 0.26, 2.85, 0.26, post, Surf.plaster) }
  { const h = L / 2 + 0.5, y0 = y + 2.6, y1 = y + 2.95, b0 = -D / 2 - 0.4, b1 = D / 2 + 0.3
    for (const [o, up, c] of [[0, 1, '#6f7672'], [-0.05, -1, '#5b6062']] as const) solid.quad(at(-h, b0, y0 + o), at(h, b0, y0 + o), at(h, b1, y1 + o), at(-h, b1, y1 + o), rgb(c), Surf.metal, [0, up, 0]) }
  // The board: two thirds deep blue with the name, a lighter panel at the end.
  const by = y + 2.32, bz = D / 2 + 0.36, w1 = L * 0.68, w2 = L * 0.3; box(-L * 0.16, by, bz, w1, 1.02, 0.1, blue, Surf.metal, { bottom: true }); box(L * 0.345, by + 0.05, bz, w2, 0.92, 0.1, light, Surf.metal, { bottom: true })
  const say = (text: string, a: number, up: number, width: number, height: number) => signs.push({ text, position: at(a, bz + 0.07, by + up), yaw: f.yaw, width, height, color: '#f4f6f7' })
  say(stop.name, -L * 0.16, 0.66, w1 * 0.9, 0.5); say('BUS STOP', -L * 0.16, 0.24, 2, 0.32)
  if (low) return
  for (let i = 0; i < 4; i++) box(L * 0.345 - (i % 2) * 0.15, by + 0.72 - i * 0.16, bz + 0.055, w2 * (0.72 - (i % 2) * 0.14), 0.05, 0.01, cream, Surf.metal)
  // Pipes to sit and lean on, and posters hung between the back posts.
  for (const [h, b] of [[0.45, 0.55], [0.47, 0.75], [0.95, 0.42]] as const) box(0, y + h, -D / 2 + b, L - 0.9, 0.06, 0.06, steel, Surf.metal, { bottom: true })
  for (let i = 0; i <= bays * 2; i++) box(-L / 2 + 0.5 + i * (L - 1) / (bays * 2), y, -D / 2 + 0.6, 0.05, 0.47, 0.05, steel, Surf.metal)
  for (const [a, w, c] of [[-L * 0.24, 2.1, '#8c5a78'], [L * 0.2, 2.5, '#9b8a5c']] as const) { box(a, y + 1.5, -D / 2 + 0.42, w, 1, 0.03, rgb(c), Surf.concrete, { bottom: true }); box(a - w * 0.28, y + 1.6, -D / 2 + 0.44, w * 0.26, 0.8, 0.02, cream, Surf.concrete); box(a + w * 0.18, y + 2.1, -D / 2 + 0.44, w * 0.45, 0.14, 0.02, cream, Surf.concrete) }
}

/** The gold marks on the cinema's screen: middle, height and which way each bends, in shares of the front. Laid out by eye. */
export const rakkiChevrons: [number, number, 1 | -1][] = [[0.29, 0.9, 1], [0.45, 0.93, 1], [0.62, 0.92, -1], [0.79, 0.93, 1], [0.93, 0.92, -1], [0.27, 0.74, -1], [0.41, 0.77, -1], [0.57, 0.78, 1], [0.73, 0.78, -1], [0.88, 0.76, 1], [0.32, 0.58, 1], [0.48, 0.62, -1], [0.64, 0.64, -1], [0.8, 0.62, 1], [0.94, 0.61, 1], [0.27, 0.42, 1], [0.42, 0.44, 1], [0.55, 0.47, -1], [0.7, 0.49, 1], [0.34, 0.26, -1], [0.48, 0.28, 1], [0.27, 0.12, -1], [0.4, 0.13, 1]]
/**
 * Rakki Cinemas from the street photographs of May 2026: a long blue-grey hall, and across its short end a copper-edged front with a dark
 * ribbed screen, gold chevrons, a pale panel of names, and a corner cut away under a rising copper edge. Heights are read by eye. The logo is not copied.
 */
export function cinema(l: Locality, { solid, glass, signs }: Sink, low = false) {
  const o = l.cinema.outline, H = l.cinema.heightM, a = o[3], b = o[4] ?? o[0], W = Math.hypot(b[0] - a[0], b[1] - a[1]), DEEP = Math.hypot(o[1][0] - o[0][0], o[1][1] - o[0][1])
  const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], back: P2 = [(o[1][0] + o[2][0]) / 2, (o[1][1] + o[2][1]) / 2], len = Math.hypot(back[0] - mid[0], back[1] - mid[1])
  const f = frame(mid, [(mid[0] - back[0]) / len, (mid[1] - back[1]) / len]), slate = rgb('#6b7076'), pale = rgb('#b9bbb9'), copper = rgb('#a8714a'), dark = rgb('#3a3337'), rib = rgb('#4a4146'), gold = rgb('#c7a768'), white = rgb('#d9dad7'), black = rgb('#17191c')
  const box = (u: number, y: number, d: number, sx: number, sy: number, sz: number, c: V3, s: typeof Surf[keyof typeof Surf] = Surf.concrete, opt = {}) => { const [x, z] = f.p(u, -d); solid.box(x, y, z, sx, sy, sz, c, s, f.yaw, opt) }
  const at = (u: number, y: number, d: number): V3 => { const [x, z] = f.p(u, -d); return [x, y, z] }, N: V3 = [f.out[0], 0, f.out[1]]
  const face = (q: [number, number][], d: number, c: V3, s: typeof Surf[keyof typeof Surf] = Surf.concrete) => { solid.quad(at(...q[0], d), at(...q[1], d), at(...q[2], d), at(...q[3], d), c, s, N) }
  // The hall, stepping down towards the back, with its long blank sides, a row of cooling units and a few small windows.
  for (const [d0, d1, w, h] of [[6, 38, W, H - 0.4], [38, 62, W - 1.4, H - 2.6], [62, DEEP, W - 2.6, H - 4.6]] as const) {
    box(0, 0.1, (d0 + d1) / 2, w, h, d1 - d0, slate); box(0, h + 0.1, (d0 + d1) / 2, w - 0.6, 0.06, d1 - d0 - 0.6, rgb('#dcdbd6'), Surf.metal)
    for (const s of [-1, 1]) { box(s * (w / 2 - 0.12), h + 0.1, (d0 + d1) / 2, 0.24, 0.7, d1 - d0, slate); if (!low) for (let d = d0 + 4; d < d1; d += 6) box(s * (w / 2 + 0.02), 0.1, d, 0.08, h, 0.06, rgb('#5f6469')) }
  }
  const side = W / 2
  if (!low) {
    for (let i = 0; i < 8; i++) { box(side + 0.55, 6.2, 17 + i * 2.1, 0.8, 1.25, 1.6, white, Surf.metal); box(side + 0.96, 6.45, 17 + i * 2.1, 0.03, 0.8, 0.8, black, Surf.metal) }
    box(side + 0.5, 5.95, 24.5, 1.1, 0.12, 17.6, rgb('#4c5054'), Surf.metal); for (const y of [4, 6.6, 9.2, 11.8]) box(side + 0.03, y, 9.5, 0.08, 1.1, 0.7, white)
    box(4, H - 2.3, 47, 9, 1, 5, rgb('#4c5054'), Surf.metal); for (let i = 0; i < 5; i++) box(0.6 + i * 1.7, H - 1.3, 47, 1.3, 1.6, 1.8, white, Surf.metal)
  }
  // Ground floor, dark behind its columns, under the copper band.
  const y0 = 3.6, top = H + 0.6, V = top - y0, U = (k: number) => -W / 2 + W * k, Y = (k: number) => y0 + V * k
  box(0, 0.1, 5.4, W - 1, y0, 1.2, black); for (let i = 0; i <= 5; i++) box(U(0.02 + i * 0.192), 0.1, 1.2, 0.7, y0, 0.7, pale)
  box(0, y0, 3.2, W - 0.4, V, 5.8, slate)
  // The front itself, in five pieces.
  face([[U(0), Y(0)], [U(0.2), Y(0)], [U(0.2), Y(1)], [U(0), Y(1)]], 0.24, pale)
  face([[U(0.2), Y(0.02)], [U(0.48), Y(0.02)], [U(0.48), Y(1)], [U(0.2), Y(1)]], 0.22, dark, Surf.metal); face([[U(0.48), Y(0.02)], [U(0.86), Y(0.5)], [U(0.86), Y(1)], [U(0.48), Y(1)]], 0.22, dark, Surf.metal); face([[U(0.86), Y(0.5)], [U(1), Y(0.5)], [U(1), Y(1)], [U(0.86), Y(1)]], 0.22, dark, Surf.metal)
  glass.quad(at(U(0.48), Y(0.02), 0.2), at(U(0.74), Y(0.02), 0.2), at(U(0.74), Y(0.348), 0.2), at(U(0.48), Y(0.025), 0.2), rgb('#20262b'), 90 as 0, N, undefined, [0, 0, 1, 1])
  face([[U(0.74), Y(0.02)], [U(0.86), Y(0.02)], [U(0.86), Y(0.5)], [U(0.74), Y(0.348)]], 0.22, pale); face([[U(0.86), Y(0.02)], [U(1), Y(0.02)], [U(1), Y(0.5)], [U(0.86), Y(0.5)]], 0.22, pale)
  const under = (k: number) => k < 0.48 ? 0.03 : k > 0.86 ? 0.51 : 0.03 + (k - 0.48) / 0.38 * 0.48, step = low ? 0.02 : 0.0105
  for (let k = 0.208; k < 0.995; k += step) { const lo = Y(under(k) + 0.012); box(U(k), lo, 0.12, W * step * 0.5, top - lo - 0.05, 0.14, rib, Surf.metal) }
  // Chevrons, made of the same upright slats in gold.
  const wide = 0.052, slat = low ? 0.026 : 0.0105
  for (const [k, v, bend] of rakkiChevrons) for (let t = -wide; t <= wide + 1e-6; t += slat) { const x = k + t, y = v + bend * (0.034 - Math.abs(t) * 1.15); if (x < 0.212 || x > 0.988 || y - 0.045 < under(x) + 0.02 || y + 0.045 > 0.985) continue; box(U(x), Y(y - 0.04), 0.02, W * slat * 0.8, V * 0.085, 0.08, gold, Surf.metal) }
  // Copper edges: over the top, down the left, along the foot, and up the cut-away corner.
  box(0, top - 0.6, 2.9, W + 0.9, 1.1, 6.6, copper); box(U(0) - 0.2, y0 - 0.2, 2.9, 0.55, V + 0.6, 6.6, copper); box(U(0.36), y0 - 0.45, 2.6, W * 0.74, 0.55, 6.9, copper); box(U(1) + 0.12, Y(0.5), 2.9, 0.5, V * 0.5, 6.6, copper)
  const lip = (k0: number, v0: number, k1: number, v1: number) => { const e = 0.5, p = [at(U(k0), Y(v0), -0.55), at(U(k1), Y(v1), -0.55), at(U(k1), Y(v1) + e, -0.55), at(U(k0), Y(v0) + e, -0.55)] as const; solid.quad(p[0], p[1], p[2], p[3], copper, Surf.concrete, N); solid.quad(p[3], p[2], at(U(k1), Y(v1) + e, 0.25), at(U(k0), Y(v0) + e, 0.25), copper, Surf.concrete, [0, 1, 0]); solid.quad(p[0], p[1], at(U(k1), Y(v1), 0.25), at(U(k0), Y(v0), 0.25), copper, Surf.concrete, [0, -1, 0], [0.6, 0.6, 0.5, 0.5]) }
  lip(0.48, 0, 0.86, 0.48); lip(0.86, 0.48, 1.03, 0.48)
  box(U(0.76), top + 0.5, 6, W * 0.4, 1.5, 7, pale)
  if (!low) { for (const k of [0.045, 0.1, 0.155]) for (const [v0, v1] of [[0.32, 0.55], [0.66, 0.93]]) box(U(k), Y(v0 + k), 0.2, W * 0.03, V * (v1 - v0) * 0.8, 0.05, rgb('#cdcfcc')); for (const k of [0.78, 0.83, 0.9, 0.96]) box(U(k), Y(0.05), 0.18, W * 0.028, V * (0.2 + (k * 7 % 1) * 0.16), 0.05, rgb('#cdcfcc')) }
  box(U(0.1), Y(0.02), 0.12, W * 0.165, V * 0.24, 0.16, black, Surf.metal)
  const say = (text: string, u: number, v: number, width: number, height: number, color: string) => { const [x, z] = f.p(U(u), 0.0); signs.push({ text, position: [x + f.out[0] * 0.06, Y(v), z + f.out[1] * 0.06], yaw: f.yaw, width, height, color }) }
  const [first, ...rest] = l.cinema.name.split(' ')
  say(first, 0.1, 0.83, W * 0.13, 0.95, '#c79a1e'); say(rest.join(' '), 0.1, 0.75, W * 0.12, 0.6, '#c79a1e'); say('ராக்கி சினிமாஸ்', 0.1, 0.62, W * 0.15, 0.8, '#c79a1e'); say('FOOD COURT', 0.1, 0.42, W * 0.14, 0.5, '#7d2440'); say('KIDS PLAY ZONE', 0.1, 0.35, W * 0.16, 0.5, '#2f7a5a')
}

/** What lies before the cinema in the same photographs. */
export function cinemaYard(l: Locality, { solid }: Pick<Sink, 'solid'>, low = false) {
  const o = l.cinema.outline, a = o[3], b = o[4] ?? o[0], W = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.hypot(o[1][0] - o[0][0], o[1][1] - o[0][1]), f = frame([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [(o[0][0] - o[1][0]) / n, (o[0][1] - o[1][1]) / n])
  const slate = rgb('#6b7076'), pale = rgb('#b9bbb9'), dark = rgb('#3a3337'), white = rgb('#d9dad7')
  const box = (u: number, y: number, d: number, sx: number, sy: number, sz: number, c: V3, s: typeof Surf[keyof typeof Surf] = Surf.concrete) => { const [x, z] = f.p(u, -d); solid.box(x, y, z, sx, sy, sz, c, s, f.yaw) }
  // The yard: bare concrete out to the road, behind it a white barred fence with its gates, and grey walls to each side.
  box(0, 0.02, -11.5, 46, 0.1, 27, rgb('#a7a39a')); const gate = -9
  for (const [u0, u1] of [[-15, -5.5], [-4.5, 8.5], [9.5, 15]] as const) { const n = low ? 3 : 8; for (let i = 0; i < n; i++) box((u0 + u1) / 2, 0.45 + i * 1.45 / n, gate, u1 - u0, low ? 0.16 : 0.09, 0.05, white, Surf.metal); if (!low) for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 5) box(u, 0.12, gate, 0.09, 1.95, 0.09, white, Surf.metal) }
  for (const u of [-5, 9]) { box(u, 0.12, gate, 0.8, 2.6, 0.6, pale); box(u, 2.72, gate, 0.95, 0.12, 0.75, white) }
  for (const s of [-1, 1]) { box(s * (W / 2 + 3.5), 0.1, gate, 5, 2.1, 0.2, s > 0 ? rgb('#8d5a3c') : slate); box(s * (W / 2 + 6), 0.1, 15, 0.2, 2.1, 48, slate) }
  if (!low) for (let i = 0; i < 9; i++) box(15.6 + i * 0.82, 0.35 + (i * 0.37 % 1) * 1, gate - 0.12, 0.8, 0.75, 0.05, i % 3 ? rgb('#5a3b2a') : dark)
}

/** White towers with orange-red bands, sized from the mapped outline. */
export function flats(l: Locality, { solid, glass }: Sink, low = false) {
  const white = rgb('#ece7dc'), band_ = rgb('#a9654e'), rail = rgb('#d9d3c6'), pane = rgb('#37444b')
  for (const { outline: o, floors } of l.flats) {
    const mid: P2 = [(o[0][0] + o[2][0]) / 2, (o[0][1] + o[2][1]) / 2], W = Math.hypot(o[1][0] - o[0][0], o[1][1] - o[0][1]), D = Math.hypot(o[2][0] - o[1][0], o[2][1] - o[1][1]), H = floors * 3.05 + 0.4
    const n: P2 = [(o[1][0] - o[2][0]) / D, (o[1][1] - o[2][1]) / D], base = frame(mid, n)
    solid.box(mid[0], 0.1, mid[1], W, H, D, white, Surf.concrete, base.yaw)
    for (const [out, wide, deep] of [[n, W, D], [[-n[0], -n[1]] as P2, W, D], [base.u, D, W], [[-base.u[0], -base.u[1]] as P2, D, W]] as const) {
      const f = frame(mid, out), bays = Math.max(2, Math.round(wide / 3.6)), step = wide / bays, face = deep / 2
      const q = (u: number, y: number, e = 0.04): V3 => { const [x, z] = f.p(u, face + e); return [x, y, z] }, N: V3 = [out[0], 0, out[1]]
      for (let i = 0; i < bays; i++) {
        const u = -wide / 2 + (i + 0.5) * step, striped = i % 5 === 2, balcony = i % 5 === 0 || i % 5 === 4
        if (striped) { const [x, z] = f.p(u, face + 0.15); solid.box(x, 0.1, z, step * 0.92, H + 1.6, 0.36, band_, Surf.concrete, f.yaw) }
        if (low) { if (!striped) for (let y = 1.2; y < H - 1; y += 6.1) glass.quad(q(u - 0.8, y), q(u + 0.8, y), q(u + 0.8, y + 4.2), q(u - 0.8, y + 4.2), pane, 100 as 0, N, undefined, [0, 0, 1, 1]); continue }
        for (let k = 0; k < floors; k++) {
          const y = 0.4 + k * 3.05, half = striped ? 0.42 : balcony ? 1.05 : 0.78, e = striped ? 0.35 : 0.04
          glass.quad(q(u - half, y + (balcony ? 0.1 : 0.95), e), q(u + half, y + (balcony ? 0.1 : 0.95), e), q(u + half, y + 2.35, e), q(u - half, y + 2.35, e), pane, Math.floor(hash(i, k, mid[0]) * 250) as 0, N, undefined, [0, 0, 1, 1])
          if (balcony && k) { const [x, z] = f.p(u, face + 0.6); solid.box(x, y - 0.12, z, step * 0.86, 0.14, 1.2, white, Surf.concrete, f.yaw, { bottom: true }); const [rx, rz] = f.p(u, face + 1.16); solid.box(rx, y, rz, step * 0.86, 0.95, 0.07, k % 2 ? rail : white, Surf.concrete, f.yaw) }
          else if (!striped && !balcony) { const [x, z] = f.p(u, face + 0.28); solid.box(x, y + 2.42, z, 1.9, 0.08, 0.56, white, Surf.concrete, f.yaw, { bottom: true }) }
        }
      }
      const [x, z] = f.p(0, face - 0.1); solid.box(x, H + 0.1, z, wide, 1.1, 0.2, white, Surf.concrete, f.yaw)
    }
    for (const s of [-0.3, 0.3]) { const [x, z] = base.p(W * s, 0); solid.box(x, H, z, 6.5, 4.2, 5.5, rgb('#dcd5c7'), Surf.concrete, base.yaw); solid.box(x, H + 4.2, z, 7, 0.25, 6, band_, Surf.concrete, base.yaw); const [tx, tz] = base.p(W * s + 6, 1); solid.cylinder(tx, H, tz, 1.1, 1.1, 2.1, 12, rgb('#1c1e20'), Surf.metal) }
  }
}

/** The empty flats beyond the wall: bare floors and dark openings, with no pane that could catch or give light. */
export function emptyFlats(l: Locality, { solid }: Pick<Sink, 'solid'>, low = false) {
  const greys = ['#9d9a92', '#a7a49b', '#94918a', '#aeaaa0'].map(rgb), band = rgb('#85827b'), hole = rgb('#24252a'), white = rgb('#e4e1d8'), tile = rgb('#a85b40'), rust = rgb('#6f4634'), STOREY = 3.05
  for (const { ring: [nw, ne, , sw], masses, blank } of l.empty.wings) {
    const W = Math.hypot(ne[0] - nw[0], ne[1] - nw[1]), D = Math.hypot(sw[0] - nw[0], sw[1] - nw[1]), u: P2 = [(ne[0] - nw[0]) / W, (ne[1] - nw[1]) / W], v: P2 = [-u[1], u[0]], yaw = -Math.atan2(u[1], u[0])
    const p = (a: number, y: number, b: number): V3 => [nw[0] + u[0] * a + v[0] * b, y, nw[1] + u[1] * a + v[1] * b]
    masses.forEach(([u0, u1, v0, v1, drop, tiled], n) => {
      const floors = l.empty.floors - drop, H = floors * STOREY + 0.4, w = u1 - u0, d = v1 - v0, c = p((u0 + u1) / 2, 0.1, (v0 + v1) / 2), grey = greys[n % 4]
      solid.box(...c, w, H, d, grey, Surf.concrete, yaw)
      const top = 0.1 + H
      // Parapet, or the tiled terrace a few of the lower roofs carry.
      if (tiled) solid.box(c[0], top, c[2], w - 0.5, 0.12, d - 0.5, tile, Surf.roof, yaw)
      for (const [a, b, sx, sz] of [[(u0 + u1) / 2, v0 + 0.1, w, 0.2], [(u0 + u1) / 2, v1 - 0.1, w, 0.2], [u0 + 0.1, (v0 + v1) / 2, 0.2, d], [u1 - 0.1, (v0 + v1) / 2, 0.2, d]]) { const [x, , z] = p(a, 0, b); solid.box(x, top, z, sx, 0.9, sz, grey, Surf.concrete, yaw) }
      if (!low) {
        if (!drop) { const [x, , z] = p(u0 + w * 0.35, 0, v0 + d * 0.6); solid.box(x, top, z, 4.2, 2.7, 3.4, greys[(n + 1) % 4], Surf.concrete, yaw); for (let i = 0; i < 8; i++) { const [bx, , bz] = p(u0 + w * 0.35 + (i % 4 - 1.5) * 1.2, 0, v0 + d * 0.6 + (i < 4 ? -1.5 : 1.5)); solid.box(bx, top + 2.7, bz, 0.05, 0.9, 0.05, rust, Surf.metal, yaw) } }
        for (let k = 1; k <= floors; k++) solid.box(c[0], k * STOREY, c[2], w + 0.16, 0.3, d + 0.16, band, Surf.concrete, yaw, { bottom: true })
      }
      // Openings, face by face; none where a neighbouring part covers the wall.
      const hidden = (a: number, b: number, y: number) => masses.some((m, j) => j !== n && a > m[0] && a < m[1] && b > m[2] && b < m[3] && y < (l.empty.floors - m[4]) * STOREY)
      for (const [along, face, side] of [[w, v0, -1], [w, v1, 1], [d, u0, -1], [d, u1, 1]].map((f, i) => [...f, i] as number[]).map(([len, at, s, i]) => [i < 2 ? 0 : 1, at, s] as const)) {
        const span = along ? d : w, start = along ? v0 : u0, bays = Math.max(1, Math.round(span / 3.5)), step = span / bays
        const end = blank === 'east' ? along === 1 && side > 0 && face > W - 5 : along === 0 && side > 0 && face > D - 2
        const spot = (s: number, y: number, e: number): V3 => along ? p(face + side * e, y, s) : p(s, y, face + side * e)
        const out: V3 = along ? [u[0] * side, 0, u[1] * side] : [v[0] * side, 0, v[1] * side]
        const pane = (s0: number, s1: number, y0: number, y1: number, e: number, color: V3) => solid.quad(spot(s0, y0, e), spot(s1, y0, e), spot(s1, y1, e), spot(s0, y1, e), color, Surf.concrete, out)
        if (end) pane(start, start + span, 0.1, top + 0.9, 0.12, white)
        for (let i = 0; i < bays; i++) for (let k = 0; k < floors; k += low ? 2 : 1) {
          const s = start + (i + 0.5) * step, y = k * STOREY + 0.4, q: P2 = along ? [face + side * 0.3, s] : [s, face + side * 0.3]
          if (hidden(q[0], q[1], y + 1) || (low && i % 2)) continue
          const open = !end && hash(i + n * 7, k, 4) > 0.62, half = end ? 0.5 : open ? step * 0.4 : 0.75
          pane(s - half, s + half, y + (open ? 0 : 0.85), y + (low ? 5 : 2.35), end ? 0.16 : 0.05, hole)
          if (open && !low) { const [x, , z] = spot(s, 0, 0.5); solid.box(x, y - 0.2, z, along ? 1 : step * 0.86, 0.16, along ? step * 0.86 : 1, grey, Surf.concrete, yaw, { bottom: true }) }
        }
      }
    })
  }
}

export function shops(l: Locality, houses: House[], { solid, glass, signs }: Sink) {
  const tones = ['#8d2f26', '#3b2a20', '#1f5b57'], walls = ['#d9c7a5', '#e4dfd4', '#cfd8d4']
  l.shops.forEach((shop, i) => {
    const house = houses.find(([x, z]) => Math.hypot(x - shop.at[0], z - shop.at[1]) < 1.5); if (!house) return
    const [x, z, w, d, heading] = house, yaw = -heading * Math.PI / 180, axes: [P2, number, number][] = [[[Math.sin(yaw), Math.cos(yaw)], w, d], [[-Math.sin(yaw), -Math.cos(yaw)], w, d], [[Math.cos(yaw), -Math.sin(yaw)], d, w], [[-Math.cos(yaw), Math.sin(yaw)], d, w]]
    const n = nearest([x, z], road(l, OMR_EAST).line), to: P2 = [(n.at[0] - x) / n.d, (n.at[1] - z) / n.d]
    const [out, wide, deep] = axes.sort((a, b) => b[0][0] * to[0] + b[0][1] * to[1] - a[0][0] * to[0] - a[0][1] * to[1])[0], f = frame([x, z], out), H = i === 0 ? 7 : 4.1, tone = rgb(tones[i % 3])
    const box = (u: number, y: number, b: number, sx: number, sy: number, sz: number, c: V3, s: typeof Surf[keyof typeof Surf] = Surf.concrete, o = {}) => { const [px, pz] = f.p(u, b); solid.box(px, y, pz, sx, sy, sz, c, s, f.yaw, o) }
    box(0, 0.1, 0, wide, H, deep, rgb(walls[i % 3])); for (const s of [-1, 1]) { box(0, H + 0.1, s * (deep / 2 - 0.08), wide, 0.8, 0.16, rgb(walls[i % 3])); box(s * (wide / 2 - 0.08), H + 0.1, 0, 0.16, 0.8, deep, rgb(walls[i % 3])) }
    const rows = i === 0 ? 2 : 1
    for (let r = 0; r < rows; r++) for (let k = 0; k < Math.max(2, Math.round(wide / 1.6)); k++) { const count = Math.max(2, Math.round(wide / 1.6)), s = (wide - 0.6) / count, u = -wide / 2 + 0.3 + k * s, p = (a: number, y: number): V3 => { const [px, pz] = f.p(a, deep / 2 + 0.04); return [px, y, pz] }; glass.quad(p(u + 0.05, 0.35 + r * 4.4), p(u + s - 0.05, 0.35 + r * 4.4), p(u + s - 0.05, 2.7 + r * 3.8), p(u + 0.05, 2.7 + r * 3.8), rgb('#4a4338'), (190 + k * 9) as 0, [out[0], 0, out[1]], undefined, [0, 0, 1, 1]) }
    box(0, 2.75, deep / 2 + 0.75, wide + 0.3, 0.1, 1.5, tone, Surf.metal, { bottom: true }); box(0, 2.95, deep / 2 + 0.14, wide, 1.05, 0.22, tone, Surf.metal)
    const [px, pz] = f.p(0, deep / 2 + 0.28); signs.push({ text: shop.name, position: [px, 3.47, pz], yaw: f.yaw, width: Math.min(wide * 0.85, 5), height: 0.8, color: '#f6ead0' })
    // Plain sides: a painted band, a few shuttered windows under ledges, and a condenser on brackets.
    for (const s of [-1, 1]) {
      box(s * (wide / 2 + 0.03), 0.1, 0, 0.08, 0.95, deep, tone); box(s * (wide / 2 + 0.05), H + 0.75, 0, 0.3, 0.14, deep + 0.3, tone)
      for (let v = -deep / 2 + 1.6; v < deep / 2 - 0.8; v += 3) for (let r = 0; r < rows; r++) { box(s * (wide / 2 + 0.04), 1.35 + r * 3.4, v, 0.08, 1.25, 1.2, rgb('#3b4246'), Surf.metal); box(s * (wide / 2 + 0.28), 2.72 + r * 3.4, v, 0.56, 0.08, 1.6, rgb(walls[i % 3]), Surf.concrete, { bottom: true }) }
      box(s * (wide / 2 + 0.24), 2.75, deep / 2 - 0.6, 0.36, 0.62, 0.85, rgb('#d9dcda'), Surf.metal, { bottom: true })
    }
    const [tx, tz] = f.p(wide / 4, -deep / 4); solid.cylinder(tx, H + 0.1, tz, 0.6, 0.6, 1.3, 12, rgb('#1c1e20'), Surf.metal)
  })
}

// ---------------------------------------------------------------- new blocks and the skyline
/** A box standing on four corners: its walls, with windows or open floors, and a flat roof. */
export function rising(l: Pick<Locality, 'rising'>, { solid }: Pick<Sink, 'solid'>, low = false) {
  const STOREY = 3.3, white = rgb('#dfdcd3'), raw = rgb('#a19b8f'), hole = rgb('#24272a'), sill = rgb('#c3bfb5'), blue = rgb('#3d78b8')
  l.rising.blocks.forEach(({ ring, floors, court, bare }, n) => {
    const H = floors * STOREY + 0.3, mid: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) as P2, [a, b, c] = ring
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.hypot(c[0] - b[0], c[1] - b[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), f = frame(mid, [Math.sin(yaw), Math.cos(yaw)])
    const box = (u: number, y: number, v: number, sx: number, sy: number, sz: number, tone: V3) => { const [x, z] = f.p(u, v); solid.box(x, y, z, sx, sy, sz, tone, Surf.concrete, yaw, { bottom: bare }) }
    if (bare) {
      // Only floors and columns so far.
      for (let k = 1; k <= floors; k++) box(0, k * STOREY - 0.2, 0, w - k * 1.5, 0.25, d, raw)
      for (let u = -w / 2 + 1; u < w / 2; u += low ? 12 : 6) for (let v = -d / 2 + 1; v < d / 2; v += low ? 12 : 6) box(u, 0.1, v, 0.5, floors * STOREY + (hash(u, v, n) > 0.5 ? 1.1 : 0), 0.5, raw)
      return
    }
    if (court) { const t = Math.min(w, d) * 0.32; for (const s of [-1, 1]) { box(0, 0.1, s * (d - t) / 2, w, H, t, white); box(s * (w - t) / 2, 0.1, 0, t, H, d - 2 * t, white) } } else box(0, 0.1, 0, w, H, d, white)
    for (const s of [-1, 1]) { box(0, H + 0.1, s * (d / 2 - 0.1), w, 1, 0.2, white); box(s * (w / 2 - 0.1), H + 0.1, 0, 0.2, 1, d, white) }
    if (!court) { box(w * 0.2, H + 0.1, -d * 0.2, 5, 3, 4, white); if (!low) for (let i = 0; i < 4; i++) box(-w * 0.3 + i * 3.2, H + 0.1, d * 0.25, 2, 1.4, 1.4, rgb('#b9bcbc')) }
    for (const [out, wide, deep] of [[f.out, w, d], [[-f.out[0], -f.out[1]], w, d], [f.u, d, w], [[-f.u[0], -f.u[1]], d, w]] as [P2, number, number][]) {
      const g = frame(mid, out), bays = Math.max(2, Math.round(wide / 3.4)), step = wide / bays, at = (u: number, y: number): V3 => { const [x, z] = g.p(u, deep / 2 + 0.05); return [x, y, z] }
      for (let i = 0; i < bays; i += low ? 2 : 1) for (let k = 0; k < floors; k += low ? 2 : 1) {
        const u = -wide / 2 + (i + 0.5) * step, y = 0.95 + k * STOREY, half = i % 4 === 1 ? 0.45 : 0.95
        solid.quad(at(u - half, y), at(u + half, y), at(u + half, y + 1.5), at(u - half, y + 1.5), hole, Surf.concrete, [out[0], 0, out[1]])
        if (!low) { const [x, z] = g.p(u, deep / 2 + 0.25); solid.box(x, y + 1.55, z, half * 2 + 0.4, 0.08, 0.5, sill, Surf.concrete, g.yaw, { bottom: true }) }
      }
    }
  })
  const [a, b, c] = l.rising.shed, mid: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), w = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.hypot(c[0] - b[0], c[1] - b[1])
  solid.box(mid[0], 0.1, mid[1], w - 0.8, 3, d - 0.8, sill, Surf.concrete, yaw); solid.box(mid[0], 3.1, mid[1], w, 0.2, d, blue, Surf.metal, yaw)
}

/** Wonderla, 2.6 km south-west: the observation wheel on its tower, the coaster, the spinning ride and the white halls. Members are drawn thicker than life so that they still show from the campus; the heights are the published ones. */
export function wonderla(l: Pick<Locality, 'wonderla'>, { solid: m }: Pick<Sink, 'solid'>, low = false) {
  const { coaster, wheel, spin, halls } = l.wonderla, red = rgb('#b8372c'), white = rgb('#eceae4'), steel = rgb('#8f9aa1'), blue = rgb('#2f6fa8'), gold = rgb('#d99a2b')
  /** A straight member between two points: two crossed ribbons, seen from every side. */
  const bar = (a: V3, b: V3, r: number, tone: V3) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], flat = Math.hypot(d[0], d[2]), u: V3 = flat > 0.01 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0], long = Math.hypot(flat, d[1]) || 1, v: V3 = flat > 0.01 ? [-d[0] * d[1] / flat / long, flat / long, -d[2] * d[1] / flat / long] : [0, 0, 1]
    for (const [q, n] of [[u, v], [v, u]]) for (const s of [1, -1]) { const p = (e: V3, k: number): V3 => [e[0] + q[0] * r * k, Math.max(0.1, e[1] + q[1] * r * k), e[2] + q[2] * r * k]; if (s > 0) m.quad(p(a, -1), p(b, -1), p(b, 1), p(a, 1), tone, Surf.metal, n); else m.quad(p(a, 1), p(b, 1), p(b, -1), p(a, -1), tone, Surf.metal, [-n[0], -n[1], -n[2]]) }
  }
  // Coaster: one lift to the top, then hills that lose height. Where it rises and falls is a guess.
  const { line, heightM } = coaster, spans = line.slice(1).map((b, i) => Math.hypot(b[0] - line[i][0], b[1] - line[i][1])), total = spans.reduce((a, b) => a + b, 0), top = spans.slice(0, 7).reduce((a, b) => a + b, 0) / total
  const place = (t: number): P2 => { let s = t * total, i = 0; while (i < spans.length - 1 && s > spans[i]) s -= spans[i++]; const k = Math.min(1, s / spans[i]), a = line[i], b = line[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] }
  const lift = (t: number) => { const r = t < top ? t / top : 1 - (t - top) / (1 - top); return 3 + (heightM - 3.6) * (t < top ? r ** 2.2 * (0.72 + 0.28 * Math.cos((1 - r) * 9)) + (1 - r) * r * 0.9 * Math.abs(Math.sin(r * 11)) * (r < 0.95 ? 1 : 0) : r ** 1.4) }
  const steps = low ? 40 : 90, rail = Array.from({ length: steps + 1 }, (_, i): V3 => { const t = i / steps, [x, z] = place(t); return [x, lift(t), z] }); { const [x, z] = place(top); rail[Math.round(top * steps)] = [x, heightM - 0.6, z] }
  rail.slice(1).forEach((b, i) => bar(rail[i], b, 0.6, red)); rail.forEach((p, i) => { if (i % (low ? 4 : 3) === 0 && p[1] > 5) bar([p[0], 0.1, p[2]], p, 0.35, white) })
  // Observation wheel on its tower, with the dining floor below it.
  const [wx, wz] = wheel.at, R = wheel.wheelM / 2, hub = wheel.towerM + R, rims = low ? 16 : 28
  for (const s of [-1, 1]) for (const q of [-1, 1]) bar([wx + s * 6, 0.1, wz + q * 6], [wx + s * 2.6, wheel.towerM - 4, wz + q * 2.6], 0.8, white)
  for (let y = 10; y < wheel.towerM - 6; y += 10) { const w = 6 - 3.4 * y / (wheel.towerM - 4); for (const s of [-1, 1]) { bar([wx - w, y, wz + s * w], [wx + w, y, wz + s * w], 0.35, steel); bar([wx + s * w, y, wz - w], [wx + s * w, y, wz + w], 0.35, steel) } }
  m.cylinder(wx, wheel.towerM - 5, wz, 8.5, 9.5, 4, 20, blue, Surf.metal); m.cylinder(wx, wheel.towerM - 1, wz, 10, 10, 0.5, 20, white, Surf.metal)
  for (const s of [-1, 1]) bar([wx + s * 5, wheel.towerM - 0.5, wz], [wx, hub, wz], 0.55, white)
  // It faces the campus, broadside on.
  const facing = Math.hypot(wx, wz), ax = -wz / facing, az = wx / facing, rim = (i: number, r: number): V3 => { const t = i / rims * Math.PI * 2; return [wx + ax * Math.cos(t) * r, hub + Math.sin(t) * r, wz + az * Math.cos(t) * r] }
  for (let i = 0; i < rims; i++) { bar(rim(i, R - 0.8), rim(i + 1, R - 0.8), 0.45, white); if (i % 2 === 0) { bar([wx, hub, wz], rim(i, R - 0.8), 0.16, steel); const c = rim(i, R - 0.9); m.box(c[0], c[1] - 1.6, c[2], 1.9, 2, 1.9, [red, gold, blue][i / 2 % 3], Surf.metal) } }
  // Spinning ride: a tall mast with one long arm.
  const [sx, sz] = spin.at, pivot = spin.heightM / 2 + 1; for (const s of [-1, 1]) bar([sx + s * 6, 0.1, sz], [sx, pivot, sz], 0.7, blue)
  bar([sx - 6, pivot - 21, sz + 2], [sx + 6, pivot + 21, sz + 2], 0.9, gold); for (const s of [-1, 1]) m.box(sx + s * 6, pivot + s * 21.5 - 1.5, sz + 2, 7, 3, 3, red, Surf.metal)
  for (const [a, b, c] of halls) { const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), w = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.hypot(c[0] - b[0], c[1] - b[1]), h = 7 + hash(a[0], a[1], 1) * 5; m.box((a[0] + c[0]) / 2, 0.1, (a[1] + c[1]) / 2, w, h, d, white, Surf.concrete, yaw) }
}

// ---------------------------------------------------------------- houses
const paints = ['#e9dcc0', '#d8b98f', '#a9c7cf', '#e2b7a4', '#b9cf9f', '#e8e3d8', '#cdb6cf', '#e6cf7f', '#9db8c9', '#d99a7c', '#f0ebe0', '#c7d4c2'], trims = ['#f2eee4', '#8a4b38', '#4c7a86', '#c98f3c', '#6f7f52', '#ded6c6']
export const housed = (l: Locality, [x, z]: readonly number[]) => Math.hypot(x - l.detail.center[0], z - l.detail.center[1]) < l.detail.radiusM && !l.shops.some((s) => Math.hypot(x - s.at[0], z - s.at[1]) < 1.5)
/** Walls keep the painted windows of the town; roofs, ledges and tanks are separate boxes and drums, drawn in one batch each. */
export function houseParts(l: Locality, houses: House[], low: boolean) {
  const bodies: Part[] = [], boxes: Part[] = [], tanks: Part[] = []
  for (const house of houses) {
    if (!housed(l, house)) continue
    const [x, z, w, d, heading] = house, yaw = -heading * Math.PI / 180, area = w * d, r = (k: number) => hash(x, z, k), wall = paints[Math.floor(r(1) * paints.length)], trim = trims[Math.floor(r(2) * trims.length)]
    const place = (list: Part[], lx: number, y: number, lz: number, sx: number, sy: number, sz: number, tone: string) => list.push([x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y, z - lx * Math.sin(yaw) + lz * Math.cos(yaw), sx, sy, sz, yaw, tone])
    if (area < 34 || Math.min(w, d) < 3.2 || area > 620) {
      // Sheds, tea stalls and godowns: low walls under a sheet that overhangs.
      const h = area > 620 ? 6.6 : 2.7, sheet = ['#7f8c92', '#5d86a3', '#8b5a43', '#a9aaa4'][Math.floor(r(3) * 4)]
      place(bodies, 0, 0.1, 0, w, h, d, wall); place(boxes, 0, h + 0.05, 0, w + 0.9, 0.14, d + 0.9, sheet)
      if (area > 620 && !low) { const long = w > d, len = long ? w : d; for (let s = -len / 2 + 4; s < len / 2; s += 8) place(boxes, long ? s : 0, h + 0.19, long ? 0 : s, long ? 1.4 : w * 0.96, 0.06, long ? d * 0.96 : 1.4, '#c9d0d0') }
      continue
    }
    const floors = area < 75 ? 1 + Math.round(r(4) * 0.7) : 1 + Math.floor(r(4) * 2.9), split = floors > 1 && r(5) < 0.6, long = w >= d, upper = split ? 0.56 + r(6) * 0.14 : 1, side = r(7) < 0.5 ? -1 : 1
    const lower = split ? floors - 1 : floors, H0 = lower * 3.2 + 0.05, H1 = floors * 3.2 + 0.05
    place(bodies, 0, 0.1, 0, w, H0 + 0.7, d, wall)
    const ux = long && split ? side * w * (1 - upper) / 2 : 0, uz = !long && split ? side * d * (1 - upper) / 2 : 0, uw = long ? w * upper : w, ud = long ? d : d * upper
    if (split) place(bodies, ux, H0 + 0.1, uz, uw, 3.9, ud, r(8) < 0.3 ? trim : wall)
    const parapet = (cx: number, cz: number, pw: number, pd: number, y: number) => {
      for (const s of [-1, 1]) { place(boxes, cx, y, cz + s * (pd / 2 - 0.02), pw + 0.12, 0.9, 0.16, wall); place(boxes, cx + s * (pw / 2 - 0.02), y, cz, 0.16, 0.9, pd + 0.12, wall) }
      if (!low) for (const s of [-1, 1]) { place(boxes, cx, y - 0.16, cz + s * (pd / 2 + 0.12), pw + 0.5, 0.12, 0.34, trim); place(boxes, cx + s * (pw / 2 + 0.12), y - 0.16, cz, 0.34, 0.12, pd + 0.5, trim) }
    }
    if (split) parapet(0, 0, w, d, H0 + 0.75)
    parapet(ux, uz, uw, ud, (split ? H0 + 3.95 : H0 + 0.75))
    const top = split ? H0 + 4 : H0 + 0.8, sx = ux + (r(9) - 0.5) * (uw - 3.4) * 0.8, sz = uz + (r(10) < 0.5 ? -1 : 1) * (ud / 2 - 1.7)
    if (area > 48) { place(boxes, sx, top, sz, 2.8, 2.5, 2.8, wall); place(boxes, sx, top + 2.5, sz, 3.3, 0.14, 3.3, trim); place(tanks, sx, top + 2.64, sz, 1.25, 1.35, 1.25, r(11) < 0.75 ? '#1b1d1f' : '#2f6d9b') }
    else place(tanks, ux + uw * 0.25, top, uz - ud * 0.2, 1.1, 1.2, 1.1, '#1b1d1f')
    if (low) continue
    // Balconies on the long front, one for each upper floor, and a porch over the door.
    const front = r(12) < 0.5 ? -1 : 1, bw = Math.min(5, (long ? uw : ud) * 0.5), reach = 1.15
    for (let k = 1; k < floors; k++) {
      const y = k * 3.2 + 0.05, lx = long ? ux : ux + front * (uw / 2 + reach / 2), lz = long ? uz + front * (ud / 2 + reach / 2) : uz, ax = long ? bw : reach, az = long ? reach : bw
      place(boxes, lx, y, lz, ax, 0.14, az, trim); place(boxes, long ? lx : lx + front * reach / 2, y + 0.14, long ? lz + front * reach / 2 : lz, long ? bw : 0.08, 0.9, long ? 0.08 : bw, r(13) < 0.5 ? trim : wall)
      for (const s of [-1, 1]) place(boxes, long ? lx + s * bw / 2 : lx, y + 0.14, long ? lz : lz + s * bw / 2, long ? 0.08 : reach, 0.9, long ? reach : 0.08, trim)
    }
    const pw = Math.min(3, (long ? w : d) * 0.4), px = long ? -w * 0.2 : front * (w / 2 + 0.7), pz = long ? front * (d / 2 + 0.7) : -d * 0.2
    place(boxes, px, 2.5, pz, long ? pw : 1.4, 0.14, long ? 1.4 : pw, trim)
    for (const s of [-1, 1]) place(boxes, long ? px + s * (pw / 2 - 0.12) : px + front * 0.55, 0.1, long ? pz + front * 0.55 : pz + s * (pw / 2 - 0.12), 0.2, 2.4, 0.2, trim)
    void H1
  }
  return { bodies, boxes, tanks }
}
