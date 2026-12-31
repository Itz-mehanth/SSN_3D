import { ShapeUtils, Vector2 } from 'three'
import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher.ts'
import { lookOf, paints, Skin } from './facades.ts'
import { hipRoof } from './hips.ts'
import { raiseAuditorium } from './auditorium.ts'
import { drawRoofwork, type Roofwork } from './roofs.ts'
import { atriumRoof, coveredWay, gents, heater, hostelOf, link, screed, sheetRoof, teal, vent, white, type Door, type Hostel } from './hostels.ts'

export type P2 = [number, number]
export type Polygon = P2[][]
export interface StyledBuilding { id: string; style: string; floors: number; /** Ground to roof slab, where the college's papers give it. */ heightM?: number; /** The lowest level is open between pillars. */ stilt?: boolean; /** What stands on the roof, from data/campus/roofs.json; without it the roof is bare. */ roofwork?: Roofwork; /** What the flat terrace is coated with, where a picture from orbit shows it. */ roof?: 'red' | 'grey'; name?: string; estimated?: boolean; polygons: Polygon[] }
export interface Sign { text: string; position: V3; yaw: number; width: number; height: number; color: string; /** The college's slanted letters, capitals of two sizes, or plain letters without serifs. */ style?: 'logo' | 'small-caps' | 'sans' }
export interface ArchitectureResult { solid: Mesher; glass: Mesher; signs: Sign[]; height: number }

const warm = rgb('#e9e4d6'), grey = rgb('#8d8c85'), slab = rgb('#bdb9ae'), dark = rgb('#26282a'), roofTone = rgb('#a29d92')
/** Waterproof coating, measured beside the white parapets at about 191 / 126 / 119 in sunlight. */
const redRoof = rgb('#a4726b'), greyRoof = rgb('#8f8d87')
const ridge = rgb('#75402f'), pipe = rgb('#b9b6ac'), brown = rgb('#5b3a26'), clay = rgb('#87513f'), spandrel = rgb('#57544c'), granite = rgb('#3d4043'), drape = rgb('#6e3b30'), steel = rgb('#c9cdd0'), tank = rgb('#17181a'), glassTone = rgb('#1d2b33'), blueGlass = rgb('#1c4568'), slate = rgb('#22323f'), shadeTone = rgb('#3a3833')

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
export function tidy(ring: P2[]) {
  const points = ring.slice(0, -1)
  const kept = points.filter((p, i) => {
    const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length]
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1], l = Math.hypot(ux, uz) * Math.hypot(vx, vz)
    return Math.hypot(ux, uz) > 0.15 && (l < 1e-6 || Math.abs(ux * vz - uz * vx) / l > 0.035)
  })
  return kept.length >= 3 ? [...kept, kept[0]] : ring
}
export function offset(ring: P2[], amount: number): P2[] {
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

export interface Wall { a: P2; u: P2; n: P2; length: number; outer: boolean }
export interface Opening { x0: number; x1: number; y0: number; y1: number; depth: number; mullions: number; transom?: number; frame: V3; tint?: V3; sill?: boolean; hood?: number }

export class Builder {
  readonly solid: Mesher; readonly glass: Mesher; random: () => number; readonly simple: boolean
  /** Roads and walks, which the strip at the foot of a wall must leave free. */
  paved: ((x: number, z: number) => boolean) | null = null
  constructor(solid: Mesher, glass: Mesher, random: () => number, simple: boolean) { this.solid = solid; this.glass = glass; this.random = random; this.simple = simple }
  at(w: Wall, s: number, y: number, d: number): V3 { return [w.a[0] + w.u[0] * s + w.n[0] * d, y, w.a[1] + w.u[1] * s + w.n[1] * d] }
  panel(w: Wall, s0: number, s1: number, y0: number, y1: number, d: number, color: V3, surf: SurfId = Surf.plaster, shade: [number, number, number, number] = [1, 1, 1, 1]) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return
    this.solid.quad(this.at(w, s0, y0, d), this.at(w, s1, y0, d), this.at(w, s1, y1, d), this.at(w, s0, y1, d), color, surf, [w.n[0], 0, w.n[1]], shade, [s0, y0, s1, y1])
  }
  /** Paint under a sill or a coping: the pattern counts down from that ledge, so the shader can run its dirt from there. */
  washed(w: Wall, s0: number, s1: number, y0: number, y1: number, d: number, color: V3, inside = false) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return
    const k = inside ? -1 : 1
    this.solid.quad(this.at(w, s0, y0, d), this.at(w, s1, y0, d), this.at(w, s1, y1, d), this.at(w, s0, y1, d), color, Skin.washed, [w.n[0] * k, 0, w.n[1] * k], inside ? [0.7, 0.7, 1, 1] : [1, 1, 1, 1], [s0, y1 - y0, s1, 0])
  }
  /** A casement pushed open: one leaf seen from both sides, hinged at `s`. */
  leaf(w: Wall, s: number, y0: number, y1: number, width: number, side: number, color: V3) {
    const p = (along: number, out: number, y: number) => this.at(w, s + side * along * width, y, 0.02 + out * width), n: V3 = [w.u[0] * side * 0.9 - w.n[0] * 0.4, 0, w.u[1] * side * 0.9 - w.n[1] * 0.4]
    for (const k of [1, -1]) this.solid.quad(p(0, 0, y0), p(0.42, 0.9, y0), p(0.42, 0.9, y1), p(0, 0, y1), color, Surf.metal, [n[0] * k, 0, n[2] * k], [0.8, 0.8, 1, 1])
  }
  /** A room's balcony: painted back wall, a door with a curtain, the cooling unit above and a rail across the front. */
  balcony(w: Wall, s0: number, s1: number, y0: number, y1: number, x0: number, x1: number, color: V3, door: number, solid = false) {
    const top = y0 + 2.72, foot = y0 + 0.1, depth = 1.15, u: V3 = [w.u[0], 0, w.u[1]], inner = color.map((v) => v * 0.94) as V3
    this.panel(w, s0, x0, y0, y1, 0, color); this.panel(w, x1, s1, y0, y1, 0, color); this.panel(w, x0, x1, top, y1, 0, color)
    if (solid) {
      // Plain fronts: a plastered upstand with a coping instead of a rail.
      this.washed(w, x0, x1, y0, y0 + 1, 0, color); this.panel(w, x0, x1, foot, y0 + 1, -0.14, color, Surf.plaster, [0.6, 0.6, 0.8, 0.8])
      this.solid.quad(this.at(w, x0, y0 + 1, 0.03), this.at(w, x1, y0 + 1, 0.03), this.at(w, x1, y0 + 1, -0.16), this.at(w, x0, y0 + 1, -0.16), slab, Surf.concrete, [0, 1, 0])
    } else this.panel(w, x0, x1, y0, y0 + 0.5, 0, spandrel, Surf.concrete)
    const q = (a: V3, b: V3, c: V3, d: V3, n: V3, shade: [number, number, number, number], tone = inner) => this.solid.quad(a, b, c, d, tone, Surf.plaster, n, shade)
    q(this.at(w, x0, foot, 0), this.at(w, x0, foot, -depth), this.at(w, x0, top, -depth), this.at(w, x0, top, 0), u, [0.8, 0.55, 0.5, 0.8])
    q(this.at(w, x1, foot, 0), this.at(w, x1, foot, -depth), this.at(w, x1, top, -depth), this.at(w, x1, top, 0), [-u[0], 0, -u[2]], [0.8, 0.55, 0.5, 0.8])
    q(this.at(w, x0, top, 0), this.at(w, x1, top, 0), this.at(w, x1, top, -depth), this.at(w, x0, top, -depth), [0, -1, 0], [0.7, 0.7, 0.5, 0.5])
    this.panel(w, x0, x1, foot, top, -depth, inner, Surf.plaster, [0.55, 0.55, 0.62, 0.62])
    const wide = Math.min(1, (x1 - x0) * 0.46), a = door < 0.5 ? x0 + 0.12 : x1 - 0.12 - wide
    this.panel(w, a, a + wide, foot, y0 + 2.2, -depth + 0.02, brown, Surf.wood, [0.7, 0.7, 0.8, 0.8])
    this.pane(w, a + 0.1, a + wide - 0.1, foot + 0.9, y0 + 2.1, -depth + 0.04, door % 0.5 < 0.2 ? drape : glassTone)
    if (door > 0.25) { const c = door < 0.5 ? x1 - 0.58 : x0 + 0.58; this.panel(w, c - 0.4, c + 0.4, y0 + 1.95, y0 + 2.5, -depth + 0.32, steel, Surf.concrete, [0.7, 0.7, 0.85, 0.85]); this.panel(w, c - 0.3, c + 0.05, y0 + 2.02, y0 + 2.43, -depth + 0.33, dark, Surf.concrete); this.solid.quad(this.at(w, c - 0.4, y0 + 1.95, -depth), this.at(w, c + 0.4, y0 + 1.95, -depth), this.at(w, c + 0.4, y0 + 1.95, -depth + 0.32), this.at(w, c - 0.4, y0 + 1.95, -depth + 0.32), steel, Surf.concrete, [0, -1, 0], [0.4, 0.4, 0.5, 0.5]) }
    if (!solid) for (const y of [0.74, 1.0]) this.panel(w, x0, x1, y0 + y, y0 + y + 0.05, -0.04, steel, Surf.metal)
  }
  /** The fixed louvres over a bathroom slot. */
  louvres(w: Wall, x0: number, x1: number, y0: number, y1: number, d: number) {
    for (let y = y0 + 0.12; y < y1 - 0.05; y += 0.21) this.solid.quad(this.at(w, x0, y, d + 0.09), this.at(w, x1, y, d + 0.09), this.at(w, x1, y + 0.12, d), this.at(w, x0, y + 0.12, d), steel, Surf.metal, [w.n[0] * 0.8, 0.6, w.n[1] * 0.8], [0.62, 0.62, 0.8, 0.8])
  }
  /** Block standing proud of the wall between depths d0 and d1. */
  block(w: Wall, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, color: V3, surf: SurfId = Surf.plaster) {
    const q = (a: V3, b: V3, c: V3, d: V3, n: V3, shade: number) => this.solid.quad(a, b, c, d, color, surf, n, [shade, shade, shade, shade])
    const n: V3 = [w.n[0], 0, w.n[1]], u: V3 = [w.u[0], 0, w.u[1]]
    // Slabs, columns and pylons have no razor edges: the front is set in and a narrow slope catches the light.
    const e = !this.simple && Math.min(s1 - s0, y1 - y0) >= 0.3 && d1 - d0 > 0.1 ? 0.03 : 0
    if (e) {
      const k = Math.SQRT1_2, tilt = (a: number, b: number): V3 => [n[0] * k + u[0] * a * k, b * k, n[2] * k + u[2] * a * k], f = d1
      const [i0, i1, j0, j1] = [s0 + e, s1 - e, y0 + e, y1 - e]
      d1 -= e
      q(this.at(w, i0, j0, f), this.at(w, i1, j0, f), this.at(w, i1, j1, f), this.at(w, i0, j1, f), n, 1)
      q(this.at(w, s0, y1, d1), this.at(w, s1, y1, d1), this.at(w, i1, j1, f), this.at(w, i0, j1, f), tilt(0, 1), 1)
      q(this.at(w, s0, y0, d1), this.at(w, s1, y0, d1), this.at(w, i1, j0, f), this.at(w, i0, j0, f), tilt(0, -1), 0.8)
      q(this.at(w, s0, y0, d1), this.at(w, s0, y1, d1), this.at(w, i0, j1, f), this.at(w, i0, j0, f), tilt(-1, 0), 1)
      q(this.at(w, s1, y0, d1), this.at(w, s1, y1, d1), this.at(w, i1, j1, f), this.at(w, i1, j0, f), tilt(1, 0), 1)
    } else q(this.at(w, s0, y0, d1), this.at(w, s1, y0, d1), this.at(w, s1, y1, d1), this.at(w, s0, y1, d1), n, 1)
    q(this.at(w, s0, y1, d0), this.at(w, s1, y1, d0), this.at(w, s1, y1, d1), this.at(w, s0, y1, d1), [0, 1, 0], 1)
    q(this.at(w, s0, y0, d0), this.at(w, s1, y0, d0), this.at(w, s1, y0, d1), this.at(w, s0, y0, d1), [0, -1, 0], 0.55)
    q(this.at(w, s0, y0, d0), this.at(w, s0, y0, d1), this.at(w, s0, y1, d1), this.at(w, s0, y1, d0), [-u[0], 0, -u[2]], 0.9)
    q(this.at(w, s1, y0, d0), this.at(w, s1, y0, d1), this.at(w, s1, y1, d1), this.at(w, s1, y1, d0), u, 0.9)
  }
  /** One wall cell with a recessed, framed opening. */
  cell(w: Wall, s0: number, s1: number, y0: number, y1: number, o: Opening, color: V3, below: V3 = color, belowSurf: SurfId = Surf.plaster) {
    this.panel(w, s0, o.x0, y0, y1, 0, color)
    this.panel(w, o.x1, s1, y0, y1, 0, color)
    if (below === color && belowSurf === Surf.plaster) this.washed(w, o.x0, o.x1, y0, o.y0, 0, color)
    else this.panel(w, o.x0, o.x1, y0, o.y0, 0, below, belowSurf, [1, 1, 0.94, 0.94])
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
  /** Plastered outside corner between two walls: a small quarter round instead of a knife edge. */
  corner(a: Wall, b: Wall, y0: number, y1: number, color: V3) {
    const turn = a.u[0] * b.u[1] - a.u[1] * b.u[0]
    if (this.simple || turn < 0.25 || a.n[0] * b.n[0] + a.n[1] * b.n[1] < -0.3) return
    const inset = 0.07, r = 0.082, steps = 3, k = inset / (1 + a.n[0] * b.n[0] + a.n[1] * b.n[1])
    const cx = b.a[0] - (a.n[0] + b.n[0]) * k, cz = b.a[1] - (a.n[1] + b.n[1]) * k
    const at = (i: number): V3 => { const t = i / steps, x = a.n[0] * (1 - t) + b.n[0] * t, z = a.n[1] * (1 - t) + b.n[1] * t, l = Math.hypot(x, z) || 1; return [x / l, 0, z / l] }
    for (let i = 0; i < steps; i++) {
      const p = at(i), q = at(i + 1), n = at(i + 0.5)
      this.solid.quad([cx + p[0] * r, y0, cz + p[2] * r], [cx + q[0] * r, y0, cz + q[2] * r], [cx + q[0] * r, y1, cz + q[2] * r], [cx + p[0] * r, y1, cz + p[2] * r], color, Surf.plaster, n)
    }
  }
  pane(w: Wall, s0: number, s1: number, y0: number, y1: number, d: number, tint: V3) {
    const g = this.glass
    const quad: V3[] = [this.at(w, s0, y0, d), this.at(w, s1, y0, d), this.at(w, s1, y1, d), this.at(w, s0, y1, d)]
    // The surface slot stores this pane's random, read as tone.a in the glass shader.
    g.quad(quad[0], quad[1], quad[2], quad[3], tint, Math.floor(this.random() * 255) as SurfId, [w.n[0], 0, w.n[1]], [1, 1, 1, 1], [0, 0, 1, 1])
  }
}

