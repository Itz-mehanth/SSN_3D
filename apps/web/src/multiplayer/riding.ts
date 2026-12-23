import type { RideId } from '../rides'
import { lerpAngle, type RemotePlayerState } from './types.ts'

/** Places for passengers, besides the driver. */
export const seats: Record<RideId, number> = { hatch: 4, auto: 3, bus: 30, racer: 1 }
/** Most people a driver can keep out at once. The oldest is forgotten first. */
export const MAX_REMOVED = 6
/** Slow enough to step in or be asked about it. */
export const BOARDING_SPEED = 3
const TELEPORT_DISTANCE_M = 15

export interface Rider { id: string; since: number }

/**
 * Who sits where. Every browser works this out for itself from the same signed messages, so there is nobody to ask and
 * nothing to disagree about: first come, first served, and the driver's word on who may not ride.
 */
export function seating(riders: Rider[], ride: RideId, vehicle: { closed?: boolean; out?: string[] }): string[] {
  if (vehicle.closed) return []
  return riders.filter((r) => !vehicle.out?.includes(r.id)).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1)).slice(0, seats[ride]).map((r) => r.id)
}

/** Sideways places on the back bench of an auto. */
export const benchPlace = (index: number, count: number) => count < 2 ? 0 : count === 2 ? [0.29, -0.29][index] : [0.38, 0, -0.38][index]

/**
 * Moves someone's drawn position towards where they should be by now. Updates can be a second or more apart in a full
 * room, so in between people keep going the way they were heading, along the curve they were turning on.
 */
export function advance(remote: RemotePlayerState, delta: number, frame: number, now: number) {
  if (remote.frame === frame) return
  remote.frame = frame
  const dt = Math.min(delta, 0.1), { target, current } = remote, alpha = 1 - Math.exp(-dt * 12), ahead = Math.min(1.3, (now - remote.lastSeenAt) / 1000)
  const step = Math.abs(target.speed) > 0.05 ? target.speed * ahead : 0, tx = target.x + Math.sin(target.yaw) * step, tz = target.z + Math.cos(target.yaw) * step
  if (Math.hypot(tx - current.x, tz - current.z) > TELEPORT_DISTANCE_M) Object.assign(current, { x: tx, y: target.y, z: tz, yaw: target.yaw, speed: target.speed })
  else {
    current.x += (tx - current.x) * alpha; current.y += (target.y - current.y) * alpha; current.z += (tz - current.z) * alpha
    current.yaw = lerpAngle(current.yaw, target.yaw, alpha); current.speed += (target.speed - current.speed) * alpha
  }
  const v = target.vehicle
  if (!v?.active) return
  const moving = Math.abs(v.speed) > 0.05, bend = moving ? (remote.turn ?? 0) * Math.min(ahead, 0.7) : 0
  const along = moving ? v.speed * ahead : 0, vx = v.x + Math.sin(v.yaw + bend / 2) * along, vz = v.z + Math.cos(v.yaw + bend / 2) * along
  if (Math.hypot(vx - current.carX, vz - current.carZ) > TELEPORT_DISTANCE_M) Object.assign(current, { carX: vx, carY: v.y, carZ: vz, carYaw: v.yaw, carSpeed: v.speed })
  else {
    current.carX += (vx - current.carX) * alpha; current.carY += (v.y - current.carY) * alpha; current.carZ += (vz - current.carZ) * alpha
    current.carYaw = lerpAngle(current.carYaw, v.yaw + bend, alpha); current.carSpeed += (v.speed - current.carSpeed) * alpha
  }
}

/** How fast a vehicle was turning between its last two updates, in radians a second. */
export function turnRate(from: { yaw: number; ts: number }, to: { yaw: number; ts: number }) {
  const seconds = (to.ts - from.ts) / 1000
  if (seconds < 0.05 || seconds > 2.5) return 0
  return Math.max(-1.6, Math.min(1.6, Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw)) / seconds))
}
