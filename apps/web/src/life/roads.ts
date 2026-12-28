import type { CampusData, Point } from '../campus-scene'

export interface RoadNode { x: number; z: number; links: { to: number; length: number; width: number; /** A walk, not a road: people keep to its paving. */ walk?: boolean }[] }
export interface Track { points: Float32Array; at: Float32Array; limit: Float32Array; length: number; end: number; before: number }

/** The mapped roads as a graph. OpenStreetMap ways share vertices at junctions, so equal points are one node. */
export class Roads {
  nodes: RoadNode[] = []
  constructor(data: CampusData, kinds: ('road' | 'path')[] = ['road']) {
    const index = new Map<string, number>(), id = ([x, z]: Point) => {
      const key = `${x.toFixed(1)},${z.toFixed(1)}`
      let i = index.get(key)
      if (i === undefined) { i = this.nodes.length; index.set(key, i); this.nodes.push({ x, z, links: [] }) }
      return i
    }
    for (const route of data.routes) if (kinds.includes(route.kind)) for (const line of route.lines) for (let i = 1; i < line.length; i++) {
      const a = id(line[i - 1]), b = id(line[i])
      if (a === b || this.nodes[a].links.some((l) => l.to === b)) continue
      const length = Math.hypot(this.nodes[a].x - this.nodes[b].x, this.nodes[a].z - this.nodes[b].z), width = route.widthM
      const walk = route.kind === 'path'; this.nodes[a].links.push({ to: b, length, width, walk }); this.nodes[b].links.push({ to: a, length, width, walk })
    }
  }
  /** Closest point on any road, with the nodes at either end. */
  nearest(x: number, z: number) {
    let best = { x: 0, z: 0, a: 0, b: 0, width: 4, distance: Infinity }
    this.nodes.forEach((n, a) => n.links.forEach((l) => {
      if (l.to < a) return
      const m = this.nodes[l.to], dx = m.x - n.x, dz = m.z - n.z, t = Math.max(0, Math.min(1, ((x - n.x) * dx + (z - n.z) * dz) / (l.length ** 2)))
      const px = n.x + dx * t, pz = n.z + dz * t, distance = Math.hypot(px - x, pz - z)
      if (distance < best.distance) best = { x: px, z: pz, a, b: l.to, width: l.width, distance }
    }))
    return best
  }
  /** Shortest list of nodes; `avoid` is the node just left, so nobody turns round in the road. */
  route(from: number, to: number, avoid = -1, minWidth = 0) {
    const cost = new Map([[from, 0]]), previous = new Map<number, number>(), open = new Set([from]), done = new Set<number>()
    const goal = this.nodes[to], guess = (i: number) => Math.hypot(this.nodes[i].x - goal.x, this.nodes[i].z - goal.z)
    while (open.size) {
      let at = -1, least = Infinity
      for (const i of open) { const f = cost.get(i)! + guess(i); if (f < least) { least = f; at = i } }
      if (at === to) { const path = [to]; while (previous.has(path[0])) path.unshift(previous.get(path[0])!); return path }
      open.delete(at); done.add(at)
      for (const l of this.nodes[at].links) {
        if (done.has(l.to) || (at === from && l.to === avoid) || l.width < minWidth) continue
        const next = cost.get(at)! + l.length
        if (next < (cost.get(l.to) ?? Infinity)) { cost.set(l.to, next); previous.set(l.to, at); open.add(l.to) }
      }
    }
    return null
  }
  lengthOf(path: number[]) { let sum = 0; for (let i = 1; i < path.length; i++) sum += Math.hypot(this.nodes[path[i]].x - this.nodes[path[i - 1]].x, this.nodes[path[i]].z - this.nodes[path[i - 1]].z); return sum }

  /** A smooth left-hand lane along a route, with a comfortable speed worked out for every bend. */
  track(path: number[], lead?: Point): Track | null {
    if (path.length < 2) return null
    const raw: Point[] = []
    const lane = (w: number) => w >= 14 ? 4.6 : w >= 7 ? 2 : 0.95
    for (let i = 0; i < path.length; i++) {
      const p = this.nodes[path[i]], a = this.nodes[path[Math.max(0, i - 1)]], b = this.nodes[path[Math.min(path.length - 1, i + 1)]]
      const inn = i ? this.unit(a, p) : this.unit(p, b), out = i < path.length - 1 ? this.unit(p, b) : inn
      const wi = i ? this.width(path[i - 1], path[i]) : this.width(path[i], path[i + 1]), wo = i < path.length - 1 ? this.width(path[i], path[i + 1]) : wi
      const bend = inn[0] * out[0] + inn[1] * out[1]
      // Left of travel is (dz, -dx) with +Z south and +X east.
      if (bend < 0.5) { const back = Math.min(5, Math.hypot(p.x - a.x, p.z - a.z) * 0.4), on = Math.min(5, Math.hypot(p.x - b.x, p.z - b.z) * 0.4); raw.push([p.x - inn[0] * back + inn[1] * lane(wi), p.z - inn[1] * back - inn[0] * lane(wi)], [p.x + out[0] * on + out[1] * lane(wo), p.z + out[1] * on - out[0] * lane(wo)]) }
      else { const o = (lane(wi) + lane(wo)) / 2, nx = inn[1] + out[1], nz = -inn[0] - out[0], l = Math.hypot(nx, nz) || 1; raw.push([p.x + nx / l * o, p.z + nz / l * o]) }
    }
    if (lead) raw[0] = lead
    let line = raw
    for (let pass = 0; pass < 3; pass++) { const next: Point[] = [line[0]]; for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i]; next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]) } next.push(line.at(-1)!); line = next }
    const even: number[] = [...line[0]]; let carry = 0; const gap = 1.5
    for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], d = Math.hypot(bx - ax, bz - az); let t = gap - carry; while (t <= d) { even.push(ax + (bx - ax) * t / d, az + (bz - az) * t / d); t += gap } carry = d - (t - gap) }
    const n = even.length / 2
    if (n < 5) return null
    const points = new Float32Array(even), at = new Float32Array(n), limit = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      at[i] = i * gap
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), h0 = Math.atan2(points[i * 2] - points[a * 2], points[i * 2 + 1] - points[a * 2 + 1]), h1 = Math.atan2(points[b * 2] - points[i * 2], points[b * 2 + 1] - points[i * 2 + 1])
      const turn = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))) / (gap * 2)
      limit[i] = i > 1 && i < n - 2 ? Math.max(2.4, Math.min(30, Math.sqrt(2.6 / Math.max(turn, 1e-4)))) : 30
    }
    for (let i = n - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * 2.4 * gap))
    return { points, at, limit, length: (n - 1) * gap, end: path.at(-1)!, before: path.at(-2)! }
  }
  private unit(a: RoadNode, b: RoadNode): Point { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l] }
  private width(a: number, b: number) { return this.nodes[a].links.find((l) => l.to === b)?.width ?? 4 }
}
export const onTrack = (t: Track, distance: number): Point => { const f = Math.max(0, Math.min(t.at.length - 1.001, distance / 1.5)), i = Math.floor(f), k = f - i; return [t.points[i * 2] * (1 - k) + t.points[i * 2 + 2] * k, t.points[i * 2 + 1] * (1 - k) + t.points[i * 2 + 3] * k] }
