import { ShapeUtils, Vector2 } from 'three'
import { insideRing, type P2, type Polygon, type Shelter } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { Surf, rgb, type Mesher, type V3 } from './mesher.ts'
import { walkFittings, walkSolids, type WalkFittings } from './walk-fittings.ts'

/** The fronts of buildings drawn after photographs: data/campus/fronts.json. The roofs in `shelters` reach raise() through the world build. */
export interface Fronts {
  /** Per building: the walls at the ground, and the roof on columns over them. */
  shelters: Record<string, Shelter & { walls: P2[] }>
  /** Raised floors and steps. */
  terraces: WalkFittings['terraces']
  planters: { id: string; center?: P2; radius?: P2; ring?: P2[]; rise: number; band: 'pale' | 'granite'; plants: 'hedge' | 'cycad' | 'croton'; plantHeightM?: number }[]
  /** Nothing in a planter grows here, so a name behind it stays readable. */
  clear: P2[][]
  /** Grass joints in circles and spokes round one point. */
  radialPaving: { center: P2; from: number; to: number; rings: number; spokes: number; within: P2[][] }[]
  /** Dark joints between large slabs. */
  joints: PavingGrid[]
  /** A stone ball, on a dish and a foot unless it is `bare`. */
  spheres: { id: string; at: P2; radius: number; bare?: boolean }[]
  /** Tapering white slabs that stand on their own. `base` and `top` are width and depth. */
  pylons: { id: string; at: P2; yaw: number; height: number; base: P2; top: P2 }[]
}
const TAU = Math.PI * 2, g = 0.17, white = rgb('#f3f1ea'), granite = rgb('#3b3c40'), soil = rgb('#5d4a38')
const closed = (ring: P2[]) => [...ring, ring[0]]
const dish = ({ radius, bare }: { radius: number; bare?: boolean }) => bare ? radius : radius * 2.6
const planterRing = ({ center, radius, ring }: Fronts['planters'][number]): P2[] => ring ?? Array.from({ length: 24 }, (_, i): P2 => [center![0] + Math.cos(i * TAU / 24) * radius![0], center![1] + Math.sin(i * TAU / 24) * radius![1]])
const steps = (terraces: Fronts['terraces']): WalkFittings => ({ terraces, ramps: [], hedges: [], boards: [] })

/** What people cannot walk through, and the floors they stand on, from the same list the drawing uses. */
export function frontSolids({ shelters, terraces, planters, spheres, pylons }: Fronts) {
  const { solids, floors } = walkSolids(steps(terraces))
  const box = ([x, z]: P2, w: number, d: number, yaw = 0) => { const c = Math.cos(yaw), s = Math.sin(yaw), at = (a: number, b: number): P2 => [x + a * w / 2 * c + b * d / 2 * s, z - a * w / 2 * s + b * d / 2 * c]; solids.push([closed([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)])]) }
  for (const { columns } of Object.values(shelters)) for (const { at, size } of columns) for (const p of at) box(p, size, size)
  for (const p of planters) solids.push([closed(planterRing(p))])
  for (const { at: [x, z], ...ball } of spheres) solids.push([closed(Array.from({ length: 12 }, (_, i): P2 => [x + Math.cos(i * TAU / 12) * dish(ball), z + Math.sin(i * TAU / 12) * dish(ball)]))])
  for (const { at, yaw, base } of pylons) box(at, base[0], base[1], yaw)
  return { solids, floors }
}
/** Adds the fronts to what the walker, the vehicles and the drone already know of. */
export function withFronts<T extends { fittings: { solids: P2[][][]; floors: { height: number; polygons: Polygon[] }[] }; roofs: { ring: P2[]; top: number }[] }>(found: T, fronts: Fronts): T {
  const { solids, floors } = frontSolids(fronts)
  found.fittings.solids.push(...solids); found.fittings.floors.push(...floors)
  // A drone stays above the edge of a roof, which stands out over the walls it knows.
  found.roofs.push(...Object.values(fronts.shelters).map(({ roof, under, parapet }) => ({ ring: closed(roof), top: under + parapet + 4 })))
  return found
}
const flatTop = (solid: Mesher, ring: P2[], y: number, color: V3, surf: number) => solid.polygon(ring, ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []), y, color, surf as 0)
const sides = (solid: Mesher, ring: P2[], low: number, high: number, color: V3, surf: number) => {
  const area = ring.reduce((sum, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return sum + ax * bz - bx * az }, 0)
  ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az) || 1, out = Math.sign(area); solid.quad([ax, low, az], [bx, low, bz], [bx, high, bz], [ax, high, az], color, surf as 0, [(bz - az) / l * out, 0, (ax - bx) / l * out], [0.85, 0.85, 1, 1]) })
}

