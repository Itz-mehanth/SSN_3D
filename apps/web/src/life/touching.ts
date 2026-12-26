import type { RideId } from '../rides'
/** One dark patch on the ground: middle, turn, width, length, and strength from 0 to 1. */
export type Stamp = (x: number, y: number, z: number, yaw: number, width: number, length: number, strength: number) => void

/** Body width and length, then each wheel: across, along, and how wide the tyre is. */
const under: Record<RideId, { body: [number, number]; wheels: [number, number, number][] }> = {
  hatch: { body: [1.75, 3.9], wheels: [[0.72, 1.22, 0.24], [-0.72, 1.22, 0.24], [0.72, -1.22, 0.24], [-0.72, -1.22, 0.24]] },
  racer: { body: [1.7, 3.7], wheels: [[0.7, 1.15, 0.3], [-0.7, 1.15, 0.3], [0.7, -1.15, 0.3], [-0.7, -1.15, 0.3]] },
  auto: { body: [1.3, 2.6], wheels: [[0, 0.95, 0.14], [0.54, -0.85, 0.14], [-0.54, -0.85, 0.14]] },
  bus: { body: [2.5, 9.4], wheels: [[1.04, 2.75, 0.34], [-1.04, 2.75, 0.34], [1.04, -2.35, 0.34], [-1.04, -2.35, 0.34]] },
}
/** Under a vehicle: a broad soft shade below the body, and a dark spot where each tyre presses the ground. */
export function stampVehicle(stamp: Stamp, { x, z, yaw }: { x: number; z: number; yaw: number }, ride: RideId, ground: (x: number, z: number) => number) {
  const { body, wheels } = under[ride], y = ground(x, z), s = Math.sin(yaw), c = Math.cos(yaw)
  stamp(x, y + 0.008, z, yaw, body[0] + 0.5, body[1] + 0.5, 0.7)
  for (const [across, along, tyre] of wheels) stamp(x + c * across + s * along, y + 0.012, z - s * across + c * along, yaw, tyre * 2, 0.62, 0.8)
}
