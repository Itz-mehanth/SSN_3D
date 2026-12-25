import { ShapeUtils, Vector2 } from 'three'
import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher'

export type P2 = [number, number]
export type Polygon = P2[][]
export interface StyledBuilding { id: string; style: string; floors: number; solar?: boolean; name?: string; estimated?: boolean; polygons: Polygon[]
  /** Colour of a flat roof that carries nothing. */
  plainRoof?: V3
  /** For a building whose roof or upper floor stands out over walls set back at the ground: see `shelter`. */
  shelter?: Shelter }
export interface Shelter {
  /** The outer edge of the roof, how far above the ground its underside is, and the height of its raised edge. */
  roof: P2[]; under: number; parapet: number
  /** Upper rooms that stand out over the ground floor but stay behind the edge of the roof. */
  rooms?: { ring: P2[]; under: number }[]
  /** Rows of dark glass, laid on the wall nearest to the line `from`-`to`. */
  glazing: { from: P2; to: P2; low: number; high: number; count: number; gap: number; bars: number; door?: boolean; arch?: boolean }[]
  columns: { at: P2[]; size: number; round?: boolean; under?: number }[]
  /** A grey stripe round the edge of the roof, a brown lip under it and a dark ceiling. */
  striped?: boolean
  /** Raised letters on a wall under the roof. */
  badge?: { at: P2; text: string; y: number; height: number }
  name?: { at: P2; lines: string[]; y: number; height: number }
  /** What stands on the roof: white vent boxes, a glass pyramid, an open well with white walls, and a water tank. */
  vents?: P2[]; pyramid?: { at: P2; size: number; rise: number }; well?: P2[]; tank?: P2 }
export interface Sign { text: string; position: V3; yaw: number; width: number; height: number; color: string }
export interface ArchitectureResult { solid: Mesher; glass: Mesher; signs: Sign[]; height: number }

const white = rgb('#f3f1ea'), warm = rgb('#e9e4d6'), grey = rgb('#8d8c85'), slab = rgb('#bdb9ae'), dark = rgb('#26282a'), roofTone = rgb('#a29d92')
const brown = rgb('#5b3a26'), clay = rgb('#a04a31'), steel = rgb('#c9cdd0'), tank = rgb('#17181a'), glassTone = rgb('#1d2b33'), blueGlass = rgb('#1c4568')

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
export function randomFrom(text: string) {
  let state = hash(text)
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
}
export function signedArea(ring: P2[]) {
  let area = 0
  for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]
  return area / 2
}
export const orient = (ring: P2[], positive: boolean) => (signedArea(ring) > 0) === positive ? ring : [...ring].reverse()
export function insideRing(x: number, z: number, ring: P2[]) {
  let hit = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1], [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit
  }
  return hit
}
/** Drop repeated and nearly collinear points so bays are laid out per real wall. */
function tidy(ring: P2[]) {
  const points = ring.slice(0, -1)
  const kept = points.filter((p, i) => {
    const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length]
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1], l = Math.hypot(ux, uz) * Math.hypot(vx, vz)
    return Math.hypot(ux, uz) > 0.15 && (l < 1e-6 || Math.abs(ux * vz - uz * vx) / l > 0.035)
  })
  return kept.length >= 3 ? [...kept, kept[0]] : ring
}
function offset(ring: P2[], amount: number): P2[] {
  const n = ring.length - 1
  const out: P2[] = []
  for (let i = 0; i < n; i++) {
    const p = ring[i], a = ring[(i + n - 1) % n], b = ring[i + 1]
    const u = norm(p[0] - a[0], p[1] - a[1]), v = norm(b[0] - p[0], b[1] - p[1])
    const nu: P2 = [u[1], -u[0]], nv: P2 = [v[1], -v[0]]
    const m = norm(nu[0] + nv[0], nu[1] + nv[1]), k = Math.max(0.45, m[0] * nu[0] + m[1] * nu[1])
    out.push([p[0] + m[0] * amount / k, p[1] + m[1] * amount / k])
  }
  return [...out, out[0]]
}
function crossesItself(ring: P2[]) {
  const side = (a: P2, b: P2, p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
  return ring.slice(1).some((b, i) => ring.slice(i + 3).some((d, k) => {
    const a = ring[i], c = ring[i + 2 + k]
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
  }))
}
const norm = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] }

interface Wall { a: P2; u: P2; n: P2; length: number; outer: boolean }
interface Opening { x0: number; x1: number; y0: number; y1: number; depth: number; mullions: number; transom?: number; frame: V3; tint?: V3; sill?: boolean; hood?: number }

