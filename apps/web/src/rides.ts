import type { VehicleId } from './rideables'

/** The body someone drives in the car slot. Dimensions in metres; handling is tuned for play, not measured. */
export const rides = {
  hatch: { label: 'Hatchback', noun: 'hatchback', length: 3.85, width: 1.7, top: 13, power: 1, steer: 1, camera: 6.2, eye: 1.15 },
  auto: { label: 'Auto', noun: 'auto', length: 2.7, width: 1.35, top: 10.5, power: 0.72, steer: 1.35, camera: 5.4, eye: 1.3 },
  bus: { label: 'College bus', noun: 'college bus', length: 9.4, width: 2.45, top: 11, power: 0.45, steer: 0.55, camera: 13.5, eye: 2.6 },
  racer: { label: 'Race car', noun: 'race car', length: 3.7, width: 1.65, top: 19, power: 1.7, steer: 1, camera: 5.8, eye: 1 },
} as const
export type RideId = keyof typeof rides
export const rideIds = Object.keys(rides) as RideId[]
export const asRide = (value: unknown): RideId => typeof value === 'string' && value in rides ? value as RideId : 'hatch'
const key = 'ssn-ride'
export function savedRide(): RideId { try { return asRide(localStorage.getItem(key)) } catch { return 'hatch' } }
export function saveRide(ride: RideId) { try { localStorage.setItem(key, ride) } catch { /* Storage is optional. */ } }
export const rideName = (vehicle?: VehicleId, body?: RideId) => !vehicle || vehicle === 'car' ? rides[body ?? 'hatch'].noun : vehicle
