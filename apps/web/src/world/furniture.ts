import type { LowObstacle } from '../low-obstacles.ts'
import { ShapeUtils, Vector2 } from 'three'
import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher.ts'

/**
 * Street furniture: where every lamp, bench, bin, sign and crossing stands, and what it looks like.
 * Placement is plain arithmetic on the mapped roads and paths, so tests can check it without a browser.
 */
export type P2 = [number, number]
type Polygon = P2[][]


export interface Site {
  data: {
    routes: { id: string; kind: string; widthM: number; lines: number[][][] }[]
    areas: { id?: string; category?: string; polygons: number[][][][] }[]
    landmarks: { id: string; name: string; position: number[] }[]
    scenicSpots: { id: string; name: string; position: number[]; model?: { collisions?: number[][][]; envelope: number[][] } }[]
    dividedRoad?: { median: number[][][][]; sidewalk: number[][][][] }
    landscape: {
      surfaces: { kind: string; polygons: number[][][][] }[]
      park: { id: string; name: string; position: number[]; paths: number[][][][]; medians?: number[][][][]; estimatedPaths?: number[][][] }
      fountainSouthPath?: { start: number[]; end: number[]; widthM: number }
      cdcPergola?: { start: number[]; end: number[]; widthM: number }
      corridorProps?: { signs: { id: string; label: string; position: number[]; yaw: number }[]; benches: { id: string; position: number[]; yaw: number }[] }
    }
  }
  world: { amenities?: { unpaved?: string[]; lanes?: string[] };
    roads: Polygon[]; paths: Polygon[]
    buildings: { id: string; style: string; floors: number; name?: string; polygons: Polygon[] }[]
    species: string[]
    theatre: { center: P2; radius: number }
    busBay: { from: P2; to: P2 }
  }
  /** Six numbers a plant, as packed by build-world.mjs. */
  forest: ArrayLike<number>
}
export interface Rules {
  spacing: { roadLamp: number; pathLamp: number; pathBench: number; orbitLamp: number; orbitBench: number; walkBench: number; binEveryBench: number; manhole: number; grating: number }
  /** Areas where no bench may stand. */
  noBenches?: string[]
  signposts: { id: string; near: number[]; to: string[] }[]
  water: string[]; cameras: number[][]; breakers: number[][]
}

export type Kind = 'lamp' | 'bench' | 'bins' | 'signpost' | 'board' | 'nameboard' | 'water' | 'cycles' | 'hydrant' | 'camera' | 'bollard' | 'manhole' | 'grating' | 'chamber'
/** `yaw` turns local +Z, the front of the piece, except for lamps, whose arm reaches along local +X. */
export interface Piece { id: string; kind: Kind; x: number; z: number; yaw: number; tall?: boolean; text?: string; /** For a sewer chamber: how far it stands from the wall, and the cover it drains to. */ out?: number; main?: P2; fingers?: { text: string; x: number; z: number }[] }
/** Paint and humps laid across a road: `ux, uz` runs along the road and `spans` are the stretches of asphalt it crosses. */
export interface Crossing { id: string; kind: 'zebra' | 'breaker'; x: number; z: number; ux: number; uz: number; spans: P2[] }
export interface StreetPlan { pieces: Piece[]; crossings: Crossing[]; ground: Ground }

// ------------------------------------------------------------------ what is where

/** Filled outlines that answer "is this point inside?" and "is an edge this near?" without looking at every one. */
export class Area {
  private bands = new Map<number, number[]>()
  private cells = new Map<number, number[]>()
  constructor(polygons: number[][][][]) {
    polygons.forEach((polygon, id) => {
      for (const ring of polygon) for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az)
        if (!l) continue
        for (let b = Math.floor(Math.min(az, bz) / 4); b <= Math.floor(Math.max(az, bz) / 4); b++) push(this.bands, b, [id, ax, az, bx, bz])
        const seen = new Set<number>()
        for (let s = 0, n = Math.ceil(l / 1.5); s <= n; s++) seen.add(cell(ax + (bx - ax) * s / n, az + (bz - az) * s / n))
        for (const c of seen) push(this.cells, c, [id, ax, az, bx, bz])
      }
    })
  }
  inside(x: number, z: number) {
    const edges = this.bands.get(Math.floor(z / 4))
    if (!edges) return false
    for (let i = 0, id = -1, hit = false; i <= edges.length; i += 5) {
      if (edges[i] !== id) { if (hit) return true; id = edges[i]; hit = false }
      const az = edges[i + 2], bz = edges[i + 4]
      if (az > z !== bz > z && x < edges[i + 1] + (z - az) * (edges[i + 3] - edges[i + 1]) / (bz - az)) hit = !hit
    }
    return false
  }
  /** Whether the point is outside every outline and at least `r` from its edge. Meant for `r` of a few metres. */
  clear(x: number, z: number, r: number) {
    if (this.inside(x, z)) return false
    // Edges are filed every 1.5 m, so one cell more than the radius catches all of them.
    for (let i = Math.floor((x - r - 1) / 4); i <= Math.floor((x + r + 1) / 4); i++) for (let j = Math.floor((z - r - 1) / 4); j <= Math.floor((z + r + 1) / 4); j++) {
      const edges = this.cells.get(i * 4096 + j)
      if (edges) for (let e = 0; e < edges.length; e += 5) if (away(x, z, edges[e + 1], edges[e + 2], edges[e + 3], edges[e + 4]) < r) return false
    }
    return true
  }
}
const cell = (x: number, z: number) => Math.floor(x / 4) * 4096 + Math.floor(z / 4)
function push(map: Map<number, number[]>, key: number, values: number[]) { const list = map.get(key); if (list) list.push(...values); else map.set(key, values) }
function away(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}
const circle = ([x, z]: number[], r: number): Polygon => [Array.from({ length: 48 }, (_, i): P2 => [x + Math.cos(i / 24 * Math.PI) * r, z + Math.sin(i / 24 * Math.PI) * r])]

const bushes = ['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad']
/** Outer edge of the kerb round the red walk at the clock tower; landmarks.ts draws it. */
export const towerWalk = 40.05

export class Ground {
  readonly road: Area
  readonly walk: Area
  readonly building: Area
  /** Places with a use of their own: pitches, medians, the theatre, the fountain, the gate and the bus stand. */
  readonly kept: Area
  private plants = new Map<number, number[]>()
  constructor({ data, world, forest }: Site) {
    const { landscape } = data, surface = (kinds: string[]) => landscape.surfaces.filter((s) => kinds.includes(s.kind)).flatMap((s) => s.polygons)
    const spot = (id: string) => data.scenicSpots.find((s) => s.id === id), tower = spot('clock-tower'), fountain = spot('water-fountain')
    this.road = new Area([...world.roads, ...surface(['asphalt'])])
    this.walk = new Area([...world.paths, ...surface(['paving', 'grooved']), ...landscape.park.paths, ...(data.dividedRoad?.sidewalk ?? []), ...(tower ? [circle(tower.position, towerWalk)] : [])])
    this.building = new Area([...world.buildings.flatMap((b) => b.polygons), ...data.scenicSpots.filter((s) => s.id === 'central-library' || s.id === 'metro-cafe').flatMap((s) => (s.model?.collisions ?? (s.model ? [s.model.envelope] : [])).map((r) => [r]))])
    const { from, to } = world.busBay, gate = spot('main-entrance')
    this.kept = new Area([...(data.dividedRoad?.median ?? []), ...(landscape.park.medians ?? []), circle(world.theatre.center, world.theatre.radius + 1), ...(fountain ? [circle(fountain.position, 14.2)] : []), ...(gate ? [circle(gate.position, 21)] : []),
      ...data.areas.filter((a) => a.category === 'pitch' || a.category === 'water').flatMap((a) => a.polygons),
      [[[from[0] - 8, to[1] - 4], [to[0] + 9, to[1] - 4], [to[0] + 9, from[1] + 4], [from[0] - 8, from[1] + 4]]]])
    for (let i = 0; i < forest.length; i += 6) {
      const x = forest[i] / 10, z = forest[i + 1] / 10
      // Bushes are kept clear of by most of their spread, trees by the flare of their trunk.
      push(this.plants, cell(x, z), [x, z, bushes.includes(world.species[forest[i + 5]]) ? Math.min(1.6, forest[i + 3] / 100 * 0.42) : 0.7])
    }
  }
  /** Asphalt or paving of any kind. */
  hard(x: number, z: number) { return this.road.inside(x, z) || this.walk.inside(x, z) }
  planted(x: number, z: number, r: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const near = this.plants.get(cell(x + i * 4, z + j * 4))
      if (near) for (let k = 0; k < near.length; k += 3) if (Math.hypot(near[k] - x, near[k + 1] - z) < near[k + 2] + r) return true
    }
    return false
  }
  /** Open ground: nothing paved, built, planted or set aside within `r`. */
  open(x: number, z: number, r: number) {
    return this.road.clear(x, z, r) && this.walk.clear(x, z, r) && this.building.clear(x, z, r + 0.5) && this.kept.clear(x, z, r) && !this.planted(x, z, r)
  }
}

// ------------------------------------------------------------------ setting things out

/** A point on a route and the way it runs there. */
interface Step { x: number; z: number; ux: number; uz: number }
function* along(line: number[][], first: number, every: number): Generator<Step> {
  let next = first
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az)
    if (l < 0.01) continue
    const ux = (bx - ax) / l, uz = (bz - az) / l
    for (; next < l; next += every) yield { x: ax + ux * next, z: az + uz * next, ux, uz }
    next -= l
  }
}
const longEnough = (line: number[][]) => line.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - line[i][0], b[1] - line[i][1]), 0)
/** Turns local +Z towards (x, z). */
const facing = (x: number, z: number) => Math.atan2(x, z)