class Builder {
  constructor(readonly solid: Mesher, readonly glass: Mesher, readonly random: () => number, readonly simple: boolean) {}
  at(w: Wall, s: number, y: number, d: number): V3 { return [w.a[0] + w.u[0] * s + w.n[0] * d, y, w.a[1] + w.u[1] * s + w.n[1] * d] }
  panel(w: Wall, s0: number, s1: number, y0: number, y1: number, d: number, color: V3, surf: SurfId = Surf.plaster, shade: [number, number, number, number] = [1, 1, 1, 1]) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return
    this.solid.quad(this.at(w, s0, y0, d), this.at(w, s1, y0, d), this.at(w, s1, y1, d), this.at(w, s0, y1, d), color, surf, [w.n[0], 0, w.n[1]], shade, [s0, y0, s1, y1])
  }
  /** Block standing proud of the wall between depths d0 and d1. */
  block(w: Wall, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, color: V3, surf: SurfId = Surf.plaster) {
    const q = (a: V3, b: V3, c: V3, d: V3, n: V3, shade: number) => this.solid.quad(a, b, c, d, color, surf, n, [shade, shade, shade, shade])
    const n: V3 = [w.n[0], 0, w.n[1]], u: V3 = [w.u[0], 0, w.u[1]]
    q(this.at(w, s0, y0, d1), this.at(w, s1, y0, d1), this.at(w, s1, y1, d1), this.at(w, s0, y1, d1), n, 1)
    q(this.at(w, s0, y1, d0), this.at(w, s1, y1, d0), this.at(w, s1, y1, d1), this.at(w, s0, y1, d1), [0, 1, 0], 1)
    q(this.at(w, s0, y0, d0), this.at(w, s1, y0, d0), this.at(w, s1, y0, d1), this.at(w, s0, y0, d1), [0, -1, 0], 0.55)
    q(this.at(w, s0, y0, d0), this.at(w, s0, y0, d1), this.at(w, s0, y1, d1), this.at(w, s0, y1, d0), [-u[0], 0, -u[2]], 0.9)
    q(this.at(w, s1, y0, d0), this.at(w, s1, y0, d1), this.at(w, s1, y1, d1), this.at(w, s1, y1, d0), u, 0.9)
  }
  /** One wall cell with a recessed, framed opening. */
  cell(w: Wall, s0: number, s1: number, y0: number, y1: number, o: Opening, color: V3, below: V3 = color, belowSurf: SurfId = Surf.plaster) {
    this.panel(w, s0, o.x0, y0, y1, 0, color)
    this.panel(w, o.x1, s1, y0, y1, 0, color)
    this.panel(w, o.x0, o.x1, y0, o.y0, 0, below, belowSurf, [1, 1, 0.94, 0.94])
    this.panel(w, o.x0, o.x1, o.y1, y1, 0, color)
    const depth = this.simple ? Math.min(0.12, o.depth) : o.depth
    if (!this.simple) {
      const reveal = (a: V3, b: V3, c: V3, d: V3, n: V3, shade: [number, number, number, number]) => this.solid.quad(a, b, c, d, color, Surf.plaster, n, shade)
      const u: V3 = [w.u[0], 0, w.u[1]]
      reveal(this.at(w, o.x0, o.y0, 0), this.at(w, o.x0, o.y0, -depth), this.at(w, o.x0, o.y1, -depth), this.at(w, o.x0, o.y1, 0), u, [0.85, 0.55, 0.5, 0.8])
      reveal(this.at(w, o.x1, o.y0, 0), this.at(w, o.x1, o.y0, -depth), this.at(w, o.x1, o.y1, -depth), this.at(w, o.x1, o.y1, 0), [-u[0], 0, -u[2]], [0.85, 0.55, 0.5, 0.8])
      reveal(this.at(w, o.x0, o.y1, 0), this.at(w, o.x1, o.y1, 0), this.at(w, o.x1, o.y1, -depth), this.at(w, o.x0, o.y1, -depth), [0, -1, 0], [0.62, 0.62, 0.42, 0.42])
      reveal(this.at(w, o.x0, o.y0, 0), this.at(w, o.x1, o.y0, 0), this.at(w, o.x1, o.y0, -depth), this.at(w, o.x0, o.y0, -depth), [0, 1, 0], [0.95, 0.95, 0.65, 0.65])
    }
    this.pane(w, o.x0, o.x1, o.y0, o.y1, -depth, o.tint ?? glassTone)
    if (!this.simple) {
      const bar = 0.055, d = -depth + 0.03
      for (let i = 0; i <= o.mullions; i++) {
        const s = o.x0 + (o.x1 - o.x0 - bar) * i / Math.max(1, o.mullions)
        this.panel(w, s, s + bar, o.y0, o.y1, d, o.frame, Surf.metal)
      }
      this.panel(w, o.x0, o.x1, o.y0, o.y0 + bar, d, o.frame, Surf.metal)
      this.panel(w, o.x0, o.x1, o.y1 - bar, o.y1, d, o.frame, Surf.metal)
      if (o.transom) this.panel(w, o.x0, o.x1, o.transom, o.transom + bar, d, o.frame, Surf.metal)
      if (o.sill) this.block(w, o.x0 - 0.08, o.x1 + 0.08, o.y0 - 0.09, o.y0, 0, 0.1, slab, Surf.concrete)
      if (o.hood) this.block(w, o.x0 - 0.15, o.x1 + 0.15, o.y1 + 0.06, o.y1 + 0.17, 0, o.hood, color, Surf.concrete)
    }
  }
  pane(w: Wall, s0: number, s1: number, y0: number, y1: number, d: number, tint: V3) {
    const g = this.glass
    const quad: V3[] = [this.at(w, s0, y0, d), this.at(w, s1, y0, d), this.at(w, s1, y1, d), this.at(w, s0, y1, d)]
    // The surface slot stores this pane's random, read as tone.a in the glass shader.
    g.quad(quad[0], quad[1], quad[2], quad[3], tint, Math.floor(this.random() * 255) as SurfId, [w.n[0], 0, w.n[1]], [1, 1, 1, 1], [0, 0, 1, 1])
  }
}

