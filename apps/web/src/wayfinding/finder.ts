/**
 * Directions over the ground itself. The mapped footpaths stop short of one another in many places,
 * so a route is searched over a grid of the whole campus: it keeps to paving where it can, crosses open
 * ground where it must, and never goes through anything the player could not walk through.
 */
export type Spot = [number, number]
export interface Way { line: Spot[]; width: number; cost: number }
export interface Route {
  points: Spot[]
  length: number
  /** False when nothing walkable leads all the way there; the route then ends as near as it can. */
  reached: boolean
}

const cell = 2
/** Farthest the start or the goal may be from ground that can be stood on. */
const reach = 80

export class Wayfinder {
  private x0: number
  private z0: number
  private nx: number
  private nz: number
  /** 0 not yet looked at, 1 open, 2 shut. */
  private open: Uint8Array
  /** How dear a metre is in each cell: 1 on the best paving. */
  private price: Float32Array

  private fits: (x: number, z: number) => boolean

  constructor(bounds: [Spot, Spot], fits: (x: number, z: number) => boolean, ways: Way[], openGround: number) {
    this.fits = fits
    const [[west, east], [north, south]] = bounds
    this.x0 = west - 40; this.z0 = north - 40
    this.nx = Math.ceil((east + 40 - this.x0) / cell) + 1; this.nz = Math.ceil((south + 40 - this.z0) / cell) + 1
    this.open = new Uint8Array(this.nx * this.nz)
    this.price = new Float32Array(this.nx * this.nz).fill(openGround)
    for (const { line, width, cost } of ways) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, square = dx * dx + dz * dz || 1, half = Math.max(width / 2, cell * 0.75)
      for (let c = this.column(Math.min(ax, bx) - half); c <= this.column(Math.max(ax, bx) + half); c++) for (let r = this.row(Math.min(az, bz) - half); r <= this.row(Math.max(az, bz) + half); r++) {
        if (c < 0 || r < 0 || c >= this.nx || r >= this.nz) continue
        const x = this.x0 + c * cell, z = this.z0 + r * cell, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square))
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= half) { const k = r * this.nx + c; this.price[k] = Math.min(this.price[k], cost) }
      }
    }
  }
  private column(x: number) { return Math.round((x - this.x0) / cell) }
  private row(z: number) { return Math.round((z - this.z0) / cell) }
  private at(k: number): Spot { return [this.x0 + (k % this.nx) * cell, this.z0 + Math.floor(k / this.nx) * cell] }
  private free(k: number) {
    if (!this.open[k]) this.open[k] = this.fits(...this.at(k)) ? 1 : 2
    return this.open[k] === 1
  }
  private priceAt(x: number, z: number) {
    const c = this.column(x), r = this.row(z)
    return c < 0 || r < 0 || c >= this.nx || r >= this.nz ? Infinity : this.price[r * this.nx + c]
  }
  /** The open cell nearest a point, looked for in widening squares. */
  private nearestFree(x: number, z: number) {
    const c = this.column(x), r = this.row(z)
    let best = -1, least = Infinity
    for (let ring = 0; ring <= reach / cell; ring++) {
      if (best >= 0 && (ring - 1) * cell > least) break
      for (let i = -ring; i <= ring; i++) for (const [a, b] of [[c + i, r - ring], [c + i, r + ring], [c - ring, r + i], [c + ring, r + i]]) {
        if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue
        const k = b * this.nx + a, [px, pz] = this.at(k), d = Math.hypot(px - x, pz - z)
        if (d < least && this.free(k)) { best = k; least = d }
      }
    }
    return best < 0 ? null : { k: best, distance: least }
  }
  /** Whether the straight line between two points is walkable all the way, and how much of it is dearer than `worst`. */
  private sight([ax, az]: Spot, [bx, bz]: Spot, worst: number) {
    const length = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(length / 0.5))
    let dear = 0
    for (let i = 0; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps
      if (!this.fits(x, z)) return null
      if (this.priceAt(x, z) > worst) dear += length / steps
    }
    return dear
  }

  route(from: Spot, to: Spot): Route | null {
    const search = this.search(from, to)
    for (;;) { const step = search.next(); if (step.done) return step.value }
  }
  /** The same search, pausing every so often so that the game can draw a frame in between. */
  *search(from: Spot, to: Spot): Generator<undefined, Route | null> {
    const start = this.nearestFree(...from)
    if (!start) return null
    // A place is often inside a building or a basin: arriving means coming as near as the ground allows.
    const near = this.nearestFree(...to), radius = (near?.distance ?? 0) + 4
    const size = this.open.length, cost = new Float32Array(size).fill(Infinity), back = new Int32Array(size).fill(-1), done = new Uint8Array(size)
    const heap = new Heap(), left = (k: number) => { const [x, z] = this.at(k); return Math.hypot(x - to[0], z - to[1]) }
    cost[start.k] = 0; heap.push(start.k, left(start.k))
    let closest = start.k, short = left(start.k), reached = false, looked = 0
    while (heap.size && looked < 150_000) {
      const k = heap.pop()
      if (done[k]) continue
      done[k] = 1; looked++
      if (looked % 64 === 0) yield
      const distance = left(k)
      if (distance < short) { short = distance; closest = k }
      if (distance <= radius) { closest = k; reached = true; break }
      const c = k % this.nx, r = Math.floor(k / this.nx), [x, z] = this.at(k)
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        if (!i && !j) continue
        const a = c + i, b = r + j
        if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue
        const n = b * this.nx + a
        if (done[n] || !this.free(n)) continue
        const step = (i && j ? Math.SQRT2 : 1) * cell, next = cost[k] + step * (this.price[k] + this.price[n]) / 2
        if (next >= cost[n]) continue
        // Thin walls and rails can stand between two open cells.
        if (![0.25, 0.5, 0.75].every((t) => this.fits(x + i * cell * t, z + j * cell * t))) continue
        cost[n] = next; back[n] = k; heap.push(n, next + Math.max(0, left(n) - radius))
      }
    }
    const cells = [closest]
    while (back[cells[0]] >= 0) cells.unshift(back[cells[0]])
    const points = yield* this.straighten(cells)
    let length = 0
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    return { points, length, reached }
  }
  /** Turns the zigzag of grid steps into straight legs, without cutting a corner over worse ground. */
  private *straighten(cells: number[]): Generator<undefined, Spot[]> {
    const points = cells.map((k) => this.at(k)), out: Spot[] = [points[0]]
    let from = 0
    while (from < points.length - 1) {
      const clear = (j: number) => {
        let worst = 0, dearer = 0
        for (let i = from; i <= j; i++) { worst = Math.max(worst, this.price[cells[i]]); if (this.price[cells[i]] > 1.01) dearer++ }
        // A shortcut may use ground as dear as the dearest it replaces, but not for longer.
        const unpaved = this.sight(points[from], points[j], 1.01)
        return unpaved !== null && unpaved <= (worst > 1.01 ? dearer * cell : 0) + 1
      }
      // Look twice as far each time, then halve the gap: a handful of looks, however long the leg.
      let good = from + 1, bad = points.length
      for (let step = 2; bad === points.length && good < points.length - 1; step *= 2) {
        const j = Math.min(points.length - 1, from + step)
        if (clear(j)) good = j
        else bad = j
      }
      while (bad < points.length && bad - good > 1) { const j = (good + bad) >> 1; if (clear(j)) good = j; else bad = j }
      out.push(points[good]); from = good
      yield
    }
    return out
  }
}