/** Half the width along the path and half the depth, with everything the piece stands on. */
export const footprint: Record<Kind, P2> = {
  lamp: [0.2, 0.2], bench: [1, 0.42], bins: [0.62, 0.3], signpost: [0.2, 0.2], board: [0.9, 0.2], nameboard: [0.85, 0.15], water: [0.95, 0.5], cycles: [2.1, 1], hydrant: [0.75, 0.3], camera: [0.25, 0.25], bollard: [0.1, 0.1], manhole: [0.36, 0.36], grating: [0.4, 0.2], chamber: [0.55, 0.55],
}

export function planStreet(site: Site, rules: Rules): StreetPlan {
  const ground = new Ground(site), pieces: Piece[] = [], crossings: Crossing[] = []
  const { data, world } = site, { spacing } = rules
  const roads = data.routes.filter((r) => r.kind === 'road'), paths = data.routes.filter((r) => r.kind === 'path')
  // Walks the campus data draws without calling them routes.
  const { fountainSouthPath: south, cdcPergola: pergola } = data.landscape
  const walks = [...(south ? [{ id: 'fountain-south', kind: 'path', widthM: south.widthM, lines: [[south.start, south.end]] }] : []), ...(pergola ? [{ id: 'cdc-pergola', kind: 'path', widthM: pergola.widthM, lines: [[pergola.start, pergola.end]] }] : [])]
  const ways = [...data.routes, ...walks]
  const spotOf = (id: string) => data.scenicSpots.find((s) => s.id === id)
  const size = (k: Kind) => Math.hypot(...footprint[k])
  /** Nothing already standing in the way. Crossings keep their approach free. */
  const apart = (kind: Kind, x: number, z: number, extra = 0.35) => !pieces.some((p) => Math.hypot(p.x - x, p.z - z) < size(p.kind) + size(kind) + extra) && !crossings.some((c) => c.kind === 'zebra' && Math.abs((x - c.x) * c.ux + (z - c.z) * c.uz) < 2.2 + footprint[kind][0] && Math.hypot(x - c.x, z - c.z) < 12)
  const room = (kind: Kind, x: number, z: number, yaw: number) => {
    const [w, d] = footprint[kind], c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0, n = Math.ceil(w / 0.3); i <= n; i++) for (const k of [-1, 0, 1]) {
      const lx = (i / n * 2 - 1) * w, lz = k * d
      if (!ground.open(x + lx * c + lz * s, z - lx * s + lz * c, 0.03)) return false
    }
    return apart(kind, x, z)
  }
  /** Things people use have to be reached from the paving without climbing through a hedge. */
  const used: Kind[] = ['bench', 'bins', 'water', 'cycles', 'hydrant']
  const reachable = (x: number, z: number, yaw: number, far: number) => { for (let d = 0; d <= far; d += 0.2) for (const w of [-0.35, 0, 0.35]) if (ground.planted(x + Math.sin(yaw) * d + Math.cos(yaw) * w, z + Math.cos(yaw) * d - Math.sin(yaw) * w, 0.05)) return false; return true }
  /** Walks sideways off a route and stands the piece just past the paving, looking back at it. */
  const beside = (kind: Kind, at: Step, side: number, gap: number, reach: number, slides = [0, 1.5, -1.5, 3, -3, 5, -5], back = kind === 'bench' ? 0.3 : 2.2): Piece | null => {
    const nx = -at.uz * side, nz = at.ux * side, yaw = facing(-nx, -nz)
    for (const slide of slides) {
      const x = at.x + at.ux * slide, z = at.z + at.uz * slide
      if (!ground.hard(x, z)) continue
      for (let d = 0.4, was = true; d < reach; d += 0.1) {
        const now = ground.hard(x + nx * d, z + nz * d)
        // Some paths have a hedge at their edge, so taller pieces may stand a step or two further back.
        if (was && !now) for (let more = 0; more <= back; more += 0.15) {
          const o = d + gap + more + footprint[kind][1]
          if (ground.hard(x + nx * (o - 0.1), z + nz * (o - 0.1))) break
          if ((kind !== 'bench' || !ground.hard(x + nx * (o + 1.1), z + nz * (o + 1.1))) && room(kind, x + nx * o, z + nz * o, yaw) && (!used.includes(kind) || reachable(x + nx * o, z + nz * o, yaw, o - d))) return { id: '', kind, x: x + nx * o, z: z + nz * o, yaw }
        }
        was = now
      }
    }
    return null
  }
  const add = (id: string, piece: Piece | null, more: Partial<Piece> = {}) => { if (piece) pieces.push({ ...piece, ...more, id }); return !!piece }
  /** The stretches of asphalt met on a straight line across a road. */
  const across = (x: number, z: number, nx: number, nz: number, half: number): P2[] => {
    const spans: P2[] = []
    let start: number | null = null
    for (let o = -half; o <= half + 0.05; o += 0.1) {
      const on = o < half && ground.road.inside(x + nx * o, z + nz * o) && !ground.kept.inside(x + nx * o, z + nz * o)
      if (on && start === null) start = o
      if (!on && start !== null) { if (o - start > 1.5) spans.push([start, o - 0.1]); start = null }
    }
    return spans
  }
  /** Distance to the nearest road other than this one. */
  const otherRoad = (id: string, x: number, z: number) => Math.min(...roads.filter((r) => r.id !== id).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => away(x, z, l[i][0], l[i][1], b[0], b[1])))))
  /** The road under or beside a point; `not` leaves out roads that merely carry on in line with a path. */
  const roadAt = (x: number, z: number, not?: P2) => {
    let best: { id: string; half: number; step: Step; far: number } | null = null
    for (const r of roads) for (const l of r.lines) for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], length = Math.hypot(bx - ax, bz - az), far = away(x, z, ax, az, bx, bz)
      if (length < 0.01 || (best && far >= best.far)) continue
      const ux = (bx - ax) / length, uz = (bz - az) / length, t = Math.max(0, Math.min(length, (x - ax) * ux + (z - az) * uz))
      if (not && Math.abs(ux * not[0] + uz * not[1]) > 0.8) continue
      best = { id: r.id, half: r.widthM / 2, step: { x: ax + ux * t, z: az + uz * t, ux, uz }, far }
    }
    return best
  }

  // ---------------------------------------------------------------- crossings, first because they keep their space
  const cross = (id: string, kind: Crossing['kind'], road: NonNullable<ReturnType<typeof roadAt>>, slides: number[], clear: number) => {
    const { ux, uz } = road.step
    for (const slide of slides) {
      const x = road.step.x + ux * slide, z = road.step.z + uz * slide
      if (otherRoad(road.id, x, z) < clear) continue
      const here = roadAt(x, z)
      if (!here || here.id !== road.id || here.far > 0.4) continue
      if (crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 7)) continue
      const spans = across(x, z, -here.step.uz, here.step.ux, road.half + 2)
      if (!spans.length) continue
      crossings.push({ id, kind, x, z, ux: here.step.ux, uz: here.step.uz, spans })
      return
    }
  }
  const mouths: { at: Step; width: number; id: string }[] = []
  // Walks known only from orbit get no zebra or posts: nothing seen says they have any.
  for (const path of paths.filter((p) => !p.id.startsWith('orbit/'))) for (const line of path.lines) for (const end of [0, 1]) {
    const list = end ? [...line].reverse() : line, [x, z] = list[0], l = Math.hypot(list[1][0] - x, list[1][1] - z), road = roadAt(x, z, [(list[1][0] - x) / l, (list[1][1] - z) / l])
    if (!road || road.far > road.half + 1.5 || mouths.some((m) => Math.hypot(m.at.x - x, m.at.z - z) < 1)) continue
    mouths.push({ at: { x, z, ux: (list[1][0] - x) / l, uz: (list[1][1] - z) / l }, width: path.widthM, id: path.id })
    cross(`crossing:${path.id}:${end}`, 'zebra', road, [0, 5, -5, 6.5, -6.5, 8, -8], 5)
  }
  for (const c of crossings.filter((k) => k.kind === 'zebra')) for (const side of [-1, 1]) {
    const road = roadAt(c.x, c.z)!
    cross(`breaker:${c.id}:${side}`, 'breaker', road, [11 * side, 13 * side], 9)
  }
  rules.breakers.forEach(([x, z], i) => cross(`breaker:${i}`, 'breaker', roadAt(x, z)!, [0, 4, -4], 9))

  // ---------------------------------------------------------------- pieces placed by name
  const corridor = data.landscape.corridorProps
  const put = (kind: Kind, id: string, [x, z]: number[], more: Partial<Piece> = {}, slides?: number[], gap = 0.05, back?: number) => {
    const route = nearestRoute(ways, x, z)
    add(id, route && beside(kind, route.step, route.side, gap, route.half + 6, slides, back), more)
  }
  for (const s of corridor?.signs ?? []) put('nameboard', s.id, s.position, { text: s.label }, undefined, 0.25)
  // The mapped data puts these two behind an unbroken hedge, so they only appear if it is ever opened.
  for (const b of corridor?.benches ?? []) put('bench', b.id, b.position, {}, undefined, 0.05, 1.4)
  const named = new Map<string, { name: string; position: number[] }>([...data.scenicSpots, ...data.landmarks, data.landscape.park].map((p) => [p.id, p]))
  for (const b of world.buildings) if (b.name) named.set(b.id, { name: b.name, position: middle(b.polygons[0][0]) })
  for (const post of rules.signposts) {
    const fingers = post.to.flatMap((id) => { const p = named.get(id); return p ? [{ text: p.name.toUpperCase(), x: p.position[0], z: p.position[1] }] : [] })
    if (fingers.length) put('signpost', post.id, post.near, { fingers }, [0, 1.5, -1.5, 3, -3, 5, -5, 7, -7, 10, -10], 0.3)
  }
  rules.cameras.forEach((at, i) => put('camera', `camera:${i}`, at, {}, [0, 2, -2, 4, -4, 7, -7], 0.3))

  // ---------------------------------------------------------------- at the front of each block
  for (const b of world.buildings) {
    const [cx, cz] = middle(b.polygons[0][0]), route = nearestRoute(ways, cx, cz)
    if (!route || route.far > 75) continue
    const front = (kind: Kind, slides: number[], gap: number, more: Partial<Piece> = {}) => add(`${kind}:${b.id}`, beside(kind, route.step, route.side, gap, route.half + 6, slides) ?? (used.includes(kind) ? beside(kind, route.step, -route.side, gap, route.half + 6, slides) : null), more)
    if (rules.water.includes(b.id)) front('water', [7, -7, 10, -10, 13, -13], 0.05)
    // Nobody has seen a notice board with a shop's name on it.
    if (b.name && !['food', 'kiosk', 'stall'].includes(b.style)) front('board', [4, -4, 6, -6, 8, -8, 11, -11], 0.35, { text: b.name })
    if (b.name && (b.style === 'hostel' || b.style === 'academic')) front('cycles', [-10, 10, -13, 13, -16, 16, -20, 20], 0.05)
    if (b.name || b.style === 'hostel') front('bins', [2, -2, 9, -9, 12, -12], 0.1)
    if (b.floors >= 3 && b.name) front('hydrant', [-15, 15, -18, 18, -22, 22], 0.5)
  }

  // ---------------------------------------------------------------- along the routes
  let seat = 0
  // Students say there are no benches in the park round the clock tower, and no picture shows one.
  const seatless = data.areas.filter(({ id }) => id !== undefined && rules.noBenches?.includes(id)).flatMap(({ polygons }) => polygons)
  const sit = (id: string, at: Step, side: number, reach: number) => {
    if (seatless.some(([outer]) => (outer as P2[]).reduce((hit, [ax, az], i) => { const [bx, bz] = outer[(i + 1) % outer.length]; return (az > at.z) !== (bz > at.z) && at.x < (bx - ax) * (at.z - az) / (bz - az) + ax ? !hit : hit }, false))) return
    for (const s of [side, -side]) {
      const piece = beside('bench', at, s, 0, reach)
      if (!piece || pieces.some((p) => p.kind === 'bench' && Math.hypot(p.x - piece.x, p.z - piece.z) < 14)) continue
      add(id, piece)
      if (++seat % spacing.binEveryBench === 0) add(`bins:${id}`, beside('bins', { x: piece.x + Math.sin(piece.yaw) * 1.2, z: piece.z + Math.cos(piece.yaw) * 1.2, ux: at.ux, uz: at.uz }, s, 0.05, 4, [2.1, -2.1, 2.6, -2.6]))
      return
    }
  }
  /** Walks known only from orbit show no furniture, so they get a few lamps, and benches only on the two that cross behind the tower. */
  const sparse = (id: string) => id.startsWith('orbit/')
  // A lane for lorries to the water plant is no place to sit, and no picture shows a lamp on it.
  const service = (id: string) => !!world.amenities?.lanes?.includes(id)
  const strolls = [...paths, ...walks].filter((r) => !service(r.id) && !r.id.startsWith('orbit/fork')).flatMap((r) => r.lines.map((line) => ({ id: r.id, half: r.widthM / 2, line })))
  for (const { id, half, line } of strolls.filter(({ id }) => !sparse(id) || id.startsWith('orbit/cross-'))) { let k = 0; for (const at of along(line, Math.min(17, longEnough(line) / 2), sparse(id) ? spacing.orbitBench : spacing.pathBench)) sit(`bench:${id}:${k++}`, at, k % 2 ? 1 : -1, half + 4) }
  for (const r of roads) for (const line of r.lines) {
    let k = 0
    for (const at of along(line, 24, spacing.walkBench)) for (const side of [1, -1]) {
      // Only where there is a pavement to sit beside.
      const off = [2, 3, 4, 5].find((d) => { const o = side * (r.widthM / 2 + d); return ground.walk.inside(at.x - at.uz * o, at.z + at.ux * o) })
      if (off) sit(`bench:${r.id}:${k++}`, at, side, r.widthM / 2 + off + 2)
    }
  }

  // ---------------------------------------------------------------- lamps
  // An earth lane has none: no picture shows any along one.
  const lamps = [...roads.filter((r) => !world.amenities?.unpaved?.includes(r.id)), ...paths, ...walks].filter((r) => !service(r.id) && !r.id.startsWith('orbit/fork')).flatMap((r) => r.lines.map((line) => ({ id: r.id, half: r.widthM / 2, line, tall: r.kind === 'road' })))
  // The avenue to the clock tower has its own row down the middle beds, between the cycads. Told by a student; spacing estimated.
  for (const [n, [ring]] of (data.landscape.park.medians ?? []).entries()) {
    const xs = ring.map(([x]) => x), from = Math.min(...xs), to = Math.max(...xs)
    for (let x = from + 4.3; x < to - 1.5; x += 13.8) {
      const cut = ring.slice(1).flatMap((b, i) => { const a = ring[i]; return (a[0] > x) !== (b[0] > x) ? [a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])] : [] })
      if (cut.length === 2 && Math.abs(cut[0] - cut[1]) > 1.2 && ![-1, 0, 1].some((i) => [-1, 0, 1].some((k) => ground.hard(x + i * footprint.lamp[0], (cut[0] + cut[1]) / 2 + k * footprint.lamp[1])))) add(`lamp:centre:${n}:${Math.round(x)}`, { id: '', kind: 'lamp', x, z: (cut[0] + cut[1]) / 2, yaw: 0, tall: false })
    }
  }
  for (const { id, half, line, tall } of lamps) {
    let k = 0
    for (const at of along(line, 9, tall ? spacing.roadLamp : sparse(id) ? spacing.orbitLamp : spacing.pathLamp)) {
      const side = k++ % 2 ? 1 : -1
      const stand = (): Piece | null => {
        for (const slide of [0, 1.5, -1.5, 3, -3, 5, -5]) for (const s of [side, -side]) for (let d = half + (tall ? 0.3 : 0.1); d < half + (tall ? 4.5 : 6); d += 0.15) {
          const nx = -at.uz * s, nz = at.ux * s, x = at.x + at.ux * slide + nx * d, z = at.z + at.uz * slide + nz * d
          if (!ground.open(x, z, 0.32)) continue
          // Out of reach of what it should light, or in a place with a lamp already.
          if (Math.hypot(x - 835, z - 66) < 46 || !apart('lamp', x, z) || pieces.some((p) => p.kind === 'lamp' && Math.hypot(p.x - x, p.z - z) < (tall && p.tall ? 17 : tall || p.tall ? 7 : 11))) break
          return { id: '', kind: 'lamp', x, z, yaw: Math.atan2(nz, -nx), tall }
        }
        return null
      }
      add(`lamp:${id}:${k}`, stand())
    }
  }

  // ---------------------------------------------------------------- on the paving itself
  for (const { at, width, id } of mouths) {
    const n = width > 3 ? [-1, 0, 1] : [-1, 1]
    for (let d = 0.2; d < 9; d += 0.2) {
      const x = at.x + at.ux * d, z = at.z + at.uz * d
      if (!ground.road.clear(x, z, 0.9)) continue
      if (!ground.walk.inside(x, z)) break
      for (const e of n) { const o = e * (width / 2 - 0.18); pieces.push({ id: `bollard:${id}:${Math.round(at.x)}:${e}`, kind: 'bollard', x: x - at.uz * o, z: z + at.ux * o, yaw: facing(at.ux, at.uz) }) }
      break
    }
  }
  const unmarked = (x: number, z: number, r: number) => !crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 9 && Math.abs((x - c.x) * c.ux + (z - c.z) * c.uz) < 2 + r)
  for (const r of roads) for (const line of r.lines) {
    let k = 0
    for (const at of along(line, 15, spacing.manhole)) {
      const o = (k++ % 2 ? 1 : -1) * r.widthM * 0.24, x = at.x - at.uz * o, z = at.z + at.ux * o
      if (ground.road.inside(x, z) && !ground.kept.inside(x, z) && unmarked(x, z, 0.4) && !pieces.some((p) => p.kind === 'manhole' && Math.hypot(p.x - x, p.z - z) < 12)) pieces.push({ id: `manhole:${r.id}:${k}`, kind: 'manhole', x, z, yaw: facing(at.ux, at.uz) })
    }
    for (const at of along(line, 6, spacing.grating)) {
      const side = k++ % 2 ? 1 : -1, nx = -at.uz * side, nz = at.ux * side
      for (let d = r.widthM / 2 - 0.6; d < r.widthM / 2 + 2; d += 0.05) if (!ground.road.inside(at.x + nx * d, at.z + nz * d)) {
        const x = at.x + nx * (d - 0.38), z = at.z + nz * (d - 0.38)
        if (ground.road.inside(x, z) && ground.walk.clear(x, z, 0.5) && unmarked(x, z, 0.5)) pieces.push({ id: `grating:${r.id}:${k}`, kind: 'grating', x, z, yaw: facing(-nx, -nz) })
        break
      }
    }
  }
  // The sewer, as students describe it: covers at the junctions of the walks, and from every hostel a pipe through a chamber to the main line. Where each lies is an estimate.
  const cover = (x: number, z: number, near: number) => pieces.some((p) => p.kind === 'manhole' && Math.hypot(p.x - x, p.z - z) < near)
  for (const [n, [x, z]] of junctions(data.routes).entries()) {
    if (cover(x, z, 8)) continue
    for (const [dx, dz] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
      if (!ground.hard(x + dx, z + dz) || ground.kept.inside(x + dx, z + dz) || !unmarked(x + dx, z + dz, 0.4) || !apart('manhole', x + dx, z + dz, 0.1)) continue
      pieces.push({ id: `sewer:junction:${n}`, kind: 'manhole', x: x + dx, z: z + dz, yaw: 0 }); break
    }
  }
  for (const b of world.buildings) if (b.style === 'hostel') {
    let best = null as { far: number; piece: Piece } | null
    const ring = b.polygons[0][0], turn = ring.slice(1).reduce((s, q, i) => s + ring[i][0] * q[1] - q[0] * ring[i][1], 0) > 0 ? 1 : -1
    for (const reach of [1.2, 0.62, 0.05]) { for (let i = 1; i < ring.length; i++) for (const t of [0.5, 0.3, 0.7, 0.12, 0.88, 0.4, 0.6, 0.2, 0.8, 0.05, 0.95]) for (const out of [1.5, 2.3, 1.2, 3]) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], l = Math.hypot(bx - ax, bz - az); if (l < 3) continue
      const nx = (bz - az) / l * turn, nz = -(bx - ax) / l * turn, x = ax + (bx - ax) * t + nx * out, z = az + (bz - az) * t + nz * out, way = nearestRoute(data.routes, x, z)
      if (!way || best && way.far >= best.far || !ground.road.clear(x, z, 0.8) || !ground.walk.clear(x, z, 0.8) || !ground.building.clear(x, z, 0.9) || ground.kept.inside(x, z) || ground.planted(x, z, 0.78) || !apart('chamber', x, z, 0.1)) continue
      best = { far: way.far, piece: { id: `sewer:${b.id}`, kind: 'chamber', x, z, yaw: facing(nx, nz), out, main: [way.step.x, way.step.z] } }
    } if (best) break }
    if (!best) continue
    const [mx, mz] = best.piece.main!, met = pieces.filter((p) => p.kind === 'manhole').sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz))[0]
    if (met && Math.hypot(met.x - mx, met.z - mz) < 14 || !ground.hard(mx, mz)) best.piece.main = [met.x, met.z]
    else pieces.push({ id: `sewer:main:${b.id}`, kind: 'manhole', x: mx, z: mz, yaw: 0 })
    pieces.push(best.piece)
  }
  // Routes drawn in several lines would otherwise repeat a name.
  const seen = new Map<string, number>()
  for (const p of [...pieces, ...crossings]) { const n = (seen.get(p.id) ?? 0) + 1; seen.set(p.id, n); if (n > 1) p.id += `:again${n}` }
  return { pieces, crossings, ground }
}
/** Where a walk meets another way: its ends that touch one, and the corners they share. */
export function junctions(routes: Site['data']['routes']): P2[] {
  const out: P2[] = []
  for (const r of routes) if (r.kind === 'path') for (const l of r.lines) for (const [x, z] of [l[0], l[l.length - 1]]) {
    const meets = routes.some((q) => q !== r && q.lines.some((m) => m.slice(1).some((b, i) => away(x, z, m[i][0], m[i][1], b[0], b[1]) < q.widthM / 2 + 1.2)))
    if (meets && !out.some((p) => Math.hypot(p[0] - x, p[1] - z) < 6)) out.push([x, z])
  }
  return out
}
const middle = (ring: number[][]): P2 => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]
function nearestRoute(routes: Site['data']['routes'], x: number, z: number) {
  let best: { step: Step; half: number; side: number; far: number } | null = null
  for (const r of routes) for (const l of r.lines) for (let i = 1; i < l.length; i++) {
    const [ax, az] = l[i - 1], [bx, bz] = l[i], length = Math.hypot(bx - ax, bz - az), far = away(x, z, ax, az, bx, bz)
    if (length < 0.01 || (best && far >= best.far)) continue
    const ux = (bx - ax) / length, uz = (bz - az) / length, t = Math.max(0, Math.min(length, (x - ax) * ux + (z - az) * uz)), px = ax + ux * t, pz = az + uz * t
    best = { step: { x: px, z: pz, ux, uz }, half: r.widthM / 2, side: (x - px) * -uz + (z - pz) * ux >= 0 ? 1 : -1, far }
  }
  return best
}

