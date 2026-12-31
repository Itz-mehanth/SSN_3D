import type { Point } from './campus-scene'

export interface DriveRoad {
  id: string
  lines: Point[][]
  widthM?: number
  /** A pale slab walk that a vehicle may use, but where none is left standing. */
  slab?: boolean
}

export interface DriveState {
  x: number
  z: number
  yaw: number
  speed: number
  distance: number
  blocked: boolean
  /** Signed difference between body heading and travel heading, in radians. */
  slipAngle?: number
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

/**
 * Whether a point is on open ground, clear of its edge by the margin. The outlines are long and this is asked
 * very often, so it is settled once for each small square that no edge comes near: such a square is all in or all out.
 */
function indexGround(grounds: Point[][], margin: number) {
  const size = 4, across = size * Math.SQRT1_2, squares = new Map<number, boolean | null>()
  const exact = (x: number, z: number) => grounds.some((ring) => insideRing(x, z, ring) && !nearEdge(x, z, ring, margin))
  return (x: number, z: number) => {
    const i = Math.floor(x / size), j = Math.floor(z / size), key = i * 65536 + j
    let whole = squares.get(key)
    if (whole === undefined) {
      const cx = (i + 0.5) * size, cz = (j + 0.5) * size
      whole = grounds.some((ring) => nearEdge(cx, cz, ring, margin + across)) ? null : grounds.some((ring) => insideRing(cx, cz, ring))
      squares.set(key, whole)
    }
    return whole ?? exact(x, z)
  }
}

function indexTrunks(trunks: Point[], clearance: number) {
  const cellSize = 8
  const cells = new Map<string, Point[]>()
  for (const trunk of trunks) {
    const [x,z] = trunk
    const key = `${Math.floor(x/cellSize)},${Math.floor(z/cellSize)}`
    const cell = cells.get(key)
    if (cell) cell.push(trunk)
    else cells.set(key, [trunk])
  }
  return (x: number, z: number) => {
    for (let cx = Math.floor((x-clearance)/cellSize); cx <= Math.floor((x+clearance)/cellSize); cx++) {
      for (let cz = Math.floor((z-clearance)/cellSize); cz <= Math.floor((z+clearance)/cellSize); cz++) {
        if (cells.get(`${cx},${cz}`)?.some(([tx,tz]) => (x-tx)**2 + (z-tz)**2 < clearance**2)) return true
      }
    }
    return false
  }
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

export function makeDriveArea(boundary: Point[], footprints: Polygon[], trunks: Point[] = [], beyond: Point[][] = []) {
  const hitsTrunk = indexTrunks(trunks, 1.04), onGround = indexGround([boundary, ...beyond], radius)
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
      if (!onGround(px, pz)) return false
      if (hitsTrunk(px, pz)) return false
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
    if (road.slab) continue
    const maxOffset = road.widthM ? Math.max(0, road.widthM / 2 - 1.2) : 0
    const laterals = [0]
    for (const step of [2.3, 4.0, 5.6]) {
      if (step <= maxOffset) laterals.push(step, -step)
    }
    for (const line of road.lines) {
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]
        const dx = line[i][0] - ax
        const dz = line[i][1] - az
        const length = Math.hypot(dx, dz)
        if (length < 0.001) continue
        const projection = ((anchor[0] - ax) * dx + (anchor[1] - az) * dz) / length
        const inset = Math.min(2, length / 2)
        const nx = -dz / length
        const nz = dx / length
        const yaw = Math.atan2(dx, dz)
        for (const shift of [0, -3, 3, -8, 8]) {
          const fraction = Math.max(inset, Math.min(length - inset, projection + shift)) / length
          const cx = ax + dx * fraction
          const cz = az + dz * fraction
          for (const lateral of laterals) {
            // Traffic keeps left, so on the far side of a divided road the car faces the other way.
            const pose = { x: cx + nx * lateral, z: cz + nz * lateral, yaw: lateral > 0 ? yaw + Math.PI : yaw }
            const score = Math.hypot(pose.x - anchor[0], pose.z - anchor[1]) + (lateral ? 2.5 : 0) + (preferredRoad && road.id !== preferredRoad ? 70 : 0)
            if (score >= best || !fits(pose)) continue
            best = score
            spawn = { ...pose, speed: 0, distance: 0, blocked: false }
          }
        }
      }
    }
  }
  return spawn
}

const moveToward = (value: number, target: number, amount: number) =>
  value + Math.max(-amount, Math.min(amount, target - value))

/** Everyone arrives at the same place, so there are places to start all along the road there,
 * up to anything on it that would leave a car stuck, such as the main gate. */
