import type { Point } from './campus-scene'

export interface DriveRoad {
  id: string
  lines: Point[][]
}
export type Turn = 'left' | 'right'
type Node = { point: Point; neighbors: Set<Node> }
export interface DriveState { from: Node; to: Node; offset: number; speed: number; distance: number; ended: boolean }

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])

export function makeDriveSpawn(roads: DriveRoad[], anchor: Point, preferredRoad: string) {
  const nodes = new Map<string, Node>()
  const getNode = (point: Point) => {
    const key = point.join(',')
    let node = nodes.get(key)
    if (!node) {
      node = { point, neighbors: new Set() }
      nodes.set(key, node)
    }
    return node
  }
  let closest = Infinity
  let fallback = Infinity
  let spawn: DriveState | undefined
  let fallbackSpawn: DriveState | undefined
  for (const road of roads) {
    for (const line of road.lines) {
      for (let i = 1; i < line.length; i++) {
        const from = getNode(line[i - 1])
        const to = getNode(line[i])
        const length = distance(from.point, to.point)
        if (length < 0.001) continue
        from.neighbors.add(to)
        to.neighbors.add(from)
        const [x0, z0] = from.point
        const dx = to.point[0] - x0
        const dz = to.point[1] - z0
        const inset = Math.min(2, length / 2)
        const projection = ((anchor[0] - x0) * dx + (anchor[1] - z0) * dz) / length
        const offset = Math.max(inset, Math.min(length - inset, projection))
        const separation = distance(anchor, [x0 + dx * offset / length, z0 + dz * offset / length])
        const state = { from, to, offset, speed: 0, distance: 0, ended: false }
        if (road.id === preferredRoad && separation < closest) {
          closest = separation
          spawn = state
        }
        if (separation < fallback) {
          fallback = separation
          fallbackSpawn = state
        }
      }
    }
  }
  return spawn ?? fallbackSpawn
}

export function carPose({ from, to, offset }: DriveState) {
  const dx = to.point[0] - from.point[0]
  const dz = to.point[1] - from.point[1]
  const fraction = offset / Math.hypot(dx, dz)
  return {
    x: from.point[0] + dx * fraction, z: from.point[1] + dz * fraction,
    yaw: Math.atan2(dx, dz),
  }
}

function chooseExit(previous: Node, junction: Node, turn: Turn | null) {
  const ix = junction.point[0] - previous.point[0]
  const iz = junction.point[1] - previous.point[1]
  const exits = [...junction.neighbors].filter((node) => node !== previous).map((node) => {
    const dx = node.point[0] - junction.point[0]
    const dz = node.point[1] - junction.point[1]
    return { node, angle: Math.atan2(ix * dz - iz * dx, ix * dx + iz * dz) }
  })
  const straight = exits.reduce<(typeof exits)[number] | undefined>((best, next) =>
    !best || Math.abs(next.angle) < Math.abs(best.angle) ? next : best, undefined)
  const requested = exits.reduce<(typeof exits)[number] | undefined>((best, next) => {
    const side = turn === 'left' ? next.angle : -next.angle
    const current = best ? (turn === 'left' ? best.angle : -best.angle) : 0.13
    return side > current ? next : best
  }, undefined)
  return { exit: turn && exits.length > 1 && requested ? requested.node : straight?.node, junction: exits.length > 1 }
}

export function stepDrive(state: DriveState, delta: number, throttle: number, brake: boolean, turn: Turn | null) {
  const dt = Math.min(0.05, delta)
  const target = brake ? 0 : throttle > 0 ? 9.5 : throttle < 0 ? -3 : 0
  const rate = brake ? 16 : target === 0 ? 4 : Math.sign(state.speed) !== Math.sign(target) ? 8 : 4.8
  state.speed += Math.max(-rate * dt, Math.min(rate * dt, target - state.speed))
  let remaining = state.speed * dt
  state.ended = false

  while (Math.abs(remaining) > 0.00001) {
    const length = distance(state.from.point, state.to.point)
    const forward = remaining > 0
    const travel = Math.min(Math.abs(remaining), forward ? length - state.offset : state.offset)
    const signed = forward ? travel : -travel
    state.offset += signed
    state.distance += travel
    remaining -= signed
    if (Math.abs(remaining) <= 0.00001) break

    const junction = forward ? state.to : state.from
    const { exit, junction: branch } = chooseExit(forward ? state.from : state.to, junction, turn)
    if (!exit) {
      state.speed = 0
      state.ended = true
      break
    }
    if (branch) turn = null
    if (forward) {
      state.from = junction
      state.to = exit
      state.offset = 0
    } else {
      state.from = exit
      state.to = junction
      state.offset = distance(exit.point, junction.point)
    }
  }
  return turn
}