// ------------------------------------------------------------------ models

const cast = rgb('#cfcabd'), padTone = rgb('#a8a498'), timber = [rgb('#b0603c'), rgb('#b96a45'), rgb('#a45636'), rgb('#ad6442')], iron = rgb('#1e2022'), galvanised = rgb('#a9afb1'), postGrey = rgb('#c3c8c9'), stainless = rgb('#9fa7ab')
const amber = rgb('#fff1cf'), signal = rgb('#a1342b'), leaf = rgb('#4a7a55'), blue = rgb('#47698c'), board = rgb('#1f4f3d'), cream = rgb('#efece2'), paint = rgb('#dedbd0'), tar = rgb('#2c2c2c'), yellow = rgb('#dca81f'), cork = rgb('#a37c50')
const TAU = Math.PI * 2, LAWN = 0.17, ROAD = 0.2

/** Placed so that local +Z is the front of the piece. */
type Place = (x: number, y: number, z: number) => V3
const placed = (x: number, z: number, yaw: number, y = LAWN): Place => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c] }
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const times = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const shift = (p: V3, a: V3, k: number, b: V3, j: number): V3 => [p[0] + a[0] * k + b[0] * j, p[1] + a[1] * k + b[1] * j, p[2] + a[2] * k + b[2] * j]
/** Keeps the ribs of profiled sheet off smooth painted metal, which would otherwise read as corrugated. */
const smooth: [number, number, number, number] = [0, 0, 0, 1]
const uvFor = (surf: SurfId) => surf === Surf.metal ? smooth : undefined