function walls(polygon: Polygon): Wall[] {
  return polygon.flatMap((ring, i) => {
    const points = tidy(orient(ring, i === 0))
    return points.slice(1).flatMap((b, k) => {
      const a = points[k], length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (length < 0.05) return []
      const u: P2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
      return [{ a, u, n: [u[1], -u[0]] as P2, length, outer: i === 0 }]
    })
  })
}

function cap(mesher: Mesher, polygon: Polygon, y: number, color: V3, surf: SurfId, shade = 1) {
  const rings = polygon.map((r) => r.slice(0, -1).map(([x, z]) => new Vector2(x, z)))
  const triangles = ShapeUtils.triangulateShape(rings[0], rings.slice(1))
  mesher.polygon(rings.flat().map((p) => [p.x, p.y] as [number, number]), triangles, y, color, surf, shade)
}

const longest = (list: Wall[]) => list.reduce((a, b) => b.length > a.length ? b : a)

/**
 * A building whose roof stands out over its walls, on columns, so people can walk in under the edge.
 * `polygons` holds the walls at the ground. Everything above them follows the edge of the roof.
 */
function shelterOver(building: StyledBuilding, { roof, under, parapet, rooms = [], glazing, columns, striped, badge, name, vents = [], pyramid, well, tank: water }: Shelter, top: number, b: Builder, signs: Sign[], paint: V3) {
  const { solid } = b, ground = 0.17, close = (ring: P2[]) => orient([...ring, ring[0]], true)
  const edge = close(roof), base = ground + under, high = top + parapet
  const soffit = (ring: P2[], y: number) => {
    const points = ring.slice(0, -1)
    for (const [i, j, k] of ShapeUtils.triangulateShape(points.map(([x, z]) => new Vector2(x, z)), [])) solid.quad([points[i][0], y, points[i][1]], [points[j][0], y, points[j][1]], [points[k][0], y, points[k][1]], [points[i][0], y, points[i][1]], striped ? rgb('#77707a') : paint, Surf.plaster, [0, -1, 0], [0.74, 0.74, 0.74, 0.74])
  }
  const low = building.polygons.flatMap((polygon) => walls(polygon)), raised = rooms.map(({ ring, under: from }) => ({ from, ring: close(ring), list: walls([close(ring)]) })), rim = walls([edge])
  for (const w of low) b.panel(w, 0, w.length, ground, base, 0, paint, Surf.plaster, [0.84, 0.84, 1, 1])
  for (const { from, ring, list } of raised) { soffit(ring, ground + from); for (const w of list) b.panel(w, 0, w.length, ground + from, base, 0, paint) }
  soffit(edge, base)
  for (const w of rim) {
    b.panel(w, 0, w.length, base, high, 0, paint)
    if (striped) { b.panel(w, 0, w.length, top - 0.02, top + 0.16, 0.02, rgb('#74838f'), Surf.plaster); b.block(w, 0, w.length, base - 0.02, base + 0.1, 0, 0.05, rgb('#8d6257')) }
    solid.quad(b.at(w, 0, top, -0.24), b.at(w, w.length, top, -0.24), b.at(w, w.length, high, -0.24), b.at(w, 0, high, -0.24), paint, Surf.plaster, [-w.n[0], 0, -w.n[1]], [0.7, 0.7, 1, 1])
    solid.quad(b.at(w, 0, high, 0), b.at(w, w.length, high, 0), b.at(w, w.length, high, -0.26), b.at(w, 0, high, -0.26), paint, Surf.plaster, [0, 1, 0])
  }
  for (const { from, to, low: y0, high: y1, count, gap, bars, door, arch } of glazing) {
    const mx = (from[0] + to[0]) / 2, mz = (from[1] + to[1]) / 2
    // Glass above the underside of the roof is on its edge; above a raised room's, on that room; otherwise at the ground.
    const list = y0 >= under ? rim : [...low, ...raised.filter((r) => y0 >= r.from).flatMap((r) => r.list)]
    const along = (w: Wall, [x, z]: P2) => (x - w.a[0]) * w.u[0] + (z - w.a[1]) * w.u[1]
    const away = (w: Wall) => { const t = Math.max(0, Math.min(w.length, along(w, [mx, mz]))); return Math.hypot(w.a[0] + w.u[0] * t - mx, w.a[1] + w.u[1] * t - mz) }
    const w = list.reduce((p, q) => away(q) < away(p) ? q : p), [s0, s1] = [along(w, from), along(w, to)].sort((p, q) => p - q).map((s) => Math.max(0.05, Math.min(w.length - 0.05, s)))
    const wide = (s1 - s0 - gap * (count - 1)) / count, a = ground + y0, z = ground + y1
    for (let i = 0; i < count; i++) {
      const x = s0 + i * (wide + gap), bar = 0.05
      if (arch) {
        // A flat arch over straight sides, cut into narrow strips.
        const spring = a + (z - a) * 0.66, strips = b.simple ? 12 : 24, rise = (t: number) => spring + (z - spring) * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))
        for (let k = 0; k < strips; k++) { const l = x + wide * k / strips, r = x + wide * (k + 1) / strips, yl = rise(k / strips), yr = rise((k + 1) / strips), n: V3 = [w.n[0], 0, w.n[1]]
            b.glass.quad(b.at(w, l, a, 0.03), b.at(w, r, a, 0.03), b.at(w, r, yr, 0.03), b.at(w, l, yl, 0.03), glassTone, 90 as SurfId, n, [1, 1, 1, 1], [0.1, 0, 0.2, 0.3])
            solid.quad(b.at(w, l, yl - 0.05, 0.05), b.at(w, r, yr - 0.05, 0.05), b.at(w, r, yr + 0.05, 0.05), b.at(w, l, yl + 0.05, 0.05), dark, Surf.metal, n) }
        for (const t of [0, 0.27, 0.5, 0.73, 1]) b.panel(w, x + t * wide - 0.04, x + t * wide + 0.04, a, Math.max(spring, rise(t)), 0.05, dark, Surf.metal)
        b.panel(w, x, x + wide, spring - 0.04, spring + 0.04, 0.05, dark, Surf.metal)
        continue
      }
      b.pane(w, x, x + wide, a, z, 0.03, glassTone)
      for (let k = 0; k <= bars; k++) { const at = x + (wide - bar) * k / bars; b.panel(w, at, at + bar, a, z, 0.05, dark, Surf.metal) }
      for (const y of [a, a + (z - a) * 0.68, z - bar]) b.panel(w, x, x + wide, y, y + bar, 0.05, dark, Surf.metal)
      if (door) { const m = x + wide / 2; for (const e of [-0.95, -0.03, 0.89]) b.panel(w, m + e, m + e + 0.07, a, a + (z - a) * 0.68, 0.06, dark, Surf.metal); for (const e of [-0.16, 0.12]) b.block(w, m + e, m + e + 0.04, a + 0.8, a + 1.35, 0.06, 0.13, steel, Surf.metal) }
    }
  }
  for (const { at, size, round, under: to = under } of columns) for (const [x, z] of at) {
    if (round) { solid.cylinder(x, ground, z, size / 2, size / 2, to, b.simple ? 10 : 18, striped ? rgb('#aaa8a2') : paint, Surf.concrete, false); if (striped) solid.cylinder(x, ground + to - 0.09, z, size / 2 + 0.04, size / 2 + 0.08, 0.09, b.simple ? 10 : 18, rgb('#aaa8a2'), Surf.concrete, false) }
    else solid.box(x, ground, z, size, to, size, paint, Surf.plaster)
  }
  const lettering = (list: Wall[], at: P2, lines: string[], y: number, tall: number, color: string) => {
    const wall = list.reduce((p, q) => { const far = (w: Wall) => { const t = Math.max(0, Math.min(w.length, (at[0] - w.a[0]) * w.u[0] + (at[1] - w.a[1]) * w.u[1])); return Math.hypot(w.a[0] + w.u[0] * t - at[0], w.a[1] + w.u[1] * t - at[1]) }; return far(q) < far(p) ? q : p })
    const s = (at[0] - wall.a[0]) * wall.u[0] + (at[1] - wall.a[1]) * wall.u[1]
    lines.forEach((text, i) => signs.push({ text, position: b.at(wall, s, ground + y - i * tall * 1.3, 0.07), yaw: Math.atan2(wall.n[0], wall.n[1]), width: text.length * tall * 0.66, height: tall, color }))
  }
  if (name) lettering(rim, name.at, name.lines, name.y, name.height, '#1e2a44')
  if (badge) lettering(low, badge.at, [badge.text], badge.y, badge.height, '#22335e')
  for (const [x, z] of vents) solid.box(x, top, z, 0.95, 0.95, 0.95, white, Surf.plaster, 0.2)
  if (pyramid) {
    const { at: [x, z], size, rise } = pyramid, h = size / 2, corners: V3[] = [[x - h, top + 0.35, z - h], [x + h, top + 0.35, z - h], [x + h, top + 0.35, z + h], [x - h, top + 0.35, z + h]]
    solid.box(x, top, z, size + 0.3, 0.35, size + 0.3, white, Surf.plaster)
    corners.forEach((c, i) => {
      const d = corners[(i + 1) % 4], tip: V3 = [x, top + 0.35 + rise, z], n: V3 = [(c[0] + d[0]) / 2 - x, h, (c[2] + d[2]) / 2 - z], mix = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + 0.03, p[2] + (q[2] - p[2]) * t]
      solid.quad(c, d, tip, c, rgb('#5f6a74'), Surf.metal, n)
      for (let k = 0; k <= 5; k++) { const foot = mix(c, d, k / 5), next = mix(c, d, Math.min(1, k / 5 + 0.012)); solid.quad(foot, next, mix(tip, tip, 0), foot, steel, Surf.metal, n) }
    })
  }
  if (well) {
    const ring = close(well)
    for (const w of walls([ring])) { b.panel(w, 0, w.length, top, top + 1.1, 0, white); b.panel({ ...w, n: [-w.n[0], -w.n[1]] }, 0, w.length, top, top + 1.1, 0.2, white, Surf.plaster, [0.7, 0.7, 1, 1]); solid.quad(b.at(w, 0, top + 1.1, 0), b.at(w, w.length, top + 1.1, 0), b.at(w, w.length, top + 1.1, -0.2), b.at(w, 0, top + 1.1, -0.2), white, Surf.plaster, [0, 1, 0]) }
    cap(solid, [ring], top + 0.12, rgb('#4b4133'), Surf.plaster)
  }
  if (water) { solid.box(water[0], top, water[1], 2, 0.5, 2, slab, Surf.concrete); solid.cylinder(water[0], top + 0.5, water[1], 0.85, 0.85, 1.7, b.simple ? 8 : 14, tank) }
  return edge
}