export function walls(polygon: Polygon): Wall[] {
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

export function cap(mesher: Mesher, polygon: Polygon, y: number, color: V3, surf: SurfId, shade = 1) {
  const rings = polygon.map((r) => r.slice(0, -1).map(([x, z]) => new Vector2(x, z)))
  const triangles = ShapeUtils.triangulateShape(rings[0], rings.slice(1))
  mesher.polygon(rings.flat().map((p) => [p.x, p.y] as [number, number]), triangles, y, color, surf, shade)
}

/** Which way a tiled slope looks: up, and out over its eave. */
const slope = (eave: P2, crest: P2, rise: number): V3 => { const x = eave[0] - crest[0], z = eave[1] - crest[1], l = Math.hypot(x, z) || 1, y = l / Math.max(0.3, rise), k = Math.hypot(1, y); return [x / l / k, y / k, z / l / k] }

const storeyOf = ({ heightM, floors, style }: Pick<StyledBuilding, 'heightM' | 'floors' | 'style'>) => heightM ? heightM / floors : style === 'hostel' ? 3.25 : style === 'tile' ? 3.2 : style === 'sports' ? 4.4 : style === 'admin' ? 4.2 : 3.75
/** How high a building's walls reach, without what stands on its roof. */
export function wallsReach(given: StyledBuilding) {
  const hostel = hostelOf(given.id), floors = hostel?.floors ?? given.floors
  return 0.17 + floors * storeyOf({ ...given, floors, style: hostel ? 'hostel' : given.style })
}

/** The nearest point of any road or path, wherever along it that falls. */
export function nearestAccess(x: number, z: number, lines: P2[][]): P2 {
  let best: P2 = [x, z + 1], least = Infinity
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z)
    if (d < least) { least = d; best = [px, pz] }
  }
  return best
}

/** Ground-floor strip every building stands behind: a paved apron falling to a covered drain, and the kerb that keeps the lawn off it. */
function footing(b: Builder, w: Wall, ground: number) {
  // A courtyard's walls turn the other way, and short returns would throw the mitre across their neighbours.
  if (!w.outer || w.length < 2.4) return
  const strip = (d0: number, d1: number, y0: number, y1: number, color: V3, shade: [number, number, number, number]) => {
    const lay = (s0: number, e0: number, s1: number, e1: number) => b.solid.quad(b.at(w, s0, y0, d0), b.at(w, e0, y0, d0), b.at(w, e1, y1, d1), b.at(w, s1, y1, d1), color, Surf.concrete, [0, 1, 0], shade, [s0, d0, e0, d1])
    const n = Math.ceil((w.length + d1 * 2) / 0.4), at = (i: number, d: number) => -d + (w.length + d * 2) * i / n
    const free = (i: number) => ![[0, d0], [0, d1], [1, d0], [1, d1]].some(([k, d]) => { const p = b.at(w, at(i + k, d), 0, d); return b.paved!(p[0], p[2]) })
    if (!b.paved) return lay(-d0, w.length + d0, -d1, w.length + d1)
    for (let i = 0; i < n; i++) if (free(i)) { let k = i + 1; while (k < n && free(k)) k++; lay(at(i, d0), at(k, d0), at(i, d1), at(k, d1)); i = k }
  }
  strip(0.07, 0.9, ground + 0.1, ground + 0.06, slab, [0.72, 0.72, 1, 1])
  if (b.simple) return
  strip(0.9, 1.18, ground + 0.045, ground + 0.045, granite, [0.6, 0.6, 0.6, 0.6])
  strip(1.18, 1.3, ground + 0.09, ground + 0.09, slab, [1, 1, 1, 1])
}

