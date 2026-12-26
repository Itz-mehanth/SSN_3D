/**
 * The School of Management. Seen in its own photographs: one tall white storey, flat-roofed walks on round pillars round a court
 * of tall trees, a raised white beam behind the gate, red-slat benches, black-framed barred windows. Seen from above (2025 and 2026):
 * every outline, the walks, the beam and the panels. Estimated: heights, pillar spacing, which walls have windows, where the benches stand.
 */
import { Builder, cap, orient, randomFrom, tidy, walls, type P2, type StyledBuilding, type Wall } from './architecture.ts'
import { bench } from './furniture.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type V3 } from './mesher.ts'

type Box = [number, number, number, number]
export const managementIds = ['detected/839d9c63-9773', 'detected/87ffd612-c553', 'detected/e54c42df-0cbd', 'orbit/management-south-west', 'orbit/management-link']
/** Covered walks: west, north and east of the court, the widened corner, the porch and the link past the hall. */
export const covered: Box[] = [[298.6, -122.6, 302, -93], [289, -125.5, 340.8, -122.6], [332.6, -122.6, 340.8, -119.4], [338.4, -119.4, 340.8, -90.2], [336, -90.2, 340.8, -86.3], [322.4, -128.2, 329.4, -125.5]]
const beam: Box = [327.4, -75.1, 338.2, -74.4]
const panels: { from: P2; to: P2; rows: number; step: P2 }[] = [
  { from: [342.4, -120.6], to: [350.8, -118.6], rows: 5, step: [0, 3.5] }, { from: [342.4, -97.2], to: [350.8, -95.2], rows: 2, step: [0, 5] },
  { from: [334.6, -132.6], to: [353, -125.8], rows: 1, step: [0, 0] }, { from: [341.6, -134.6], to: [358.8, -128.6], rows: 1, step: [0, 0] }, { from: [344.4, -138.4], to: [361, -132.4], rows: 1, step: [0, 0] }, { from: [349.4, -141.6], to: [357.4, -138.6], rows: 1, step: [0, 0] },
  { from: [301.6, -129], to: [320.4, -129], rows: 1, step: [0, 0] }, { from: [313.4, -134.4], to: [320.4, -134.4], rows: 1, step: [0, 0] },
]
/** Benches on a patch of stone under the trees, in facing pairs. */
const seats: [number, number, number][] = [[316, -98.4, 0], [320, -98.4, 0], [316, -93.4, Math.PI], [320, -93.4, Math.PI]]

const ground = 0.17, wallTop = 4.35, walkTop = 3.35
const white = rgb('#efeeea'), dado = rgb('#c9b9a0'), rim = rgb('#d9d6cd'), black = rgb('#1d2022'), redRoof = rgb('#b98a80'), greyRoof = rgb('#8f8d87'), floor = rgb('#cfc3ae'), flag = rgb('#b9ab95'), brick = rgb('#9c4f43'), steel = rgb('#8c9094'), shade = rgb('#4c4f52')

/** Where the round pillars stand: both edges of every walk, one each three metres, never in a wall. */
export function pillars(): P2[] {
  const out: P2[] = []
  for (const [x0, z0, x1, z1] of covered) {
    const long = x1 - x0 > z1 - z0, l = long ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(l / 3.2))
    for (let i = 0; i <= n; i++) for (const side of [0, 1]) {
      const t = 0.35 + (l - 0.7) * i / n, p: P2 = long ? [x0 + t, side ? z1 - 0.35 : z0 + 0.35] : [side ? x1 - 0.35 : x0 + 0.35, z0 + t]
      // Along a wall the roof rests on the wall; inside another walk it needs nothing.
      if ((long ? side === 0 && z0 < -125 && x0 < 300 && (p[0] > 300.4 && p[0] < 322 || p[0] > 329.4) : side === 1 && x1 > 340)) continue
      if (covered.some((c) => c[0] !== x0 && p[0] > c[0] + 0.5 && p[0] < c[2] - 0.5 && p[1] > c[1] + 0.5 && p[1] < c[3] - 0.5) || out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.6)) continue
      out.push(p)
    }
  }
  return out
}
const posts: P2[] = [[327.9, -74.75], [331.2, -74.75], [334.6, -74.75]]
/** The pillars stop a walker; the walks between them are free. */
export const managementSolids = (): P2[][][] => [...pillars(), ...posts].map(([x, z]) => [[[x - 0.2, z - 0.2], [x + 0.2, z - 0.2], [x + 0.2, z + 0.2], [x - 0.2, z + 0.2], [x - 0.2, z - 0.2]]])

