/**
 * What stands on a flat roof, drawn only from `data/campus/roofs.json`, which was read from dated satellite pictures.
 * Nothing here is placed by chance: a roof without an entry stays bare. Plan sizes are measured, heights are estimates.
 */
import { condenser, waterTank, type P2 } from './architecture.ts'
import { heater } from './hostels.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

/** A patch of roof: centre, size along its own axes, and the turn of its x axis from east towards north. */
interface Patch { at: P2; size: P2; yaw?: number }
export interface Roofwork {
  source: string; seen: 'clear' | 'partly' | 'hidden'; estimated?: string[]
  masses: (Patch & { height: number; tank?: boolean; top?: 'white' | 'grey' | 'brown' | 'blue' | 'sheet' })[]
  solar: ({ box: [number, number, number, number] } | Patch)[]
  units: P2[]; heaters?: P2[]
  sheets?: (Patch & { ridge: 'x' | 'z' | 'hip'; rise: number; up: number; tone: 'white' | 'grey' | 'brown' | 'blue' })[]
  openings?: (Patch & { kind: 'court' | 'dark' | 'amber' | 'patch' })[]
  /** Low white kerbs that divide a roof. */
  lines?: [P2, P2][]
  /** Weathered grey concrete, without the tiles most roofs here have. */
  plain?: boolean
}
const coping = rgb('#d3cfc4'), steel = rgb('#c9cdd0'), sill = rgb('#8f8d87')
const tops: Record<string, V3> = { white: rgb('#e9e7e0'), grey: rgb('#8f8d87'), brown: rgb('#6f675c'), blue: rgb('#8fb0cc'), sheet: rgb('#d4d1ca') }
const holes: Record<string, V3> = { court: rgb('#33452a'), dark: rgb('#4a4843'), amber: rgb('#8a7a45') }