/**
 * The way into the Administration Block. The project's owner, 2026-12-26: it is at the round tiles, set slightly inside the building. Photographs a contributor supplied on the same day
 * show the rest: a wide roof on paired columns, black steps round a planted corner, and an arched glass door in the wall behind them. The corner of the roof and the two ends of that wall:
 */
export const adminEntrance = { building: 'way/765612844', corner: [-65.3, 66.6] as P2, north: [-72.2, 57.6] as P2, west: [-74.6, 61.6] as P2 }

/** Which bays a tall doorway takes, on the buildings that have one: Shiv Nadar University and the hostels. */
function portalOf(style: string, look: string | null, floors: number, bays: number, name?: string) {
  if (bays < 7 || !(look === 'portal' || (style === 'hostel' && name))) return null
  const wide = look === 'portal' ? 4 : bays > 12 ? 3 : 2, from = Math.floor((bays - wide) / 2)
  return { from, to: from + wide, floors: look === 'portal' ? floors : Math.min(floors - 1, 3) }
}
/** The bay whose stair rises above a hostel's roof, or -1. */
const tower = (style: string, bays: number, blank: boolean) => style === 'hostel' && blank && bays > 7 ? Math.floor(bays / 2) : -1

/** The Main Canteen: two wings meet at a corner cut off by a narrow bay, with the door and the name on it, as in a visitor's photograph. */
export const cornerDoor = 'way/765619686'
/** A glazed double door in a dark frame, in the middle of a narrow bay. */
function doubleDoor(b: Builder, w: Wall, ground: number, paint: V3) {
  const m = w.length / 2, tone = rgb('#26292d')
  b.panel(w, m - 1.25, m + 1.25, ground, ground + 2.75, 0.1, paint, Surf.concrete); b.panel(w, m - 1.05, m + 1.05, ground, ground + 2.5, 0.12, tone, Surf.metal)
  for (const e of [-0.97, 0.05]) b.pane(w, m + e, m + e + 0.92, ground + 0.1, ground + 2.4, 0.15, rgb('#7f9596'))
}

/** A doorway several storeys tall: a white box standing out of the front, glass deep inside it, broad granite steps. */
function portal(b: Builder, w: Wall, s0: number, s1: number, y0: number, y1: number, paint: V3, core: boolean) {
  const lintel = core ? 0.9 : 1.5, side = core ? 0.35 : 0.5, out = core ? 0.05 : 0.55, deep = core ? 4.2 : 1.6, a = s0 + side, c = s1 - side, soffit = y1 - lintel, u: V3 = [w.u[0], 0, w.u[1]]
  const face = core ? Surf.plaster : Surf.concrete
  b.block(w, s0, a, y0, soffit, core ? 0 : -0.05, out, paint, face); b.block(w, c, s1, y0, soffit, core ? 0 : -0.05, out, paint, face); b.block(w, s0, s1, soffit, y1, core ? 0 : -0.05, out, paint, face)
  const q = (p0: V3, p1: V3, p2: V3, p3: V3, n: V3, shade: [number, number, number, number]) => b.solid.quad(p0, p1, p2, p3, paint, Surf.plaster, n, shade)
  q(b.at(w, a, y0, out), b.at(w, a, y0, -deep), b.at(w, a, soffit, -deep), b.at(w, a, soffit, out), u, [0.9, 0.6, 0.55, 0.85])
  q(b.at(w, c, y0, out), b.at(w, c, y0, -deep), b.at(w, c, soffit, -deep), b.at(w, c, soffit, out), [-u[0], 0, -u[2]], [0.9, 0.6, 0.55, 0.85])
  q(b.at(w, a, soffit, out), b.at(w, c, soffit, out), b.at(w, c, soffit, -deep), b.at(w, a, soffit, -deep), [0, -1, 0], [0.75, 0.75, 0.5, 0.5])
  b.solid.quad(b.at(w, a, y0 + 0.45, out), b.at(w, c, y0 + 0.45, out), b.at(w, c, y0 + 0.45, -deep), b.at(w, a, y0 + 0.45, -deep), granite, Surf.stone, [0, 1, 0], [1, 1, 0.6, 0.6])
  const cols = b.simple ? 2 : Math.max(4, Math.round((c - a) / 1.3)), rows = b.simple ? 1 : Math.max(2, Math.round((soffit - y0) / 1.7)), pw = (c - a) / cols, ph = (soffit - y0 - 0.45) / rows
  for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) b.pane(w, a + i * pw, a + (i + 1) * pw, y0 + 0.45 + k * ph, y0 + 0.45 + (k + 1) * ph, -deep, core ? slate : glassTone)
  if (!b.simple) {
    for (let i = 0; i <= cols; i++) b.panel(w, a + i * pw - 0.03, a + i * pw + 0.03, y0 + 0.45, soffit, -deep + 0.04, dark, Surf.metal)
    for (let k = 1; k < rows; k++) b.panel(w, a, c, y0 + 0.45 + k * ph - 0.03, y0 + 0.45 + k * ph + 0.03, -deep + 0.05, dark, Surf.metal)
  }
  const mid = (s0 + s1) / 2
  if (core) {
    // The black granite core carries the name; a white landing crosses on either side of it.
    b.block(w, mid - 1.9, mid + 1.9, y0 + 0.45, soffit, -deep, -0.6, granite, Surf.stone)
    for (let y = y0 + 3.75; y < soffit - 2; y += 3.75) for (const [p, q] of [[a, mid - 1.9], [mid + 1.9, c]]) b.block(w, p, q, y - 0.35, y + 0.75, -deep, -1.8, paint)
  } else b.block(w, mid - 0.22, mid + 0.22, y0 + 0.45, soffit, -deep, -deep + 0.35, paint)
  for (let k = 0; k < (b.simple ? 1 : 3); k++) b.block(w, s0 - 0.3 - 0.3 * k, s1 + 0.3 + 0.3 * k, y0 - 0.1, y0 + 0.45 - k * 0.15, out - 0.1, out + 0.9 + k * 0.36, granite, Surf.stone)
}

