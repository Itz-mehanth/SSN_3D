/** Sliding the map from the air: how far it may go, which way the keys push it, and what lies under the middle of the picture. */
export type Spot = [number, number]
export type MapDrag = 'turn' | 'move'

/** The drawn land, from the parks in the west to the shore road in the east. Nothing worth seeing lies outside. */
export const mapEdge = { west: -2700, east: 1500, north: -1500, south: 1700 }
/** What has to be added to a point to bring it back over the drawn land. */
export const backOnMap = ([x, z]: Spot): Spot => [Math.min(mapEdge.east, Math.max(mapEdge.west, x)) - x, Math.min(mapEdge.south, Math.max(mapEdge.north, z)) - z]

const ways: Record<string, Spot> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }
export const isMoveKey = (code: string) => code in ways
/** Two keys together go diagonally, at the same speed as one. `yaw` is the way the camera looks: 0 is north, a quarter turn is east. */
export function push(held: Iterable<string>, yaw: number): Spot {
  let right = 0, ahead = 0
  for (const code of new Set(held)) { const way = ways[code]; if (way) { right += way[0]; ahead += way[1] } }
  right = Math.sign(right); ahead = Math.sign(ahead)
  const l = Math.hypot(right, ahead)
  if (!l) return [0, 0]
  return [(right * Math.cos(yaw) + ahead * Math.sin(yaw)) / l, (right * Math.sin(yaw) - ahead * Math.cos(yaw)) / l]
}

/** Sliding a little keeps the chosen place; further than this is somewhere else. The higher up, the further. */
export const leftPlace = (from: Spot, to: Spot, height: number) => Math.hypot(to[0] - from[0], to[1] - from[1]) > Math.max(35, height * 0.2)
export function nearest<T extends { position: readonly number[] }>([x, z]: Spot, places: readonly T[]): T | undefined {
  let best: T | undefined, least = Infinity
  for (const place of places) { const d = Math.hypot(place.position[0] - x, place.position[1] - z); if (d < least) { least = d; best = place } }
  return best
}
