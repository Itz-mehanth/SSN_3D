import type { Point } from './campus-scene'

export interface DriveRoad {
  id: string
  lines: Point[][]
}

export interface DriveState {
  x: number
  z: number
  yaw: number
  speed: number
  distance: number
  blocked: boolean
}

type DrivePose = Pick<DriveState, 'x' | 'z' | 'yaw'>
type Polygon = Point[][]
const radius = 0.82

export function insideRing(x: number, z: number, ring: Point[]) {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1]
    const [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) inside = !inside
  }
  return inside
}

function nearEdge(x: number, z: number, ring: Point[], margin = radius) {
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1]
    const [bx, bz] = ring[i]
    const dx = bx - ax
    const dz = bz - az
    const lengthSquared = dx * dx + dz * dz
    if (!lengthSquared) continue
    const at = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lengthSquared))
    if ((x - ax - at * dx) ** 2 + (z - az - at * dz) ** 2 < margin ** 2) return true
  }
  return false
}

export function makeRideHeight(
  layers: { height: number; polygons: Polygon[] }[],
  roads: { lines: Point[][]; widthM: number; height: number }[],
) {
  const surfaces = layers.flatMap(({ height, polygons }) => polygons.map(([outline, ...holes]) => ({
    height, outline, holes,
    bounds: [Math.min(...outline.map(([x]) => x)), Math.min(...outline.map(([, z]) => z)),
      Math.max(...outline.map(([x]) => x)), Math.max(...outline.map(([, z]) => z))],
  }))).sort((a, b) => b.height - a.height)
  return (x: number, z: number) => {
    let height = 0
    for (const road of roads) {
      if (road.height > height && road.lines.some((line) => nearEdge(x, z, line, road.widthM / 2))) {
        height = road.height
      }
    }
    const match = surfaces.find(({ height: y, outline, holes, bounds: [minX, minZ, maxX, maxZ] }) =>
      y > height && x >= minX && x <= maxX && z >= minZ && z <= maxZ
      && insideRing(x, z, outline) && !holes.some((hole) => insideRing(x, z, hole)))
    return match?.height ?? height
  }
}

export function makeDriveArea(boundary: Point[], footprints: Polygon[], trunks: Point[] = []) {
  const buildings = footprints.map(([outline, ...holes]) => ({
    outline, holes,
    bounds: [Math.min(...outline.map(([x]) => x)) - radius, Math.min(...outline.map(([, z]) => z)) - radius,
      Math.max(...outline.map(([x]) => x)) + radius, Math.max(...outline.map(([, z]) => z)) + radius],
  }))
  return ({ x, z, yaw }: DrivePose) => {
    const dx = Math.sin(yaw)
    const dz = Math.cos(yaw)
    for (const offset of [-0.96, 0, 0.96]) {
      const px = x + offset * dx
      const pz = z + offset * dz
      if (!insideRing(px, pz, boundary) || nearEdge(px, pz, boundary)) return false
      if (trunks.some(([tx, tz]) => (px - tx) ** 2 + (pz - tz) ** 2 < 1.04 ** 2)) return false
      if (buildings.some(({ outline, holes, bounds: [minX, minZ, maxX, maxZ] }) =>
        px >= minX && px <= maxX && pz >= minZ && pz <= maxZ
        && (nearEdge(px, pz, outline) || (insideRing(px, pz, outline)
          && !holes.some((hole) => insideRing(px, pz, hole) && !nearEdge(px, pz, hole)))))) return false
    }
    return true
  }
}

export function findDriveSpawn(roads: DriveRoad[], anchor: Point, fits: (pose: DrivePose) => boolean, preferredRoad?: string) {
  let best = Infinity
  let spawn: DriveState | undefined
  for (const road of roads) {
    for (const line of road.lines) {
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]
        const dx = line[i][0] - ax
        const dz = line[i][1] - az
        const length = Math.hypot(dx, dz)
        if (length < 0.001) continue
        const projection = ((anchor[0] - ax) * dx + (anchor[1] - az) * dz) / length
        const inset = Math.min(2, length / 2)
        for (const shift of [0, -3, 3, -8, 8]) {
          const fraction = Math.max(inset, Math.min(length - inset, projection + shift)) / length
          const pose = { x: ax + dx * fraction, z: az + dz * fraction, yaw: Math.atan2(dx, dz) }
          const score = Math.hypot(pose.x - anchor[0], pose.z - anchor[1]) + (preferredRoad && road.id !== preferredRoad ? 70 : 0)
          if (score >= best || !fits(pose)) continue
          best = score
          spawn = { ...pose, speed: 0, distance: 0, blocked: false }
        }
      }
    }
  }
  return spawn
}

const moveToward = (value: number, target: number, amount: number) =>
  value + Math.max(-amount, Math.min(amount, target - value))

export function stepDrive(state: DriveState, delta: number, throttle: number, steering: number, brake: boolean,
  fits: (pose: DrivePose) => boolean) {
  const dt = Math.min(0.05, delta)
  const target = brake ? 0 : throttle > 0 ? 9.5 : throttle < 0 ? -3.5 : 0
  const rate = brake ? 17 : !throttle ? 3.4 : Math.sign(state.speed) !== Math.sign(target) ? 9 : 5.2
  state.speed = moveToward(state.speed, target, rate * dt)
  const travel = state.speed * dt
  if (Math.abs(travel) < 0.00001) return
  const yaw = state.yaw + steering * Math.sign(travel) * dt * Math.min(Math.abs(state.speed) * 0.43, 1.7)
  const heading = (state.yaw + yaw) / 2
  const pose = { yaw, x: state.x + Math.sin(heading) * travel, z: state.z + Math.cos(heading) * travel }
  if (!fits(pose)) {
    state.speed = 0
    state.blocked = true
    return
  }
  Object.assign(state, pose, { distance: state.distance + Math.abs(travel), blocked: false })
}