export function drawManagement(buildings: StyledBuilding[], sink: Sink, low: boolean) {
  const { solid, glass } = sink, sides = low ? 8 : 16
  for (const building of buildings) if (managementIds.includes(building.id)) {
    const b = new Builder(solid, glass, randomFrom(building.id), low), grey = building.roof === 'grey', top = ground + wallTop
    for (const polygon of building.polygons) {
      const ring = tidy(orient(polygon[0], true))
      for (const w of walls([ring])) {
        b.block(w, -0.05, w.length + 0.05, ground - 0.15, ground + 0.35, 0, 0.06, rim, Surf.concrete)
        b.panel(w, 0, w.length, ground + 3.35, top + 0.4, 0, white); b.panel(w, 0, w.length, top, top + 0.4, -0.2, white, Surf.plaster, [0.8, 0.8, 0.95, 0.95])
        // The thin ledge at door-head height and the coping that the photographs show running round the walls.
        b.block(w, -0.06, w.length + 0.06, ground + 3.2, ground + 3.35, 0, 0.09, white, Surf.concrete); b.block(w, -0.05, w.length + 0.05, top + 0.4, top + 0.48, -0.26, 0.05, rim, Surf.concrete)
        wallBays(b, w, ground, low)
      }
      cap(solid, [ring], top + 0.02, grey ? greyRoof : redRoof, Surf.roof)
    }
  }
  for (const [x0, z0, x1, z1] of covered) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, sx = x1 - x0, sz = z1 - z0
    solid.box(x, 0, z, sx - 0.3, ground + 0.16, sz - 0.3, floor, Surf.step)
    solid.box(x, ground + walkTop - 0.55, z, sx, 0.55, sz, white, Surf.plaster, 0, { bottom: true })
    solid.quad([x0 + 0.15, ground + walkTop + 0.012, z1 - 0.15], [x1 - 0.15, ground + walkTop + 0.012, z1 - 0.15], [x1 - 0.15, ground + walkTop + 0.012, z0 + 0.15], [x0 + 0.15, ground + walkTop + 0.012, z0 + 0.15], redRoof, Surf.roof, [0, 1, 0])
  }
  for (const [x, z] of pillars()) {
    solid.cylinder(x, ground + 0.16, z, 0.19, 0.19, 1, sides, dado, Surf.step, false); solid.cylinder(x, ground + 1.16, z, 0.185, 0.17, 1.6, sides, white, Surf.step, false)
    if (!low) { solid.cylinder(x, ground + 0.16, z, 0.27, 0.24, 0.14, sides, dado, Surf.step); solid.cylinder(x, ground + 2.62, z, 0.19, 0.27, 0.12, sides, white, Surf.step, false); solid.box(x, ground + 2.74, z, 0.56, 0.08, 0.56, white, Surf.step, 0, { bottom: true }) }
  }
  // The raised beam across the way in, on three pillars.
  solid.box((beam[0] + beam[2]) / 2, ground + 3.3, (beam[1] + beam[3]) / 2, beam[2] - beam[0], 1.5, beam[3] - beam[1], white, Surf.plaster, 0, { bottom: true })
  for (const [x, z] of posts) solid.cylinder(x, ground, z, 0.24, 0.22, 3.3, sides, white, Surf.step, false)
  // Red brick through the gate, and the stones under the benches.
  const lay = ([x0, z0, x1, z1]: Box, tone: V3, surf: typeof Surf.brick | typeof Surf.stone, y: number) => solid.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], tone, surf, [0, 1, 0], [1, 1, 1, 1], [0, 0, x1 - x0, z1 - z0])
  lay([327.1, -76, 329.7, -64.6], brick, Surf.brick, 0.235); lay([313.4, -100, 322.6, -92], flag, Surf.stone, 0.215)
  for (const [x, z, yaw] of seats) bench(solid, x, z, yaw, low)
  for (const { from, to, rows, step } of panels) for (let k = 0; k < rows; k++) {
    const a: P2 = [from[0] + step[0] * k, from[1] + step[1] * k], c: P2 = [to[0] + step[0] * k, to[1] + step[1] * k], l = Math.hypot(c[0] - a[0], c[1] - a[1]), d: P2 = [-(c[1] - a[1]) / l, (c[0] - a[0]) / l], y = ground + wallTop + 0.35, p = (q: P2, s: number, h: number): V3 => [q[0] + d[0] * s, h, q[1] + d[1] * s]
    solid.quad(p(a, 0.95, y), p(c, 0.95, y), p(c, -0.95, y + 0.32), p(a, -0.95, y + 0.32), [1, 1, 1], Surf.solar, undefined, [1, 1, 1, 1], [0, 0, l, 1.9])
    solid.quad(p(a, -0.95, y - 0.3), p(c, -0.95, y - 0.3), p(c, -0.95, y + 0.32), p(a, -0.95, y + 0.32), steel, Surf.metal, [-d[0], 0, -d[1]], [0.5, 0.5, 0.7, 0.7])
  }
}

/** Plain wall with tall barred windows in black frames; on the walks, a door between every pair of them. */
function wallBays(b: Builder, w: Wall, y: number, low: boolean) {
  const bays = Math.max(1, Math.round(w.length / 4.2)), step = w.length / bays, head = y + 3.35
  for (let i = 0; i < bays; i++) {
    const s0 = i * step, s1 = s0 + step, mid = (s0 + s1) / 2, [x, , z] = b.at(w, mid, 0, 1), under = covered.some((c) => x > c[0] - 0.3 && x < c[2] + 0.3 && z > c[1] - 0.3 && z < c[3] + 0.3)
    // The wall beside the lettered gate is blank in every photograph.
    if (step < 2.2 || z > -86 && x > 325 && x < 338.4 || i % 3 === 2 && !under) { b.panel(w, s0, s1, y, head, 0, white, Surf.plaster, [0.84, 0.84, 1, 1]); continue }
    if (under && i % 3 === 1) { b.cell(w, s0, s1, y, head, { x0: mid - 0.62, x1: mid + 0.62, y0: y + 0.16, y1: y + 2.4, depth: 0.2, mullions: 1, frame: black, tint: shade }, white); continue }
    const o = { x0: mid - 0.95, x1: mid + 0.95, y0: y + 0.95, y1: y + 2.75, depth: 0.2, mullions: 3, transom: y + 2.2, frame: black, sill: true }
    b.cell(w, s0, s1, y, head, o, white)
    if (!low) for (let k = 1; k < 9; k++) b.panel(w, o.x0, o.x1, o.y0 + k * 0.2 - 0.008, o.y0 + k * 0.2 + 0.008, -0.06, black, Surf.metal)
  }
}
