import type { DriveState } from './drive-model'

export const rideableProfiles = {
  bicycle: {
    label: 'bicycle', length: 1.8, width: 0.64, model: 'campus-bicycle.glb',
    wheelbase: 1.14, wheelRadius: 0.33, speedLimit: 5.8, reverse: 1.3, acceleration: 2.8,
    maxSteer: 0.58, maxLean: 0.34, rollingDrag: 0.42, brake: 5.4,
    seat: [0, 1.045, -0.23], grip: [0.247, 1.017, 0.407], peg: [0.12, 0.34, -0.02],
    cameraDistance: 4.7,
  },
  motorcycle: {
    label: 'motorcycle', length: 2.1, width: 0.74, model: 'campus-motorcycle.glb',
    wheelbase: 1.44, wheelRadius: 0.33, speedLimit: 13.5, reverse: 1.8, acceleration: 5.6,
    maxSteer: 0.46, maxLean: 0.52, rollingDrag: 0.72, brake: 8.2,
    seat: [0, 0.852, -0.30], grip: [0.30, 1.039, 0.429], peg: [0.20, 0.395, -0.125],
    cameraDistance: 5.4,
  },
} as const

export type RideableKind = keyof typeof rideableProfiles
export type VehicleId = 'car' | RideableKind
export const rideableKinds = Object.keys(rideableProfiles) as RideableKind[]
type VehiclePose = Pick<DriveState, 'x' | 'z' | 'yaw'>

export interface RideableState extends DriveState {
  id: RideableKind
  occupied: boolean
  ignition: boolean
  rpm: number
  steer: number
  lean: number
  wheelAngle: number
  crankAngle: number
  pitch: number
  suspensionHeight?: number
}

export function makeRideable(id: RideableKind, pose: VehiclePose): RideableState {
  return {
    ...pose, id, occupied: false, ignition: false, rpm: 0, speed: 0, distance: 0,
    blocked: false, steer: 0, lean: 0, wheelAngle: 0, crankAngle: 0, pitch: 0,
  }
}

export function setRideableOccupied(rideable: RideableState, occupied: boolean) {
  rideable.occupied = occupied
  rideable.ignition = occupied && rideable.id === 'motorcycle'
  rideable.rpm = rideable.ignition ? 1100 : 0
  rideable.speed = 0
}

/** A bicycle fits wherever a person on foot does, so only the line of its wheels is checked. */
export const cycleFootprint = { width: 0.02, length: 1.1 }

export function followGround(vehicle: RideableState, delta: number, height: (x:number,z:number) => number) {
  const halfBase = rideableProfiles[vehicle.id].wheelbase / 2
  const dx = Math.sin(vehicle.yaw)*halfBase
  const dz = Math.cos(vehicle.yaw)*halfBase
  const front = height(vehicle.x+dx,vehicle.z+dz)
  const rear = height(vehicle.x-dx,vehicle.z-dz)
  const ground = (front+rear)/2
  const blend = 1-Math.exp(-delta*15)
  const previous = vehicle.suspensionHeight ?? ground
  vehicle.suspensionHeight = Math.max(ground-0.035, previous+(ground-previous)*blend)
  vehicle.pitch += (Math.atan2(rear-front, halfBase*2)-vehicle.pitch)*blend
}