/**
 * Raises one footprint into a finished building. Every wall is divided into structural bays
 * so window rhythm, not texture stretching, carries the scale.
 */
export function raise(building: StyledBuilding, solid: Mesher, glass: Mesher, signs: Sign[], facing: (w: Wall) => number, simple = false) {
  const random = randomFrom(building.id)
  const b = new Builder(solid, glass, random, simple)
  const { style, floors } = building
  const storey = style === 'hostel' ? 3.25 : style === 'tile' ? 3.2 : style === 'sports' ? 4.4 : style === 'admin' ? 4.2 : 3.75
  const height = storey * floors
  const paint: V3 = style === 'tile' ? warm : white.map((v) => v * (0.94 + random() * 0.06)) as V3
  const ground = 0.17

  const sheltered = building.shelter && shelterOver(building, building.shelter, ground + height, b, signs, paint)
  for (const polygon of building.polygons) {
    const list = walls(polygon)
    if (!list.length) continue
    const main = longest(list)
    const front = list.filter((w) => w.outer && w.length > Math.min(9, main.length * 0.45)).sort((p, q) => facing(q) - facing(p))[0] ?? main
    const top = ground + height
    const parapet = style === 'tile' ? 0 : style === 'sports' ? 0.4 : style === 'auditorium' ? 1.7 : 0.95

    for (const w of sheltered ? [] : list) {
      const bay = style === 'hostel' ? 3.1 : style === 'tile' ? 3.3 : style === 'hall' || style === 'auditorium' || style === 'sports' ? 4.6 : 3.7
      const bays = Math.max(1, Math.round(w.length / bay))
      const step = w.length / bays
      // Plinth, parapet and the coping line every flat-roofed block shares.
      b.block(w, -0.05, w.length + 0.05, ground - 0.15, ground + 0.42, 0, 0.07, grey, Surf.concrete)
      if (parapet) {
        b.panel(w, 0, w.length, top, top + parapet, 0, paint)
        solid.quad(b.at(w, 0, top, -0.22), b.at(w, w.length, top, -0.22), b.at(w, w.length, top + parapet, -0.22), b.at(w, 0, top + parapet, -0.22), paint, Surf.plaster, [-w.n[0], 0, -w.n[1]], [0.7, 0.7, 1, 1])
        solid.quad(b.at(w, 0, top + parapet, 0.05), b.at(w, w.length, top + parapet, 0.05), b.at(w, w.length, top + parapet, -0.26), b.at(w, 0, top + parapet, -0.26), slab, Surf.concrete, [0, 1, 0])
        if (style !== 'auditorium') b.panel(w, 0, w.length, top + parapet - 0.16, top + parapet, 0.05, slab, Surf.concrete)
      }
      if (w.length < 1.7) { b.panel(w, 0, w.length, ground, top, 0, paint, Surf.plaster, [0.8, 0.8, 1, 1]); continue }

      const isFront = w === front
      const curtain = style === 'cdc' && w.outer && w.n[0] < -0.75 && w.length > 8
      if (curtain) {
        // The blue glass atrium between two white pylons, facing the fountain.
        const pylon = Math.min(1.9, w.length * 0.16)
        for (const [s0, s1] of [[0, pylon], [w.length - pylon, w.length]]) b.block(w, s0, s1, ground, top + 2.1, 0, 1.15, paint)
        b.block(w, pylon, w.length - pylon, top + 0.9, top + 2.1, 0, 1.1, paint)
        const cols = Math.max(4, Math.round((w.length - pylon * 2) / 1.35)), rows = floors * 3, pw = (w.length - pylon * 2) / cols, ph = (height + 0.9) / rows
        for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
          const s = pylon + i * pw, y = ground + k * ph
          b.pane(w, s, s + pw, y, y + ph, 0.28, k ? blueGlass : glassTone)
          b.panel(w, s - 0.03, s + 0.03, y, y + ph, 0.33, steel, Surf.metal)
          b.panel(w, s, s + pw, y - 0.03, y + 0.03, 0.33, steel, Surf.metal)
        }
        b.block(w, w.length * 0.3, w.length * 0.7, ground + 2.9, ground + 3.15, 0.28, 2.9, paint, Surf.concrete)
        continue
      }

      for (let f = 0; f < floors; f++) {
        const y0 = ground + f * storey, y1 = y0 + storey
        for (let i = 0; i < bays; i++) {
          const s0 = i * step, s1 = s0 + step, mid = (s0 + s1) / 2
          const roll = random()
          let o: Opening | null = null, below = paint
          if (style === 'hostel') {
            // White frame, grey spandrels, paired brown casements; every third bay is a balcony.
            const balcony = i % 3 === 1 && bays > 3
            const half = step * (balcony ? 0.4 : 0.27)
            o = balcony
              ? { x0: mid - half, x1: mid + half, y0: y0 + 0.12, y1: y0 + 2.55, depth: 1.15, mullions: 2, frame: brown }
              : { x0: mid - half, x1: mid + half, y0: y0 + 1.0, y1: y0 + 2.4, depth: 0.24, mullions: 2, frame: brown, hood: 0.4 }
            below = balcony ? paint : grey
            if (balcony) {
              if (!simple) { b.block(w, o.x0, o.x1, y0 + 0.98, y0 + 1.05, -0.02, 0.05, dark, Surf.metal); for (let k = 1; k < 9; k++) b.panel(w, o.x0 + (o.x1 - o.x0) * k / 9, o.x0 + (o.x1 - o.x0) * k / 9 + 0.025, y0 + 0.12, y0 + 1, 0, dark, Surf.metal) }
            } else if (roll < 0.3 && !simple) b.block(w, mid - 0.42, mid + 0.42, y0 + 0.28, y0 + 0.85, 0, 0.32, steel, Surf.metal)
          } else if (style === 'tile') {
            if (roll > 0.16) o = { x0: mid - step * 0.22, x1: mid + step * 0.22, y0: y0 + 0.95, y1: y0 + 2.3, depth: 0.2, mullions: 2, frame: brown, sill: true, hood: 0.45 }
          } else if (style === 'hall' || style === 'auditorium') {
            // Long blank walls floating over a dark glazed base.
            if (f === 0 && (isFront || i % 2 === 0)) o = { x0: s0 + 0.25, x1: s1 - 0.25, y0: y0 + 0.45, y1: y0 + 2.9, depth: 0.7, mullions: 3, transom: y0 + 2.2, frame: dark }
          } else if (style === 'sports') {
            if (f === floors - 1) o = { x0: s0 + 0.3, x1: s1 - 0.3, y0: y0 + 2.4, y1: y0 + 3.7, depth: 0.25, mullions: 3, frame: steel }
            else if (f === 0 && i % 3 === 1) o = { x0: s0 + 0.6, x1: s1 - 0.6, y0: y0 + 0.1, y1: y0 + 2.7, depth: 0.5, mullions: 2, frame: dark }
          } else if (style === 'pavilion') {
            o = { x0: s0 + 0.3, x1: s1 - 0.3, y0: y0 + 0.9, y1: y0 + 2.7, depth: 1.4, mullions: 1, frame: steel }
          } else if (style === 'admin') {
            o = { x0: s0 + 0.35, x1: s1 - 0.35, y0: y0 + 0.75, y1: y0 + 2.75, depth: 0.45, mullions: 3, frame: dark, hood: 0.7 }
          } else if (f === 0) {
            // Academic blocks: a dark ribbon at the ground, square punched windows set deep above.
            if (roll > 0.07) o = { x0: s0 + step * 0.05, x1: s1 - step * 0.05, y0: y0 + 0.85, y1: y0 + 2.75, depth: 0.4, mullions: 3, transom: y0 + 2.1, frame: dark, sill: true }
          } else if (roll > 0.1) {
            const half = step * (f === floors - 1 && floors > 2 ? 0.36 : 0.27)
            o = { x0: mid - half, x1: mid + half, y0: y0 + 0.95, y1: y0 + 2.75, depth: 0.55, mullions: half > 1 ? 2 : 1, frame: dark, sill: true }
          } else if (roll > 0.05) o = { x0: mid - 0.28, x1: mid + 0.28, y0: y0 + 0.6, y1: y1 - 0.5, depth: 0.45, mullions: 1, frame: dark }
          if (o) b.cell(w, s0, s1, y0, y1, o, paint, below)
          else b.panel(w, s0, s1, y0, y1, 0, paint, Surf.plaster, f ? [1, 1, 1, 1] : [0.82, 0.82, 1, 1])
        }
        if (!simple && f && w.length > 4) {
          if (style === 'hostel') b.block(w, 0, w.length, y0 - 0.12, y0 + 0.12, 0, 0.14, slab, Surf.concrete)
          else if (style === 'academic' && f === 1) b.block(w, -0.1, w.length + 0.1, y0 - 0.34, y0 - 0.12, 0, 0.55, paint, Surf.concrete)
        }
      }
      // The open concrete frame standing above the parapet on academic fronts.
      if (!simple && style === 'academic' && isFront && w.length > 16 && floors < 5) {
        const span = Math.min(w.length * 0.5, 24), s0 = (w.length - span) / 2, columns = Math.max(3, Math.round(span / 4.2))
        for (let i = 0; i <= columns; i++) b.block(w, s0 + span * i / columns - 0.2, s0 + span * i / columns + 0.2, top, top + 3, -0.4, 0, paint)
        b.block(w, s0 - 0.3, s0 + span + 0.3, top + 3, top + 3.5, -0.5, 0.15, paint)
      }
      if (isFront && building.name && polygon === building.polygons[0]) {
        const width = Math.min(w.length * 0.72, building.name.length * 0.62)
        // Academic lettering stands clear above the first-floor ledge, which otherwise hides it from the ground.
        const y = style === 'auditorium' || style === 'hall' ? ground + height * 0.72 : style === 'cdc' ? top + 0.42 : floors > 1 ? ground + storey - 0.62 + (style === 'academic' ? 0.95 : 0) : top + 0.45
        const p = b.at(w, w.length * (style === 'academic' ? 0.3 : 0.5), y, style === 'academic' ? 0.06 : 0.1)
        signs.push({ text: building.name, position: p, yaw: Math.atan2(w.n[0], w.n[1]), width: Math.max(6, width), height: 0.62, color: style === 'hostel' ? '#1b76b8' : '#1e2a44' })
      }
      // Keep both detail levels on the same random sequence, so windows do not move when they swap.
      if (isFront && simple) { random(); random() }
      if (isFront && !simple) {
        // Entrance: glazed doors behind a porch, with shallow steps.
        const s = w.length * 0.5, half = style === 'tile' ? 1.4 : Math.min(3.2, w.length * 0.2), d = style === 'tile' ? 1.8 : 3.1
        b.block(w, s - half, s + half, ground + 2.95, ground + 3.3, 0, d, paint, Surf.concrete)
        for (const e of [-half + 0.25, half - 0.25]) b.block(w, s + e - 0.18, s + e + 0.18, ground, ground + 2.95, d - 0.5, d - 0.14, paint)
        for (let k = 0; k < 3; k++) b.block(w, s - half - 0.2 * k, s + half + 0.2 * k, ground - 0.1, ground + 0.45 - k * 0.15, 0, d + 0.2 + k * 0.34, slab, Surf.step)
        b.panel(w, s - half + 0.5, s + half - 0.5, ground + 0.45, ground + 2.85, 0.1, dark, Surf.metal)
        b.pane(w, s - half + 0.6, s - 0.04, ground + 0.5, ground + 2.75, 0.13, glassTone)
        b.pane(w, s + 0.04, s + half - 0.6, ground + 0.5, ground + 2.75, 0.13, glassTone)
      }
    }

    // ---------------------------------------------------------------- roof
    const outer = tidy(sheltered ?? orient(polygon[0], true))
    if (style === 'tile') {
      // Courtyard rings run the other way round, so the same steps slope the roof down into them.
      const rings = [outer, ...polygon.slice(1).map((h) => tidy(orient(h, false)))]
      // Take the deepest slope whose ridge line keeps every edge running the same way as its wall and never crosses itself.
      const sound = (ring: P2[], wall: P2[]) => signedArea(ring) * signedArea(wall) > 0 && !crossesItself(ring) && ring.slice(1).every((p, i) => (p[0] - ring[i][0]) * (wall[i + 1][0] - wall[i][0]) + (p[1] - ring[i][1]) * (wall[i + 1][1] - wall[i][1]) > 0)
      const shrink = [3.4, 2.6, 1.9, 1.2, 0.6].find((s) => rings.every((ring) => sound(offset(ring, -s), ring)))
      const crests = rings.map((ring) => shrink ? offset(ring, -shrink) : ring)
      const low = top - 0.2, high = top + (shrink ? shrink * 0.62 : 0.35), run = Math.hypot((shrink ?? 0) + 0.85, high - low)
      rings.forEach((ring, k) => {
        const eave = offset(ring, 0.85), crest = crests[k]
        for (let i = 1; i < ring.length; i++) {
          const [a, c, d, e] = [eave[i - 1], eave[i], crest[i], crest[i - 1]], l = Math.hypot(c[0] - a[0], c[1] - a[1])
          const n = norm(c[1] - a[1], a[0] - c[0]), lean = (high - low) / run, up = ((shrink ?? 0) + 0.85) / run
          // The slope is told which way is out. Left to its corner order it faces indoors and is never drawn.
          solid.quad([a[0], low, a[1]], [c[0], low, c[1]], [d[0], high, d[1]], [e[0], high, e[1]], clay, Surf.tile, [n[0] * lean, up, n[1] * lean], [0.9, 0.9, 1, 1], [0, 0, l, run])
          solid.quad([a[0], low - 0.2, a[1]], [c[0], low - 0.2, c[1]], [c[0], low, c[1]], [a[0], low, a[1]], brown, Surf.wood, [n[0], 0, n[1]])
          solid.quad([a[0], low - 0.2, a[1]], [c[0], low - 0.2, c[1]], [ring[i][0], low - 0.2, ring[i][1]], [ring[i - 1][0], low - 0.2, ring[i - 1][1]], warm, Surf.plaster, [0, -1, 0], [0.55, 0.55, 0.45, 0.45])
        }
      })
      cap(solid, crests, high, shrink ? rgb('#94442e') : clay, Surf.tile, 0.95)
      continue
    }
    const flat: Polygon = [outer, ...(sheltered ? [] : polygon.slice(1)).map((h) => tidy(orient(h, false)))]
    if (style === 'sports') {
      cap(solid, [offset(outer, 1.1), ...flat.slice(1)], top + parapet + 0.1, rgb('#e8ecee'), Surf.metal)
      const rim = offset(outer, 1.1)
      for (let i = 1; i < rim.length; i++) { const n = norm(rim[i][1] - rim[i - 1][1], rim[i - 1][0] - rim[i][0]); solid.quad([rim[i - 1][0], top - 0.4, rim[i - 1][1]], [rim[i][0], top - 0.4, rim[i][1]], [rim[i][0], top + parapet + 0.1, rim[i][1]], [rim[i - 1][0], top + parapet + 0.1, rim[i - 1][1]], rgb('#2c6fa8'), Surf.metal, [n[0], 0, n[1]]) }
      continue
    }
    cap(solid, flat, top + 0.02, building.plainRoof ?? roofTone, building.plainRoof ? Surf.plaster : Surf.roof)
    if ((building.plainRoof || sheltered) && !building.solar) continue
    const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1])
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs)
    const free = (x: number, z: number, r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => insideRing(x + dx, z + dz, outer) && !flat.slice(1).some((h) => insideRing(x + dx, z + dz, h)))
    const taken: [number, number, number][] = []
    const clear = (x: number, z: number, r: number) => taken.every(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) > tr + r)
    // Stair heads and water tanks first, so solar rows can flow around them.
    const area = Math.abs(signedArea(outer)), masses = Math.min(5, Math.max(1, Math.round(area / 520)))
    for (let k = 0, tries = 0; k < masses && tries < 60; tries++) {
      const x = bx0 + random() * (bx1 - bx0), z = bz0 + random() * (bz1 - bz0)
      if (!free(x, z, 3.4) || !clear(x, z, 9)) continue
      const yaw = Math.atan2(-main.u[1], main.u[0])
      solid.box(x, top, z, 5.2, 2.8, 3.8, paint, Surf.plaster, yaw)
      solid.box(x, top + 2.8, z, 5.7, 0.18, 4.3, slab, Surf.concrete, yaw)
      solid.cylinder(x + 0.9, top + 2.98, z, 0.85, 0.85, 1.5, simple ? 8 : 12, tank)
      if (random() > 0.4) solid.cylinder(x - 1.1, top + 2.98, z, 0.85, 0.85, 1.5, simple ? 8 : 12, tank)
      taken.push([x, z, 4.2])
      k++
    }
    if (building.solar) {
      // South-tilted rows, broken wherever the roof, a courtyard or a stair head interrupts.
      const pitch = 3.1, depth = 1.98, lift = 0.34
      for (let z = bz0 + 1.6; z < bz1 - 1.6; z += pitch) {
        let start: number | null = null
        for (let x = bx0; x <= bx1 + 1; x += 1.04) {
          const ok = free(x, z, 1.5) && clear(x, z, 1.4)
          if (ok && start === null) start = x
          if ((!ok || x + 1.04 > bx1 + 1) && start !== null) {
            const l = x - start
            if (l > 3) {
              const y = top + 0.32
              solid.quad([start, y, z + depth / 2], [x, y, z + depth / 2], [x, y + lift, z - depth / 2], [start, y + lift, z - depth / 2], [1, 1, 1], Surf.solar, undefined, [1, 1, 1, 1], [0, 0, l, depth])
              solid.quad([start, top, z - depth / 2], [x, top, z - depth / 2], [x, y + lift, z - depth / 2], [start, y + lift, z - depth / 2], steel, Surf.metal, [0, 0, -1], [0.5, 0.5, 0.7, 0.7])
            }
            start = null
          }
        }
      }
    } else if (!simple) {
      for (let k = 0; k < Math.min(14, area / 90); k++) {
        const x = bx0 + random() * (bx1 - bx0), z = bz0 + random() * (bz1 - bz0)
        if (free(x, z, 1.4) && clear(x, z, 1)) solid.box(x, top, z, 1, 0.8, 0.42, steel, Surf.metal, random() * 3)
      }
    }
  }
  return ground + height
}
