import { rides, type RideId } from '../rides.ts'

/**
 * Fights and crashes between people. Nobody can do anything to anybody else: a browser only says "I hit you, like this",
 * and the other browser decides, from where it knows both to be, whether that can be true and what happens next.
 */
export type BlowKind = 'punch' | 'run' | 'crash'
export interface Blow { /** Rises with each blow from the same person. */ n: number; to: string; kind: BlowKind; vx: number; vz: number }
const kinds: BlowKind[] = ['punch', 'run', 'crash']
const finite = (v: unknown, limit: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit

export function readBlow(raw: unknown): Blow | null {
  if (!raw || typeof raw !== 'object') return null
  const { n, to, kind, vx, vz } = raw as Record<string, unknown>
  if (!finite(n, 1e15) || typeof to !== 'string' || to.length < 4 || to.length > 64 || !kinds.includes(kind as BlowKind) || !finite(vx, 40) || !finite(vz, 40)) return null
  return { n, to, kind: kind as BlowKind, vx, vz }
}

export interface Fighter { x: number; z: number; onFoot: boolean; car: { x: number; z: number; ride: RideId } }
export interface Attacker { x: number; z: number; mode: 'walk' | 'drive'; bike: boolean; down: boolean; riding: boolean; car?: { x: number; z: number; ride: RideId } }

/** How far apart people may look because messages take time: fast things more than slow ones. */
const LAG_M = 5.5, PUNCH_REACH_M = 3.4, PUNCH_SPEED = 2.6

/** Whether a blow can have happened, and the push it gives. */
export function judge(blow: Blow, from: Attacker, me: Fighter): { kind: BlowKind; vx: number; vz: number } | null {
  if (from.down || from.riding) return null
  let limit = PUNCH_SPEED
  if (blow.kind === 'punch') {
    if (!me.onFoot || from.mode !== 'walk' || from.bike || Math.hypot(from.x - me.x, from.z - me.z) > PUNCH_REACH_M) return null
  } else {
    const rolling = from.mode === 'drive' ? from.car : from.bike ? { x: from.x, z: from.z, ride: 'hatch' as RideId } : undefined
    if (!rolling) return null
    const body = rides[rolling.ride], target = blow.kind === 'run' ? me : me.car, half = blow.kind === 'run' ? 0.4 : rides[me.car.ride].length / 2
    if (blow.kind === 'run' && !me.onFoot) return null
    if (Math.hypot(rolling.x - target.x, rolling.z - target.z) > body.length / 2 + half + LAG_M) return null
    limit = from.bike ? 14 : body.top * 1.15
  }
  const speed = Math.hypot(blow.vx, blow.vz)
  if (speed < 0.5) return null
  const keep = Math.min(1, limit / speed)
  return { kind: blow.kind, vx: blow.vx * keep, vz: blow.vz * keep }
}

const weight: Record<RideId, number> = { hatch: 1, auto: 0.55, bus: 6, racer: 0.9 }
/** Share of the ramming vehicle's speed that the other one is pushed off with. */
export const pushShare = (by: RideId, on: RideId) => Math.min(1.15, 1.7 * weight[by] / (weight[by] + weight[on]))

/** Stamina: four punches put someone on the ground, and it comes back after a breather. */
export class Stamina {
  value = 100
  private quiet = 0
  private safe: number
  /** Seconds of peace on arrival. */
  constructor(grace = 6) { this.safe = grace }
  get protected() { return this.safe > 0 }
  /** Returns true when this blow knocks the player down. */
  take(kind: BlowKind, speed: number): boolean {
    this.quiet = 0
    this.value = Math.max(0, this.value - (kind === 'punch' ? 26 : speed * 14))
    if (this.value > 0) { this.safe = 0.45; return false }
    return true
  }
  stoodUp() { this.value = 100; this.shelter(3.5) }
  shelter(seconds: number) { this.safe = Math.max(this.safe, seconds) }
  step(dt: number) {
    this.safe = Math.max(0, this.safe - dt); this.quiet += dt
    if (this.quiet > 3 && this.value > 0) this.value = Math.min(100, this.value + dt * 14)
  }
}

/** Seconds on the ground. */
export const DOWN_S = 2.7
/** Leaning back and lifting off, `t` seconds after being knocked down. */
export function tumble(t: number, hard: boolean) {
  const lie = Math.max(0, Math.min(1, t / 0.34, (DOWN_S - t) / 0.6)), ease = lie * lie * (3 - 2 * lie), hop = hard && t < 0.55 ? Math.sin(t / 0.55 * Math.PI) * 0.6 : 0
  return { tilt: -Math.PI / 2 * ease, lift: 0.16 * ease + hop }
}