/** A squared bar from one point to another with its long edges taken off. `up` is the way its thickness runs. */
function bar(m: Mesher, a: V3, b: V3, wide: number, thick: number, color: V3, surf: SurfId, up: V3 = [0, 1, 0], bevel = Math.min(wide, thick) * 0.2, ends = true) {
  const run = unit(minus(b, a)), u = unit(times(up, run)), v = unit(times(run, u)), w = wide / 2, t = thick / 2, e = bevel
  const ring: P2[] = e ? [[-w + e, -t], [w - e, -t], [w, -t + e], [w, t - e], [w - e, t], [-w + e, t], [-w, t - e], [-w, -t + e]] : [[-w, -t], [w, -t], [w, t], [-w, t]]
  const at = (p: V3, i: number) => shift(p, u, ring[i % ring.length][0], v, ring[i % ring.length][1])
  for (let i = 0; i < ring.length; i++) {
    const [px, py] = ring[i], [qx, qy] = ring[(i + 1) % ring.length], l = Math.hypot(qx - px, qy - py)
    m.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color, surf, unit(shift([0, 0, 0], u, (qy - py) / l, v, -(qx - px) / l)), undefined, uvFor(surf))
  }
  if (ends) for (const [p, n] of [[a, minus([0, 0, 0], run)], [b, run]] as [V3, V3][]) for (let i = 1; i < ring.length - 1; i += 2) m.quad(at(p, 0), at(p, i), at(p, i + 1), at(p, Math.min(i + 2, ring.length - 1)), color, surf, n, undefined, uvFor(surf))
}

/** A round bar or pipe that follows points, with a radius at each. */
function pipe(m: Mesher, points: V3[], radii: number | number[], sides: number, color: V3, surf: SurfId = Surf.metal, cap = false) {
  const r = (i: number) => typeof radii === 'number' ? radii : radii[i], first = m.position.length / 3
  const overall = unit(minus(points[points.length - 1], points[0])), ref: V3 = Math.abs(overall[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]
  points.forEach((p, i) => {
    const run = unit(minus(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])), side = times(ref, run), u = unit(Math.hypot(...side) < 0.05 ? times([0, 0, 1], run) : side), v = times(run, u)
    for (let k = 0; k < sides; k++) { const a = k / sides * TAU, n = shift([0, 0, 0], u, Math.cos(a), v, Math.sin(a)); m.vertex(shift(p, n, r(i), n, 0), n, color, 1, 0, i, surf) }
  })
  for (let i = 1; i < points.length; i++) for (let k = 0; k < sides; k++) {
    const a = first + (i - 1) * sides + k, b = first + (i - 1) * sides + (k + 1) % sides
    m.index.push(a, b, b + sides, a, b + sides, a + sides)
  }
  if (cap) { const p = points[points.length - 1], base = m.position.length / 3, n = unit(minus(p, points[points.length - 2])), start = first + (points.length - 1) * sides; m.vertex(p, n, color, 1, 0, 0, surf); for (let k = 0; k < sides; k++) m.index.push(base, start + k, start + (k + 1) % sides) }
}

/** Rings stacked up a vertical post: height and radius pairs, smooth or hard-edged where a height repeats. */
function turned(m: Mesher, at: Place, profile: P2[], sides: number, color: V3, surf: SurfId = Surf.metal, x = 0, z = 0, turn = 0) {
  for (let i = 1; i < profile.length; i++) {
    const [y0, r0] = profile[i - 1], [y1, r1] = profile[i], l = Math.hypot(y1 - y0, r1 - r0) || 1, out = (y1 - y0) / l, up = (r0 - r1) / l
    for (let k = 0; k < sides; k++) {
      const a = k / sides * TAU + turn, b = (k + 1) / sides * TAU + turn, base = m.position.length / 3, o = at(0, 0, 0)
      const shade = y0 < 0.02 ? 0.8 : 1
      for (const [t, y, r, d] of [[a, y0, r0, shade], [b, y0, r0, shade], [b, y1, r1, 1], [a, y1, r1, 1]]) { const c = at(Math.cos(t), 0, Math.sin(t)); m.vertex(at(x + Math.cos(t) * r, y, z + Math.sin(t) * r), [(c[0] - o[0]) * out, up, (c[2] - o[2]) * out], color, d, 0, y, surf) }
      m.index.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }
  }
}

