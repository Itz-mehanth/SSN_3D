/**
 * Walls, fences, hedges and lettered walls beside buildings, from data/campus/boundaries.json.
 * Each entry there names the dated picture or photograph that shows it. One function draws them all, one says what they block.
 */
import { fence } from './amenities.ts'
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

export interface Boundary {
  id: string; kind: 'wall' | 'fence' | 'hedge'; height: number; colour?: string; line: P2[]
  /** Openings: a point on the line and how wide it is there. */
  gates: [number, number, number][]; gateNames?: string[]
  /** What closes off a whole part: the high wall round the campus, the one round the ladies' hostels, and the gents' wire fence. `glass` stands on the ladies' side only; `ownGate` marks a gate drawn elsewhere. */
  compound?: 'campus' | 'gents' | 'ladies'; glass?: boolean; ownGate?: boolean
}
export interface Screen { id: string; line: [P2, P2]; height: number; thick: number; head: number; text: string; letters: { at: number; width: number; height: number; y: number }; openings: { from: number; to: number; shut: boolean; columns?: boolean }[] }
interface Slab { id: string; at: P2; yaw: number; width: number; height: number; text: string }
export interface Boundaries { lines: Boundary[]; screens: Screen[]; slabs: Slab[]; wallNames: (Slab & { y: number })[]; /** Land inside a wall but outside the mapped campus edge, open to walkers. */ grounds?: P2[][] }
/** `near` is drawn only from close by, so the smallest pieces go there. */
type WallSink = Sink & { near?: { solid: Mesher } }

const ground = 0.17, thick = 0.24
const white = rgb('#eeeeea'), frame = rgb('#8d8578'), coping = rgb('#c9c6bd'), slate = rgb('#33363a'), iron = rgb('#20242a'), steel = rgb('#8f9698'), wire = rgb('#a3a9aa')
const damp = (tone: V3, k: number): V3 => [tone[0] * k, tone[1] * k * 0.99, tone[2] * k * 0.95]
/** The same number for the same place every time, 0 to 1. */
const chance = (x: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v) }
const bottles = ['#7fae8c', '#9fc7b8', '#7d725c', '#cfe0dc', '#4f8a63'].map((c) => rgb(c))

/** The solid stretches of a line, with its gates taken out. */
export function stretches({ line, gates }: Pick<Boundary, 'line' | 'gates'>): [P2, P2][] {
  return line.slice(1).flatMap((b, i) => {
    const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], at = (t: number): P2 => [a[0] + d[0] * t, a[1] + d[1] * t]
    const cuts = gates.flatMap(([x, z, w]) => { const t = (x - a[0]) * d[0] + (z - a[1]) * d[1], off = Math.abs((x - a[0]) * d[1] - (z - a[1]) * d[0]); return off < 1 && t > -w / 2 && t < l + w / 2 ? [[t - w / 2, t + w / 2]] : [] }).sort((p, q) => p[0] - q[0])
    const out: [P2, P2][] = []; let from = 0
    for (const [s, e] of cuts) { if (s - from > 0.3) out.push([at(from), at(s)]); from = Math.max(from, e) }
    if (l - from > 0.3) out.push([at(from), b])
    return out
  })
}
const around = ([a, b]: [P2, P2], half: number): P2[][] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / l * half, z = (b[1] - a[1]) / l * half; return [[[a[0] - x - z, a[1] - z + x], [b[0] + x - z, b[1] + z + x], [b[0] + x + z, b[1] + z - x], [a[0] - x + z, a[1] - z - x], [a[0] - x - z, a[1] - z + x]]] }
const run = ([a, b]: [P2, P2]) => ({ l: Math.hypot(b[0] - a[0], b[1] - a[1]), x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, yaw: -Math.atan2(b[1] - a[1], b[0] - a[0]) })

function wall(piece: [P2, P2], { height, colour }: Boundary, solid: Mesher) {
  const { l, x, z, yaw } = run(piece), tone = rgb(colour ?? '#dfddd6'), piers = Math.max(1, Math.round(l / 6)), c = Math.cos(yaw), s = Math.sin(yaw)
  solid.box(x, 0, z, l, ground + height, thick, tone, Surf.plaster, yaw); solid.box(x, ground + height, z, l + 0.08, 0.08, thick + 0.12, coping, Surf.concrete, yaw, { bottom: true })
  for (let i = 0; i <= piers; i++) { const t = -l / 2 + l * i / piers; solid.box(x + c * t, 0, z - s * t, 0.36, ground + height + 0.12, 0.36, tone, Surf.plaster, yaw) }
}