/** Finds each named doorway its wall: the nearest outer one wide enough to hold it. */
function placeDoors(hostel: Hostel, list: Wall[]) {
  const found = new Map<Wall, Door>()
  for (const door of hostel.doors) {
    const off = (w: Wall) => { const s = Math.max(0, Math.min(w.length, (door.at[0] - w.a[0]) * w.u[0] + (door.at[1] - w.a[1]) * w.u[1])); return Math.hypot(w.a[0] + w.u[0] * s - door.at[0], w.a[1] + w.u[1] * s - door.at[1]) }
    const wide = list.filter((w) => w.outer && w.length > 8 && !found.has(w))
    if (wide.length) found.set(wide.reduce((p, q) => off(q) < off(p) ? q : p), door)
  }
  return found
}
/** The bays a hostel doorway takes: about seven metres, two storeys high, where the doorway was seen or judged to be. */
function hostelDoor(door: Door, w: Wall, step: number, bays: number, floors: number) {
  const wide = bays > 5 ? 3 : 2, s = (door.at[0] - w.a[0]) * w.u[0] + (door.at[1] - w.a[1]) * w.u[1], from = Math.max(0, Math.min(bays - wide, Math.round(s / step - wide / 2)))
  return { from, to: from + wide, floors: Math.min(2, floors - 1) }
}
/** The stair: a tower standing proud of a plain front, two storeys of green glass below, one open square per floor above, its head over the roof. */
function stairGlass(b: Builder, w: Wall, s0: number, s1: number, ground: number, top: number, storey: number, floors: number, paint: V3) {
  const out = 0.85, high = ground + storey * Math.min(2, floors - 1) + 0.35, a = s0 + 0.45, c = s1 - 0.45, mid = (s0 + s1) / 2
  b.block(w, s0, s1, ground, top + 2.5, -0.1, out, paint, Surf.concrete)
  b.block(w, s0 - 0.12, s1 + 0.12, top + 2.5, top + 2.68, -3.2, out + 0.14, white, Surf.concrete)
  b.block(w, s0, s1, top, top + 2.5, -3, -0.1, paint)
  const cols = 3, rows = b.simple ? 1 : 5, y0 = ground + 0.55, pw = (c - a) / cols, ph = (high - y0) / rows
  for (let i = 0; i < (b.simple ? 1 : cols); i++) for (let k = 0; k < rows; k++) b.pane(w, a + i * pw, b.simple ? c : a + (i + 1) * pw, y0 + k * ph, y0 + (k + 1) * ph, out + 0.02, teal)
  if (!b.simple) {
    for (let i = 0; i <= cols; i++) b.panel(w, a + i * pw - 0.03, a + i * pw + 0.03, y0, high, out + 0.04, dark, Surf.metal)
    for (let k = 0; k <= rows; k++) b.panel(w, a, c, y0 + k * ph - 0.03, y0 + k * ph + 0.03, out + 0.045, dark, Surf.metal)
  }
  for (let y = high + 0.75; y < top + 0.4; y += storey) { b.panel(w, mid - 0.62, mid + 0.62, y, y + 1.35, out + 0.01, shadeTone, Surf.concrete, [0.5, 0.5, 0.3, 0.3]); if (!b.simple) b.block(w, mid - 0.7, mid + 0.7, y - 0.1, y, out, out + 0.08, slab, Surf.concrete) }
}
/** White beams carried out past the eastern rooms, with a rail along their ends. */
function pergola(b: Builder, w: Wall, y: number) {
  const out = 1.7
  b.block(w, 0.1, w.length - 0.1, y, y + 0.3, out - 0.2, out, white)
  if (!b.simple) for (let s = 0.35; s < w.length; s += 0.95) b.block(w, s - 0.07, s + 0.07, y + 0.02, y + 0.28, 0, out - 0.2, white, Surf.concrete)
}
/** What stands on a hostel's terrace: tank groups on plinths, water heaters in rows and lines of vent pipes. */
function hostelTerrace(b: Builder, hostel: Hostel, list: Wall[], top: number, area: number, roof: { bx0: number; bx1: number; bz0: number; bz1: number; free: (x: number, z: number, r: number) => boolean; clear: (x: number, z: number, r: number) => boolean; taken: [number, number, number][] }) {
  const { bx0, bx1, bz0, bz1, free, clear, taken } = roof
  const spots = (r: number, gap: number, count: number, put: (x: number, z: number) => void) => {
    let left = count
    for (let z = bz0 + 1.8; z < bz1 && left > 0; z += gap * 0.9) for (let x = bx0 + 1.8; x < bx1 && left > 0; x += 1.3) if (free(x, z, r) && clear(x, z, r)) { put(x, z); taken.push([x, z, gap]); left-- }
  }
  if (area > 130) spots(2.3, 13, Math.min(5, Math.ceil(area / 380)), (x, z) => {
    b.solid.box(x, top, z, 4.1, 0.5, 2.2, slab, Surf.concrete)
    for (const e of [-1, 1]) waterTank(b.solid, x + e, top + 0.5, z, b.simple)
  })
  // Heaters stand in threes where there is room for three, singly on the narrow wings.
  if (hostel.heaters) {
    const all = Math.min(5, Math.ceil(area / 420))
    let trios = 0
    spots(3.9, 9, all, (x, z) => { trios++; for (const e of [-2.5, 0, 2.5]) heater(b.solid, x + e, top + 0.02, z, b.simple) })
    spots(1.9, 7.5, Math.min(8, (all - trios) * 3), (x, z) => heater(b.solid, x, top + 0.02, z, b.simple))
  }
  // Years of patching: strips of new felt and paler screed, and the dark stain left where water stands along a wall.
  const own = randomFrom(`${bx0}/${bz1}/patch`)
  for (let k = 0; k < Math.min(26, area / 55); k++) {
    const x = bx0 + own() * (bx1 - bx0), z = bz0 + own() * (bz1 - bz0), sx = 1.2 + own() * 3.4, sz = 1 + own() * 2.6, tone = own()
    const inside = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => free(x + i * sx / 2, z + j * sz / 2, 0.5))
    if (inside) { const y = top + 0.026 + k * 0.0004, base = hostel.roof === 'red' ? redRoof : screed; b.solid.quad([x - sx / 2, y, z - sz / 2], [x + sx / 2, y, z - sz / 2], [x + sx / 2, y, z + sz / 2], [x - sx / 2, y, z + sz / 2], base.map((v) => v * (tone < 0.55 ? 0.62 + tone * 0.35 : 1.02 + tone * 0.22)) as V3, Surf.roof, [0, 1, 0], [1, 1, 1, 1], [x, z, x + sx, z + sz]) }
  }
  for (const w of list) if (w.length > 4) b.solid.quad(b.at(w, 0.8, top + 0.024, -0.62), b.at(w, w.length - 0.8, top + 0.024, -0.62), b.at(w, w.length - 1.6, top + 0.024, -1.5), b.at(w, 1.6, top + 0.024, -1.5), (hostel.roof === 'red' ? redRoof : screed).map((v) => v * 0.72) as V3, Surf.roof, [0, 1, 0], [0.9, 0.9, 1.25, 1.25])
  if (!b.simple) for (const w of list) if (w.length > 5) for (let s = 2.2; s < w.length - 1; s += 4.4) { const [x, , z] = b.at(w, s, 0, -2.1); if (free(x, z, 0.5) && taken.every(([tx, tz]) => Math.hypot(tx - x, tz - z) > 3)) vent(b.solid, x, top, z) }
}

/** Clay tiles laid as real slopes: one per wall, meeting in hips, ridges and valleys, over a boarded eave with its gutter. */
function tiled(b: Builder, eave: P2[], outer: P2[], top: number, tone = clay) {
  // Wide wings get a lower pitch instead of a roof taller than the house.
  const steep = hipRoof(eave, 0.46), roof = steep && steep.top > 4.4 ? hipRoof(eave, 0.46 * 4.4 / steep.top) : steep, low = top - 0.2
  if (!roof || !steep) return false
  const pitch = steep.top > 4.4 ? 0.46 * 4.4 / steep.top : 0.46, k = Math.hypot(1, pitch), m = b.solid
  for (const { edge, corners } of roof.faces) {
    const [ax, az] = eave[edge], u = norm(eave[edge + 1][0] - ax, eave[edge + 1][1] - az), n: V3 = [u[1] * pitch / k, 1 / k, -u[0] * pitch / k], base = m.position.length / 3
    for (const [x, z, h] of corners) m.vertex([x, low + h, z], n, tone, 1, (x - ax) * u[0] + (z - az) * u[1], h / pitch * k, Surf.tile)
    const [p, q, s] = corners, up = (q[1] - p[1]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[1] - p[1]) > 0
    for (let i = 1; i < corners.length - 1; i++) m.index.push(base, base + (up ? i : i + 1), base + (up ? i + 1 : i))
  }
  for (let i = 1; i < eave.length; i++) {
    const a = eave[i - 1], c = eave[i], n = norm(c[1] - a[1], a[0] - c[0]), wall = [outer[i - 1], outer[i]]
    m.quad([a[0], low - 0.2, a[1]], [c[0], low - 0.2, c[1]], [c[0], low, c[1]], [a[0], low, a[1]], brown, Surf.wood, [n[0], 0, n[1]])
    m.quad([a[0], low - 0.2, a[1]], [c[0], low - 0.2, c[1]], [wall[1][0], low - 0.2, wall[1][1]], [wall[0][0], low - 0.2, wall[0][1]], warm, Surf.plaster, [0, -1, 0], [0.55, 0.55, 0.4, 0.4])
    if (b.simple) continue
    // A half-round gutter hangs just under the last course.
    const g = (p: P2, d: number, y: number): V3 => [p[0] + n[0] * d, low + y, p[1] + n[1] * d]
    m.quad(g(a, 0.13, -0.16), g(c, 0.13, -0.16), g(c, 0.13, -0.02), g(a, 0.13, -0.02), pipe, Surf.metal, [n[0], 0, n[1]]); m.quad(g(a, 0, -0.16), g(c, 0, -0.16), g(c, 0.13, -0.16), g(a, 0.13, -0.16), pipe, Surf.metal, [0, -1, 0], [0.4, 0.4, 0.5, 0.5])
  }
  for (const [p, q] of roof.ridges) {
    const n = norm(q[1] - p[1], p[0] - q[0]), r = 0.17
    for (const s of [-1, 1]) m.quad([p[0], low + p[2] + 0.12, p[1]], [q[0], low + q[2] + 0.12, q[1]], [q[0] + n[0] * r * s, low + q[2] - 0.03, q[1] + n[1] * r * s], [p[0] + n[0] * r * s, low + p[2] - 0.03, p[1] + n[1] * r * s], ridge, Surf.concrete, [n[0] * s * 0.7, 0.7, n[1] * s * 0.7])
  }
  return true
}

const longest = (list: Wall[]) => list.reduce((a, b) => b.length > a.length ? b : a)

const crowned = new Set(['relation/19682650', 'relation/19682649'])
/** A roof on columns, wider than the walls under it. */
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
  /** The name of the building, on the edge of the roof nearest to `at`. */
  name?: { at: P2; lines: string[]; y: number; height: number; color?: string }
}
/**
 * A building whose roof stands out over its walls, on columns, so people can walk in under the edge.
 * `polygons` holds the walls at the ground. Everything above them follows the edge of the roof.
 */
