import type { Point } from '../campus-scene'

/**
 * What stands at the cafe and the food court. The drawing, the collisions and the seats all read this one list,
 * so nothing can be drawn that people walk through. Positions are metres from the shop's centre before its yaw is applied.
 */
interface Table { kind: 'cafe' | 'standing' | 'picnic'; at: Point }
interface Shop { tables: Table[]; posts: Point[]; blocks?: [number, number, number, number][]; floor?: { height: number; area: [number, number, number, number] } }

export const shops: Record<string, Shop> = {
  'metro-cafe': {
    tables: Array.from({ length: 6 }, (_, i) => ({ kind: 'cafe', at: [-4.4 + (i % 3) * 4.2, 3 + Math.floor(i / 3) * 3.4] })),
    posts: [[-5.5, 5], [0, 5], [5.5, 5]],
  },
  'rishabh-food-court': {
    // Two standing tables under the roof; standing and picnic tables mixed on the open ground.
    tables: [
      ...([[-3.3, 2.6], [3.3, 2.6], [-5.4, 6.4], [0.2, 6.6], [5.6, 9]] as Point[]).map((at) => ({ kind: 'standing' as const, at })),
      ...([[-2.7, 8.6], [2.9, 8.8], [-6, 9.4]] as Point[]).map((at) => ({ kind: 'picnic' as const, at })),
    ],
    posts: [[-6.6, 4.35], [-2.2, 4.35], [2.2, 4.35], [6.6, 4.35]],
    // The wash basin on the outside wall.
    blocks: [[6.6, -1.6, 7.02, -1]],
    floor: { height: 0.24, area: [-6.7, -4.6, 6.7, 4.4] },
  },
}

/** Somewhere to sit: the middle of the seat, how high it is, and the way it faces. */
export interface Seat { x: number; y: number; z: number; yaw: number }

/** Seats of one table, from its centre. */
const chairs: Record<Table['kind'], { at: Point; y: number; yaw: number }[]> = {
  cafe: [-0.75, 0.75].map((e) => ({ at: [e, 0], y: 0.6, yaw: -Math.sign(e) * Math.PI / 2 })),
  picnic: [-0.74, 0.74].flatMap((e) => [-0.33, 0.33].map((x) => ({ at: [x, e] as Point, y: 0.62, yaw: e > 0 ? Math.PI : 0 }))),
  standing: [],
}
const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]
const round = (r: number): Point[] => Array.from({ length: 13 }, (_, i) => [Math.cos(i * Math.PI / 6) * r, Math.sin(i * Math.PI / 6) * r])
/** Outlines of one table and its seats, from its centre. */
const outlines: Record<Table['kind'], Point[][]> = {
  cafe: [round(0.42), box(-0.97, -0.21, -0.54, 0.21), box(0.54, -0.21, 0.97, 0.21)],
  picnic: [box(-0.65, -0.875, 0.65, 0.875)],
  standing: [round(0.42)],
}

/** Everything at the shops in campus coordinates: solid outlines, seats and raised floors. */
export function furnish(spots: { id: string; model: { center: Point; yaw: number } }[]) {
  const solids: Point[][][] = [], seats: Seat[] = [], floors: { height: number; polygons: Point[][][] }[] = []
  for (const { id, model: { center: [cx, cz], yaw } } of spots) {
    const shop = shops[id]
    if (!shop) continue
    const c = Math.cos(yaw), s = Math.sin(yaw), place = ([x, z]: Point): Point => [cx + x * c + z * s, cz - x * s + z * c]
    for (const { kind, at: [x, z] } of shop.tables) {
      for (const ring of outlines[kind]) solids.push([ring.map(([dx, dz]) => place([x + dx, z + dz]))])
      for (const seat of chairs[kind]) { const [sx, sz] = place([x + seat.at[0], z + seat.at[1]]); seats.push({ x: sx, y: seat.y, z: sz, yaw: yaw + seat.yaw }) }
    }
    for (const [x, z] of shop.posts) solids.push([box(x - 0.08, z - 0.08, x + 0.08, z + 0.08).map(place)])
    for (const block of shop.blocks ?? []) solids.push([box(...block).map(place)])
    if (shop.floor) floors.push({ height: shop.floor.height, polygons: [[box(...shop.floor.area).map(place)]] })
  }
  return { solids, seats, floors }
}
