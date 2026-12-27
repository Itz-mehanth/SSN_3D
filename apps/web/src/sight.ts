import { insideRing } from './drive-model.ts'

type Point = [number, number]
/** The outline of a building and how high its walls reach. */
export interface Wall { ring: Point[]; top: number }

/** Every building except the one a place is in, so that its own walls never hide its name. */
export const othersThan = ([x, z]: Point, walls: Wall[]) => walls.filter(({ ring }) => !insideRing(x, z, ring))

/** Whether a building stands between the eye and a point in the air. Both are given as x, height, z. */
export function behindWalls([ex, ey, ez]: readonly number[], [px, py, pz]: readonly number[], walls: Wall[]) {
  const dx = px - ex, dy = py - ey, dz = pz - ez
  return walls.some(({ ring, top }) => {
    // Nothing on this line of sight is as low as the walls.
    if (Math.min(ey, py) > top) return false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j], wx = ring[i][0] - ax, wz = ring[i][1] - az, cross = dx * wz - dz * wx
      if (!cross) continue
      const along = ((ax - ex) * wz - (az - ez) * wx) / cross, across = ((ax - ex) * dz - (az - ez) * dx) / cross
      if (along > 0 && along < 1 && across >= 0 && across <= 1 && ey + dy * along < top) return true
    }
    return false
  })
}
