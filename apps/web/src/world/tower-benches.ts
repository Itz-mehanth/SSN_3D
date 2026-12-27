/**
 * The benches on the paved way before the clock tower. A student: three blocks joined into one bar, no back, a thin layer of black marble on top;
 * people sit on it, or astride it to face each other. Sizes, the finish of the blocks and the places are estimates.
 */
import type { P2 } from './architecture.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

export type BenchSpot = [number, number, number]
export const benchSize = { long: 1.8, wide: 0.46, high: 0.42, slab: 0.035 }
const ground = 0.17, block = rgb('#c9c2b3'), joint = rgb('#8f887a'), marble = rgb('#17181a'), shine = rgb('#26282b')

export function marbleBench(m: Mesher, [x, z, yaw]: BenchSpot, low: boolean) {
  const { long, wide, high, slab } = benchSize, c = Math.cos(yaw), s = Math.sin(yaw), third = long / 3
  const box = (lx: number, y: number, sx: number, sy: number, sz: number, tone: V3, surf: SurfId) => m.box(x + lx * c, y, z - lx * s, sx, sy, sz, tone, surf, yaw, { bottom: y > ground })
  if (low) box(0, ground, long, high, wide, block, Surf.concrete)
  else {
    // Three blocks side by side, the joints between them only just showing, on a small plinth.
    box(0, ground - 0.05, long + 0.06, 0.09, wide + 0.06, joint, Surf.concrete); box(0, ground, long - 0.02, high, wide - 0.02, joint, Surf.concrete)
    for (const k of [-1, 0, 1]) box(k * third, ground + 0.04, third - 0.012, high - 0.04, wide, block, Surf.concrete)
  }
  // The marble hangs over a little; a paler line shows its polished edge.
  box(0, ground + high, long + 0.06, slab, wide + 0.06, marble, Surf.tile); if (!low) box(0, ground + high + slab, long + 0.045, 0.004, wide + 0.045, shine, Surf.tile)
}
/** Two places to sit on each, side by side, facing away from its long side. */
export const benchSeats = (at: BenchSpot[]) => at.flatMap(([x, z, yaw]) => [-0.45, 0.45].map((k) => ({ x: x + k * Math.cos(yaw), y: ground + benchSize.high + benchSize.slab, z: z - k * Math.sin(yaw), yaw, backless: true })))
export const benchSolids = (at: BenchSpot[]): P2[][][] => at.map(([x, z, yaw]) => { const c = Math.cos(yaw), s = Math.sin(yaw), a = benchSize.long / 2, b = benchSize.wide / 2, p = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c]; return [[p(-a, -b), p(a, -b), p(a, b), p(-a, b), p(-a, -b)]] })
