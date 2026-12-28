import type { P2 } from './architecture.ts'
import { ringSeats, ringSolids } from './clock-tower.ts'
import { benchSeats, type BenchSpot } from './tower-benches.ts'
import { benchBoxes, benchPlaces, type Bench } from './gents-nine.ts'
import { libraryPlinths } from './landmarks.ts'
import { cafeChairs, cafeSolids, courtFloor, courtKeeper, courtSeats, courtSolids, kitchenFloor, snowSolids } from './food-places.ts'

/** Somewhere to sit: the middle of the seat, how high it is, and the way a sitter faces. A backless one can be sat on from either side. */
export interface Seat { x: number; y: number; z: number; yaw: number; backless?: boolean }
export interface Keeper { name: string; voice: string; x: number; z: number; yaw: number; color: string }
export interface Fittings { solids: P2[][][]; seats: Seat[]; floors: { height: number; polygons: P2[][][] }[]; staff: Keeper[] }
interface Places { cafe?: P2; court?: P2[]; snow?: P2[]; store?: { ring: P2[]; yaw: number }; benches?: BenchSpot[]; parkBenches?: Bench[]; tower?: P2; library?: P2 }

/**
 * What people can sit on, bump into and greet at the cafe, the food court, Snow Cube, Ashwin's, the benches before the clock tower and the slab round its red walk.
 * The positions come from the drawing code, so a chair that moves there moves here too.
 */
export function furnish({ cafe, court, snow, store, benches, parkBenches, tower, library }: Places): Fittings {
  const out: Fittings = { solids: [], seats: [], floors: [], staff: [] }
  if (cafe) { out.seats.push(...cafeChairs(cafe)); out.solids.push(...cafeSolids(cafe)) }
  if (court) { out.solids.push(...courtSolids(court)); out.seats.push(...courtSeats(court)); out.floors.push({ height: 0.27, polygons: [courtFloor(court), kitchenFloor(court)] }); out.staff.push({ name: 'Anna', voice: 'anna', ...courtKeeper(court), color: '#7d8f86' }) }
  if (snow) out.solids.push(...snowSolids(snow))
  if (parkBenches) { out.seats.push(...benchPlaces(parkBenches)); out.solids.push(...benchBoxes(parkBenches)) }
  if (tower) { out.seats.push(...ringSeats(tower)); out.solids.push(...ringSolids(tower)) }
  if (library) out.solids.push(...libraryPlinths(library))
  if (benches) out.seats.push(...benchSeats(benches))
  if (store) {
    const c = Math.cos(store.yaw), s = Math.sin(store.yaw), u = store.ring.map(([x, z]) => x * c - z * s), v = store.ring.map(([x, z]) => x * s + z * c)
    const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)], mid = (v0 + v1) / 2
    const at = (a: number, b: number): P2 => [a * c + b * s, -a * s + b * c]
    // The slab the shop stands on, a little wider than its walls.
    out.floors.push({ height: 0.32, polygons: [[[[u0 - 0.25, v0 - 0.05], [u1 + 0.25, v0 - 0.05], [u1 + 0.25, v1 + 0.45], [u0 - 0.25, v1 + 0.45], [u0 - 0.25, v0 - 0.05]].map(([a, b]) => at(a, b))]] })
    // Behind the glass counter, facing the open front.
    for (const [along, color] of [[1.7, '#e6e2d8'], [3.3, '#4a7fb5']] as const) { const [x, z] = at(u0 + along, mid - 1.05); out.staff.push({ name: 'Anna', voice: 'anna', x, z, yaw: store.yaw, color }) }
  }
  return out
}
