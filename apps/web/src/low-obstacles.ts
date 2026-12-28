import type { Point } from './campus-scene'

/** Something about waist high: a clipped hedge, a bush, a bollard, a bench. People and bicycles go round it; the camera looks over it. */
export interface LowObstacle { x: number; z: number; height: number; /** A round thing. */ radius?: number; /** A long thing: half its width and half its depth, turned by `yaw`. */ half?: Point; yaw?: number }

/** Half the width of a person. */
const body = 0.24
/** Feet this high clear a hedge; nothing taller than `leap` can be jumped. */
const clears = 0.5, leap = 1.15, cell = 4

/** How far the plant's leaves really reach: a clipped hedge to its edge, a loose bush to its thick middle. */
export const plantObstacle = (x: number, z: number, height: number, crown: number, loose: boolean): LowObstacle => ({ x, z, height, radius: crown / 2 * (loose ? 0.55 : 0.85) })

export function lowObstacles(list: LowObstacle[]) {
  const cells = new Map<string, LowObstacle[]>()
  for (const o of list) {
    const r = (o.radius ?? Math.hypot(...o.half!)) + body
    for (let i = Math.floor((o.x - r) / cell); i <= Math.floor((o.x + r) / cell); i++) for (let k = Math.floor((o.z - r) / cell); k <= Math.floor((o.z + r) / cell); k++) { const key = `${i},${k}`, there = cells.get(key); if (there) there.push(o); else cells.set(key, [o]) }
  }
  /** How deep a person standing here would be inside something, in metres; 0 is clear ground. `feet` is how high they have jumped. */
  const depth = (x: number, z: number, feet = 0) => {
    let most = 0
    for (const o of cells.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
      if (feet > clears && o.height <= leap) continue
      const dx = x - o.x, dz = z - o.z
      if (o.radius !== undefined) { most = Math.max(most, o.radius + body - Math.hypot(dx, dz)); continue }
      const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0), [w, d] = o.half!
      most = Math.max(most, Math.min(w + body - Math.abs(dx * c - dz * s), d + body - Math.abs(dx * s + dz * c)))
    }
    return most
  }
  return {
    depth,
    clear: (x: number, z: number) => depth(x, z) <= 0,
    /** A step is allowed onto clear ground, and out of anything someone has landed in, so nobody is ever stuck. */
    step: (x: number, z: number, from: { x: number; z: number }, feet = 0) => { const there = depth(x, z, feet); return there <= 0 || there < depth(from.x, from.z, feet) - 1e-6 },
  }
}