/** An outline drawn in local z and y, given thickness along local x and a softened rim. */
function slab(m: Mesher, at: Place, outline: P2[], x: number, thick: number, color: V3, surf: SurfId, bevel = 0.012) {
  const n = outline.length, area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1] }, 0), way = area > 0 ? 1 : -1
  const inner = outline.map((p, i): P2 => {
    const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const nx = -((p[1] - a[1]) / la + (b[1] - p[1]) / lb) * way, ny = ((p[0] - a[0]) / la + (b[0] - p[0]) / lb) * way, l = Math.hypot(nx, ny) || 1
    return [p[0] + nx / l * bevel, p[1] + ny / l * bevel]
  })
  const o = at(0, 0, 0), dir = (lx: number, ly: number, lz: number): V3 => unit(minus(at(lx, ly, lz), o)), faces = ShapeUtils.triangulateShape(outline.map(([a, b]) => new Vector2(a, b)), [])
  for (const side of [-1, 1]) {
    const f = x + side * thick / 2, base = m.position.length / 3
    for (const [z, y] of inner) m.vertex(at(f, y, z), dir(side, 0, 0), color, y < 0.05 ? 0.8 : 1, z, y, surf)
    for (const [a, b, c] of faces) { const flip = (way > 0) === (side > 0); m.index.push(base + a, base + (flip ? c : b), base + (flip ? b : c)) }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [az, ay] = outline[i], [bz, by] = outline[j], l = Math.hypot(bz - az, by - ay), nz = (by - ay) / l * way, ny = -(bz - az) / l * way
    if (ay < 0.001 && by < 0.001) continue
    const e = thick / 2 - bevel, h = thick / 2, shade: [number, number, number, number] = [ay < 0.05 ? 0.8 : 1, by < 0.05 ? 0.8 : 1, by < 0.05 ? 0.8 : 1, ay < 0.05 ? 0.8 : 1]
    m.quad(at(x - e, ay, az), at(x - e, by, bz), at(x + e, by, bz), at(x + e, ay, az), color, surf, dir(0, ny, nz), shade)
    if (bevel) for (const s of [-1, 1]) m.quad(at(x + s * e, ay, az), at(x + s * e, by, bz), at(x + s * h, inner[j][1], inner[j][0]), at(x + s * h, inner[i][1], inner[i][0]), color, surf, dir(s, ny, nz), shade)
  }
}
/** A cast slab let into the ground, with a weathered arris. */
function pad(m: Mesher, at: Place, w: number, d: number, z = 0) {
  const e = 0.02, h = 0.045, lo = -0.03
  const o = at(0, 0, 0), dir = (lx: number, ly: number, lz: number): V3 => unit(minus(at(lx, ly, lz), o))
  m.quad(at(-w + e, h, z - d + e), at(w - e, h, z - d + e), at(w - e, h, z + d - e), at(-w + e, h, z + d - e), padTone, Surf.concrete, [0, 1, 0])
  for (const [x0, z0, x1, z1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) m.quad(at(x0 * w, lo, z + z0 * d), at(x1 * w, lo, z + z1 * d), at(x1 * (w - e), h, z + z1 * (d - e)), at(x0 * (w - e), h, z + z0 * (d - e)), padTone, Surf.concrete, dir(x0 + x1, 0.8, z0 + z1), [0.7, 0.7, 1, 1])
}

const benchEnd: P2[] = [[-0.3, 0], [-0.17, 0], [-0.125, 0.27], [0.01, 0.33], [0.145, 0.27], [0.17, 0], [0.3, 0], [0.27, 0.25], [0.245, 0.4], [-0.12, 0.385], [-0.17, 0.47], [-0.27, 0.872], [-0.325, 0.865], [-0.25, 0.42], [-0.275, 0.24]]
const plainEnd: P2[] = [[-0.3, 0], [-0.17, 0], [-0.1, 0.33], [0.12, 0.33], [0.17, 0], [0.3, 0], [0.245, 0.4], [-0.12, 0.385], [-0.27, 0.872], [-0.325, 0.865]]
/** Cast-concrete ends with painted timber slats, as in the campus photographs, now with iron arms on a small slab. */
export function bench(m: Mesher, x: number, z: number, yaw: number, low = false) {
  const at = placed(x, z, yaw), b = placed(x, z, yaw, LAWN + 0.04), o = at(0, 0, 0), dir = (ly: number, lz: number): V3 => unit(minus(at(0, ly, lz), o))
  pad(m, at, 1, 0.42)
  for (const e of [-0.62, 0.62]) {
    slab(m, b, low ? plainEnd : benchEnd, e, 0.085, cast, Surf.concrete, low ? 0 : 0.012)
    if (low) continue
    const s = e + Math.sign(e) * 0.03
    pipe(m, [b(s, 0.4, 0.235), b(s, 0.58, 0.262), b(s, 0.635, 0.235), b(s, 0.65, 0.17), b(s, 0.64, -0.205)], [0.014, 0.014, 0.017, 0.019, 0.017], 5, iron)
  }
  // The seat falls slightly to the back, where rain and people both slide.
  for (let i = 0; i < 5; i++) { const lz = 0.232 - i * 0.082, y = 0.422 - i * 0.0045; bar(m, b(-0.75, y, lz), b(0.75, y, lz), 0.072, 0.034, timber[i % 4], Surf.wood, dir(1, 0.05), low ? 0 : 0.006) }
  for (let i = 0; i < 4; i++) { const y = 0.525 + i * 0.096, lz = -0.158 - i * 0.0226; bar(m, b(-0.75, y, lz), b(0.75, y, lz), 0.078, 0.03, timber[(i + 2) % 4], Surf.wood, dir(0.23, 0.97), low ? 0 : 0.006) }
}

export interface LampPoint { x: number; z: number; yaw: number; tall: boolean }
/** Street lights reach over the road from the verge; path lamps are slim posts. The light itself is painted by night.ts from the same points. */
export function lamp(m: Mesher, { x, z, yaw, tall }: LampPoint, low = false) {
  // The arm reaches along local +X.
  const at = placed(x, z, yaw)
  if (tall) {
    m.box(x, 0.15, z, 0.46, 0.09, 0.46, padTone, Surf.concrete, yaw)
    m.box(x, 0.24, z, 0.3, 0.018, 0.3, galvanised, Surf.metal, yaw, { ao: 0.7 })
    turned(m, at, low ? [[0.08, 0.1], [7.9, 0.045]] : [[0.08, 0.105], [1.25, 0.098], [1.25, 0.082], [7.9, 0.045]], low ? 5 : 6, galvanised)
    pipe(m, low ? [at(0, 7.85, 0), at(0.2, 8.1, 0), at(1.12, 8.17, 0)] : [at(0, 7.85, 0), at(0.08, 8.02, 0), at(0.32, 8.12, 0), at(1.12, 8.17, 0)], 0.034, low ? 3 : 4, galvanised)
    if (!low) {
      turned(m, at, [[7.8, 0.06], [7.94, 0.06], [7.97, 0.03]], 6, galvanised)
    }
    // Slim LED head: a cast body that thins to its nose, with the lit panel let into its underside.
    const head = rgb('#6d7477'), top: V3[] = [at(1.06, 8.24, -0.09), at(1.9, 8.2, -0.13), at(1.9, 8.2, 0.13), at(1.06, 8.24, 0.09)], foot: V3[] = [at(1.06, 8.13, -0.1), at(1.92, 8.13, -0.15), at(1.92, 8.13, 0.15), at(1.06, 8.13, 0.1)]
    m.quad(top[0], top[1], top[2], top[3], head, Surf.metal, [0, 1, 0], undefined, smooth)
    m.quad(foot[0], foot[1], foot[2], foot[3], head, Surf.metal, [0, -1, 0], undefined, smooth)
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, a = at(1.5, 8.18, 0), e = minus([(foot[i][0] + foot[j][0]) / 2, a[1], (foot[i][2] + foot[j][2]) / 2], a); m.quad(foot[i], foot[j], top[j], top[i], head, Surf.metal, unit(e), undefined, smooth) }
    m.quad(at(1.2, 8.125, -0.09), at(1.84, 8.125, -0.11), at(1.84, 8.125, 0.11), at(1.2, 8.125, 0.09), rgb('#ffe2ac'), Surf.glow, [0, -1, 0])
    return
  }
  // A slim pale post with a flat round head, as the lamps round the clock tower are in the campus photographs. The height is an estimate.
  const sides = low ? 6 : 10
  m.box(x, 0.1, z, 0.3, 0.05, 0.3, padTone, Surf.concrete, yaw)
  turned(m, at, low ? [[0.05, 0.06], [3.24, 0.042]] : [[0.05, 0.075], [0.075, 0.075], [0.08, 0.056], [1.1, 0.054], [3.24, 0.042]], sides, postGrey)
  turned(m, at, [[3.24, 0.06], [3.27, 0.12]], sides, postGrey)
  turned(m, at, [[3.27, 0.115], [3.46, 0.125]], sides, amber, Surf.glow)
  turned(m, at, [[3.46, 0.19], [3.5, 0.19], [3.55, 0.05], [3.555, 0]], sides, postGrey)
}