export function driveStarts(roads: DriveRoad[], exact: DriveState, fits: (pose: DrivePose) => boolean) {
  const found: (DriveState & { along: number; roomy: boolean })[] = []
  // Room to drive off ahead, and for the camera behind.
  const clear = (pose: DrivePose) => [-8, -6, -4, -2, 2, 4, 6, 8].every(ahead => fits({ ...pose, x: pose.x + Math.sin(pose.yaw) * ahead, z: pose.z + Math.cos(pose.yaw) * ahead }))
  let from = -Infinity, to = Infinity
  for (let along = -56; along <= 56; along += 7) {
    const near = along ? findDriveSpawn(roads, [exact.x + Math.sin(exact.yaw) * along, exact.z + Math.cos(exact.yaw) * along], fits) : exact
    if (!near || Math.hypot(near.x - exact.x, near.z - exact.z) > Math.abs(along) + 9) continue
    const yaw = Math.cos(near.yaw - exact.yaw) < 0 ? near.yaw + Math.PI : near.yaw
    // Park towards the left kerb, where the road is wide enough, so traffic can get past.
    const pose = [2.1, 1.5, 0.9, 0].map(left => ({ ...near, yaw, x: near.x + Math.cos(yaw) * left, z: near.z - Math.sin(yaw) * left })).find(fits)
    if (!pose) continue
    const roomy = clear(pose)
    if (!roomy) { if (along < 0) from = along; else to = Math.min(to, along) }
    if (found.every(other => Math.hypot(other.x - pose.x, other.z - pose.z) > 5.5)) found.push({ ...pose, along, roomy })
  }
  const usable = found.filter(({ along, roomy }) => roomy && along > from && along < to)
  // Too few would put people on top of each other, so then a tight spot is better.
  const starts = (usable.length >= 3 ? usable : found).map(({ along, roomy, ...pose }) => pose)
  return starts.length ? starts : [exact]
}

/** A clear spot within a couple of steps of a doorway, so people who pick the same place do not stand inside each other. */
export function arriveNear([x, z]: Point, fits: (x: number, z: number) => boolean, random = Math.random): Point {
  for (let i = 0; i < 12; i++) {
    const angle = random() * Math.PI * 2, reach = Math.sqrt(random()) * 2, dx = Math.sin(angle) * reach, dz = Math.cos(angle) * reach
    if (fits(x + dx / 2, z + dz / 2) && fits(x + dx, z + dz)) return [x + dx, z + dz]
  }
  return [x, z]
}

export function stepDrive(state: DriveState, delta: number, throttle: number, steering: number, brake: boolean,
  fits: (pose: DrivePose) => boolean, handbrake = false, tune: { top: number; power: number; steer: number } = { top: 9.5, power: 1, steer: 1 }) {
  const dt = Math.min(0.05, Math.max(0, delta))
  const pedal = Math.max(-1, Math.min(1, throttle))
  const target = brake || handbrake ? 0 : pedal >= 0 ? tune.top * pedal : 3.5 * pedal
  const reversing = state.speed * target < 0
  const accelerating = Math.abs(target) > Math.abs(state.speed)
  const rate = brake ? 17 : handbrake ? 5 : reversing ? 12 : !accelerating ? 3.4 : pedal > 0 ? (10.4 - 4 * Math.min(1, Math.abs(state.speed) / 9.5)) * tune.power * Math.max(0.28, 1 - 0.72 * (Math.abs(state.speed) / tune.top) ** 2 * Number(tune.top > 9.5)) : 5.2
  state.speed = moveToward(state.speed, target, rate * dt)
  const travel = state.speed * dt
  if (Math.abs(travel) < 0.00001) { state.slipAngle = 0; return }
  const steer = Math.max(-1, Math.min(1, steering))
  const speed = Math.abs(state.speed)
  const steeringRate = Math.min(speed * 0.43, 1.7) / (1 + 0.85 * (speed / 9.5) ** 2) * tune.steer
  const yaw = state.yaw + steer * Math.sign(travel) * dt * steeringRate * (handbrake && speed > 3 ? 1.3 : 1)
  // Arcade tire model: turning creates a bounded lag in travel direction.
  // Grip recovers exponentially when steering is released or speed falls.
  const drifting = handbrake && speed > 3
  const grip = drifting ? 2.2 : brake ? 3.5 : 9
  const slipLimit = drifting ? 0.61 : brake ? 0.42 : 0.16
  const previousSlip = state.slipAngle ?? 0
  const slip = speed < 0.5 ? 0 : Math.max(-slipLimit, Math.min(slipLimit,
    (previousSlip - (yaw - state.yaw)) * Math.exp(-grip * dt)))
  const heading = (state.yaw + yaw) / 2 + (previousSlip + slip) / 2
  const pose = { yaw, x: state.x + Math.sin(heading) * travel, z: state.z + Math.cos(heading) * travel }
  if (!fits(pose)) {
    state.speed = 0
    state.blocked = true
    state.slipAngle = 0
    return
  }
  Object.assign(state, pose, { distance: state.distance + Math.abs(travel), blocked: false, slipAngle: slip })
}