function shelterOver(building: StyledBuilding, { roof, under, parapet, rooms = [], glazing, columns, striped, name }: Shelter, top: number, b: Builder, signs: Sign[], paint: V3) {
  const { solid } = b, ground = 0.17, close = (ring: P2[]) => orient([...ring, ring[0]], true)
  const edge = close(roof), base = ground + under, high = top + parapet
  const soffit = (ring: P2[], y: number) => {
    const points = ring.slice(0, -1)
    for (const [i, j, k] of ShapeUtils.triangulateShape(points.map(([x, z]) => new Vector2(x, z)), [])) solid.quad([points[i][0], y, points[i][1]], [points[j][0], y, points[j][1]], [points[k][0], y, points[k][1]], [points[i][0], y, points[i][1]], striped ? rgb('#77707a') : paint, Surf.concrete, [0, -1, 0], [0.74, 0.74, 0.74, 0.74])
  }
  const low = building.polygons.flatMap((polygon) => walls(polygon)), raised = rooms.map(({ ring, under: from }) => ({ from, ring: close(ring), list: walls([close(ring)]) })), rim = walls([edge])
  for (const w of low) b.panel(w, 0, w.length, ground, base, 0, paint, Surf.concrete, [0.84, 0.84, 1, 1])
  for (const { from, ring, list } of raised) { soffit(ring, ground + from); for (const w of list) b.panel(w, 0, w.length, ground + from, base, 0, paint, Surf.concrete) }
  soffit(edge, base)
  for (const w of rim) {
    b.panel(w, 0, w.length, base, high, 0, paint, Surf.concrete)
    if (striped) { b.panel(w, 0, w.length, top - 0.02, top + 0.16, 0.02, rgb('#74838f'), Surf.concrete); b.block(w, 0, w.length, base - 0.02, base + 0.1, 0, 0.05, rgb('#8d6257')) }
    solid.quad(b.at(w, 0, top, -0.24), b.at(w, w.length, top, -0.24), b.at(w, w.length, high, -0.24), b.at(w, 0, high, -0.24), paint, Surf.concrete, [-w.n[0], 0, -w.n[1]], [0.7, 0.7, 1, 1])
    solid.quad(b.at(w, 0, high, 0), b.at(w, w.length, high, 0), b.at(w, w.length, high, -0.26), b.at(w, 0, high, -0.26), paint, Surf.concrete, [0, 1, 0])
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
    else solid.box(x, ground, z, size, to, size, paint, Surf.concrete)
  }
  const lettering = (list: Wall[], at: P2, lines: string[], y: number, tall: number, color: string) => {
    const wall = list.reduce((p, q) => { const far = (w: Wall) => { const t = Math.max(0, Math.min(w.length, (at[0] - w.a[0]) * w.u[0] + (at[1] - w.a[1]) * w.u[1])); return Math.hypot(w.a[0] + w.u[0] * t - at[0], w.a[1] + w.u[1] * t - at[1]) }; return far(q) < far(p) ? q : p })
    const s = (at[0] - wall.a[0]) * wall.u[0] + (at[1] - wall.a[1]) * wall.u[1]
    lines.forEach((text, i) => signs.push({ text, position: b.at(wall, s, ground + y - i * tall * 1.3, 0.07), yaw: Math.atan2(wall.n[0], wall.n[1]), width: text.length * tall * 0.66, height: tall, color }))
  }
  if (name) lettering(rim, name.at, name.lines, name.y, name.height, name.color ?? '#1e2a44')
  return edge
}

/**
 * Raises one footprint into a finished building. Every wall is divided into structural bays
 * so window rhythm, not texture stretching, carries the scale.
 */