/** A pair of swing bins on one frame: green for wet waste, blue for dry. */
function bins(m: Mesher, at: Place, yaw: number, low: boolean) {
  const b: Place = (x, y, z) => at(x, y + 0.04, z)
  if (!low) pad(m, at, 0.62, 0.3)
  for (const x of [-0.56, 0, 0.56]) { bar(m, b(x, 0, 0), b(x, 0.98, 0), 0.04, 0.04, iron, Surf.metal, [Math.sin(yaw), 0, Math.cos(yaw)], 0); if (!low) m.box(...b(x, 0, 0), 0.1, 0.012, 0.12, iron, Surf.metal, yaw) }
  bar(m, b(-0.58, 0.98, 0), b(0.58, 0.98, 0), 0.04, 0.03, iron, Surf.metal)
  for (const [x, tone] of [[-0.28, leaf], [0.28, blue]] as [number, V3][]) {
    const sides = low ? 6 : 10
    turned(m, b, low ? [[0.03, 0.16], [0.8, 0.21], [0.8, 0.18]] : [[0.03, 0.16], [0.78, 0.205], [0.78, 0.218], [0.815, 0.218], [0.82, 0.19], [0.74, 0.185]], sides, tone, Surf.concrete, x)
    // Dark mouth just below the rim.
    const c = b(x, 0.74, 0); m.cylinder(c[0], c[1] - 0.01, c[2], 0.186, 0.186, 0.01, sides, rgb('#101010'), Surf.concrete)
    if (!low) m.quad(b(x - 0.05, 0.42, 0.19), b(x + 0.05, 0.42, 0.19), b(x + 0.05, 0.55, 0.199), b(x - 0.05, 0.55, 0.199), cream, Surf.concrete, unit(minus(at(0, 0, 1), at(0, 0, 0))))
  }
}

export interface Lettering { text: string; position: V3; yaw: number; width: number; height: number; color: string }

/** A post of finger boards, each turned to the place it names. */
function signpost(m: Mesher, at: Place, piece: Piece, words: Lettering[], low: boolean) {
  turned(m, at, [[-0.02, 0.15], [0.05, 0.14], [0.07, 0.07]], 10, padTone, Surf.concrete)
  turned(m, at, [[0.05, 0.075], [0.09, 0.075], [0.1, 0.045], [2.86, 0.04], [2.88, 0.055], [2.93, 0.04], [2.95, 0]], low ? 6 : 10, iron)
  piece.fingers?.forEach((f, i) => {
    const yaw = Math.atan2(-(f.z - piece.z), f.x - piece.x), y = 2.52 - i * 0.235, long = 1.24, h = 0.095, p = placed(piece.x, piece.z, yaw), o = p(0, 0, 0)
    const shape: P2[] = [[0.05, -h], [long, -h], [long + 0.13, 0], [long, h], [0.05, h]], t = 0.014
    for (const s of [-1, 1]) {
      const n = minus(p(0, 0, s), o)
      m.quad(p(shape[0][0], y + shape[0][1], s * t), p(shape[1][0], y + shape[1][1], s * t), p(shape[3][0], y + shape[3][1], s * t), p(shape[4][0], y + shape[4][1], s * t), board, Surf.metal, n, undefined, smooth)
      m.quad(p(shape[1][0], y + shape[1][1], s * t), p(shape[2][0], y, s * t), p(shape[2][0], y, s * t), p(shape[3][0], y + shape[3][1], s * t), board, Surf.metal, n, undefined, smooth)
      words.push({ text: f.text, position: p(0.66, y, s * (t + 0.004)), yaw: s > 0 ? yaw : yaw + Math.PI, width: 1.1, height: 0.157, color: '#f4f0e2' })
    }
    shape.forEach((a, k) => { const b = shape[(k + 1) % 5], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = minus(p((b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0), o); m.quad(p(a[0], y + a[1], -t), p(b[0], y + b[1], -t), p(b[0], y + b[1], t), p(a[0], y + a[1], t), cream, Surf.metal, n, undefined, smooth) })
    if (!low) for (const d of [-0.05, 0.05]) turned(m, at, [[y + d - 0.012, 0.05], [y + d + 0.012, 0.05]], 8, iron)
  })
}

/** A roofed notice board with pinned papers, named after its block. */
function noticeBoard(m: Mesher, at: Place, yaw: number, text: string, words: Lettering[], low: boolean) {
  const front = minus(at(0, 0, 1), at(0, 0, 0))
  for (const x of [-0.78, 0.78]) { m.box(...at(x, -0.02, 0), 0.22, 0.07, 0.22, padTone, Surf.concrete, yaw); bar(m, at(x, 0, 0), at(x, 2.12, 0), 0.06, 0.06, iron, Surf.metal, front, 0.008) }
  // Cabinet: iron tray, cork, papers, then the frame standing proud of them.
  m.box(...at(0, 0.92, -0.01), 1.5, 1.08, 0.06, iron, Surf.metal, yaw, { bottom: true })
  m.quad(at(-0.7, 0.97, 0.024), at(0.7, 0.97, 0.024), at(0.7, 1.72, 0.024), at(-0.7, 1.72, 0.024), cork, Surf.concrete, front)
  m.quad(at(-0.72, 1.74, 0.03), at(0.72, 1.74, 0.03), at(0.72, 1.96, 0.03), at(-0.72, 1.96, 0.03), board, Surf.metal, front, undefined, smooth)
  words.push({ text, position: at(0, 1.85, 0.036), yaw, width: 1.36, height: 0.17, color: '#f4f0e2' })
  if (!low) {
    const sheets: [number, number, number, number, string][] = [[-0.56, 1.38, 0.21, 0.297, '#f4f2ea'], [-0.3, 1.36, 0.21, 0.297, '#ece6d2'], [-0.02, 1.32, 0.3, 0.36, '#d8e3ea'], [0.32, 1.38, 0.21, 0.297, '#f6f4ee'], [0.55, 1.37, 0.2, 0.29, '#f0d9c4'], [-0.5, 1.02, 0.297, 0.21, '#f4f2ea'], [-0.17, 1.0, 0.21, 0.28, '#f1ead0'], [0.14, 1.0, 0.21, 0.28, '#f4f2ea'], [0.48, 1.02, 0.297, 0.25, '#d6e6d4']]
    for (const [x, y, w, h, tone] of sheets) {
      const lean = Math.sin(x * 37 + yaw * 9) * 0.02, p = (a: number, b: number, d: number) => at(x + a * w, y + b * h + a * lean, d)
      m.quad(p(-0.5, 0, 0.028), p(0.5, 0, 0.028), p(0.5, 1, 0.028), p(-0.5, 1, 0.028), rgb(tone), Surf.concrete, front)
      // Grey blocks where the print is.
      m.quad(p(-0.36, 0.8, 0.031), p(0.3, 0.8, 0.031), p(0.3, 0.88, 0.031), p(-0.36, 0.88, 0.031), rgb('#4a4d52'), Surf.concrete, front)
      m.quad(p(-0.38, 0.2, 0.031), p(0.38, 0.2, 0.031), p(0.38, 0.68, 0.031), p(-0.38, 0.68, 0.031), rgb('#c2c1bb'), Surf.concrete, front)
    }
    for (const y of [0.945, 1.73, 1.98]) bar(m, at(-0.75, y, 0.045), at(0.75, y, 0.045), 0.03, 0.035, iron, Surf.metal)
    for (const x of [-0.735, 0.735]) bar(m, at(x, 0.93, 0.045), at(x, 1.99, 0.045), 0.035, 0.03, iron, Surf.metal, front)
  }
  // Pitched cover to keep the rain off.
  for (const s of [-1, 1]) { const a = at(-0.95, 2.24, 0), b = at(0.95, 2.24, 0), c = at(0.95, 2.09, s * 0.27), d = at(-0.95, 2.09, s * 0.27), n = unit(minus(at(0, 0.87, s * 0.48), at(0, 0, 0))); m.quad(a, b, c, d, signalRoof, Surf.metal, n); m.quad(at(-0.95, 2.215, 0), at(0.95, 2.215, 0), at(0.95, 2.065, s * 0.27), at(-0.95, 2.065, s * 0.27), iron, Surf.metal, minus([0, 0, 0], n), undefined, smooth); m.quad(d, c, at(0.95, 2.065, s * 0.27), at(-0.95, 2.065, s * 0.27), signalRoof, Surf.metal, minus(at(0, 0, s), at(0, 0, 0)), undefined, smooth) }
}
const signalRoof = rgb('#7c3b2c')

function nameboard(m: Mesher, at: Place, yaw: number, text: string, words: Lettering[]) {
  const front = minus(at(0, 0, 1), at(0, 0, 0))
  for (const x of [-0.72, 0.72]) { m.box(...at(x, -0.02, 0), 0.18, 0.06, 0.18, padTone, Surf.concrete, yaw); bar(m, at(x, 0, 0), at(x, 1.62, 0), 0.055, 0.055, iron, Surf.metal, front, 0.008) }
  bar(m, at(0, 1.02, 0), at(0, 1.5, 0), 1.6, 0.04, board, Surf.metal, front, 0.01)
  for (const y of [1.0, 1.52]) bar(m, at(-0.82, y, 0), at(0.82, y, 0), 0.055, 0.03, cream, Surf.metal)
  for (const s of [1, -1]) words.push({ text, position: at(0, 1.26, s * 0.025), yaw: s > 0 ? yaw : yaw + Math.PI, width: 1.44, height: 0.206, color: '#f4f0e2' })
}

/** Drinking water: a tiled plinth, a steel cooler with three taps over a trough, and a roof on two posts. */
function water(m: Mesher, at: Place, yaw: number, low: boolean) {
  const front = minus(at(0, 0, 1), at(0, 0, 0)), tile = rgb('#c9d8dc')
  pad(m, at, 0.95, 0.5)
  m.box(...at(0, 0.04, -0.18), 1.3, 0.62, 0.5, tile, Surf.brick, yaw)
  m.box(...at(0, 0.66, -0.2), 1.36, 0.035, 0.6, padTone, Surf.concrete, yaw, { bottom: true })
  bar(m, at(0, 0.695, -0.24), at(0, 1.375, -0.24), 1.1, 0.36, stainless, Surf.metal, front, 0.015, false)
  bar(m, at(-0.57, 1.385, -0.24), at(0.57, 1.385, -0.24), 0.4, 0.03, galvanised, Surf.metal)
  // Trough under the taps.
  m.box(...at(0, 0.695, 0.17), 1.1, 0.1, 0.03, stainless, Surf.concrete, yaw); for (const x of [-0.55, 0.55]) m.box(...at(x, 0.695, 0.055), 0.03, 0.1, 0.23, stainless, Surf.concrete, yaw)
  m.quad(at(-0.54, 0.705, -0.06), at(0.54, 0.705, -0.06), at(0.54, 0.705, 0.155), at(-0.54, 0.705, 0.155), rgb('#5f6a6e'), Surf.concrete, [0, 1, 0])
  for (const x of [-0.36, 0, 0.36]) { pipe(m, [at(x, 0.98, -0.06), at(x, 0.98, 0.02), at(x, 0.965, 0.045), at(x, 0.92, 0.05)], 0.014, low ? 4 : 6, galvanised); if (!low) bar(m, at(x - 0.03, 1.005, 0.01), at(x + 0.03, 1.005, 0.01), 0.014, 0.01, signal, Surf.metal, [0, 1, 0], 0) }
  // Cooling vents above the taps.
  for (let i = 0; i < 4; i++) { const y = 1.12 + i * 0.045; m.quad(at(-0.42, y, -0.056), at(0.42, y, -0.056), at(0.42, y + 0.018, -0.056), at(-0.42, y + 0.018, -0.056), rgb('#4b5256'), Surf.concrete, front) }
  for (const x of [-0.86, 0.86]) for (const z of [-0.42, 0.4]) bar(m, at(x, 0.02, z), at(x, z > 0 ? 2.3 : 2.14, z), 0.045, 0.045, iron, Surf.metal, front, 0.006)
  const a = at(-1, 2.13, -0.55), b = at(1, 2.13, -0.55), c = at(1, 2.36, 0.6), d = at(-1, 2.36, 0.6)
  m.quad(a, b, c, d, signalRoof, Surf.metal, unit(minus(at(0, 1, -0.2), at(0, 0, 0)))); const under = (p: V3): V3 => [p[0], p[1] - 0.03, p[2]]
  m.quad(under(a), under(b), under(c), under(d), iron, Surf.metal, [0, -1, 0], undefined, smooth); m.quad(under(d), under(c), c, d, signalRoof, Surf.metal, front, undefined, smooth)
}

/** Steel hoops set in a slab with a few cycles left at them. */
function cycles(m: Mesher, at: Place, seed: number, low: boolean) {
  pad(m, at, 2.1, 1)
  for (let i = 0; i < 5; i++) {
    const x = -1.6 + i * 0.8, arc: V3[] = [at(x, 0.03, -0.38)]
    for (let k = 0; k <= (low ? 2 : 4); k++) { const a = Math.PI * k / (low ? 2 : 4); arc.push(at(x, 0.62 + Math.sin(a) * 0.18, -Math.cos(a) * (k === 0 || k === (low ? 2 : 4) ? 0.38 : 0.36))) }
    pipe(m, [...arc, at(x, 0.03, 0.38)], 0.024, low ? 4 : 6, galvanised)
    if (!low && (seed + i * 7) % 5 < 2) bicycle(m, at, x + 0.13, (seed + i) % 2 ? 1 : -1, [rgb('#7d1f22'), rgb('#22384f'), rgb('#22262a'), rgb('#2c5b3c')][(seed + i * 3) % 4])
  }
}
function bicycle(m: Mesher, at: Place, x: number, way: number, color: V3) {
  // Leans on the hoop a little, so nothing stands up by itself.
  const p = (z: number, y: number, o = 0): V3 => at(x + o - y * 0.09, 0.045 + y, z * way)
  for (const z of [-0.52, 0.52]) {
    pipe(m, Array.from({ length: 13 }, (_, i) => p(z + Math.cos(i / 12 * TAU) * 0.325, 0.34 + Math.sin(i / 12 * TAU) * 0.325)), 0.016, 3, tar, Surf.concrete)
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI + 0.3; pipe(m, [p(z + Math.cos(a) * 0.31, 0.34 + Math.sin(a) * 0.31), p(z - Math.cos(a) * 0.31, 0.34 - Math.sin(a) * 0.31)], 0.0035, 3, galvanised) }
  }
  const crank = p(-0.06, 0.3), seat = p(-0.2, 0.78), head = p(0.34, 0.8), hub = p(-0.52, 0.34), tube = (a: V3, b: V3, r = 0.015, c = color) => pipe(m, [a, b], r, 4, c)
  tube(crank, seat); tube(crank, p(0.36, 0.7)); tube(seat, head); tube(hub, crank, 0.01); tube(hub, p(-0.18, 0.72), 0.01)
  pipe(m, [p(0.31, 0.95), p(0.36, 0.7), p(0.52, 0.34)], 0.013, 5, color)
  pipe(m, [p(0.2, 0.98, -0.27), p(0.32, 0.96, -0.12), p(0.32, 0.96, 0.12), p(0.2, 0.98, 0.27)], 0.011, 5, galvanised)
  tube(seat, p(-0.22, 0.9), 0.012, galvanised); bar(m, p(-0.34, 0.91), p(-0.08, 0.92), 0.11, 0.045, tar, Surf.concrete, [0, 1, 0], 0.012)
  bar(m, p(-0.76, 0.71), p(-0.34, 0.71), 0.12, 0.012, galvanised, Surf.metal)
}