/** A binary heap of cells, cheapest first. */
class Heap {
  private items: number[] = []
  private keys: number[] = []
  get size() { return this.items.length }
  push(item: number, key: number) {
    let i = this.items.length
    while (i > 0) { const up = (i - 1) >> 1; if (this.keys[up] <= key) break; this.items[i] = this.items[up]; this.keys[i] = this.keys[up]; i = up }
    this.items[i] = item; this.keys[i] = key
  }
  pop() {
    const top = this.items[0], item = this.items.pop()!, key = this.keys.pop()!
    if (this.items.length) {
      let i = 0
      for (;;) {
        let down = i * 2 + 1
        if (down >= this.items.length) break
        if (down + 1 < this.items.length && this.keys[down + 1] < this.keys[down]) down++
        if (this.keys[down] >= key) break
        this.items[i] = this.items[down]; this.keys[i] = this.keys[down]; i = down
      }
      this.items[i] = item; this.keys[i] = key
    }
    return top
  }
}

/** Where someone stands along a route: the nearest point on it, how far that is, and how far is left. */
export function progress(points: Spot[], x: number, z: number) {
  let off = Infinity, leg = 0, at: Spot = points[0]
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t)
    if (d < off) { off = d; leg = i; at = [ax + dx * t, az + dz * t] }
  }
  if (points.length < 2) off = Math.hypot(x - at[0], z - at[1])
  /** What is still to walk, starting from that nearest point. */
  const rest: Spot[] = [at, ...points.slice(Math.max(1, leg))]
  let left = 0
  for (let i = 1; i < rest.length; i++) left += Math.hypot(rest[i][0] - rest[i - 1][0], rest[i][1] - rest[i - 1][1])
  return { off, rest, left }
}

/** The point a given distance along a line, or its end. */
export function along(line: Spot[], distance: number): { at: Spot; yaw: number } {
  let yaw = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], length = Math.hypot(bx - ax, bz - az)
    if (length) yaw = Math.atan2(bx - ax, bz - az)
    if (distance <= length && length) return { at: [ax + (bx - ax) * distance / length, az + (bz - az) * distance / length], yaw }
    distance -= length
  }
  return { at: line.at(-1)!, yaw }
}