/** Pedestrian clearance uses a single circular footprint rather than the car's three probes. */
export function makeWalkArea(boundary: Point[], footprints: Polygon[], trunks: Point[] = [], beyond: Point[][] = []) {
  const margin = 0.32
  const hitsTrunk = indexTrunks(trunks, 0.55)
  // Outline and holes are split here, once: this test runs far too often to take them apart each time.
  const solids = footprints.map(([outline, ...holes]) => { const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z); return { outline, holes, bounds: [Math.min(...xs) - margin, Math.min(...zs) - margin, Math.max(...xs) + margin, Math.max(...zs) + margin] } })
  // `beyond` holds overlapping pieces of open ground outside the wall, such as the highway verge.
  const onGround = indexGround([boundary, ...beyond], margin)
  return (x: number, z: number) => onGround(x, z)
    && !hitsTrunk(x, z)
    && !solids.some(({ outline, holes, bounds: [minX, minZ, maxX, maxZ] }) => x > minX && x < maxX && z > minZ && z < maxZ && (nearEdge(x, z, outline, margin)
      || (insideRing(x, z, outline) && !holes.some(hole => insideRing(x, z, hole) && !nearEdge(x, z, hole, margin)))))
}
export interface WalkState { x: number; z: number; yaw: number; speed: number }
export function stepWalk(state: WalkState, delta: number, forward: number, lateral: number,
  cameraYaw: number, sprint: boolean, fits: (x: number, z: number) => boolean) {
  const dt = Math.min(0.05, Math.max(0, delta))
  if (!dt) return
  const length = Math.hypot(forward, lateral)
  const targetSpeed = (sprint ? 5.2 : 1.8) * Math.min(1, length)
  const rate = targetSpeed > state.speed ? 12 : 18
  const speed = state.speed + Math.max(-rate * dt, Math.min(rate * dt, targetSpeed - state.speed))
  if (length > 0.001) {
    const dx = Math.sin(cameraYaw) * forward + Math.cos(cameraYaw) * lateral
    const dz = Math.cos(cameraYaw) * forward - Math.sin(cameraYaw) * lateral
    const desiredYaw = Math.atan2(dx, dz)
    const difference = Math.atan2(Math.sin(desiredYaw - state.yaw), Math.cos(desiredYaw - state.yaw))
    state.yaw += Math.max(-16 * dt, Math.min(16 * dt, difference))
  }
  if (speed < 0.01) { state.speed = 0; return }
  const dx = Math.sin(state.yaw), dz = Math.cos(state.yaw)
  const x = state.x + dx * speed * dt
  const z = state.z + dz * speed * dt
  state.speed = 0
  if (fits(x, z)) { state.x = x; state.z = z; state.speed = speed; return }
  if (fits(x, state.z)) { state.x = x; state.speed = Math.abs(dx) * speed }
  else if (fits(state.x, z)) { state.z = z; state.speed = Math.abs(dz) * speed }
}

/** A bench without a back can be sat on from either side: whoever comes from behind sits facing the way they came. */
export const facingFrom = <T extends { x: number; z: number; yaw: number; backless?: boolean }>(seat: T, from: { x: number; z: number }): T =>
  seat.backless && (from.x - seat.x) * Math.sin(seat.yaw) + (from.z - seat.z) * Math.cos(seat.yaw) < 0 ? { ...seat, yaw: seat.yaw + Math.PI } : seat

/**
 * The way to a chair: around the furniture to clear ground beside or in front of the seat, never through the chair or its table.
 * Where the furniture stands too close for that, the clear ground nearest the seat. The last point is where people turn, sit down from, and stand up to.
 */
