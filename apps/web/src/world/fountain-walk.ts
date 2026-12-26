import { Mesher, Surf, rgb, type V3 } from './mesher.ts'

type P2 = [number, number]
const slab = rgb('#a8a394'), white = rgb('#dfe0da'), grass = rgb('#6d8a3a')
const joint = 0.11, wide = 3.2, kerbAt = 1.98, ground = 0.2
const chance = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v) }

/** The glass of the Career Development Centre, where the walk ends. */
export const walkEnd = 11.3

export interface Slab { x: number; deep: number; wide: number }
/** The stones of the walk, one across its whole width, in order from the fountain. The walk runs due east. */
export function walkSlabs([from]: P2 | number[], [to]: P2 | number[]): Slab[] {
  const out: Slab[] = []
  for (let x = from + 0.7, i = 0; x < to - 0.3; i++) { const deep = Math.min(0.78 + chance(i + 3) * 0.24, to - x); out.push({ x: x + deep / 2, deep, wide }); x += deep + joint }
  return out
}

/**
 * The walk from the fountain to the Career Development Centre, after two photographs of it: wide rough slabs with grass in the
 * joints and along both edges, then a row of thick whitewashed blocks with their top edges cut off. Sizes are read by eye.
 */
export function fountainWalk(start: P2 | number[], end: P2 | number[], solid: Mesher) {
  const z = start[1], x0 = start[0] + 0.62, x1 = end[0], top = ground + 0.012
  solid.quad([x0, top, z - 2.1], [x1, top, z - 2.1], [x1, top, z + 2.1], [x0, top, z + 2.1], grass, Surf.step, [0, 1, 0])
  walkSlabs(start, end).forEach((s, i) => { const tone = 0.84 + chance(i + 40) * 0.2; solid.box(s.x, ground, z + (chance(i + 9) - 0.5) * 0.06, s.deep, 0.045, s.wide, [slab[0] * tone, slab[1] * tone, slab[2] * tone], Surf.concrete) })
  const count = Math.round((x1 - x0) / 0.62), each = (x1 - x0) / count
  for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
    const a = x0 + i * each + 0.012, b = a + each - 0.024, m = z + side * kerbAt, tone = 0.9 + chance(i + side * 7) * 0.1, base = ground - 0.04, shoulder = ground + 0.17, crown = ground + 0.26
    const p = (x: number, out: number, y: number): V3 => [x, y, m + out], shade = (k: number): [number, number, number, number] => [k, k, k, k]
    solid.quad(p(a, -0.09, crown), p(b, -0.09, crown), p(b, 0.09, crown), p(a, 0.09, crown), white, Surf.concrete, [0, 1, 0], shade(tone))
    for (const k of [-1, 1]) {
      solid.quad(p(a, k * 0.16, shoulder), p(b, k * 0.16, shoulder), p(b, k * 0.09, crown), p(a, k * 0.09, crown), white, Surf.concrete, [0, 0.6, k * 0.8], shade(tone * 0.96))
      solid.quad(p(a, k * 0.16, base), p(b, k * 0.16, base), p(b, k * 0.16, shoulder), p(a, k * 0.16, shoulder), white, Surf.concrete, [0, 0, k], [tone * 0.62, tone * 0.62, tone * 0.92, tone * 0.92])
    }
    for (const [x, k] of [[a, -1], [b, 1]] as const) {
      solid.quad(p(x, -0.16, base), p(x, 0.16, base), p(x, 0.16, shoulder), p(x, -0.16, shoulder), white, Surf.concrete, [k, 0, 0], shade(tone * 0.6))
      solid.quad(p(x, -0.16, shoulder), p(x, 0.16, shoulder), p(x, 0.09, crown), p(x, -0.09, crown), white, Surf.concrete, [k, 0, 0], shade(tone * 0.7))
    }
  }
}