/** Red pillar hydrant beside its hose cabinet. */
function hydrant(m: Mesher, at: Place, yaw: number) {
  const front = minus(at(0, 0, 1), at(0, 0, 0))
  m.box(...at(0, -0.03, 0), 1.5, 0.08, 0.6, padTone, Surf.concrete, yaw)
  turned(m, at, [[0.05, 0.12], [0.08, 0.12], [0.08, 0.055], [0.78, 0.055], [0.8, 0.075], [0.86, 0.075], [0.92, 0.04], [0.94, 0]], 10, signal, Surf.concrete, -0.42)
  pipe(m, [at(-0.42, 0.68, 0), at(-0.42, 0.68, 0.13)], [0.04, 0.048], 8, signal, Surf.concrete); pipe(m, [at(-0.42, 0.68, 0.13), at(-0.42, 0.68, 0.17)], 0.05, 8, rgb('#b08d3c'), Surf.concrete, true)
  pipe(m, Array.from({ length: 9 }, (_, i) => at(-0.42 + Math.cos(i / 8 * TAU) * 0.075, 0.99, Math.sin(i / 8 * TAU) * 0.075)), 0.009, 4, iron); pipe(m, [at(-0.42, 0.93, 0), at(-0.42, 1, 0)], 0.012, 5, iron)
  for (const x of [-0.05, 0.55]) bar(m, at(x, 0.03, -0.04), at(x, 0.6, -0.04), 0.045, 0.045, iron, Surf.metal, front, 0.006)
  m.box(...at(0.25, 0.6, -0.02), 0.72, 0.76, 0.24, signal, Surf.concrete, yaw, { bottom: true, ao: 0.92 })
  m.quad(at(-0.05, 0.66, 0.104), at(0.55, 0.66, 0.104), at(0.55, 1.3, 0.104), at(-0.05, 1.3, 0.104), rgb('#86302a'), Surf.concrete, front)
  // The hose shows behind the glass of the door.
  m.quad(at(0.02, 0.76, 0.108), at(0.48, 0.76, 0.108), at(0.48, 1.2, 0.108), at(0.02, 1.2, 0.108), rgb('#22282b'), Surf.concrete, front)
  for (const r of [0.17, 0.115, 0.06]) pipe(m, Array.from({ length: 11 }, (_, i) => at(0.25 + Math.cos(i / 10 * TAU) * r, 0.98 + Math.sin(i / 10 * TAU) * r, 0.108)), 0.02, 3, rgb('#746d5d'), Surf.concrete)
  bar(m, at(0.52, 0.94, 0.12), at(0.52, 1.04, 0.12), 0.02, 0.02, galvanised, Surf.metal, front, 0)
}

function camera(m: Mesher, at: Place, yaw: number) {
  m.box(...at(0, -0.02, 0), 0.44, 0.1, 0.44, padTone, Surf.concrete, yaw)
  turned(m, at, [[0.08, 0.13], [0.1, 0.13], [0.1, 0.07], [5.2, 0.045], [5.23, 0]], 8, galvanised)
  m.box(...at(0, 1.4, 0.13), 0.34, 0.46, 0.2, cream, Surf.concrete, yaw, { bottom: true })
  for (const [turn, y] of [[-0.9, 4.95], [0.85, 4.72]]) {
    const c = Math.cos(turn), s = Math.sin(turn), p = (out: number, h: number): V3 => at(s * out, y + h, c * out)
    pipe(m, [p(0.03, 0), p(0.36, 0)], 0.018, 5, galvanised)
    bar(m, p(0.28, -0.06), p(0.6, -0.13), 0.1, 0.1, cream, Surf.concrete, [0, 1, 0], 0.02); bar(m, p(0.24, 0.0), p(0.66, -0.08), 0.13, 0.012, cream, Surf.concrete)
    bar(m, p(0.595, -0.13), p(0.606, -0.1324), 0.075, 0.075, rgb('#0c0d0e'), Surf.concrete, [0, 1, 0], 0.015)
  }
}

function bollard(m: Mesher, at: Place) {
  turned(m, at, [[0, 0.09], [0.06, 0.085], [0.62, 0.075], [0.62, 0.078], [0.72, 0.076], [0.72, 0.072], [0.84, 0.07], [0.89, 0.05], [0.905, 0]], 10, cast, Surf.concrete)
  turned(m, at, [[0.625, 0.08], [0.715, 0.079]], 10, yellow, Surf.concrete)
}

