import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type V3 } from './mesher.ts'
import type { Lamp } from './night.ts'
import { bar } from './utilities.ts'

export const canopyTop = 8.2
/** Depths behind the front edge, read from above: the white canopy ends, the lower cream roof begins, and a thin wall closes the back. */
const seam = 4.8, back = 8.8, floor = 1.15, ground = 0.17
const noise = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v) }

/**
 * The open-air theatre. From above: a white ribbed canopy, bowed along its front, over a stage that looks north-west across a
 * paved fan to a lawn; behind it a lower cream roof and a back wall. The outline, the ribs and the two roofs are seen.
 * Heights, posts, trusses, steps, wall panels and lamps are estimates. No seating can be made out, so none is drawn.
 */
export function openAirTheatre({ stage, fan }: { stage: P2[]; fan: P2[] }, { solid }: Sink): Lamp[] {
  const [left, right] = [stage[0], stage[3]], width = Math.hypot(right[0] - left[0], right[1] - left[1])
  const u: P2 = [(right[0] - left[0]) / width, (right[1] - left[1]) / width], f: P2 = [u[1], -u[0]]
  const white = rgb('#e9e8e2'), sheet = rgb('#dfe1de'), cream = rgb('#d6ccb4'), plinth = rgb('#8c8478'), pale = rgb('#c9c2b2'), frame = rgb('#dcdcd6'), stone = rgb('#a9a295'), wood = rgb('#6b4a33'), recess = rgb('#b9ab8e'), dark = rgb('#26282b')
  /** v runs 0 to 1 from the south-west end to the north-east one, d behind the front. The plan narrows towards the back. */
  const from = (d: number) => Math.max(0, d) * 0.4, to = (d: number) => width - Math.max(0, d) * 0.36
  const at = (v: number, y: number, d: number): V3 => { const s = from(d) + (to(d) - from(d)) * v; return [left[0] + u[0] * s - f[0] * d, y, left[1] + u[1] * s - f[1] * d] }
  const bow = (v: number) => Math.sin(v * Math.PI) * 1.9
  const F: V3 = [f[0], 0, f[1]], B: V3 = [-f[0], 0, -f[1]], U: V3 = [0, 1, 0], D: V3 = [0, -1, 0], yaw = Math.atan2(-u[1], u[0])
  const flat = (points: P2[], y: number, color: V3) => { for (let i = 1; i + 1 < points.length; i++) solid.tri([points[0][0], y, points[0][1]], [points[i][0], y, points[i][1]], [points[i + 1][0], y, points[i + 1][1]], color, Surf.paving, true) }
  flat(fan, 0.225, pale)

  // The canopy: a curved sheet a hand thick with a raised seam at every rib, turned down at the front into a deep edge beam.
  const n = 27, rows = 7, rear = 6.1, thick = 0.2, eave = (v: number) => bow(v) - 0.7
  const roof = (t: number) => rear + (canopyTop - rear) * Math.sin((1 - t) * Math.PI / 2), depth = (v: number, t: number) => eave(v) + (seam + 0.35 - eave(v)) * t
  for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n, dirt = 0.92 + 0.08 * noise(i)
    for (let k = 0; k < rows; k++) {
      const t0 = k / rows, t1 = (k + 1) / rows, y0 = roof(t0), y1 = roof(t1), rise = (y0 - y1) / ((seam + 0.35 - eave((v0 + v1) / 2)) / rows), l = Math.hypot(1, rise), up: V3 = [-f[0] * -rise / l, 1 / l, -f[1] * -rise / l]
      const s0 = dirt * (1 - 0.16 * t0), s1 = dirt * (1 - 0.16 * t1)
      solid.quad(at(v0, y0, depth(v0, t0)), at(v1, y0, depth(v1, t0)), at(v1, y1, depth(v1, t1)), at(v0, y1, depth(v0, t1)), white, Surf.plaster, [-up[0], up[1], -up[2]], [s0, s0, s1, s1])
      solid.quad(at(v0, y0 - thick, depth(v0, t0)), at(v1, y0 - thick, depth(v1, t0)), at(v1, y1 - thick, depth(v1, t1)), at(v0, y1 - thick, depth(v0, t1)), sheet, Surf.plaster, D, [0.82, 0.82, 0.6, 0.6])
      if (k % 2 === 1) bar(solid, at(v0, y0 - thick - 0.06, depth(v0, t0)), at(v1, y0 - thick - 0.06, depth(v1, t0)), 0.07, frame, Surf.metal, 0.12)
      // The rib itself, standing on the sheet.
      bar(solid, at(v0, y0 + 0.05, depth(v0, t0)), at(v0, y1 + 0.05, depth(v0, t1)), 0.08, white, Surf.plaster, 0.13)
    }
    // Edge beam: outer face, soffit and a dark drip line under it, with rain marks.
    const e0 = eave(v0), e1 = eave(v1), low = canopyTop - 0.62, run = (j: number) => noise(j * 3.1) > 0.62 ? 0.76 : 0.96
    solid.quad(at(v0, low, e0), at(v1, low, e1), at(v1, canopyTop + 0.1, e1), at(v0, canopyTop + 0.1, e0), white, Surf.plaster, F, [0.95, 0.95, run(i + 1), run(i)])
    solid.quad(at(v0, canopyTop + 0.1, e0), at(v1, canopyTop + 0.1, e1), at(v1, canopyTop + 0.1, e1 + 0.24), at(v0, canopyTop + 0.1, e0 + 0.24), white, Surf.plaster, U)
    solid.quad(at(v0, low, e0), at(v1, low, e1), at(v1, low, e1 + 0.24), at(v0, low, e0 + 0.24), sheet, Surf.plaster, D, [0.7, 0.7, 0.55, 0.55])
    solid.quad(at(v0, low, e0 + 0.24), at(v1, low, e1 + 0.24), at(v1, canopyTop - thick, e1 + 0.24), at(v0, canopyTop - thick, e0 + 0.24), sheet, Surf.plaster, B, [0.6, 0.6, 0.6, 0.6])
    // The step down from the white roof to the cream one behind.
    solid.quad(at(v0, 4.5, seam), at(v1, 4.5, seam), at(v1, rear, seam), at(v0, rear, seam), cream, Surf.plaster, B, [0.7, 0.7, 0.9, 0.9]); solid.quad(at(v0, 4.4, seam - 0.16), at(v1, 4.4, seam - 0.16), at(v1, rear, seam - 0.16), at(v0, rear, seam - 0.16), white, Surf.plaster, F, [0.72, 0.72, 0.5, 0.5])
    const wear = 0.78 + 0.2 * noise(i * 1.7)
    solid.quad(at(v0, 4.72, seam), at(v1, 4.72, seam), at(v1, 4.5, back + 0.35), at(v0, 4.5, back + 0.35), cream, Surf.roof, U, [wear, wear, wear * 0.85, wear * 0.85])
    solid.quad(at(v0, 4.4, seam - 0.16), at(v1, 4.4, seam - 0.16), at(v1, 4.2, back + 0.35), at(v0, 4.2, back + 0.35), white, Surf.plaster, D, [0.55, 0.55, 0.45, 0.45])
    solid.quad(at(v0, 4.2, back + 0.35), at(v1, 4.2, back + 0.35), at(v1, 4.5, back + 0.35), at(v0, 4.5, back + 0.35), cream, Surf.plaster, B)
  }
  // Both ends of each roof are closed.
  for (const v of [0, 1]) {
    const out: V3 = [u[0] * (v ? 1 : -1), 0, u[1] * (v ? 1 : -1)]
    for (let k = 0; k < rows; k++) { const t0 = k / rows, t1 = (k + 1) / rows, deep = (t: number) => t === 0 ? 0.62 : 0.34; solid.quad(at(v, roof(t0) - deep(t0), depth(v, t0)), at(v, roof(t1) - deep(t1), depth(v, t1)), at(v, roof(t1) + 0.1, depth(v, t1)), at(v, roof(t0) + 0.1, depth(v, t0)), white, Surf.plaster, out) }
    solid.quad(at(v, 4.4, seam - 0.16), at(v, 4.2, back + 0.35), at(v, 4.5, back + 0.35), at(v, 4.72, seam - 0.16), cream, Surf.plaster, out)
  }

  // Deck: boards worn pale where people stand, a nosing, and a plinth with shallow panels.
  for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n, b0 = bow(v0) + 0.6, b1 = bow(v1) + 0.6, worn = 1 - 0.3 * Math.abs((v0 + v1) - 1)
    const mid0 = (b0 + back) / 2, mid1 = (b1 + back) / 2
    solid.quad(at(v0, floor, b0), at(v1, floor, b1), at(v1, floor, mid1), at(v0, floor, mid0), wood, Surf.wood, U, [1.1 * worn, 1.1 * worn, 1.25 * worn, 1.25 * worn]); solid.quad(at(v0, floor, mid0), at(v1, floor, mid1), at(v1, floor, back - 0.15), at(v0, floor, back - 0.15), wood, Surf.wood, U, [1.25 * worn, 1.25 * worn, 0.5, 0.5])
    solid.quad(at(v0, floor - 0.12, b0 - 0.07), at(v1, floor - 0.12, b1 - 0.07), at(v1, floor + 0.01, b1 - 0.07), at(v0, floor + 0.01, b0 - 0.07), stone, Surf.concrete, F); solid.quad(at(v0, floor + 0.01, b0 - 0.07), at(v1, floor + 0.01, b1 - 0.07), at(v1, floor + 0.01, b1 + 0.24), at(v0, floor + 0.01, b0 + 0.24), stone, Surf.concrete, U)
    // The paving runs on to the foot of the bowed front.
    solid.quad(at(v0, 0.224, -1.6), at(v1, 0.224, -1.6), at(v1, 0.224, b1 + 0.02), at(v0, 0.224, b0 + 0.02), pale, Surf.paving, U, [1, 1, 0.7, 0.7], [from(0) + width * v0, -1.6, from(0) + width * v1, b0])
    const p = 0.12, vm0 = v0 + p / n, vm1 = v1 - p / n, foot = 0.5 + 0.15 * noise(i * 2.3)
    solid.quad(at(v0, ground, b0), at(v1, ground, b1), at(v1, floor - 0.1, b1), at(v0, floor - 0.1, b0), pale, Surf.concrete, F, [foot, foot, 0.8, 0.8])
    if (i % 3 !== 0) solid.quad(at(vm0, 0.36, bow(vm0) + 0.585), at(vm1, 0.36, bow(vm1) + 0.585), at(vm1, 0.9, bow(vm1) + 0.585), at(vm0, 0.9, bow(vm0) + 0.585), recess, Surf.concrete, F, [0.75, 0.75, 0.6, 0.6])
  }

  // The back wall: thick, plastered on both sides, with a stone foot, piers, and long shallow panels between them.
  const wallTop = 4.3, bays = 6
  for (const [d, face] of [[back - 0.15, F], [back + 0.15, B]] as const) for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n, base = face === F ? floor : ground - 0.02, inside = face === F, run = (j: number) => noise(j * 5.3 + d) > 0.65 ? 0.62 : 0.88, mid = inside ? 0.72 : 0.9
    solid.quad(at(v0, base, d), at(v1, base, d), at(v1, base + 0.6, d), at(v0, base + 0.6, d), plinth, Surf.stone, face, inside ? [0.5, 0.5, 0.75, 0.75] : [0.5, 0.5, 0.9, 0.9])
    solid.quad(at(v0, base + 0.6, d), at(v1, base + 0.6, d), at(v1, wallTop - 0.7, d), at(v0, wallTop - 0.7, d), inside ? white : cream, Surf.plaster, face, [mid, mid, mid, mid])
    solid.quad(at(v0, wallTop - 0.7, d), at(v1, wallTop - 0.7, d), at(v1, wallTop, d), at(v0, wallTop, d), inside ? white : cream, Surf.plaster, face, [mid, mid, run(i + 1) * (inside ? 0.8 : 1), run(i) * (inside ? 0.8 : 1)])
  }
  for (let i = 0; i <= bays; i++) for (const [d, base] of [[back - 0.23, floor], [back + 0.23, ground]]) { const p = at(Math.min(0.988, Math.max(0.012, i / bays)), 0, d); solid.box(p[0], base, p[2], 0.42, wallTop - base, 0.24, base === floor ? white : cream, Surf.plaster, yaw) }
  for (let i = 0; i < bays; i++) for (const [y, h] of [[floor + 0.78, 0.07], [wallTop - 0.55, 0.07]]) { const p = at((i + 0.5) / bays, 0, back - 0.17); solid.box(p[0], y, p[2], (to(back) - from(back)) / bays - 0.7, h, 0.06, recess, Surf.plaster, yaw) }
  // Wing walls follow the splayed ends of the stage and rise with the roof.
  for (const [v, k] of [[0, -1], [1, 1]] as const) for (const side of [1, -1]) {
    const o = side * 0.13, lift = (p: V3): V3 => [p[0] + u[0] * o * k, p[1], p[2] + u[1] * o * k], out: V3 = [u[0] * k * side, 0, u[1] * k * side], parts = 6, first = 2.1
    for (let j = 0; j < parts; j++) { const end = back + 0.17, d0 = first + (end - first) * j / parts, d1 = first + (end - first) * (j + 1) / parts, h = (d: number) => d < seam ? roof((d - eave(v)) / (seam + 0.35 - eave(v))) - 0.18 : 4.46, base = side > 0 ? ground - 0.02 : floor, m = Math.max(d0, d1) <= seam + 0.01 ? h(d1) : 4.46; solid.quad(lift(at(v, base, d0)), lift(at(v, base, d1)), lift(at(v, d0 < seam && d1 > seam ? 4.46 : m, d1)), lift(at(v, h(d0), d0)), side > 0 ? cream : white, Surf.plaster, out, [0.62, 0.62, 0.9, 0.9]); if (side > 0) { const over = (d: number, y: number, e: number): V3 => { const p = at(v, y, d); return [p[0] + u[0] * e * 0.13, p[1], p[2] + u[1] * e * 0.13] }, y1 = d0 < seam && d1 > seam ? 4.46 : m; solid.quad(over(d0, h(d0), -1), over(d0, h(d0), 1), over(d1, y1, 1), over(d1, y1, -1), white, Surf.plaster, U) } }
    if (side > 0) { const a = at(v, 0, first), top = roof((first - eave(v)) / (seam + 0.35 - eave(v))) - 0.18; solid.box(a[0], ground, a[2], 0.5, top - ground, 0.5, white, Surf.plaster, yaw) }
  }

  // Frames: a round column near the front and a pier at the seam carry a triangulated truss under every fourth or fifth rib.
  const lamps: Lamp[] = [], frames = 6
  for (let i = 0; i <= frames; i++) {
    const v = 0.03 + 0.94 * i / frames, top = (t: number) => at(v, roof(t) - thick - 0.13, depth(v, t)), low = (t: number) => at(v, roof(t) - thick - 0.13 - 0.75 * Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI), depth(v, t)), cuts = 8
    for (let k = 0; k < cuts; k++) {
      const a = k / cuts, b = (k + 1) / cuts
      bar(solid, top(a), top(b), 0.1, frame); bar(solid, low(a), low(b), 0.09, frame); bar(solid, k % 2 ? top(a) : low(a), k % 2 ? low(b) : top(b), 0.055, frame)
    }
    // Only the end frames and every second one between come down at the front, so the stage stays open.
    if (i % 2 === 0) { const t = 0.27, p = at(v, 0, depth(v, t)), h = roof(t) - thick - 0.7; solid.cylinder(p[0], floor, p[2], 0.24, 0.24, 0.16, 16, stone, Surf.concrete); solid.cylinder(p[0], floor + 0.16, p[2], 0.15, 0.15, h - floor - 0.16, 16, white, Surf.metal, false); solid.cylinder(p[0], h - 0.12, p[2], 0.15, 0.27, 0.12, 16, white, Surf.metal) }
    const q = at(v, 0, seam - 0.1); solid.box(q[0], floor, q[2], 0.26, rear - thick - floor, 0.26, white, Surf.plaster, yaw)
    // A lamp hangs from each bay, and a flood on each end looks out over the paving.
    if (i < frames) { const l = at(v + 0.47 / frames, roof(0.35) - thick - 0.5, depth(v, 0.35)); solid.cylinder(l[0], l[1], l[2], 0.02, 0.02, 0.4, 6, dark, Surf.metal, false); solid.cylinder(l[0], l[1] - 0.16, l[2], 0.24, 0.1, 0.18, 14, dark, Surf.metal); solid.box(l[0], l[1] - 0.18, l[2], 0.3, 0.02, 0.3, rgb('#ffe9c4'), Surf.glow, yaw, { bottom: true }); lamps.push({ x: l[0], y: 5.4, z: l[2], color: '#ffe0b0', power: 120, radius: 9, reach: 7 }) }
  }

  // Bulkheads on the back wall reach under the lower roof, where the hanging lamps do not.
  for (const v of [0.2, 0.5, 0.8]) { const l = at(v, 3.5, back - 0.32); solid.box(l[0], l[1], l[2], 0.5, 0.16, 0.12, dark, Surf.metal, yaw); solid.box(l[0] + f[0] * 0.07, l[1] + 0.03, l[2] + f[1] * 0.07, 0.42, 0.1, 0.02, rgb('#ffe9c4'), Surf.glow, yaw); lamps.push({ x: l[0] + f[0], y: 3.6, z: l[2] + f[1], color: '#ffdcaa', power: 60, radius: 6.5, reach: 5 }) }

  // Steps with cheek walls at both ends of the front.
  for (const v of [0.13, 0.87]) {
    const count = 6, tread = 0.31, d0 = bow(v) + 0.55, w = 2.6
    for (let i = 0; i < count; i++) { const h = (floor - ground) * (i + 1) / (count + 1), p = at(v, 0, d0 - (count - i - 0.5) * tread); solid.box(p[0], ground, p[2], w, h, tread + 0.01, stone, Surf.step, yaw); const e = at(v, 0, d0 - (count - i) * tread - 0.01); solid.box(e[0], ground + h - 0.045, e[2], w, 0.05, 0.05, pale, Surf.step, yaw) }
    for (const k of [-1, 1]) { const p = at(v, 0, d0 - count * tread / 2), x = p[0] + u[0] * k * (w / 2 + 0.13), z = p[2] + u[1] * k * (w / 2 + 0.13); solid.box(x, ground, z, 0.26, 0.42, count * tread + 0.25, pale, Surf.concrete, yaw) }
  }
  return lamps
}

/** Where the hedge and its wire stop people: a strip along every length of the lawn's fence. */
export function theatreSolids({ fence }: { fence: P2[] }): P2[][][] {
  return fence.slice(1).map((b, i) => { const a = fence[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P2 = [-(b[1] - a[1]) / l * 0.45, (b[0] - a[0]) / l * 0.45], p: P2 = [a[0] + n[0], a[1] + n[1]]; return [[p, [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]], p]] })
}
