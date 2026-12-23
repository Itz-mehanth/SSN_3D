import type { RideId } from '../rides'
import type { KenneySkinId, AvatarId } from '../multiplayer/types'

/**
 * State shared every frame between the player's controls, traffic, the crowd, jobs and effects.
 * It is plain mutable data: nothing here causes React to render. What the screen shows lives in game.ts.
 */
export interface Mover { x: number; z: number; yaw: number; speed: number }
export interface TrafficCar extends Mover {
  id: number; ride: RideId; color: string; steer: number; spin: number; braking: boolean; visible: boolean; security?: boolean
}
export interface Person {
  id: number; name: string; voice: string; skin: KenneySkinId; avatar: AvatarId; color: string
  x: number; z: number; yaw: number; visible: boolean; role?: string
}
/** Somebody a job needs in a fixed spot. */
export interface Pin { id: string; name: string; voice: string; skin: KenneySkinId; color: string; x: number; z: number; yaw: number; boards?: boolean }

export const live = {
  player: { x: 0, z: 0, yaw: 0, speed: 0, mode: 'walk' as 'walk' | 'car' | 'bike', body: 'hatch' as RideId, slip: 0, handbrake: false, steer: 0, blocked: false, airborne: false, impact: 0, ready: false },
  /** The player's own car, wherever it was left. */
  car: { x: 0, z: 0, yaw: 0, speed: 0 } as Mover,
  traffic: [] as TrafficCar[],
  people: [] as Person[],
  pins: [] as Pin[],
  /** Counts horn presses, so everyone in earshot can react once. */
  horns: 0,
  punches: [] as { x: number; z: number; yaw: number }[],
  /** Moves the player; the drive scene clears it once done. */
  place: null as null | { x: number; z: number; yaw: number; ride?: RideId; onFoot: boolean; /** Next to a friend, looking at them. */ beside?: boolean; parked?: { x: number; z: number; yaw: number } },
  heat: 0,
  rain: 0,
  boost: 0,
  night: false,
}
export type Live = typeof live
export const inCar = () => live.player.mode === 'car'
export const near = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z)