/** `top` is the level of the terrace, `yaw` the direction of the longest wall, `paint` the colour of the walls below. */
export function drawRoofwork(m: Mesher, work: Roofwork, top: number, yaw: number, paint: V3, simple: boolean) {
  /** A point of a patch in its own axes, at a height above the terrace. */
  const on = (p: Patch) => { const c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0); return (x: number, h: number, z: number): V3 => [p.at[0] + x * c + z * s, top + h, p.at[1] - x * s + z * c] }
  const facing = (p: Patch, x: number, y: number, z: number): V3 => { const c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0), l = Math.hypot(x, y, z); return [(x * c + z * s) / l, y / l, (z * c - x * s) / l] }
  const box = (p: Patch, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.concrete, bottom = false) => { const [px, py, pz] = on(p)(x, y, z); m.box(px, py, pz, sx, sy, sz, color, surf, p.yaw ?? 0, { bottom }) }

  for (const p of work.masses) {
    const [w, d] = p.size
    if (p.tank) { waterTank(m, p.at[0], top, p.at[1], simple); continue }
    box(p, 0, 0, 0, w, p.height, d, paint, Surf.plaster)
    // A pale rim round a darker floor: from the air every one of these reads as a framed square.
    const rim = Math.min(0.3, w / 6, d / 6), y = p.height, flat = p.top === 'sheet' || p.top === 'blue' || p.top === 'white'
    box(p, 0, y, 0, w + 0.12, 0.14, d + 0.12, flat ? tops[p.top!] : coping, flat ? Surf.metal : Surf.concrete, true)
    if (!flat) { const q = on(p), x = w / 2 - rim, z = d / 2 - rim; m.quad(q(-x, y + 0.15, z), q(x, y + 0.15, z), q(x, y + 0.15, -z), q(-x, y + 0.15, -z), tops[p.top ?? 'grey'], Surf.roof, [0, 1, 0]) }
  }

  for (const s of work.solar) {
    const p: Patch = 'box' in s ? { at: [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2], size: [s.box[2] - s.box[0], s.box[3] - s.box[1]] } : s
    // The arrays stand two panels deep, each table leaning south; deeper patches are several tables one behind another.
    const q = on(p), [w, d] = p.size, n = Math.max(1, Math.round(d / 4.3)), deep = d / n, lie = deep - (n > 1 ? 0.16 : 0), lift = Math.min(0.5, lie * 0.12), low = 0.32, x = w / 2
    for (let i = 0; i < n; i++) {
      const back = -d / 2 + i * deep, front = back + lie
      m.quad(q(-x, low, front), q(x, low, front), q(x, low + lift, back), q(-x, low + lift, back), [1, 1, 1], Surf.solar, facing(p, 0, lie, lift), [1, 1, 1, 1], [0, 0, w, lie])
      m.quad(q(x, low - 0.04, front), q(-x, low - 0.04, front), q(-x, low + lift - 0.04, back), q(x, low + lift - 0.04, back), sill, Surf.metal, facing(p, 0, -lie, -lift), [0.5, 0.5, 0.5, 0.5])
      if (simple) continue
      for (const e of [-1, 1]) for (const [z, h] of [[front - 0.2, low], [back + 0.2, low + lift]] as const) box(p, e * (x - 0.3), 0, z, 0.06, h - 0.03, 0.06, steel, Surf.metal)
      box(p, 0, low - 0.05, front, w, 0.05, 0.05, steel, Surf.metal)
    }
  }

  for (const p of work.sheets ?? []) {
    const [w, d] = p.size, q = on(p), x = w / 2, z = d / 2, y = p.up, r = p.up + p.rise, tone = tops[p.tone]
    const plane = (a: V3, b: V3, c: V3, e: V3, n: V3, long: number, up: number) => m.quad(a, b, c, e, tone, Surf.metal, n, [1, 1, 1, 1], [0, 0, long, up])
    // Low walls carry it, so nobody looks under the sheet.
    box(p, 0, 0, 0, w - 0.1, y, d - 0.1, paint, Surf.plaster)
    if (p.ridge === 'hip') for (const [a, b, n, l, k] of [[[-x, z], [x, z], [0, z], w, z], [[x, z], [x, -z], [x, 0], d, x], [[x, -z], [-x, -z], [0, -z], w, z], [[-x, -z], [-x, z], [-x, 0], d, x]] as [P2, P2, P2, number, number][]) plane(q(a[0], y, a[1]), q(b[0], y, b[1]), q(0, r, 0), q(0, r, 0), facing(p, n[0] / k * p.rise, k, n[1] / k * p.rise), l, k)
    else for (const s of [-1, 1]) {
      if (p.ridge === 'x') { plane(q(-x, y, s * z), q(x, y, s * z), q(x, r, 0), q(-x, r, 0), facing(p, 0, z, s * p.rise), w, z); m.quad(q(s * x, y, -z), q(s * x, y, z), q(s * x, r, 0), q(s * x, r, 0), paint, Surf.plaster, facing(p, s, 0, 0)) }
      else { plane(q(s * x, y, -z), q(s * x, y, z), q(0, r, z), q(0, r, -z), facing(p, s * p.rise, x, 0), d, x); m.quad(q(-x, y, s * z), q(x, y, s * z), q(0, r, s * z), q(0, r, s * z), paint, Surf.plaster, facing(p, 0, 0, s)) }
    }
  }

  for (const [a, b] of work.lines ?? []) m.box((a[0] + b[0]) / 2, top, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.24, 0.2, coping, Surf.concrete, -Math.atan2(b[1] - a[1], b[0] - a[0]))

  // A court or a light well: its kerb, and the dark one sees down there.
  for (const p of work.openings ?? []) {
    const [w, d] = p.size, q = on(p), x = w / 2, z = d / 2, kerb = Math.min(0.22, w / 8), h = p.kind === 'dark' ? 0.25 : 0.5
    if (p.kind === 'patch') { m.quad(q(-x, 0.06, z), q(x, 0.06, z), q(x, 0.06, -z), q(-x, 0.06, -z), rgb('#3a3e47'), Surf.concrete, [0, 1, 0]); continue }
    m.quad(q(-x, 0.06, z), q(x, 0.06, z), q(x, 0.06, -z), q(-x, 0.06, -z), holes[p.kind], p.kind === 'amber' ? Surf.metal : Surf.roof, [0, 1, 0], [0.8, 0.8, 0.8, 0.8])
    for (const s of [-1, 1]) { box(p, 0, 0, s * (z - kerb / 2), w, h, kerb, paint); box(p, s * (x - kerb / 2), 0, 0, kerb, h, d - kerb * 2, paint) }
  }

  for (const [x, z] of work.heaters ?? []) heater(m, x, top + 0.02, z, simple)
  // Too small to matter from afar, so the far roof shows only a pale box where the near one has the whole machine.
  for (const [x, z] of work.units) if (simple) m.box(x, top + 0.18, z, 0.92, 0.68, 0.36, steel, Surf.concrete, yaw); else condenser(m, x, top, z, yaw)
}