/**
 * A compound wall: plastered brick between piers, a darker plinth where rain splashes, a cap that throws water off, and on the ladies' side broken glass set in mortar.
 * The student said "glass cubicles on top"; broken glass is our reading of that. The piers, the plinth and every size are estimates.
 */
function compoundWall(piece: [P2, P2], line: Boundary, { solid, near }: WallSink, low: boolean) {
  const { l, x, z, yaw } = run(piece), tone = rgb(line.colour ?? '#c2bdb1'), top = ground + line.height, piers = Math.max(1, Math.round(l / (low ? 24 : line.compound === 'campus' ? 8 : 6))), c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (t: number, off: number, y: number): V3 => [x + c * t + s * off, y, z - s * t + c * off]
  solid.box(x, 0, z, l, top, thick, tone, Surf.plaster, yaw)
  if (!low) solid.box(x, 0, z, l + 0.04, ground + 0.45, thick + 0.08, damp(tone, 0.66), Surf.concrete, yaw)
  solid.box(x, top, z, l + 0.1, 0.1, thick + 0.16, coping, Surf.concrete, yaw, { bottom: !low })
  for (let i = low ? 1 : 0; i <= piers; i++) { const [px, , pz] = at(-l / 2 + l * i / piers, 0, 0); solid.box(px, 0, pz, 0.42, top + 0.14, 0.42, damp(tone, 0.95), Surf.plaster, yaw) }
  if (low || !near) return
  const small = near.solid
  // Dark streaks where the cap drips, widest at the top.
  for (let i = 0, n = Math.round(l / 1.7); i < n; i++) for (const side of [-1, 1]) {
    const r = chance(x + i, z, side), t = -l / 2 + (i + 0.2 + r * 0.6) * l / n, w = 0.015 + r * 0.045, a = at(t - w, side * (thick / 2 + 0.006), top), b = at(t + w, side * (thick / 2 + 0.006), top), d = at(t + w * 0.2, side * (thick / 2 + 0.006), top - 0.4 - chance(z, x + i, side) * 1.5)
    if (side > 0) small.tri(a, d, b, damp(tone, 0.89), Surf.plaster); else small.tri(a, b, d, damp(tone, 0.89), Surf.plaster)
  }
  if (!line.glass) return
  small.box(x, top + 0.1, z, l, 0.035, 0.2, damp(coping, 0.8), Surf.concrete, yaw)
  for (let i = 0, n = Math.round(l / 0.17); i < n; i++) {
    const r = chance(x + i * 0.37, z, 3), q = chance(z + i * 0.61, x, 5), t = -l / 2 + (i + 0.15 + r * 0.7) * l / n, off = (q - 0.5) * 0.14, h = 0.06 + r * 0.1, w = 0.03 + q * 0.035, turn = (q - 0.5) * 0.09, y = top + 0.12
    const a = at(t - w, off - turn, y), b = at(t + w, off + turn, y), d = at(t + (r - 0.5) * w * 1.6, off + (r - 0.5) * 0.04, y + h), shard = bottles[Math.floor(chance(i, x, z) * bottles.length)]
    small.tri(a, b, d, shard, Surf.metal); small.tri(b, a, d, shard, Surf.metal)
  }
}
/** A strip of wire seen from both sides. */
function strand(m: Mesher, a: V3, b: V3, wide: V3, n: V3) {
  const p = (o: V3, k: number): V3 => [o[0] + wide[0] * k, o[1] + wide[1] * k, o[2] + wide[2] * k], q = [p(a, -1), p(b, -1), p(b, 1), p(a, 1)] as const
  m.quad(q[0], q[1], q[2], q[3], wire, Surf.metal, n); m.quad(q[3], q[2], q[1], q[0], wire, Surf.metal, [-n[0], 0, -n[2]])
}
/** Squares of wire between two points of a panel, `y0` to `y1` above the ground. */
function squares(m: Mesher, [x, z]: P2, yaw: number, l: number, y0: number, y1: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), n: V3 = [s, 0, c], at = (t: number, y: number): V3 => [x + c * t, ground + y, z - s * t], across = Math.max(1, Math.round(l / 0.22)), up = Math.max(1, Math.round((y1 - y0) / 0.2))
  for (let i = 0; i <= across; i++) { const t = -l / 2 + l * i / across; strand(m, at(t, y0), at(t, y1), [c * 0.003, 0, -s * 0.003], n) }
  for (let i = 0; i <= up; i++) { const y = y0 + (y1 - y0) * i / up; strand(m, at(-l / 2, y), at(l / 2, y), [0, 0.003, 0], n) }
}
/** The boys' side: a steel fence of square wire between posts, as round a farm. A student's words; the height, the posts and the size of the squares are estimates. */
function wireFence(piece: [P2, P2], { height }: Boundary, { solid, near }: WallSink, low: boolean) {
  const { l, x, z, yaw } = run(piece), c = Math.cos(yaw), s = Math.sin(yaw), posts = Math.max(1, Math.round(l / (low ? 24 : 3)))
  for (let i = 0; i <= posts; i++) { const t = -l / 2 + l * i / posts; solid.box(x + c * t, 0, z - s * t, 0.06, ground + height + 0.06, 0.06, steel, Surf.metal, yaw) }
  for (const y of [0.08, height]) solid.box(x, ground + y, z, l, 0.035, 0.035, steel, Surf.metal, yaw, { bottom: !low })
  if (!low && near) squares(near.solid, [x, z], yaw, l, 0.1, height)
}
/** A spot inside each group of hostels, to tell which way its gates swing. */
const heart: Record<string, P2> = { gents: [330, 232], ladies: [-20, -160], campus: [0, 0] }
/** Two capped pillars and a pair of iron leaves standing open to the inside. */
function compoundGate(line: Boundary, sinkAt: (p: P2) => WallSink, low: boolean) {
  if (line.ownGate) return
  for (const [gx, gz, w] of line.gates) {
    const { solid, near } = sinkAt([gx, gz]), i = line.line.slice(1).findIndex((b, k) => { const a = line.line[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = ((gx - a[0]) * (b[0] - a[0]) + (gz - a[1]) * (b[1] - a[1])) / l; return t >= 0 && t <= l && Math.abs((gx - a[0]) * (b[1] - a[1]) - (gz - a[1]) * (b[0] - a[0])) / l < 1 }), a = line.line[i], b = line.line[i + 1]
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(yaw), s = Math.sin(yaw), tone = rgb(line.colour ?? '#c2bdb1'), tall = ground + line.height + 0.25
    if (line.kind === 'fence') { // Two thicker posts, and a pair of light mesh leaves standing open to the inside.
      const [hx, hz] = heart[line.compound ?? 'campus'], into = Math.sign((hx - gx) * s + (hz - gz) * c) || 1, turn = yaw + Math.PI / 2, leaf = w / 2 - 0.1
      for (const side of [-1, 1]) {
        const px = gx + c * side * w / 2, pz = gz - s * side * w / 2, mx = px + s * into * leaf / 2, mz = pz + c * into * leaf / 2, end = line.height - 0.05
        solid.box(px, 0, pz, 0.11, ground + line.height + 0.25, 0.11, steel, Surf.metal, yaw)
        for (const y of [0.12, end]) solid.box(mx, ground + y, mz, leaf, 0.045, 0.045, steel, Surf.metal, turn, { bottom: true })
        solid.box(px + s * into * leaf, ground + 0.12, pz + c * into * leaf, 0.045, end - 0.08, 0.045, steel, Surf.metal, yaw)
        if (!low && near) squares(near.solid, [mx, mz], turn, leaf, 0.14, end)
      }
      continue
    }
    for (const side of [-1, 1]) {
      const px = gx + c * side * w / 2, pz = gz - s * side * w / 2, leaf = w / 2 - 0.35
      solid.box(px, 0, pz, 0.6, tall, 0.6, tone, Surf.plaster, yaw); solid.box(px, tall, pz, 0.78, 0.12, 0.78, coping, Surf.concrete, yaw, { bottom: true })
      const ux = c, uz = -s, [hx0, hz0] = heart[line.compound ?? 'campus'], into = Math.sign((hx0 - gx) * s + (hz0 - gz) * c) || 1, vx = s * into, vz = c * into
      const hx = px - ux * side * 0.24, hz = pz - uz * side * 0.24, bar = near?.solid ?? solid
      for (const y of [0.3, 1.3, 2.2]) solid.box(hx + vx * (leaf / 2 + 0.3), y, hz + vz * (leaf / 2 + 0.3), 0.05, 0.07, leaf, iron, Surf.metal, yaw)
      if (!low) for (let k = 0, m = 12; k <= m; k++) bar.box(hx + vx * (0.3 + leaf * k / m), 0.24, hz + vz * (0.3 + leaf * k / m), 0.03, 2.1, 0.03, iron, Surf.metal, yaw)
    }
  }
}

/** The plain white wall with the school's name in front of its garden, seen from the drive to its south. */
function screen(s: Screen, { solid, signs }: Sink) {
  const [[x0, z], [x1]] = s.line, top = ground + s.height, block = (from: number, to: number, y0: number, y1: number, deep = s.thick, tone: V3 = white, surf: SurfId = Surf.step) => solid.box((from + to) / 2, y0, z, to - from, y1 - y0, deep, tone, surf, 0, { bottom: y0 > 0 })
  let from = x0
  for (const o of s.openings) { block(from, o.from, 0, ground + s.head); from = o.to }
  block(from, x1, 0, ground + s.head); block(x0, x1, ground + s.head, top); block(x0 - 0.04, x1, top, top + 0.07, s.thick + 0.1, coping)
  for (const o of s.openings) {
    const y = ground + s.head, deep = s.thick + 0.16
    block(o.from, o.to, y - 0.16, y + 0.1, deep, frame); for (const [a, b] of [[o.from - 0.1, o.from + 0.12], [o.to - 0.12, o.to + 0.1]]) block(a, b, 0, y + 0.1, deep, frame)
    if (o.shut) block(o.from, o.to, 0, ground + 0.35)
    if (o.columns) for (const side of [o.from + 0.55, o.from + 1.15, o.to - 0.55, o.to - 1.15]) { solid.cylinder(side, ground, z - 1, 0.17, 0.17, s.head, 12, white, Surf.step, false); solid.box(side, y - 0.14, z - 1, 0.5, 0.14, 0.5, white, Surf.step, 0, { bottom: true }) }
    if (o.columns) solid.box((o.from + o.to) / 2, y, z - 1, o.to - o.from, 0.35, 0.5, white, Surf.step, 0, { bottom: true })
  }
  signs.push({ text: s.text, position: [s.letters.at, ground + s.letters.y, z + s.thick / 2 + 0.03], yaw: 0, width: s.letters.width, height: s.letters.height, color: '#1f3763' })
}

export function drawBoundaries(b: Boundaries, sinkAt: (p: P2) => WallSink, low = false) {
  for (const line of b.lines) if (line.compound) compoundGate(line, sinkAt, low)
  for (const line of b.lines) for (const piece of stretches(line)) {
    const sink = sinkAt(piece[0])
    if (line.kind === 'fence' && line.compound) wireFence(piece, line, sinkAt([(piece[0][0] + piece[1][0]) / 2, (piece[0][1] + piece[1][1]) / 2]), low)
    else if (line.kind === 'fence') fence(piece, sink.solid, line.height)
    else if (line.compound) compoundWall(piece, line, sinkAt([(piece[0][0] + piece[1][0]) / 2, (piece[0][1] + piece[1][1]) / 2]), low)
    else if (line.kind === 'wall') wall(piece, line, sink.solid)
    else { const { l, yaw } = run(piece), n = Math.max(1, Math.round(l / 0.74)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; sink.beds.push({ species: 'hedge', x: piece[0][0] + (piece[1][0] - piece[0][0]) * t, y: 0.12, z: piece[0][1] + (piece[1][1] - piece[0][1]) * t, height: line.height, crown: 0.95, yaw }) } }
  }
  for (const s of b.screens) screen(s, sinkAt(s.line[0]))
  for (const { at: [x, z], yaw, width, height, text } of b.slabs) {
    const { solid, signs } = sinkAt([x, z])
    solid.box(x, 0, z, width, ground + height, 0.3, slate, Surf.stone, yaw)
    signs.push({ text, position: [x + Math.sin(yaw) * 0.17, ground + height * 0.55, z + Math.cos(yaw) * 0.17], yaw, width: width * 0.86, height: height * 0.26, color: '#d7d9da' })
  }
  for (const { at: [x, z], y, yaw, width, height, text } of b.wallNames) sinkAt([x, z]).signs.push({ text, position: [x, y, z], yaw, width, height, color: '#2f6f86' })
}

/** What stops a visitor: walls, fences, the closed parts of a lettered wall and the name stones. Hedges are stepped over, as elsewhere. */
export function boundarySolids(b: Boundaries): P2[][][] {
  return [
    ...b.lines.filter((l) => l.kind !== 'hedge').flatMap((l) => stretches(l).map((p) => around(p, 0.2))),
    ...b.screens.flatMap((s) => { const [[x0, z], [x1]] = s.line, open = s.openings.filter((o) => !o.shut); return [...open.map((o, i) => [i ? open[i - 1].to : x0, o.from]), [open.at(-1)?.to ?? x0, x1]].filter(([a, c]) => c - a > 0.3).map(([a, c]) => around([[a, z], [c, z]], s.thick / 2)) }),
    ...b.slabs.map(({ at: [x, z], yaw, width }) => around([[x - Math.cos(yaw) * width / 2, z + Math.sin(yaw) * width / 2], [x + Math.cos(yaw) * width / 2, z - Math.sin(yaw) * width / 2]], 0.2)),
  ]
}