export function wayToSeat(from: { x: number; z: number }, seat: { x: number; z: number; yaw: number }, free: (x: number, z: number) => boolean): Point[] {
  const c = Math.cos(seat.yaw), s = Math.sin(seat.yaw), size = 0.16, half = 11
  const beside: Point[] = [-1, 1].flatMap((side) => {
    for (let out = 0.56; out < 1; out += 0.04) { const x = seat.x + side * out * c + 0.25 * s, z = seat.z - side * out * s + 0.25 * c; if (free(x, z)) return [[x, z] as Point] }
    return []
  })
  for (let out = 0.5; out < 0.9; out += 0.04) { const x = seat.x + out * s, z = seat.z + out * c; if (free(x, z)) { beside.push([x, z]); break } }
  const straight = ([ax, az]: Point, [bx, bz]: Point) => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.04)
    for (let i = 1; i <= steps; i++) if (!free(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps)) return false
    return true
  }
  const start: Point = [from.x, from.z], at = (i: number, j: number): Point => [from.x + i * size, from.z + j * size]
  const known = new Map<string, boolean>(), clear = (i: number, j: number) => {
    const key = `${i},${j}`
    if (!known.has(key)) known.set(key, free(...at(i, j)))
    return known.get(key)!
  }
  // Steps outwards over a small grid laid on the starting point, then keeps only the corners of the way it finds.
  const search = (ends: Point[]) => {
    const came = new Map<string, string>([['0,0', '']])
    const cost = new Map([['0,0', 0]]), open: [number, number][] = [[0, 0]]
    let best: Point[] = [], shortest = Infinity
    while (open.length) {
      open.sort((a, b) => cost.get(b.join())! - cost.get(a.join())!)
      const [i, j] = open.pop()!, key = `${i},${j}`, here = at(i, j), spent = cost.get(key)!
      if (spent >= shortest) break
      for (const end of ends) {
        const total = spent + Math.hypot(end[0] - here[0], end[1] - here[1])
        if (total < shortest && straight(end, here)) {
          const way = [end]
          for (let k = key; k !== '0,0'; k = came.get(k)!) way.unshift(at(...(k.split(',').map(Number) as [number, number])))
          shortest = total; best = way
        }
      }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ni = i + di, nj = j + dj, next = `${ni},${nj}`, total = spent + Math.hypot(di, dj) * size
        if (Math.max(Math.abs(ni), Math.abs(nj)) > half || total >= (cost.get(next) ?? Infinity) || !clear(ni, nj)) continue
        if (!cost.has(next)) open.push([ni, nj])
        cost.set(next, total); came.set(next, key)
      }
    }
    return best
  }
  let best = search(beside)
  if (!best.length) {
    // Too tight for that: the nearest clear ground round the seat, rather its front than its back.
    const spots: { at: Point; cost: number }[] = []
    for (let k = 0; k < 24; k++) for (let out = 0.5; out < 1.1; out += 0.05) {
      const a = k * Math.PI / 12, x = seat.x + Math.sin(seat.yaw + a) * out, z = seat.z + Math.cos(seat.yaw + a) * out
      if (free(x, z)) { spots.push({ at: [x, z], cost: out - Math.cos(a) * 0.1 }); break }
    }
    spots.sort((a, b) => a.cost - b.cost)
    for (const spot of spots) if ((best = search([spot.at])).length) break
  }
  const way: Point[] = []
  for (let from = start, k = 0; k < best.length;) {
    let far = k
    for (let n = best.length - 1; n > k; n--) if (straight(from, best[n])) { far = n; break }
    way.push(from = best[far]); k = far + 1
  }
  return way
}

/** Walks to the chair and turns to face the way it does. True once ready to sit down. */
export function stepToSeat(walker: WalkState, sat: { way: Point[]; seat: { yaw: number } }, delta: number) {
  const dt = Math.min(0.05, Math.max(0, delta)), turn = (to: number, rate: number) => {
    const left = Math.atan2(Math.sin(to - walker.yaw), Math.cos(to - walker.yaw))
    walker.yaw += Math.max(-rate * dt, Math.min(rate * dt, left))
    return Math.abs(left) <= rate * dt
  }
  if (sat.way.length) {
    const [x, z] = sat.way[0], dx = x - walker.x, dz = z - walker.z, left = Math.hypot(dx, dz), go = 1.5 * dt
    if (left > 0.15) turn(Math.atan2(dx, dz), 12)
    walker.speed = 1.5
    if (left <= go) { walker.x = x; walker.z = z; sat.way.shift() } else { walker.x += dx / left * go; walker.z += dz / left * go }
    return false
  }
  if (turn(sat.seat.yaw, 7)) { walker.yaw = sat.seat.yaw; walker.speed = 0; return true }
  walker.speed = 0.5
  return false
}

/** Moving gets someone off their chair, but not the push that walked them up to it: that has to be let go first. */
export function wantsUp(sat: { t: number; rested: boolean }, pushing: boolean) {
  if (!pushing) sat.rested = true
  return pushing && sat.rested && (sat.t === 1 || sat.t === 0)
}

/** Which movement the body plays. The pose places the hips, hands and feet of anyone seated, so the back only has to stay calm, or lean to the handlebar. */
export function bodyClip(p: { ride?: { id: string }; seated?: boolean; airborne?: boolean; speed: number }, sitting: boolean, running: boolean) {
  if (p.ride) return p.ride.id === 'bicycle' || p.ride.id === 'motorcycle' ? 'crouch' : 'idle'
  if (p.seated || sitting) return 'crouch'
  if (p.airborne) return 'jump'
  return running ? 'run' : p.speed > 0.15 ? 'walk' : 'idle'
}
