import type { Sink } from './landmarks.ts'
import { Surf, rgb, type Mesher, type V3 } from './mesher.ts'

type P2 = [number, number]
/** x and z of one end, x and z of the other, height above the ground, thickness. */
type Wall = [number, number, number, number, number, number]
/** New concrete works read from the picture: open chambers between bare walls, with spoil heaped to the north. */
export interface Construction { id: string; ring: P2[]; walls: Wall[]; slabs: { ring: P2[]; top: number }[]; heaps: { at: P2; radius: number; height: number }[] }

const ground = 0.17, raw = rgb('#a8a49a'), damp = rgb('#8b877d'), pale = rgb('#c3beb2'), rust = rgb('#6f3f28'), earth = rgb('#a5815b'), timber = rgb('#8a6a45'), block = rgb('#9f9c94')
const noise = (a: number, b = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v) }

/** A heap of dug earth, tipped load by load: a lumpy, rounded mound with smooth shading. */
function heap(m: Mesher, [x, z]: P2, radius: number, height: number, sides: number, rings: number) {
  const seed = x * 1.7 + z, rim = (a: number) => radius * (0.92 + 0.1 * Math.sin(a * 2 + seed) + 0.06 * Math.sin(a * 5 + seed * 2))
  const top = (r: number, a: number) => { const t = Math.min(1, r / rim(a)); return height * ((1 - t * t) ** 1.35 + 0.16 * t * t * (1 - t) * 4 * Math.sin(a * 3 + r * 2.4 + seed) + 0.12 * t * t * (1 - t) * Math.sin(r * 5.3 + a * 7)) }
  const at = (r: number, a: number): V3 => [x + Math.cos(a) * r, ground - 0.04 + top(r, a), z + Math.sin(a) * r], first = m.position.length / 3
  for (let k = 0; k <= rings; k++) for (let i = 0; i <= sides; i++) {
    const a = i / sides * Math.PI * 2, r = Math.max(0.02, k / rings) * rim(a), dr = (top(r + 0.05, a) - top(Math.max(0, r - 0.05), a)) / 0.1, da = (top(r, a + 0.05) - top(r, a - 0.05)) / 0.1 / Math.max(r, 0.3)
    const nx = -dr * Math.cos(a) + da * Math.sin(a), nz = -dr * Math.sin(a) - da * Math.cos(a), l = Math.hypot(nx, 1, nz)
    m.vertex(at(r, a), [nx / l, 1 / l, nz / l], earth, 0.82 + noise(i % sides + k * 31, seed) * 0.2, a * radius, r, Surf.step)
  }
  for (let k = 0; k < rings; k++) for (let i = 0; i < sides; i++) { const p = first + k * (sides + 1) + i, q = p + sides + 1; m.index.push(p, p + 1, q, p + 1, q + 1, q) }
}

export function works(c: Construction, { solid }: Pick<Sink, 'solid'>, low = false) {
  for (const { ring, top } of c.slabs) {
    const [a, b, d, e] = ring.map(([x, z]): V3 => [x, top, z])
    solid.quad(a, b, d, e, pale, Surf.concrete, [0, 1, 0])
    for (const [p, q] of [[a, b], [b, d], [d, e], [e, a]]) { const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, mid = [(a[0] + d[0]) / 2, (a[2] + d[2]) / 2], s = (q[2] - p[2]) * (p[0] - mid[0]) - (q[0] - p[0]) * (p[2] - mid[1]) > 0 ? 1 : -1; solid.quad([p[0], 0.05, p[2]], [q[0], 0.05, q[2]], q, p, raw, Surf.concrete, [s * (q[2] - p[2]) / l, 0, -s * (q[0] - p[0]) / l]) }
  }
  for (const [i, [x0, z0, x1, z1, h, t]] of c.walls.entries()) {
    const l = Math.hypot(x1 - x0, z1 - z0), yaw = -Math.atan2(z1 - z0, x1 - x0), at = (s: number): P2 => [x0 + (x1 - x0) * s, z0 + (z1 - z0) * s], [x, z] = at(0.5)
    solid.box(x, 0.05, z, l + t, h * 0.5 + 0.12, t, damp, Surf.concrete, yaw); solid.box(x, h * 0.5 + 0.17, z, l + t, h * 0.5, t, i % 2 ? raw : pale, Surf.concrete, yaw)
    if (low) continue
    // Starter bars left standing out of the wall head.
    for (let s = 0.4; s < l; s += 0.8) { const [bx, bz] = at(s / l); for (const e of [-1, 1]) solid.box(bx + Math.sin(yaw) * e * t * 0.28, ground + h, bz + Math.cos(yaw) * e * t * 0.28, 0.025, 0.35 + noise(s, i) * 0.3, 0.025, rust, Surf.metal) }
  }
  for (const { at, radius, height } of c.heaps) heap(solid, at, radius, height, low ? 9 : 28, low ? 3 : 9)
  if (low) return
  // Loose blocks and shutter boards left by the diggings.
  for (let i = 0; i < 26; i++) solid.box(534.4 + noise(i) * 3, ground, 143 + noise(i, 2) * 7, 0.4, 0.2 + (i % 3) * 0.1, 0.2, block, Surf.concrete, noise(i, 3) * 3)
  for (let i = 0; i < 9; i++) solid.box(535.6 + noise(i, 5) * 0.4, ground + i * 0.05, 138.5, 0.3 + (i % 3) * 0.9, 0.045, 3, timber, Surf.wood, 0.08 * noise(i, 6))
}