export function raise(given: StyledBuilding & { shelter?: Shelter }, solid: Mesher, glass: Mesher, signs: Sign[], facing: (w: Wall) => number, simple = false, paved?: (x: number, z: number) => boolean) {
  const hostel = hostelOf(given.id), building: StyledBuilding = hostel ? { ...given, style: 'hostel', floors: hostel.floors ?? given.floors, roof: hostel.roof ?? given.roof, name: undefined } : given
  const random = randomFrom(building.id)
  const b = new Builder(solid, glass, random, simple); b.paved = paved ?? null
  const { style, floors } = building, storey = storeyOf(building)
  const height = storey * floors
  if (style === 'auditorium') return raiseAuditorium(building, b, signs)
  // One draw is kept for the shade so that every window sequence stays as it was.
  const shade = 0.95 + random() * 0.05, coat = paints[Math.floor(randomFrom(`${building.id}/paint`)() * paints.length)]
  const paint: V3 = style === 'tile' ? warm : (style === 'cdc' ? paints[0] : hostel ? white : coat).map((v) => v * shade) as V3
  const pitched = style === 'tile' && !building.roof, terrace = building.roof === 'red' ? redRoof : building.roof === 'grey' ? greyRoof : hostel ? screed : roofTone
  if (style === 'tank') return openTank(building, b)
  const ground = 0.17, look = style === 'academic' ? lookOf(building.id, floors) : null

  if (given.shelter) {
    const edge = shelterOver(building, given.shelter, ground + height, b, signs, paint)
    cap(solid, [tidy(edge)], ground + height + 0.02, terrace, Surf.roof)
    if (building.roofwork) { const along = longest(walls([edge])).u; drawRoofwork(solid, building.roofwork, ground + height + 0.02, Math.atan2(-along[1], along[0]), paint, simple) }
    return ground + height
  }
  const lists = building.polygons.map(walls), doorways = hostel ? placeDoors(hostel, lists.flat()) : null
  if (given.id === 'relation/19682616') { coveredWay(solid, simple); if (simple) signs.push({ text: 'GENTS HOSTEL - 1', position: [(link.west + link.east) / 2, link.height + 0.31, link.north - 0.03], yaw: Math.PI, width: 7.4, height: 0.5, color: gents }) }
  for (const [index, polygon] of building.polygons.entries()) {
    const list = lists[index]
    if (!list.length) continue
    const main = longest(list)
    const front = list.filter((w) => w.outer && w.length > Math.min(9, main.length * 0.45)).sort((p, q) => facing(q) - facing(p))[0] ?? main
    const top = ground + height
    // The Career Development Centre: its projecting western wall is glass, the wall set back beside it carries the name.
    const westward = style === 'cdc' ? list.filter((w) => w.outer && w.n[0] < -0.75 && w.length > 5).sort((p, q) => p.a[0] - q.a[0]) : []
    const west = [westward[0], westward.slice(1).sort((p, q) => q.length - p.length)[0]]
    const parapet = pitched ? 0 : style === 'cdc' ? 1.7 : style === 'sports' ? 0.4 : hostel ? 1.15 : look === 'classic' ? 1.35 : 0.95
    const corner = given.id === cornerDoor ? list.find((w) => w.n[0] > 0.5 && w.n[1] > 0.5) : undefined

    const joins = list.flatMap((a) => list.filter((b) => a !== b && a.outer && Math.hypot(a.a[0] + a.u[0] * a.length - b.a[0], a.a[1] + a.u[1] * a.length - b.a[1]) < 0.02).map((b) => [a, b] as const))
    for (const [a, c] of joins) b.corner(a, c, ground + 0.42, top + Math.max(0, parapet - 0.16), paint)
    for (const w of list) {
      const bay = style === 'hostel' ? 3.1 : style === 'tile' ? 3.3 : style === 'hall' || style === 'sports' ? 4.6 : 3.7
      const bays = Math.max(1, Math.round(w.length / bay))
      const step = w.length / bays
      // Plinth, parapet and the coping line every flat-roofed block shares.
      b.block(w, -0.05, w.length + 0.05, ground - 0.15, ground + 0.42, 0, 0.07, grey, Surf.concrete)
      if (parapet) {
        const lip = look === 'block' ? granite : hostel ? white : slab
        b.washed(w, 0, w.length, top, top + parapet, 0, paint)
        b.washed(w, 0, w.length, top, top + parapet, -0.22, paint, true)
        solid.quad(b.at(w, 0, top + parapet, 0.05), b.at(w, w.length, top + parapet, 0.05), b.at(w, w.length, top + parapet, -0.26), b.at(w, 0, top + parapet, -0.26), lip, Surf.concrete, [0, 1, 0])
        b.panel(w, 0, w.length, top + parapet - 0.16, top + parapet, 0.05, lip, Surf.concrete)
        // The coping overhangs, so a thin dark line runs under it.
        if (!simple) solid.quad(b.at(w, 0, top + parapet - 0.16, 0), b.at(w, w.length, top + parapet - 0.16, 0), b.at(w, w.length, top + parapet - 0.16, 0.05), b.at(w, 0, top + parapet - 0.16, 0.05), lip, Surf.concrete, [0, -1, 0], [0.35, 0.35, 0.45, 0.45])
      }
      footing(b, w, ground)
      if (w.length < 1.7) { b.panel(w, 0, w.length, ground, top, 0, paint, Surf.plaster, [0.8, 0.8, 1, 1]); continue }

      const way = doorways?.get(w), isFront = corner ? w === corner : style === 'cdc' ? w === west[1] : doorways ? !!way : w === front
      // Both stretches of the wall that comes forward are glass, one tall sheet each, as the photograph over the fountain shows.
      const curtain = style === 'cdc' && westward.some((q) => q === w && q.a[0] < westward[0].a[0] + 2.5)
      if (curtain) {
        // Dark blue glass from the ground to just under the roof, in a thin white frame.
        const pylon = 0.32
        for (const [s0, s1] of [[0, pylon], [w.length - pylon, w.length]]) b.block(w, s0, s1, ground, top + 2.1, 0, 0.42, paint)
        b.block(w, pylon, w.length - pylon, top + 0.9, top + 2.1, 0, 0.42, paint)
        const cols = Math.max(4, Math.round((w.length - pylon * 2) / 1.35)), rows = floors * 3, pw = (w.length - pylon * 2) / cols, ph = (height + 0.9) / rows
        for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
          const s = pylon + i * pw, y = ground + k * ph
          b.pane(w, s, s + pw, y, y + ph, 0.08, blueGlass)
          b.panel(w, s - 0.02, s + 0.02, y, y + ph, 0.12, dark, Surf.metal)
          b.panel(w, s, s + pw, y - 0.02, y + 0.02, 0.12, dark, Surf.metal)
        }
        continue
      }

      const door = way ? hostelDoor(way, w, step, bays, floors) : isFront && !hostel && !building.stilt ? portalOf(style, look, floors, bays, building.name) : null
      // A doorway draws its own chances, or its many panes would shift every window after it at one detail level only.
      if (door) { b.random = randomFrom(`${building.id}/door`); portal(b, w, door.from * step, door.to * step, ground, ground + door.floors * storey + (door.floors === floors ? -0.2 : 0.35), paint, look === 'portal'); b.random = random }
      const plain = hostel?.look === 'plain', stair = plain && !hostel.sheet && hostel.stairFront !== false && (isFront ? bays > 8 : w.outer && (bays > 7 || w === main && bays > 4)), tall = plain ? (stair ? (door ? (door.to + 1 < bays - 1 ? door.to + 1 : door.from - 2) : Math.floor(bays / 2)) : -1) : tower(style, bays, w.outer && !isFront)
      if (plain && tall >= 0) stairGlass(b, w, tall * step - 0.35, (tall + 1) * step + 0.35, ground, top, storey, floors, paint)
      for (let f = 0; f < floors; f++) {
        const y0 = ground + f * storey, y1 = y0 + storey
        for (let i = 0; i < bays; i++) {
          if (door && f < door.floors && i >= door.from && i < door.to) { random(); random(); continue }
          const s0 = i * step, s1 = s0 + step, mid = (s0 + s1) / 2
          const roll = random()
          let o: Opening | null = null, below = paint
          // The canteen's corner has its door where the lowest window would be.
          if (!f && w === corner) { random(); random(); b.panel(w, s0, s1, y0, y1, 0, paint); if (!i) doubleDoor(b, w, ground, paint); continue }
          if (building.stilt && !f) { random(); random(); b.cell(w, s0, s1, y0, y1, { x0: s0 + 0.22, x1: s1 - 0.22, y0: y0 + 0.03, y1: y1 - 0.55, depth: 3.2, mullions: 0, frame: dark, tint: shadeTone }, paint); continue }
          if (plain) {
            // Counted from both ends, so a wall is the same read from either side: a pier, a slot, a pair of balconies, a slot again.
            const k = Math.min(i, bays - 1 - i), kind = !w.outer ? 'gallery' : bays < 3 ? 'slot' : k === 0 ? (w.length > 14 ? 'vent' : 'slot') : k % 3 === 1 && bays > 4 ? 'slot' : 'balcony'
            random(); random()
            if (i === tall) b.panel(w, s0, s1, y0, y1, 0, paint)
            else if (kind === 'balcony') { const half = Math.min(1.25, step / 2 - 0.2); if (simple) b.cell(w, s0, s1, y0, y1, { x0: mid - half, x1: mid + half, y0: y0 + 1, y1: y0 + 2.72, depth: 0.12, mullions: 0, frame: dark, tint: shadeTone }, paint); else b.balcony(w, s0, s1, y0, y1, mid - half, mid + half, paint, roll, true) }
            else if (kind === 'gallery') b.cell(w, s0, s1, y0, y1, { x0: s0 + 0.16, x1: s1 - 0.16, y0: y0 + 0.95, y1: y0 + 2.8, depth: 1.35, mullions: 0, frame: shadeTone, tint: shadeTone }, paint)
            else {
              const vented = kind === 'vent', half = vented ? 0.55 : 0.4, foot = y0 + (vented ? 1.05 : 0.62), depth = vented ? 0.62 : 0.24
              b.cell(w, s0, s1, y0, y1, { x0: mid - half, x1: mid + half, y0: foot, y1: y0 + 2.72, depth, mullions: vented ? 0 : 1, transom: vented ? undefined : y0 + 1.95, frame: dark, tint: vented ? shadeTone : undefined }, paint)
              if (!simple && !vented) { b.louvres(w, mid - half + 0.04, mid + half - 0.04, y0 + 2, y0 + 2.66, -depth + 0.04); if (roll > 0.62) b.leaf(w, mid + half, foot, y0 + 1.95, 0.42, 1, dark) }
            }
            continue
          }
          if (style === 'hostel') {
            // As on the International Hostel: two rooms share a pair of balconies, their windows outside them, in a white frame.
            const place = i % 4, side = place === 0 || place === 3
            if (i === tall) o = { x0: mid - 0.3, x1: mid + 0.3, y0: y0 + 0.5, y1: y1 - 0.35, depth: 0.3, mullions: 1, frame: dark }
            else if (side || bays < 4) { o = { x0: s0 + 0.42, x1: s1 - 0.42, y0: y0 + 0.82, y1: y0 + 2.72, depth: 0.3, mullions: 2, transom: y0 + 2.1, frame: brown, tint: roll < 0.3 ? drape : undefined }; below = spandrel }
            else { random(); random(); if (simple) b.cell(w, s0, s1, y0, y1, { x0: s0 + 0.3, x1: s1 - 0.3, y0: y0 + 0.5, y1: y0 + 2.72, depth: 0.12, mullions: 0, frame: dark, tint: shadeTone }, paint, spandrel, Surf.concrete); else b.balcony(w, s0, s1, y0, y1, s0 + 0.3, s1 - 0.3, paint, roll); continue }
            if (!simple && o?.mullions === 2 && roll > 0.72) b.leaf(w, roll > 0.86 ? o.x0 : o.x1, o.y0, o.y1, 0.75, roll > 0.86 ? 1 : -1, brown)
          } else if (style === 'tile') {
            if (roll > 0.16) o = { x0: mid - step * 0.22, x1: mid + step * 0.22, y0: y0 + 0.95, y1: y0 + 2.3, depth: 0.2, mullions: 2, frame: brown, sill: true, hood: 0.45 }
          } else if (style === 'hall') {
            // Long blank walls floating over a dark glazed base.
            if (f === 0 && (isFront || i % 2 === 0)) o = { x0: s0 + 0.25, x1: s1 - 0.25, y0: y0 + 0.45, y1: y0 + 2.9, depth: 0.7, mullions: 3, transom: y0 + 2.2, frame: dark }
          } else if (style === 'sports') {
            if (f === floors - 1) o = { x0: s0 + 0.3, x1: s1 - 0.3, y0: y0 + 2.4, y1: y0 + 3.7, depth: 0.25, mullions: 3, frame: steel }
            else if (f === 0 && i % 3 === 1) o = { x0: s0 + 0.6, x1: s1 - 0.6, y0: y0 + 0.1, y1: y0 + 2.7, depth: 0.5, mullions: 2, frame: dark }
          } else if (style === 'pavilion') {
            o = { x0: s0 + 0.3, x1: s1 - 0.3, y0: y0 + 0.9, y1: y0 + 2.7, depth: 1.4, mullions: 1, frame: steel }
          } else if (style === 'admin') {
            o = { x0: s0 + 0.35, x1: s1 - 0.35, y0: y0 + 0.75, y1: y0 + 2.75, depth: 0.45, mullions: 3, frame: dark, hood: 0.7 }
          } else if (style === 'cdc') {
            // Plain white walls with square dark-framed windows; dark glazing below, behind a colonnade.
            o = f ? { x0: mid - 0.85, x1: mid + 0.85, y0: y0 + 1.05, y1: y0 + 2.65, depth: 0.16, mullions: 2, frame: dark }
              : { x0: s0 + 0.2, x1: s1 - 0.2, y0: y0 + 0.45, y1: y0 + 2.7, depth: 0.3, mullions: 2, frame: dark }
          } else if (look === 'classic') {
            // Dark windows with their shutters pushed open; below, deep-set ones behind the colonnade.
            const half = step * (i % 4 === 3 ? 0.24 : 0.31)
            o = f ? { x0: mid - half, x1: mid + half, y0: y0 + 0.95, y1: y0 + 2.7, depth: 0.32, mullions: 2, frame: dark } : { x0: mid - half, x1: mid + half, y0: y0 + 0.8, y1: y0 + 2.6, depth: 0.32, mullions: 2, frame: dark }
            if (!simple && f && roll > 0.45) { b.leaf(w, o.x0, o.y0, o.y1, 0.6, 1, dark); if (roll > 0.7) b.leaf(w, o.x1, o.y0, o.y1, 0.6, -1, dark) }
          } else if (look === 'portal') {
            // A wide and a narrow blue pane side by side, each with a white rail low down; every fourth bay is left blank.
            if (i % 4 !== 2) {
              const cut = s0 + step * 0.6, wide: Opening = { x0: s0 + step * 0.1, x1: cut - 0.12, y0: y0 + 0.7, y1: y0 + 3.05, depth: 0.28, mullions: 1, transom: y0 + 1.25, frame: paint, tint: slate }, thin = { ...wide, x0: cut + 0.12, x1: s1 - step * 0.1 }
              b.cell(w, s0, cut, y0, y1, wide, paint); b.cell(w, cut, s1, y0, y1, thin, paint); continue
            }
          } else if (look === 'block') {
            // Slits in threes under the roof; wide windows on a shelf below; now and then an open corridor.
            const kind = (i * 7 + building.id.length) % 5
            if (f === floors - 1 && kind !== 2) {
              const third = step / 3
              for (let k = 0; k < 3; k++) b.cell(w, s0 + k * third, s0 + (k + 1) * third, y0, y1, { x0: s0 + k * third + third * 0.24, x1: s0 + (k + 1) * third - third * 0.24, y0: y0 + 0.95, y1: y0 + 2.55, depth: 0.42, mullions: 0, frame: dark }, paint)
              if (!simple) b.block(w, s0, s1, y0 + 0.72, y0 + 0.9, 0, 0.2, paint, Surf.concrete)
              continue
            }
            if (kind === 2) { if (f) o = { x0: s0 + 0.25, x1: s1 - 0.25, y0: y0 + 0.95, y1: y0 + 2.9, depth: 1.3, mullions: 1, frame: dark, tint: shadeTone } }
            else { const half = step * (kind === 4 ? 0.25 : 0.38); o = { x0: mid - half, x1: mid + half, y0: y0 + 0.85, y1: y0 + 2.7, depth: 0.4, mullions: half > 1 ? 3 : 1, transom: y0 + 2.1, frame: dark, sill: true } }
          } else {
            // Wide dark windows between plain piers, small and large in turn, the same on every floor; the end bays stand open.
            const end = w.length > 18 && (i === 0 || i === bays - 1), half = step * (i % 3 === 1 ? 0.43 : 0.31)
            o = end ? { x0: s0 + (i ? 0.35 : 0.9), x1: s1 - (i ? 0.9 : 0.35), y0: y0 + (f ? 0.9 : 0.3), y1: y0 + 2.85, depth: 1.5, mullions: 0, frame: paint, tint: shadeTone }
              : { x0: mid - half, x1: mid + half, y0: y0 + 0.9, y1: y0 + 2.65, depth: 0.34, mullions: i % 3 === 1 ? 4 : 2, transom: y0 + 2.12, frame: dark, sill: true }
          }
          if (o) b.cell(w, s0, s1, y0, y1, o, paint, below)
          else b.panel(w, s0, s1, y0, y1, 0, paint, Surf.plaster, f ? [1, 1, 1, 1] : [0.82, 0.82, 1, 1])
        }
        // Above a doorway the bands carry on, across it they stop.
        const spans: [number, number][] = door && f < door.floors ? [[0, door.from * step], [door.to * step, w.length]] : [[0, w.length]]
        if (!simple && f && w.length > 4) {
          if (style === 'hostel') { if (!plain) for (const [s0, s1] of spans) if (s1 - s0 > 1) b.block(w, s0, s1, y0 - 0.3, y0 + 0.1, 0, 0.2, paint) }
          else if (style === 'cdc' && f === 1 && (w.n[0] < -0.75 || w.n[1] < -0.75)) {
            b.block(w, -0.1, w.length + 0.1, y0 - 0.75, y0 + 0.75, 0, 2.3, paint)
            for (let i = 0; i <= bays; i++) { const [x, , z] = b.at(w, Math.min(w.length - 0.3, Math.max(0.3, i * step)), 0, 1.95); solid.cylinder(x, ground, z, 0.27, 0.24, storey - 0.75, 14, paint, Surf.plaster, false); solid.box(x, ground, z, 0.72, 0.22, 0.72, slab, Surf.concrete, Math.atan2(-w.u[1], w.u[0])) }
          } else if (look === 'classic' && f === 1) for (const [s0, s1] of spans) b.block(w, s0 - 0.1, s1 + 0.1, y0 - 0.5, y0 - 0.12, 0, 0.62, paint)
          else if ((look === 'ribbon' || look === 'block') && f === 1) for (const [s0, s1] of spans) b.block(w, s0 - 0.05, s1 + 0.05, y0 - 0.3, y0 - 0.12, 0, 0.16, paint)
        }
      }
      if (style === 'hostel' && !plain && w.length > 9) {
        // The white frame: one upright per bay from the ground to the roof, flush with the floor bands.
        if (!simple) for (let i = 0; i <= bays; i++) if (!door || i <= door.from || i >= door.to) { const s = Math.min(w.length - 0.14, Math.max(0.14, i * step)); b.block(w, s - 0.14, s + 0.14, ground, top, 0, 0.2, paint) }
        // Stair heads over the wall are a hostel's own; on other tall blocks the pictures say where a head stands.
        if (hostel && tall >= 0) { b.block(w, tall * step + 0.1, (tall + 1) * step - 0.1, top, top + 2.6, -2.6, 0.2, paint); b.block(w, tall * step, (tall + 1) * step, top + 2.6, top + 2.76, -2.7, 0.32, slab, Surf.concrete) }
      }
      if (look === 'classic') {
        b.block(w, -0.1, w.length + 0.1, top - 0.16, top + 0.04, 0, 0.42, paint)
        if (!simple && w.length > 9) for (let i = 1; i < bays; i += 2) { if (door && i >= door.from && i <= door.to) continue; for (const e of [-0.24, 0.24]) { const [x, , z] = b.at(w, i * step + e, 0, 0.36); solid.cylinder(x, ground + 0.42, z, 0.17, 0.15, storey - 1.06, 10, paint, Surf.concrete, false); b.block(w, i * step + e - 0.21, i * step + e + 0.21, ground + storey - 0.64, ground + storey - 0.5, 0.13, 0.59, paint, Surf.concrete) } }
        if (isFront && !simple && w.length > 16) for (const s of [0.6, 1.5, 2.4, w.length - 2.4, w.length - 1.5, w.length - 0.6]) { const [x, , z] = b.at(w, s, 0, 0.12); solid.cylinder(x, ground + 0.42, z, 0.36, 0.33, height - 0.56, 14, paint, Surf.concrete, false) }
      }
      if (!simple && w.length > 7) {
        // What every wall collects in use: rainwater pipes from the roof, and cooling units under the windows.
        const own = randomFrom(`${building.id}/${w.a.join()}`)
        for (let s = step * 2; s < w.length - 1; s += step * 4) {
          // No pipe comes down across a doorway or the stair glass.
          if (hostel && (door && s > door.from * step - 0.2 && s < door.to * step + 0.2 || tall >= 0 && s > tall * step - 0.6 && s < (tall + 1) * step + 0.6)) continue
          const [x, , z] = b.at(w, s, 0, 0.1)
          solid.cylinder(x, ground + 0.3, z, 0.055, 0.055, height - (pitched ? 0.55 : -0.2), 6, pipe, Surf.metal, false)
          for (let y = ground + 1.4; y < top; y += storey) b.block(w, s - 0.09, s + 0.09, y, y + 0.05, 0, 0.17, pipe, Surf.metal)
        }
        if ((style === 'academic' || style === 'plain') && !isFront) for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) {
          if (own() > 0.3) continue
          const s = i * step + step * 0.5, y = ground + f * storey + (f ? 0.2 : 0.08)
          b.block(w, s - 0.42, s + 0.42, y, y + 0.56, 0.06, 0.4, steel, Surf.metal)
          b.panel(w, s - 0.2, s + 0.2, y + 0.08, y + 0.48, 0.405, dark, Surf.metal)
        }
      }
      // The open concrete frame standing above the parapet: only on the photographed engineering block and its twin, near and far alike.
      if (crowned.has(building.id) && isFront && w.length > 16) {
        const span = Math.min(w.length * 0.5, 24), s0 = (w.length - span) / 2, columns = Math.max(3, Math.round(span / 4.2))
        for (let i = 0; i <= columns; i++) b.block(w, s0 + span * i / columns - 0.2, s0 + span * i / columns + 0.2, top, top + 3, -0.4, 0, paint)
        b.block(w, s0 - 0.3, s0 + span + 0.3, top + 3, top + 3.5, -0.5, 0.15, paint)
      }
      if (way?.text && door) signs.push({ text: way.text, position: b.at(w, (door.from + door.to) / 2 * step, ground + door.floors * storey - 0.42, 0.63), yaw: Math.atan2(w.n[0], w.n[1]), width: Math.min((door.to - door.from) * step - 0.5, way.text.length * 0.42), height: 0.62, color: way.color ?? gents })
      if (hostel?.pergola && w.outer && w.n[0] > 0.9 && w.length > 6) pergola(b, w, top + parapet - 0.42)
      else if (isFront && building.name && polygon === building.polygons[0]) {
        const width = Math.min(w.length * 0.72, building.name.length * 0.62)
        const y = corner ? top - 0.35 : style === 'hall' ? ground + height * 0.72 : style === 'cdc' ? top + 0.75 : door ? ground + door.floors * storey - (door.floors === floors ? 1.0 : 0.25) : floors > 1 ? ground + storey + (look === 'classic' ? 0.32 : 0.36) : top + 0.45
        const p = corner ? b.at(w, w.length / 2, y, 0.08) : b.at(w, door ? (door.from + door.to) / 2 * step : w.length * (style === 'academic' ? 0.3 : 0.5), y, door ? 0.62 : look === 'ribbon' ? 0.08 : 0.24)
        signs.push({ text: building.name, position: p, yaw: Math.atan2(w.n[0], w.n[1]), width: corner ? w.length - 0.5 : Math.max(6, width), height: corner ? 0.42 : style === 'cdc' ? 1.05 : 0.62, color: style === 'hostel' ? '#1b76b8' : style === 'cdc' ? '#1a2f96' : '#1e2a44' })
      }
      // Keep both detail levels on the same random sequence, so windows do not move when they swap.
      if (isFront && simple && style !== 'cdc' && !door) { random(); random() }
      if (isFront && !simple && style !== 'cdc' && !door) {
        // Entrance: glazed doors in the wall, two shallow steps and a thin ledge against the rain. No roof on pillars: students say nobody here walks under one.
        const s = w.length * 0.5, half = style === 'tile' ? 1.4 : Math.min(3.2, w.length * 0.2)
        b.block(w, s - half, s + half, ground + 2.98, ground + 3.1, 0, 0.75, paint, Surf.concrete)
        for (const e of [-half + 0.1, half - 0.1]) b.block(w, s + e - 0.1, s + e + 0.1, ground, ground + 2.98, 0, 0.14, paint)
        for (let k = 0; k < 3; k++) b.block(w, s - half - 0.15 * k, s + half + 0.15 * k, ground - 0.1, ground + 0.45 - k * 0.15, 0, 0.7 + k * 0.32, slab, Surf.step)
        b.panel(w, s - half + 0.5, s + half - 0.5, ground + 0.45, ground + 2.85, 0.1, dark, Surf.metal)
        b.pane(w, s - half + 0.6, s - 0.04, ground + 0.5, ground + 2.75, 0.13, glassTone)
        b.pane(w, s + 0.04, s + half - 0.6, ground + 0.5, ground + 2.75, 0.13, glassTone)
      }
    }

    // ---------------------------------------------------------------- roof
    const outer = tidy(orient(polygon[0], true))
    if (pitched) {
      if (polygon.length === 1 && tiled(b, offset(outer, 0.85), outer, top)) continue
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
      if (!simple && shrink) rings.forEach((ring, k) => {
        const eave = offset(ring, 0.85), crest = crests[k]
        for (let i = 1; i < ring.length; i++) for (const [p, q, y0, y1] of [[eave[i], crest[i], low, high], [crest[i - 1], crest[i], high, high]] as const) {
          const n = norm(q[1] - p[1], p[0] - q[0]), r = 0.13
          for (const s of [-1, 1]) solid.quad([p[0], y0 + 0.13, p[1]], [q[0], y1 + 0.13, q[1]], [q[0] + n[0] * r * s, y1 + 0.01, q[1] + n[1] * r * s], [p[0] + n[0] * r * s, y0 + 0.01, p[1] + n[1] * r * s], ridge, Surf.concrete, [n[0] * s * 0.7, 0.7, n[1] * s * 0.7])
        }
      })
      cap(solid, crests, high, shrink ? rgb('#94442e') : clay, Surf.tile, 0.95)
      continue
    }
    const flat: Polygon = [outer, ...polygon.slice(1).map((h) => tidy(orient(h, false)))]
    if (style === 'sports') {
      cap(solid, [offset(outer, 1.1), ...flat.slice(1)], top + parapet + 0.1, rgb('#e8ecee'), Surf.metal)
      const rim = offset(outer, 1.1)
      for (let i = 1; i < rim.length; i++) { const n = norm(rim[i][1] - rim[i - 1][1], rim[i - 1][0] - rim[i][0]); solid.quad([rim[i - 1][0], top - 0.4, rim[i - 1][1]], [rim[i][0], top - 0.4, rim[i][1]], [rim[i][0], top + parapet + 0.1, rim[i][1]], [rim[i - 1][0], top + parapet + 0.1, rim[i - 1][1]], rgb('#2c6fa8'), Surf.metal, [n[0], 0, n[1]]) }
      continue
    }
    const bare = building.roofwork?.plain
    cap(solid, flat, top + 0.02, bare ? rgb('#a39c90') : terrace, bare ? Surf.concrete : Surf.roof)
    // The rounded coving that keeps rain out of the wall shows from the air as a second pale line inside the parapet.
    if (hostel) for (const w of list) solid.quad(b.at(w, 0.2, top + 0.2, -0.22), b.at(w, w.length - 0.2, top + 0.2, -0.22), b.at(w, w.length - 0.7, top + 0.05, -0.62), b.at(w, 0.7, top + 0.05, -0.62), white, Surf.concrete, [-w.n[0] * 0.3, 0.95, -w.n[1] * 0.3], [0.8, 0.8, 0.94, 0.94])
    const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1])
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs)
    const free = (x: number, z: number, r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => insideRing(x + dx, z + dz, outer) && !flat.slice(1).some((h) => insideRing(x + dx, z + dz, h)))
    const taken: [number, number, number][] = []
    const clear = (x: number, z: number, r: number) => taken.every(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) > tr + r)
    // Only what a dated picture shows stands on a roof; the hostels keep their own terraces below.
    if (!hostel) {
      if (index === 0 && building.roofwork) drawRoofwork(solid, building.roofwork, top + 0.02, Math.atan2(-main.u[1], main.u[0]), paint, simple)
      continue
    }
    const area = Math.abs(signedArea(outer)), masses = area < 130 || hostel.sheet ? 0 : Math.min(5, Math.max(1, Math.round(area / 520)))
    if (hostel.atrium) { atriumRoof(solid, hostel.atrium, top, simple); taken.push([...hostel.atrium.at, Math.hypot(...hostel.atrium.size) / 2 - 1]) }
    for (let k = 0, tries = 0; k < masses && tries < 60; tries++) {
      const x = bx0 + random() * (bx1 - bx0), z = bz0 + random() * (bz1 - bz0)
      if (!free(x, z, 3.4) || !clear(x, z, 9)) continue
      const yaw = Math.atan2(-main.u[1], main.u[0])
      solid.box(x, top, z, 5.2, 2.8, 3.8, paint, Surf.plaster, yaw)
      solid.box(x, top + 2.8, z, 5.7, 0.18, 4.3, slab, Surf.concrete, yaw)
      // The way out on to the terrace, a ladder up to the tanks and their feed pipe.
      if (!simple) {
        const on = (lx: number, lz: number): P2 => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)], part = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId) => { const [px, pz] = on(lx, lz); solid.box(px, top + y, pz, sx, sy, sz, color, surf, yaw, { bottom: true }) }
        part(-0.9, 0.12, 1.92, 1.05, 2.1, 0.06, brown, Surf.wood); part(-0.9, 2.3, 2.2, 1.6, 0.09, 0.65, slab, Surf.concrete); part(-0.9, 0, 2.15, 1.3, 0.12, 0.5, slab, Surf.concrete)
        for (const e of [-0.2, 0.2]) part(1.5 + e, 0.1, 1.99, 0.04, 3.3, 0.04, steel, Surf.metal)
        for (let i = 0; i < 9; i++) part(1.5, 0.4 + i * 0.32, 1.99, 0.4, 0.03, 0.03, steel, Surf.metal)
      }
      waterTank(solid, x + 0.9, top + 2.98, z, simple)
      if (random() > 0.4) waterTank(solid, x - 1.1, top + 2.98, z, simple)
      taken.push([x, z, 4.2])
      k++
    }
    if (hostel.sheet) { if (index === 0) sheetRoof(solid, hostel.sheet, top) } else hostelTerrace(b, hostel, list, top, area, { bx0, bx1, bz0, bz1, free, clear, taken })
    if (!simple && !hostel.sheet) {
      for (let k = 0; k < Math.min(14, area / 90); k++) {
        const x = bx0 + random() * (bx1 - bx0), z = bz0 + random() * (bz1 - bz0)
        if (free(x, z, 1.4) && clear(x, z, 1)) condenser(solid, x, top, z, Math.round(random() * 3) * Math.PI / 2 + Math.atan2(-main.u[1], main.u[0]))
      }
    }
  }
  return ground + height
}