/** `lines` holds the joints that lie flat on the paving; the caller keeps them above it. */
export function drawFronts({ terraces, planters, clear, radialPaving, joints, spheres, pylons }: Fronts, sinkAt: (p: P2) => Sink, lines: Mesher) {
  walkFittings(steps(terraces), sinkAt)
  for (const planter of planters) {
    const ring = planterRing(planter), [cx, cz] = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length), { solid, beds } = sinkAt([cx, cz])
    const top = g + planter.rise, inner = ring.map(([x, z]): P2 => { const l = Math.hypot(x - cx, z - cz); return [x - (x - cx) / l * 0.24, z - (z - cz) / l * 0.24] }), stoneTone = planter.band === 'pale' ? rgb('#cfc8b8') : granite
    sides(solid, ring, g - 0.1, top, planter.band === 'pale' ? white : granite, Surf.concrete)
    ring.forEach((a, i) => { const k = (i + 1) % ring.length; solid.quad([a[0], top, a[1]], [ring[k][0], top, ring[k][1]], [inner[k][0], top, inner[k][1]], [inner[i][0], top, inner[i][1]], stoneTone, Surf.concrete, [0, 1, 0]) })
    flatTop(solid, inner, top - 0.05, soil, Surf.step)
    const xs = inner.map(([x]) => x), zs = inner.map(([, z]) => z)
    const gap = planter.plants === 'cycad' ? 1.15 : 0.62
    let n = 0
    for (let x = Math.min(...xs) + gap / 2; x < Math.max(...xs); x += gap) for (let z = Math.min(...zs) + gap / 2; z < Math.max(...zs); z += gap) if (insideRing(x, z, closed(inner)) && !clear.some((ring) => insideRing(x, z, closed(ring)))) {
      n++
      const tall = planter.plantHeightM ?? 0.55
      beds.push(planter.plants === 'croton' ? { species: 'croton', x, y: top - 0.1, z, height: tall, crown: 1.05 } : planter.plants === 'cycad' ? { species: n % 3 ? 'cycad' : 'croton', x, y: top - 0.1, z, height: n % 3 ? 1 : 0.8, crown: n % 3 ? 1.5 : 1 } : { species: 'hedge', x, y: top - 0.1, z, height: tall, crown: 0.95 })
    }
  }
  for (const paving of radialPaving) grassJoints(lines, paving)
  for (const grid of joints) for (const [ring] of pavingJoints(grid)) flatTop(lines, ring.slice(0, -1), 0.23, rgb('#6f6c68'), Surf.step)
  for (const { at: [x, z], yaw, height, base, top } of pylons) {
    const { solid } = sinkAt([x, z]), c = Math.cos(yaw), s = Math.sin(yaw), at = (a: number, b: number, [w, d]: P2, y: number): V3 => [x + a * w / 2 * c + b * d / 2 * s, y, z - a * w / 2 * s + b * d / 2 * c]
    const around: P2[] = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
    around.forEach(([a, b], i) => { const [e, f] = around[(i + 1) % 4], nx = (a + e) / 2, nz = (b + f) / 2; solid.quad(at(a, b, base, 0.1), at(e, f, base, 0.1), at(e, f, top, g + height), at(a, b, top, g + height), white, Surf.concrete, [nx * c + nz * s, 0.05, -nx * s + nz * c], [0.85, 0.85, 1, 1]) })
    solid.quad(at(-1, 1, top, g + height), at(1, 1, top, g + height), at(1, -1, top, g + height), at(-1, -1, top, g + height), white, Surf.concrete, [0, 1, 0])
  }
  for (const { at: [x, z], radius: r, bare } of spheres) {
    const { solid } = sinkAt([x, z]), wide = dish({ radius: r }), sand = rgb(bare ? '#d9d6cd' : '#a79b87')
    if (!bare) {
    solid.cylinder(x, g - 0.05, z, r * 1.5, r * 0.75, 0.42, 14, sand, Surf.concrete)
    solid.cylinder(x, g + 0.35, z, r * 1.1, wide, 0.2, 22, sand, Surf.concrete, false)
    solid.cylinder(x, g + 0.55, z, wide, wide, 0.07, 22, sand, Surf.concrete)
    }
    const cy = bare ? g + r * 0.93 : g + 0.6 + r * 0.9, at = (i: number, j: number): V3 => { const a = i * TAU / 24, b = j * Math.PI / 14; return [x + Math.cos(a) * Math.sin(b) * r, cy + Math.cos(b) * r, z + Math.sin(a) * Math.sin(b) * r] }
    for (let i = 0; i < 24; i++) for (let j = 0; j < 13; j++) { const a = (i + 0.5) * TAU / 24, b = (j + 0.5) * Math.PI / 14; solid.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), sand, Surf.concrete, [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]) }
  }
}
/** Thin green lines a hair above the paving, broken off at its edge. */
function grassJoints(solid: Mesher, { center: [cx, cz], from, to, rings, spokes, within }: Fronts['radialPaving'][number]) {
  const inside = (x: number, z: number) => within.some((ring) => insideRing(x, z, closed(ring)))
  const y = 0.245, half = 0.045, grass = rgb('#6d7a45')
  const piece = (ax: number, az: number, bx: number, bz: number) => {
    if (!inside(ax, az) || !inside(bx, bz)) return
    const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * half, nz = (bx - ax) / l * half
    solid.quad([ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz], grass, Surf.concrete, [0, 1, 0])
  }
  for (let r = from; r <= to; r += rings) { const n = Math.ceil(r * 7); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; piece(cx + Math.cos(a) * r, cz + Math.sin(a) * r, cx + Math.cos(b) * r, cz + Math.sin(b) * r) } }
  for (let k = 0; k < spokes; k++) { const c = Math.cos(k / spokes * TAU), s = Math.sin(k / spokes * TAU); for (let r = from; r < to; r += 0.5) piece(cx + c * r, cz + s * r, cx + c * (r + 0.5), cz + s * (r + 0.5)) }
}