const rect = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]
/** Nobody walks into the chambers or over the heaps. */
export function worksSolids(c: Construction): P2[][][] {
  const xs = c.walls.flatMap((w) => [w[0], w[2]]), zs = c.walls.flatMap((w) => [w[1], w[3]])
  return [[rect(Math.min(...xs) - 0.4, Math.min(...zs) - 0.4, Math.max(...xs) + 0.4, Math.max(...zs) + 0.4)], ...c.heaps.map(({ at: [x, z], radius: r }) => [rect(x - r * 0.75, z - r * 0.75, x + r * 0.75, z + r * 0.75)])]
}

/** A smaller building site: footings with their steel standing, stacked blocks and dug earth, behind blue sheets where it is walled off. */
export interface Site { id: string; ring: P2[]; hoarding: boolean; heaps: { at: P2; radius: number; height: number }[]; stacks: P2[]; cages: P2[]; /** How high the sheets stand; 2 m unless told. */ sheets?: number; /** Concrete floors on columns, open on every side, with four corners each. */ frames?: { ring: P2[]; floors: number }[] }
const sheetTone = [rgb('#3f6f9e'), rgb('#4a7cab')]

export function site(s: Site, { solid }: Pick<Sink, 'solid'>, low = false) {
  if (s.hoarding) for (const [i, a] of s.ring.entries()) {
    const b = s.ring[(i + 1) % s.ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.max(1, Math.round(l / (low ? 4 : 0.8)))
    // Sheets overlap a little and never hang quite level.
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; solid.box(a[0] + (b[0] - a[0]) * t, ground + 0.06, a[1] + (b[1] - a[1]) * t, l / n + 0.02, (s.sheets ?? 2) + noise(k, i) * 0.08, 0.03 + (k % 2) * 0.02, sheetTone[k % 2], Surf.metal, yaw) }
  }
  for (const { ring: [a, b, c], floors } of s.frames ?? []) {
    const STOREY = 3.3, w = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.hypot(c[0] - b[0], c[1] - b[1]), u: P2 = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], v: P2 = [(c[0] - b[0]) / d, (c[1] - b[1]) / d], yaw = -Math.atan2(u[1], u[0]), mid: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    for (let k = 1; k <= floors; k++) solid.box(mid[0], ground + k * STOREY - 0.2, mid[1], w, 0.25, d, raw, Surf.concrete, yaw, { bottom: true })
    const nu = Math.max(2, Math.round(w / (low ? 12 : 6))), nv = Math.max(2, Math.round(d / (low ? 12 : 6)))
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const s = 0.6 + (w - 1.2) * i / nu, t = 0.6 + (d - 1.2) * j / nv, x = a[0] + u[0] * s + v[0] * t, z = a[1] + u[1] * s + v[1] * t
      solid.box(x, 0.05, z, 0.45, floors * STOREY + (noise(i * 3 + floors, j) > 0.45 ? 1.1 : 0.1), 0.45, raw, Surf.concrete, yaw)
      if (!low && (i === 0 || j === 0 || i === nu || j === nv)) for (const r of [-0.13, 0.13]) solid.box(x + r, ground + floors * STOREY + 0.9, z + r, 0.03, 0.9 + noise(i, j + r) * 0.5, 0.03, rust, Surf.metal)
    }
  }
  for (const { at, radius, height } of s.heaps) heap(solid, at, radius, height, low ? 9 : 24, low ? 3 : 8)
  for (const [x, z] of s.stacks) { solid.box(x, ground, z, 1.7, 1, 1.1, block, Surf.brick, 0.04); if (!low) solid.box(x - 0.2, ground + 1, z, 1.2, 0.2, 1.05, block, Surf.brick, 0.1) }
  for (const [x, z] of s.cages) {
    solid.box(x, 0.05, z, 1.3, 0.4, 1.3, damp, Surf.concrete); solid.box(x, ground + 0.28, z, 0.36, 0.7, 0.36, raw, Surf.concrete)
    if (!low) { for (const u of [-1, 1]) for (const v of [-1, 1]) solid.box(x + u * 0.13, ground + 0.9, z + v * 0.13, 0.025, 1.3 + noise(x + u, z + v) * 0.25, 0.025, rust, Surf.metal); for (let y = 1.2; y < 2.2; y += 0.3) solid.box(x, ground + y, z, 0.3, 0.02, 0.3, rust, Surf.metal) }
  }
}
/** The whole plot is shut to walkers and cars. */
export const siteSolids = ({ ring }: Pick<Site, 'ring'>): P2[][][] => [[[...ring, ring[0]]]]