/** An open water tank: a low concrete wall round dark water. */
function openTank(building: StyledBuilding, b: Builder) {
  const ground = 0.17, high = 1.5
  for (const polygon of building.polygons) {
    for (const w of walls(polygon)) { b.block(w, 0, w.length, ground - 0.1, ground + high, -0.3, 0, slab, Surf.concrete); b.panel(w, 0, w.length, ground + 0.4, ground + high, -0.3, grey, Surf.concrete) }
    cap(b.solid, [tidy(orient(polygon[0], true))], ground + high - 0.45, rgb('#3f4a38'), Surf.metal)
  }
  return ground + high
}

/** An air-conditioner's outdoor unit on its stand, with a dark round grille and the pipe that feeds it. */
export function condenser(m: Mesher, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx: number, ly: number, lz: number): V3 => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c]
  for (const e of [-0.36, 0.36]) { const [px, , pz] = at(e, 0, 0); m.box(px, y, pz, 0.06, 0.18, 0.4, tank, Surf.metal, yaw) }
  m.box(x, y + 0.18, z, 0.92, 0.68, 0.36, steel, Surf.concrete, yaw, { bottom: true })
  for (let i = 0; i < 12; i++) { const p = (k: number, r: number) => at(-0.14 + Math.cos(k / 12 * Math.PI * 2) * r, 0.52 + Math.sin(k / 12 * Math.PI * 2) * r, 0.184); m.quad(p(i, 0.07), p(i + 1, 0.07), p(i + 1, 0.27), p(i, 0.27), tank, Surf.concrete, [s, 0, c]) }
  const [px, , pz] = at(1.1, 0, -0.1); m.box(px, y + 0.03, pz, 1.4, 0.06, 0.06, pipe, Surf.concrete, yaw)
}

/** The black moulded tank on every roof here: ribbed sides, sloping shoulders and a screwed lid. */
export function waterTank(m: Mesher, x: number, y: number, z: number, simple: boolean) {
  const sides = simple ? 8 : 16, r = 0.85
  m.cylinder(x, y, z, r, r, 1.22, sides, tank, Surf.metal, simple)
  if (simple) return
  for (const h of [0.12, 0.42, 0.72, 1.02]) m.cylinder(x, y + h, z, r + 0.035, r + 0.035, 0.09, sides, tank, Surf.metal)
  m.cylinder(x, y + 1.22, z, r, 0.34, 0.24, sides, tank, Surf.metal, false)
  m.cylinder(x, y + 1.46, z, 0.34, 0.34, 0.1, 10, tank, Surf.metal)
  m.cylinder(x + r + 0.08, y - 0.2, z, 0.035, 0.035, 1.3, 5, pipe, Surf.metal, false)
}