/** Dark joints between large paving slabs, in two directions across one paved area. */
interface PavingGrid { ring: P2[]; angle: number; spacing: number; width?: number }
function pavingJoints({ ring, angle, spacing, width = 0.18 }: PavingGrid): Polygon[] {
  return [angle, angle + Math.PI / 2].flatMap((turn) => {
    const u: P2 = [Math.cos(turn), Math.sin(turn)], n: P2 = [-u[1], u[0]], across = ring.map(([x, z]) => x * n[0] + z * n[1]), joints: Polygon[] = []
    for (let d = Math.min(...across) + spacing / 2; d < Math.max(...across); d += spacing) {
      // Where the line enters and leaves the area.
      const cuts = ring.slice(1).flatMap((b, i) => {
        const a = ring[i], p = across[i] - d, q = across[i + 1] - d
        return (p > 0) === (q > 0) ? [] : [(a[0] + (b[0] - a[0]) * p / (p - q)) * u[0] + (a[1] + (b[1] - a[1]) * p / (p - q)) * u[1]]
      }).sort((a, b) => a - b)
      const at = (along: number, side: number): P2 => [u[0] * along + n[0] * (d + side), u[1] * along + n[1] * (d + side)]
      for (let k = 1; k < cuts.length; k += 2) joints.push([[at(cuts[k - 1], -width / 2), at(cuts[k], -width / 2), at(cuts[k], width / 2), at(cuts[k - 1], width / 2), at(cuts[k - 1], -width / 2)]])
    }
    return joints
  })
}