/** A round iron cover in its frame, flush with the road. */
function manhole(m: Mesher, x: number, z: number, yaw: number) {
  const y = ROAD + 0.008
  m.ring(x, z, y, 0.29, 0.36, 0, TAU, rgb('#625f58'), Surf.concrete, 0, 12)
  m.ring(x, z, y, 0, 0.29, 0, TAU, rgb('#4b4743'), Surf.concrete, 0, 12)
  const at = placed(x, z, yaw, y + 0.003)
  for (const o of [-0.18, -0.09, 0, 0.09, 0.18]) { const l = Math.sqrt(0.0625 - o * o) ; m.quad(at(-l, 0, o - 0.016), at(l, 0, o - 0.016), at(l, 0, o + 0.016), at(-l, 0, o + 0.016), rgb('#6b655e'), Surf.concrete, [0, 1, 0]) }
}
/** A brick inspection chamber with its square cast cover, and the soil pipe that comes down the wall into it. */
function chamber(m: Mesher, at: Place, yaw: number, out: number) {
  const o = at(0, 0, 0), top = LAWN + 0.24
  m.box(o[0], 0.05, o[2], 1, top - 0.05, 1, rgb('#a39c8e'), Surf.concrete, yaw); m.box(o[0], top, o[2], 0.72, 0.035, 0.72, rgb('#77736b'), Surf.concrete, yaw, { bottom: true }); m.box(o[0], top + 0.035, o[2], 0.6, 0.02, 0.6, rgb('#504c47'), Surf.concrete, yaw, { bottom: true })
  for (const e of [-0.2, 0.2]) { const h = at(e, 0, 0); m.box(h[0], top + 0.055, h[2], 0.09, 0.02, 0.03, rgb('#2c2a28'), Surf.metal, yaw) }
  const wall = -(out - 0.14), pvc = rgb('#8d9092'), elbow = 0.42
  pipe(m, [at(0, 0.12, -0.45), at(0, 0.16, wall + 0.12), at(0, elbow, wall), at(0, 3.4, wall)], [0.055, 0.055, 0.055, 0.055], 8, pvc)
  for (const y of [0.9, 2.1, 3.2]) { const c = at(0, y, wall); m.box(c[0], c[1], c[2], 0.2, 0.05, 0.16, rgb('#6d7072'), Surf.metal, yaw) }
}
function grating(m: Mesher, at0: Place) {
  const at: Place = (x, y, z) => at0(x, y + 0.008, z)
  m.quad(at(-0.4, 0, -0.2), at(0.4, 0, -0.2), at(0.4, 0, 0.2), at(-0.4, 0, 0.2), rgb('#5b5851'), Surf.concrete, [0, 1, 0])
  m.quad(at(-0.35, 0.002, -0.15), at(0.35, 0.002, -0.15), at(0.35, 0.002, 0.15), at(-0.35, 0.002, 0.15), rgb('#0d0d0d'), Surf.concrete, [0, 1, 0])
  for (let i = 0; i < 7; i++) { const x = -0.3 + i * 0.1; m.quad(at(x - 0.017, 0.004, -0.15), at(x + 0.017, 0.004, -0.15), at(x + 0.017, 0.004, 0.15), at(x - 0.017, 0.004, 0.15), rgb('#5d5853'), Surf.concrete, [0, 1, 0]) }
}

/** Low cast edging that holds the lawn back from a path, wherever there is lawn. */
export function edging(rings: number[][][], ground: Ground, district: (x: number, z: number) => Mesher) {
  for (const ring of rings) for (let i = 0, area = ring.reduce((s, p, k) => { const q = ring[(k + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0); i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az)
    if (l < 0.02) continue
    const ux = (bx - ax) / l, uz = (bz - az) / l, way = ground.walk.inside((ax + bx) / 2 + uz * 0.06, (az + bz) / 2 - ux * 0.06) ? -1 : ground.walk.inside((ax + bx) / 2 - uz * 0.06, (az + bz) / 2 + ux * 0.06) ? 1 : Math.sign(area)
    const nx = uz * way, nz = -ux * way, lawn = (s: number) => !ground.hard(ax + ux * s + nx * 0.12, az + uz * s + nz * 0.12), steps = Math.max(1, Math.ceil(l / 0.8))
    const lay = (from: number, to: number) => {
      const m = district(ax, az), at = (s: number, o: number, y: number): V3 => [ax + ux * s + nx * o, y, az + uz * s + nz * o], a = from - 0.03, b = to + 0.03
      m.quad(at(a, 0, 0.245), at(b, 0, 0.245), at(b, 0.09, 0.24), at(a, 0.09, 0.24), padTone, Surf.concrete, [0, 1, 0])
      m.quad(at(a, 0.09, 0.15), at(b, 0.09, 0.15), at(b, 0.09, 0.24), at(a, 0.09, 0.24), padTone, Surf.concrete, [nx, 0, nz], [0.75, 0.75, 1, 1])
      m.quad(at(a, 0, 0.19), at(b, 0, 0.19), at(b, 0, 0.245), at(a, 0, 0.245), padTone, Surf.concrete, [-nx, 0, -nz], [0.75, 0.75, 1, 1])
    }
    let from = -1
    for (let k = 0; k < steps; k++) { const s = (k + 0.5) / steps * l; if (lawn(s)) { if (from < 0) from = k / steps * l } else if (from >= 0) { lay(from, k / steps * l); from = -1 } }
    if (from >= 0) lay(from, l)
  }
}

/** White bars laid along the road, or a painted hump across it. */
export function crossing(m: Mesher, c: Crossing) {
  const { ux, uz } = c, at = (s: number, y: number, o: number): V3 => [c.x + ux * s - uz * o, y, c.z + uz * s + ux * o]
  for (const [from, to] of c.spans) {
    if (c.kind === 'zebra') {
      const n = Math.floor((to - from - 0.3) / 0.9), first = (from + to) / 2 - (n - 1) * 0.45
      for (let i = 0; i < n; i++) { const o = first + i * 0.9, y = ROAD + 0.014; m.quad(at(-1.5, y, o - 0.23), at(1.5, y, o - 0.23), at(1.5, y, o + 0.23), at(-1.5, y, o + 0.23), paint, Surf.concrete, [0, 1, 0]) }
      continue
    }
    const n = Math.max(2, Math.round((to - from - 0.2) / 0.5)), wide = (to - from - 0.2) / n, rise: P2[] = [[-0.45, 0], [-0.27, 0.036], [-0.09, 0.05], [0.09, 0.05], [0.27, 0.036], [0.45, 0]]
    for (let i = 0; i < n; i++) for (let k = 1; k < rise.length; k++) {
      const [s0, y0] = rise[k - 1], [s1, y1] = rise[k], o0 = from + 0.1 + i * wide, o1 = o0 + wide, l = Math.hypot(s1 - s0, y1 - y0), n1 = (y0 - y1) / l
      m.quad(at(s0, ROAD - 0.008 + y0, o0), at(s1, ROAD - 0.008 + y1, o0), at(s1, ROAD - 0.008 + y1, o1), at(s0, ROAD - 0.008 + y0, o1), i % 2 ? yellow : tar, Surf.concrete, [ux * n1, (s1 - s0) / l, uz * n1])
    }
  }
}

/** Whether paint or a hump covers this part of a road, so lane dashes and kerbs give way to it. */
export const onCrossing = (crossings: Crossing[], x: number, z: number, room = 1.6) => crossings.some((c) => Math.abs((x - c.x) * c.ux + (z - c.z) * c.uz) < room && Math.hypot(x - c.x, z - c.z) < 12)

/** Draws one piece. Small things are left out on phones. */
export function furnish(m: Mesher, piece: Piece, words: Lettering[], low: boolean) {
  const { kind, x, z, yaw } = piece, at = placed(x, z, yaw)
  if (kind === 'lamp') lamp(m, { x, z, yaw, tall: !!piece.tall }, low)
  else if (kind === 'bench') bench(m, x, z, yaw, low)
  else if (kind === 'bins') bins(m, at, yaw, low)
  else if (kind === 'signpost') signpost(m, at, piece, words, low)
  else if (kind === 'board') noticeBoard(m, at, yaw, piece.text ?? '', words, low)
  else if (kind === 'nameboard') nameboard(m, at, yaw, piece.text ?? '', words)
  else if (kind === 'cycles') cycles(m, at, Math.abs(Math.round(x * 3 + z)), low)
  else if (kind === 'water') water(m, at, yaw, low)
  else if (low) return
  else if (kind === 'hydrant') hydrant(m, at, yaw)
  else if (kind === 'camera') camera(m, at, yaw)
  else if (kind === 'bollard') bollard(m, placed(x, z, yaw, 0.2))
  else if (kind === 'chamber') chamber(m, at, yaw, piece.out ?? 1.5)
  else if (kind === 'manhole') manhole(m, x, z, yaw)
  else if (kind === 'grating') grating(m, placed(x, z, yaw, ROAD))
}

/** Furniture people and bicycles go round. Lamps and sign posts are solid already, for everyone. */
export const lowPieces = (pieces: Piece[]): LowObstacle[] => pieces.filter((p) => ['bench', 'bins', 'board', 'nameboard', 'water', 'cycles', 'hydrant', 'bollard'].includes(p.kind))
  .map(({ kind, x, z, yaw }) => ({ x, z, yaw, half: footprint[kind], height: kind === 'bollard' ? 0.9 : kind === 'bench' ? 0.8 : 2 }))
/** Tall things nobody walks or drives through. */
export function solidPosts(pieces: Piece[]): Polygon[] {
  return pieces.flatMap((p): Polygon[] => {
    const r = p.kind === 'lamp' || p.kind === 'signpost' || p.kind === 'camera' ? 0.07 : 0
    return r ? [[[[p.x - r, p.z - r], [p.x + r, p.z - r], [p.x + r, p.z + r], [p.x - r, p.z + r], [p.x - r, p.z - r]]]] : []
  })
}