export function stepRideable(
  rideable: RideableState, delta: number, forward: number, lateral: number, brake: boolean,
  fits: (pose: VehiclePose) => boolean,
) {
  const dt = Math.max(0, Math.min(delta, 0.05))
  const profile = rideableProfiles[rideable.id]
  const pedal = Math.min(1, Math.max(0, forward))
  // Pulling back brakes first. Once stopped, the rider walks the bike backwards, engine or not.
  const backing = forward < 0 && !brake && rideable.occupied && rideable.speed <= 0.05
  const braking = brake || (forward < 0 && !backing) || (pedal > 0 && rideable.speed < 0)
  const powered = rideable.occupied && (rideable.id === 'bicycle' || rideable.ignition)
  const speedRatio = Math.abs(rideable.speed) / profile.speedLimit
  const targetSpeed = powered ? pedal * profile.speedLimit : 0
  const acceleration = braking ? -profile.brake
    : rideable.speed < targetSpeed ? profile.acceleration * (1 - 0.64 * speedRatio)
      : -profile.rollingDrag
  rideable.speed = backing ? Math.max(profile.reverse * Math.max(-1, forward), rideable.speed - 2.6 * dt)
    : rideable.speed < 0 ? Math.min(0, rideable.speed + (braking ? profile.brake : 2.6) * dt)
    : braking ? Math.max(0, rideable.speed + acceleration * dt)
    : acceleration > 0 ? Math.min(targetSpeed, rideable.speed + acceleration * dt)
      : Math.max(targetSpeed, rideable.speed + acceleration * dt)

  const steering = Math.max(-1, Math.min(1, lateral)) * profile.maxSteer / (1 + 0.7 * speedRatio ** 2)
  rideable.steer += (steering - rideable.steer) * (1 - Math.exp(-dt * 9))
  const yawRate = rideable.speed * Math.tan(rideable.steer) / profile.wheelbase
  const heading = rideable.yaw + yawRate * dt / 2
  const travel = rideable.speed * dt
  const pose = {
    yaw: rideable.yaw + yawRate * dt,
    x: rideable.x + Math.sin(heading) * travel,
    z: rideable.z + Math.cos(heading) * travel,
  }
  // Something may have been parked on top of the bike: then it may creep out in either direction.
  rideable.blocked = travel !== 0 && !fits(pose) && (Math.abs(rideable.speed) > 1.5 || fits(rideable))
  if (rideable.blocked) rideable.speed = 0
  else {
    Object.assign(rideable, pose)
    rideable.distance += Math.abs(travel)
    rideable.wheelAngle = (rideable.wheelAngle + travel / profile.wheelRadius) % (2 * Math.PI)
    if (rideable.id === 'bicycle' && pedal > 0 && !braking && travel > 0) {
      rideable.crankAngle = (rideable.crankAngle + travel * 1.75) % (2 * Math.PI)
    }
  }
  const lean = Math.min(profile.maxLean, Math.max(-profile.maxLean, -Math.atan(yawRate * rideable.speed / 9.81)))
  rideable.lean += (lean - rideable.lean) * (1 - Math.exp(-dt * 7))
  const rpm = rideable.ignition ? Math.min(7000, 1100 + Math.max(0, rideable.speed) * 260 + (braking ? 0 : pedal * 1700)) : 0
  rideable.rpm += (rpm - rideable.rpm) * (1 - Math.exp(-dt * 6))
}

export function vehicleFootprint(pose: VehiclePose, width: number, length: number, accepts: (x: number, z: number) => boolean) {
  const sin = Math.sin(pose.yaw)
  const cos = Math.cos(pose.yaw)
  for (const longitudinal of [-length / 2, 0, length / 2]) {
    for (const lateral of [-width / 2, 0, width / 2]) {
      if (!accepts(pose.x + sin * longitudinal + cos * lateral, pose.z + cos * longitudinal - sin * lateral)) return false
    }
  }
  return true
}

export function vehicleContains(pose: VehiclePose, x: number, z: number, width: number, length: number, clearance = 0) {
  const dx = x - pose.x
  const dz = z - pose.z
  const sin = Math.sin(pose.yaw)
  const cos = Math.cos(pose.yaw)
  return Math.abs(dx * cos - dz * sin) < width / 2 + clearance &&
    Math.abs(dx * sin + dz * cos) < length / 2 + clearance
}

/** Place the props in a row on clear, paved ground near the default gameplay road. */
export function findRideableParking(
  anchor: VehiclePose, isPaved: (x: number, z: number) => boolean, walkable: (x: number, z: number) => boolean,
  clearOfRoad: (x: number, z: number) => boolean,
) {
  const parked: RideableState[] = []
  const candidates: VehiclePose[] = []
  for (let across = -40; across <= 40; across++) {
    for (let along = -60; along <= 60; along += 2) {
      const x = anchor.x + across * Math.cos(anchor.yaw) + along * Math.sin(anchor.yaw)
      const z = anchor.z - across * Math.sin(anchor.yaw) + along * Math.cos(anchor.yaw)
      candidates.push({ x, z, yaw: anchor.yaw })
    }
  }
  candidates.sort((a, b) => Math.hypot(a.x - anchor.x, a.z - anchor.z) - Math.hypot(b.x - anchor.x, b.z - anchor.z))
  for (const id of rideableKinds) {
    const profile = rideableProfiles[id]
    const position = candidates.find(pose =>
      Math.hypot(pose.x - anchor.x, pose.z - anchor.z) >= 4 &&
      vehicleFootprint(pose, profile.width + 0.6, profile.length + 0.6, (x, z) =>
        isPaved(x, z) && clearOfRoad(x, z) && walkable(x, z) &&
        parked.every(other => !vehicleContains(other, x, z, rideableProfiles[other.id].width, rideableProfiles[other.id].length, 0.85))))
    if (position) parked.push(makeRideable(id, position))
  }
  return parked
}
