import { plantObstacle, type LowObstacle } from '../low-obstacles'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CircleGeometry,
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, LineBasicMaterial, LineSegments, DirectionalLight, DoubleSide, Float32BufferAttribute, FogExp2, Group, HemisphereLight, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, Path, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3, Vector4, type Material, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer, BufferAttribute,
} from 'three'
import type { CampusData } from '../campus-scene'
import { BedLevels, Forest, contactShade, gardens, forestQuality, foliageDepthMaterial, foliageMaterial, type ForestShared } from './forest'
import { buildSpecies, speciesModels } from './tree-models'
import { blendRig, createSky, rigs, skyEnvironment, skylight, type LightRig, type Lighting } from './sky'
import { litByLamps, bakeLamps, lampUniforms, type Lamp } from './night'
import { live } from '../life/live'
import { splashStep } from '../splash'
import type { Scene } from 'three'
import { mirrorUniforms, overWater, PuddleMirror } from './puddles'
import { architectureMaterial, asphaltMaterial, glassMaterial, marshMaterial, courtMaterial, pavingMaterial, shoulderMaterial, terrainMaterial, townMaterial, waterMaterial, yardMaterial, type GroundShared } from './materials'
import { Mesher, Surf, rgb } from './mesher'
import { nearestAccess, raise, wallsReach, randomFrom, type P2, type Polygon, type Sign, type StyledBuilding } from './architecture'
import { auditoriumGarden } from './auditorium'
import { fountainWalk, walkEnd } from './fountain-walk'
import * as landmarks from './landmarks'
import * as furniture from './furniture'
import * as nearby from './locality'
import { NEAR_TOWERS } from './locality'
import * as construction from './construction'
import localityData from '../../../../data/campus/locality.json'
import streetRules from '../../../../data/campus/street-furniture.json'
import { isFinishing, setGlowFloor } from './finish'
import { Atmosphere, softRadius } from './atmosphere'
import { GrassField } from './grass'
import { footing, Treads } from './footing'
import type { CarShape } from '../vehicle-models'
import { ParkedCars } from './parked'
import * as amenities from './amenities'
import { groundLineMaterial, groundLines, laneLines, type GroundLine } from './ground-lines'
import { boardFace } from './boards'
import { walkFittings, walkSolids, type WalkFittings } from './walk-fittings'
import walkData from '../../../../data/campus/walk-fittings.json'
import { drawFronts, type Fronts } from './fronts'
import frontData from '../../../../data/campus/fronts.json'
import * as management from './management.ts'
import * as boundaries from './boundaries'
import * as gateWorks from './gate-works'
import * as utilities from './utilities'
import * as theatre from './theatre'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { plazaTop, poolRadius } from './clock-tower'
import { towerLight } from './tower-light'
import * as shops from './shops'
import { furnish, type Fittings } from './seating'
import type { Roofwork } from './roofs.ts'
import * as hostelPark from './hostel-park'
import * as gentsNine from './gents-nine'
import { marbleBench } from './tower-benches'
import { laundry, laundryId, ruin, ruinId } from './hostels'

export type Quality = 'low' | 'balanced' | 'ultra'
interface WorldData {
  extent: { minX: number; minZ: number; width: number; height: number }
  species: string[]; plantCount: number
  /** `roads` is everything a car may use; it is drawn as `asphalt` and `slabRoads`. */
  roads: Polygon[]; asphalt: Polygon[]; slabRoads: Polygon[]; paths: Polygon[]; buildings: StyledBuilding[]
  /** What stands on the two parts of the library, which has no footprint among the buildings. */
  libraryRoofs: Record<string, Roofwork>
  /** Real outlines around the campus: centre x and z, length, width, heading in degrees. */
  houses: [number, number, number, number, number][]; lanes: { width: number; line: P2[] }[]
  landExtent: [number, number, number, number]
  lake: P2[]; saltPans: P2[]; plaza: P2[]
  lot: Polygon[]; paved: Polygon[]; theatre: { center: P2; radius: number; stage: P2[]; fan: P2[]; fence: P2[] }
  busBay: { from: P2; to: P2; count: number; yaw: number; at?: [number, number, number][] }
  amenities: amenities.Amenities
  boundaries: boundaries.Boundaries
  utilities: utilities.Utilities
}
interface Assets { world: WorldData; forest: Int16Array; foliage: Texture; cover: Texture; land: Texture; light: Texture; detail: Texture; asphalt: Texture; paving: Texture; water: Texture; lawn: Texture; soil: Texture; litter: Texture; walls: Texture; clouds: Texture }

const base = import.meta.env.BASE_URL
let cache: { quality: boolean; promise: Promise<Assets> } | null = null
/** World data is shared by every view, so switching from drone to street costs nothing. */
export function loadWorld(compact: boolean) {
  if (cache?.quality === compact) return cache.promise
  const loader = new TextureLoader()
  /** Campus Wi-Fi drops requests, so every file gets three chances. */
  const again = async <T,>(work: () => Promise<T>): Promise<T> => { for (let n = 1; ; n++) try { return await work() } catch (error) { if (n === 3) throw error; await new Promise((r) => setTimeout(r, n * 800)) } }
  const texture = async (file: string, repeat: boolean, color = false) => {
    const t = await again(() => loader.loadAsync(base + file))
    t.colorSpace = color ? SRGBColorSpace : NoColorSpace
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = compact ? 2 : 8
    return t
  }
  /** Wraps round the horizon, and has no small copies: they would show as a seam where the circle closes. */
  const cloudMap = async () => { const t = await texture('world-art/clouds.webp', false); t.wrapS = RepeatWrapping; t.generateMipmaps = false; t.minFilter = LinearFilter; return t }
  let arrived = 0
  const count = <T,>(promise: Promise<T>) => promise.then((value) => { splashStep(38 + ++arrived / 15 * 40); return value })
  const get = (file: string) => again(async () => { const r = await fetch(base + file); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r })
  const promise = Promise.all([
    count(get('world/phase-1/world.json').then((r) => r.json() as Promise<WorldData>)),
    count(get('world/phase-1/forest.bin').then((r) => r.arrayBuffer()).then((b) => new Int16Array(b))),
    count(texture(`world-art/foliage${compact ? '-1k' : ''}.webp`, false, true)),
    count(texture('world/phase-1/ground-cover.webp', false)), count(texture('world/phase-1/ground-light.webp', false)),
    count(texture('world-art/ground-detail.webp', true)), count(texture('world-art/asphalt.webp', true)), count(texture('world-art/paving.webp', true)), count(texture('world-art/water-n.webp', true)),
    count(texture('world-art/lawn.webp', true, true)), count(texture('world-art/soil.webp', true, true)), count(texture('world-art/litter.webp', true, true)), count(cloudMap()), count(texture('world-art/walls.webp', true)), count(texture('world/phase-1/land-around.webp', false)),
  ]).then(([world, forest, foliage, cover, light, detail, asphalt, paving, water, lawn, soil, litter, clouds, walls, land]) => ({ land, world, forest, foliage, cover, light, detail, asphalt, paving, water, lawn, soil, litter, clouds, walls }))
  cache = { quality: compact, promise }
  promise.catch(() => { cache = null })
  return promise
}


interface Bay { x: number; z: number; yaw: number; paint: number; shape: CarShape; car: boolean }
/** Every place along the forecourt and the car standing in it. Drawing and collision both read this list. */
function parkingBays(data: Pick<CampusData, 'routes'>): Bay[] {
  const random = randomFrom('parking'), bays: Bay[] = []
  const roads = data.routes.filter((r) => r.kind === 'road').flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2 + 0.75] as const)))
  const nearRoad = (x: number, z: number, extra: number) => roads.some(([a, b, w]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w + extra
  })
  // From orbit the forecourt is open paving with a few cars nosed up to its west wall, and no bay lines.
  for (let i = 0; i < 11; i++) {
    const x = -61.8, z = 3 + i * 2.75, car = random() >= 0.18, paint = random(), skew = random()
    if (!nearRoad(x, z, 1)) bays.push({ x, z, yaw: Math.PI / 2 * 0 + (skew - 0.5) * 0.08, paint, shape: i % 5 === 2 ? 'suv' : i % 5 === 4 ? 'saloon' : 'hatch', car })
  }
  return bays
}

let laidOut: { world: WorldData; forest: Assets['forest']; plan: furniture.StreetPlan } | null = null
/** Which game each mapped court is for, and which way it lies. */
const courts: Record<string, [amenities.Sport, number]> = { 'way/765612831': ['basketball', 0], 'way/765619667': ['basketball', 0], 'way/765612828': ['tennis', 0], 'way/765612829': ['tennis', 0], 'orbit/volleyball': ['volleyball', 0] }
const midpoint = (ring: P2[]): P2 => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] }

/** Where every piece of street furniture stands. Drawing and collision both read this list. */
function streetPlan(data: CampusData, { world, forest }: Pick<Assets, 'world' | 'forest'>) {
  if (laidOut?.world !== world) laidOut = { world, forest, plan: furniture.planStreet({ data: data as unknown as furniture.Site['data'], world: world as furniture.Site['world'], forest }, streetRules) }
  return laidOut.plan
}

/** Everything the generated world adds that a visitor should not walk or drive through. */
export async function worldObstacles(data: CampusData): Promise<{ solid: Polygon[]; trunks: P2[]; roofs: { ring: P2[]; top: number }[]; walls: { ring: P2[]; top: number }[]; grounds: P2[][]; fittings: Fittings }> {
  const { world, forest } = await loadWorld(compactAssets())
  const bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => world.species.indexOf(n)))
  const trunks: P2[] = []
  for (let i = 0; i < forest.length; i += 6) {
    const x = forest[i] / 10, z = forest[i + 1] / 10
    if (Math.abs(x) < 900 && Math.abs(z) < 460 && !bushes.has(forest[i + 5])) trunks.push([x, z])
  }
  const box = (x0: number, x1: number, z0: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]]
  // Tall enough to clear the parapets, tanks and sloping roofs that stand on each block.
  const roofs = world.buildings.map((b) => ({ ring: b.polygons[0][0] as P2[], top: b.floors * 4 + 3 }))
  const library = data.scenicSpots.find((s) => s.id === 'central-library')?.position as P2 | undefined
  const walls = [...world.buildings, ...library ? landmarks.libraryParts(library) : []].map((b) => ({ ring: b.polygons[0][0] as P2[], top: wallsReach(b) }))
  for (const spot of data.scenicSpots) if (spot.id === 'clock-tower') walls.push(landmarks.towerShaft(spot.position as P2))
  roofs.push({ ring: world.theatre.stage, top: theatre.canopyTop + 1 })
  const court = world.buildings.find((b) => b.style === 'food')
  const fittings = furnish({ cafe: data.scenicSpots.find((s) => s.id === 'metro-cafe')?.position as P2 | undefined, court: court?.polygons[0][0] as P2[] | undefined, snow: world.buildings.find((b) => b.style === 'kiosk')?.polygons[0][0] as P2[] | undefined, store: world.amenities.shopfronts[0], benches: world.amenities.towerBenches?.at, parkBenches: world.amenities.gentsNine.benches, tower: data.scenicSpots.find((s) => s.id === 'clock-tower')?.position as P2 | undefined, library })
  const walks = walkSolids(walkData as unknown as WalkFittings)
  fittings.solids.push(...walks.solids); fittings.floors.push(...walks.floors)
  return { fittings, trunks, roofs, walls, grounds: world.boundaries.grounds ?? [], solid: [...world.amenities.sites.flatMap((s) => construction.siteSolids(s)) as Polygon[], ...boundaries.boundarySolids(world.boundaries) as Polygon[], ...theatre.theatreSolids(world.theatre) as Polygon[], ...shops.shopSolids(world.amenities.flagGround) as Polygon[], ...management.managementSolids() as Polygon[], ...amenities.amenitySolids(world.amenities) as Polygon[], ...utilities.utilitySolids(world.utilities) as Polygon[], ...construction.worksSolids(world.amenities.construction) as Polygon[], ...world.buildings.filter((b) => b.estimated).flatMap((b) => world.amenities.shopfronts.some((s) => s.id === b.id) ? [shops.shopRoom(b.polygons[0][0] as P2[])] : b.style === 'food' ? [landmarks.courtRoom(b.polygons[0][0] as P2[])] : b.polygons), [world.theatre.stage], ...landmarks.coachPlaces(world.busBay).map(({ x, z, yaw }) => gateWorks.turned([x, z], yaw, 5.7, 1.4)), ...data.scenicSpots.filter((s) => s.id === 'main-entrance').flatMap((s) => gateWorks.gateSolids(world.amenities, s.position as P2, s.model.yaw)),
    ...parkingBays(data).filter((b) => b.car).map((b) => box(b.x - 0.85, b.x + 0.85, b.z - 2, b.z + 2)), ...furniture.solidPosts(streetPlan(data, { world, forest }).pieces), ...data.scenicSpots.filter((s) => s.id === 'clock-tower').flatMap((s) => landmarks.towerSolids(s.position as P2) as Polygon[])] }
}
/** Hedges, bushes and street furniture: they stop people and bicycles, but can be looked and driven over. */
export function worldLow(data: CampusData): LowObstacle[] {
  // The street is laid out while the map loads, before anybody can walk.
  if (!laidOut) return []
  const { world, forest } = laidOut, loose = world.species.indexOf('scrub')
  const bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => world.species.indexOf(n))), low = furniture.lowPieces(streetPlan(data, { world, forest }).pieces)
  for (let i = 0; i < forest.length; i += 6) {
    const x = forest[i] / 10, z = forest[i + 1] / 10
    if (Math.abs(x) < 900 && Math.abs(z) < 460 && bushes.has(forest[i + 5])) low.push(plantObstacle(x, z, forest[i + 2] / 100, forest[i + 3] / 100, forest[i + 5] === loose))
  }
  return low
}
/** Phones get the 1K foliage atlas whatever the tier. */
export const compactAssets = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const shapes = (polygons: Polygon[]) => polygons.map(([outer, ...holes]) => {
  const v = (ring: P2[]) => ring.slice(0, -1).map(([x, z]) => new Vector2(x, -z))
  const shape = new Shape(v(outer))
  shape.holes = holes.map((h) => new Path(v(h)))
  return shape
})
const flat = (polygons: Polygon[], y: number) => new ShapeGeometry(shapes(polygons), 1).rotateX(-Math.PI / 2).translate(0, y, 0)

function lay(line: P2[], half: number, y: number, side: number, m: Mesher) {
  for (let i = 1; i < line.length; i++) {
    const at = (k: number, o: number): [number, number, number] => {
      const p = line[k], a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [p[0] - (b[1] - a[1]) / l * (o + side), y, p[1] + (b[0] - a[0]) / l * (o + side)]
    }
    m.quad(at(i - 1, -half), at(i, -half), at(i, half), at(i - 1, half), [1, 1, 1], 0, [0, 1, 0])
  }
}
function ribbon(line: P2[], half: number, y: number, side = 0) { const m = new Mesher(); lay(line, half, y, side, m); return m.build() }

/**
 * The surveyed outline of the lake, walked in short steps: water stops short of it by an uneven margin,
 * and what lies between is mud and reeds. A few reed beds stand in the shallows.
 */
function shoreline(ring: P2[]) {
  const line = ring.slice(0, -1), step = 9, outer: P2[] = [], water: P2[] = [], marsh: P2[] = [], beds: P2[][] = []
  const wobble = (s: number, k: number) => Math.sin(s * 0.021 + k) * 0.5 + Math.sin(s * 0.057 + k * 2.1) * 0.3 + Math.sin(s * 0.13 + k * 4.7) * 0.2
  const area = line.reduce((sum, a, i) => { const b = line[(i + 1) % line.length]; return sum + a[0] * b[1] - b[0] * a[1] }, 0), inward = area > 0 ? 1 : -1
  let walked = 0
  const smooth = (i: number, t: number): P2 => { // Catmull-Rom, so the shore has no corners
    const p = [-1, 0, 1, 2].map((k) => line[(i + k + line.length) % line.length])
    return [0, 1].map((c) => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t * t * t)) as P2
  }
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(length / step))
    for (let k = 0; k < n; k++) {
      const p = smooth(i, k / n), q = smooth(i, (k + 0.5) / n), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const nx = -(q[1] - p[1]) / l * inward, nz = (q[0] - p[0]) / l * inward, w = walked + k * step
      const margin = 11 + wobble(w, 0) * 13 + Math.max(0, wobble(w * 0.6, 3)) * 16, back = 4 + wobble(w, 7) * 7
      outer.push([p[0] - nx * back, p[1] - nz * back]); water.push([p[0] + nx * margin, p[1] + nz * margin]); marsh.push([p[0] + nx * (margin * 0.55 + wobble(w, 11) * 4), p[1] + nz * (margin * 0.55 + wobble(w, 11) * 4)])
      if (wobble(w * 1.7, 5) > 0.62 && k % 3 === 0) {
        const r = 5 + Math.abs(wobble(w, 9)) * 13, cx = p[0] + nx * (margin + r * 1.7 + 6), cz = p[1] + nz * (margin + r * 1.7 + 6)
        beds.push(Array.from({ length: 15 }, (_, j) => { const t = j % 14 / 14 * Math.PI * 2, rr = r * (1 + wobble(j % 14 * 40, w) * 0.5), u = Math.cos(t) * rr * 1.9, v = Math.sin(t) * rr * 0.62; return [cx - nz * u + nx * v, cz + nx * u + nz * v] as P2 }))
      }
    }
    walked += n * step
  }
  const close = (r: P2[]) => [...r, r[0]]
  return { mud: [close(outer)], reeds: [close(outer), close(marsh)], water: [close(water)], beds: beds.map((b) => [b]) }
}

const locality = localityData as unknown as nearby.Locality
/** Black and white arrows, as painted on the concrete between the two sides of the highway. */
function chevrons() {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!
  canvas.width = 384; canvas.height = 128
  ctx.fillStyle = '#d8d5cb'; ctx.fillRect(0, 0, 384, 128); ctx.fillStyle = '#1d1e20'
  for (let i = -1; i < 4; i++) { const x = i * 96; ctx.beginPath(); for (const [px, py] of [[0, 14], [48, 14], [84, 71], [48, 128], [0, 128], [36, 71]]) ctx.lineTo(x + px, py); ctx.fill() }
  ctx.globalAlpha = 0.2; ctx.fillStyle = '#6d5334'
  for (let i = 0; i < 90; i++) ctx.fillRect(Math.sin(i * 91.7) * 192 + 192, 128 - (Math.sin(i * 37.1) + 1) * 34, 3 + i % 11, 60)
  const t = new CanvasTexture(canvas); t.colorSpace = SRGBColorSpace; t.wrapS = RepeatWrapping; t.anisotropy = 8
  return t
}

function signTexture(sign: Sign) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(64, Math.round(1024 * sign.height / sign.width))
  const ctx = canvas.getContext('2d')!
  let size = canvas.height * 0.82
  const font = (s: number) => sign.style === 'logo' ? `italic 800 ${s}px Arial, "Noto Sans", sans-serif` : sign.style === 'sans' ? `700 ${s}px Arial, "Noto Sans", "Noto Sans Tamil", sans-serif` : `${sign.style === 'small-caps' ? 'small-caps ' : ''}600 ${s}px "Times New Roman", "Noto Serif", serif`
  ctx.font = font(size)
  size *= Math.min(1, 990 / ctx.measureText(sign.text).width)
  ctx.font = font(size)
  ctx.fillStyle = sign.color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(sign.text, 512, canvas.height / 2 + size * 0.04)
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The running text of the welcome board. One turn of the texture is the message and a gap as wide as the board. */
function runningText({ text, width, height }: typeof landmarks.welcomeBoard, still: boolean) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, scale = 128 / height, board = Math.round(width * scale)
  const font = (size: number) => `italic 600 ${size}px "Monotype Corsiva", "Apple Chancery", "URW Chancery L", "Lucida Calligraphy", "Segoe Script", cursive`
  let size = 58
  ctx.font = font(size)
  let long = ctx.measureText(text).width
  // Without motion the whole message has to fit at once.
  if (still) { size *= Math.min(1, board * 0.94 / long); ctx.font = font(size); long = ctx.measureText(text).width }
  canvas.width = still ? board : Math.ceil(long + board)
  canvas.height = 128
  ctx.fillStyle = '#0b0a0f'
  ctx.fillRect(0, 0, canvas.width, 128)
  ctx.font = font(size)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [blur, color] of [[16, '#ff2fc0'], [5, '#ff8fe0']] as const) { ctx.shadowColor = '#ff22b8'; ctx.shadowBlur = blur; ctx.fillStyle = color; ctx.fillText(text, canvas.width / 2, 66) }
  // The dark lines between the lamps.
  ctx.shadowBlur = 0
  ctx.fillStyle = 'rgba(8, 6, 12, 0.34)'
  for (let i = 0; i < canvas.width; i += 4) ctx.fillRect(i, 0, 1, 128)
  for (let i = 0; i < 128; i += 4) ctx.fillRect(0, i, canvas.width, 1)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 8
  map.wrapS = RepeatWrapping
  map.repeat.x = board / canvas.width
  return { map, metres: canvas.width / scale }
}

export class CampusWorld extends Group {
  readonly puddles: PuddleMirror
  private lakeShore: P2[] = []
  private welcome: { map: CanvasTexture; metres: number } | null = null
  readonly forest: Forest
  readonly grass: GrassField
  private readonly treads: Treads
  parked!: ParkedCars
  readonly sky: ReturnType<typeof createSky>
  /** Beams, haze, cloud shadows and drifting things. Low graphics and phones do without. */
  readonly air: Atmosphere | null
  readonly sun = new DirectionalLight()
  readonly fill = new HemisphereLight()
  private readonly time = { value: 0 }
  /** Lamps that belong to a building or a yard, and carry no halo of their own. */
  private readonly fixedLamps: Lamp[] = []
  private readonly shared: GroundShared
  private readonly foliage: ForestShared
  private readonly owned: { dispose(): void }[] = []
  private environment: ReturnType<typeof skyEnvironment> | null = null
  private lighting: Lighting = 'day'
  /** The light on screen now, moving from one time of day to the next. */
  private rig: LightRig = rigs.day
  private before: LightRig | null = null
  private turn = 1
  private storm = -1
  private clock = 0
  private halos: Points | null = null
  private shopGround: shops.FlagGround | null = null
  private towerLight: ReturnType<typeof towerLight> | null = null
  private readonly clouds: Texture
  private readonly facades: { center: Vector3; radius: number; detail: Mesh[]; simple: Mesh[] }[] = []
  private readonly shadowKey = new Vector4()
  private frame = 0
  private readonly lamps: furniture.LampPoint[] = []
  readonly fog = new FogExp2('#ffffff', 0.0005)

  constructor(private gl: WebGLRenderer, assets: Assets, data: CampusData, quality: Quality) {
    super()
    const { world } = assets
    const low = quality === 'low'
    this.clouds = assets.clouds
    this.sky = createSky(assets.clouds, low ? 3 : 5)
    const wind = { value: 0 }
    this.shared = {
      plain: low || compactAssets(),
      cover: { value: assets.cover }, land: { value: assets.land }, landAt: { value: new Vector4(...world.landExtent) }, light: { value: assets.light }, detail: { value: assets.detail }, asphalt: { value: assets.asphalt }, paving: { value: assets.paving }, lawn: { value: assets.lawn }, soil: { value: assets.soil }, litter: { value: assets.litter }, walls: { value: assets.walls },
      extent: { value: new Vector4(world.extent.minX, world.extent.minZ, world.extent.width, world.extent.height) }, range: { value: new Vector2(60, 0) }, sun: { value: new Vector3() }, bakedSun: { value: 1 }, wet: { value: 0 }, puddle: { value: new Color() }, mirror: mirrorUniforms(),
    }
    this.puddles = new PuddleMirror(this.shared.mirror)
    this.foliage = { plain: low || compactAssets(), few: quality !== 'ultra' || compactAssets(), atlas: assets.foliage, wind, sun: { value: new Vector3() }, sunLight: { value: new Color() } }
    const own = <T extends { dispose(): void }>(item: T) => { this.owned.push(item); return item }
    const add = (geometry: BufferGeometry, material: Material, options: { cast?: boolean; receive?: boolean; order?: number } = {}) => {
      const mesh = new Mesh(own(geometry), material)
      mesh.castShadow = options.cast ?? false
      mesh.receiveShadow = options.receive ?? true
      mesh.renderOrder = options.order ?? 0
      mesh.matrixAutoUpdate = false
      this.add(mesh)
      return mesh
    }

    // ---------------------------------------------------------------- ground
    add(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2).translate(0, 0.17, 0), own(terrainMaterial(this.shared)), { order: -10 })
    const asphalt = own(asphaltMaterial(this.shared))
    add(flat([...world.asphalt], 0.19), asphalt, { order: -8 })
    const contextRoads = data.landscape.surfaces.filter((s) => s.kind === 'asphalt').flatMap((s) => s.polygons)
    if (contextRoads.length) add(flat(contextRoads, 0.188), asphalt, { order: -9 })
    const slabs = own(pavingMaterial(this.shared, [0.5, 0.46, 0.39], 2.6, 'slab')), brick = own(pavingMaterial(this.shared, [0.52, 0.4, 0.3], 1.5, 'brick')), grooved = own(pavingMaterial(this.shared, [0.36, 0.33, 0.29], 2.2, 'grooved', -4))
    const surface = (kind: string) => data.landscape.surfaces.filter((s) => s.kind === kind).flatMap((s) => s.polygons)
    // The forecourt between the park and Administration doubles as the staff car park.
    const paved = world.paved, forecourt = world.lot
    add(flat([...world.slabRoads], 0.19), slabs, { order: -8 })
    add(flat([...world.paths, ...paved], 0.2), slabs, { order: -7 })
    if (forecourt.length) add(flat(forecourt, 0.2), own(yardMaterial(this.shared)), { order: -7 })
    add(flat([...(data.dividedRoad?.brick ?? [])], 0.205), brick, { order: -6 })
    add(flat(surface('grooved'), 0.215), grooved, { order: -5 })
    this.buildPitches(data, world.amenities.track, own, add)
    const outside = this.buildSurroundings(world, assets, own, add, low)

    // ---------------------------------------------------------------- structures, merged into districts
    const solidMaterial = own(architectureMaterial(this.shared)), pane = own(glassMaterial(this.shared, !low))
    type District = { solid: Mesher; glass: Mesher; near: { solid: Mesher; glass: Mesher }; far: { solid: Mesher; glass: Mesher } }
    const districts = new Map<string, District>()
    const district = (x: number, z: number) => {
      const key = `${Math.floor((x + 900) / 220)}:${Math.floor((z + 450) / 220)}`, pair = () => ({ solid: new Mesher(), glass: new Mesher() })
      return districts.get(key) ?? districts.set(key, { ...pair(), near: pair(), far: pair() }).get(key)!
    }
    const paint = new Mesher(), signs: Sign[] = [], beds: landmarks.Bed[] = []
    outside({ solidMaterial, pane, signs })
    const access = data.routes.flatMap((r) => r.lines) as P2[][]
    const walks = streetPlan(data, assets).ground, onPaving = (x: number, z: number) => walks.hard(x, z)
    for (const building of world.buildings) {
      const ring = building.polygons[0][0], cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length
      const { near: close, far } = district(cx, cz)
      if (building.style === 'food') { landmarks.foodCourt(ring as P2[], { ...district(cx, cz), signs, beds }); this.fixedLamps.push(...landmarks.courtLamps(ring as P2[])); continue }
      const front = world.amenities.shopfronts.find((s) => s.id === building.id)
      if (front) { const here = district(cx, cz); shops.shopfront(front, { ...here, solid: shops.painted(here.solid, paint), signs, beds }); continue }
      if (management.managementIds.includes(building.id)) continue
      if (building.id === ruinId) { ruin(district(cx, cz), low); continue }
      if (building.id === laundryId) { const here = district(cx, cz); laundry(ring as P2[], { ...here, solid: shops.painted(here.solid, paint), signs, beds }, low); continue }
      if (building.style === 'stall') {
        const here = { ...district(cx, cz), signs, beds }, place = world.amenities.stalls.find((s) => s.id === building.id), roof = world.amenities.sheds.find((s) => `shed/${s.id}` === building.id)
        if (place) amenities.stall(place, here, low); else if (roof?.as) gateWorks.southShed(roof, here.solid, signs); else if (roof) amenities.shed(roof, here.solid)
        continue
      }
      if (world.amenities.stands.some((s) => s.id === building.id)) { amenities.stand(ring as P2[], district(cx, cz).solid); continue }
      if (building.style === 'kiosk') { landmarks.kiosk(ring as P2[], { ...district(cx, cz), signs, beds }); continue }
      const near = nearestAccess(cx, cz, access)
      const dx = near[0] - cx, dz = near[1] - cz, l = Math.hypot(dx, dz) || 1
      const facing = (w: { n: P2; length: number }) => (w.n[0] * dx + w.n[1] * dz) / l * 12 + Math.min(10, w.length * 0.25)
      raise(building, far.solid, far.glass, signs, facing, true, onPaving)
      // Phones keep the simple facades everywhere; elsewhere full window depth appears up close.
      if (!low) raise(building, close.solid, close.glass, [], facing, false, onPaving)
      if (building.style === 'auditorium') auditoriumGarden(building, { ...district(cx, cz), beds })
    }
    management.drawManagement(world.buildings, { ...district(325, -100), signs, beds }, low)
    const spot = (id: string) => data.scenicSpots.find((s) => s.id === id)
    const sinkAt = (p: P2): landmarks.Sink => ({ ...district(p[0], p[1]), signs, beds })
    const tower = spot('clock-tower'), fountain = spot('water-fountain'), gate = spot('main-entrance'), library = spot('central-library'), cafe = spot('metro-cafe'), temple = spot('vinayakar-temple')
    if (tower) {
      landmarks.clockTower(tower.position, sinkAt(tower.position), low)
      const [x, z] = tower.position, pool = own(new CircleGeometry(poolRadius - 0.01, 48).rotateX(-Math.PI / 2).translate(x, plazaTop - 0.14, z))
      add(pool, own(waterMaterial(assets.water, this.time, '#1d2a29')))
    }
    if (fountain) landmarks.fountainGarden(fountain.position, sinkAt(fountain.position))
    if (fountain && data.landscape.cdcPergola) fountainWalk(data.landscape.cdcPergola.start, [walkEnd, data.landscape.cdcPergola.end[1]], sinkAt(fountain.position).solid)
    if (gate) {
      const works = { ...sinkAt(gate.position), paint: new Mesher() }
      landmarks.mainGate(gate.position, gate.model.yaw, works); gateWorks.vehicleLanes(gate.position, gate.model.yaw, works); gateWorks.parkingWorks(world.amenities, works)
      // Paint lies a hair above the road; the offset keeps it there from the air too.
      const paintMaterial = own(architectureMaterial(this.shared)); Object.assign(paintMaterial, { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -28 })
      add(works.paint.build(), paintMaterial, { order: -3 })
    }
    if (library) landmarks.centralLibrary(library.position, sinkAt(library.position), world.libraryRoofs)
    if (cafe) { landmarks.metroCafe(cafe.position, sinkAt(cafe.position)); this.fixedLamps.push(...landmarks.cafeLamps(cafe.position)) }
    const extra = world.amenities
    const flag = extra.flagGround, ground = sinkAt(flag.clear[0]), green = { ...ground, solid: shops.painted(ground.solid, paint) }
    this.shopGround = flag
    for (const p of flag.parasols) shops.parasol(p, green.solid)
    for (const at of flag.seats) shops.seat(at, green.solid)
    shops.hangFestoon(flag.strings, green.solid); shops.highMast(flag.mast.at, green.solid); shops.flagpole(flag.flagpole.at, green.solid)
    const smooth = new Mesh(own(shops.paintGeometry(paint)), own(litByLamps(new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 })))); smooth.castShadow = smooth.receiveShadow = true; this.add(smooth)
    if (temple) landmarks.vinayakarTemple(temple.position, sinkAt(temple.position))
    { const { garden, benches } = extra.gentsNine; gentsNine.garden(garden, sinkAt(garden.at), low); hostelPark.seats(benches, sinkAt(garden.at), low) }
    amenities.hexagon(extra.hexagon, sinkAt(extra.hexagon.at))
    walkFittings(walkData as unknown as WalkFittings, sinkAt)
    const joints = new Mesher(), jointMaterial = own(architectureMaterial(this.shared)); Object.assign(jointMaterial, { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -28 })
    drawFronts(frontData as unknown as Fronts, sinkAt, joints); add(joints.build(), jointMaterial, { order: -3 })
    for (const board of (walkData as unknown as WalkFittings).boards) {
      const map = own(boardFace(board, { ring: data.boundary.ring, roads: world.roads, paths: world.paths, lake: world.lake, buildings: world.buildings, places: data.scenicSpots }, board.shows !== 'map' ? 512 : low ? 1024 : 2048))
      const face = new PlaneGeometry(board.width, board.height).rotateY(board.yaw).translate(board.at[0], 0.17 + board.low + 0.03 + board.height / 2, board.at[1])
      add(face, own(new MeshStandardMaterial({ map, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16, polygonOffset: true, polygonOffsetFactor: -2 })))
    }
    boundaries.drawBoundaries(world.boundaries, sinkAt, low)
    for (const spot of extra.towerBenches?.at ?? []) marbleBench(sinkAt([spot[0], spot[1]]).solid, spot, low)
    hostelPark.hostelPark(extra.hostelPark, sinkAt(extra.hostelPark.circle.at), low); hostelPark.messFront(extra.hostelPark.mess, sinkAt(extra.hostelPark.mess.at), low); this.fixedLamps.push(...hostelPark.parkLamps(extra.hostelPark), ...hostelPark.groundLamps(extra.gentsGround)); hostelPark.hostelGround(extra.gentsGround, sinkAt(extra.gentsGround.board), low)
    const pondMaterial = own(waterMaterial(assets.water, this.time, '#5d6b52', 0.5))
    for (const { ring } of extra.roadsideWater) add(flat([[[...ring, ring[0]]]], 0.19), pondMaterial, { order: -2 })
    for (const wall of extra.walls) amenities.nameWall(wall, sinkAt(wall.from))
    for (const door of extra.portals) amenities.portal(door, sinkAt(door.at))
    for (const frame of extra.pergolas) amenities.pergola(frame, district(frame.ring[0][0], frame.ring[0][1]).solid)
    for (const light of extra.skylights) { const under = world.buildings.find((b) => b.id === light.on); if (under) amenities.skylights(light, 0.17 + under.floors * 3.75 + 0.1, district(light.at[0][0], light.at[0][1]).solid) }
    for (const [i, row] of extra.bikes.entries()) for (const [k, b] of amenities.bikePlaces(row).entries()) if (!low || k % 2) amenities.bike(district(b.x, b.z).solid, b.x, b.z, b.yaw, i * 7 + k)
    for (const yard of extra.yards) add(flat(yard.polygons, 0.2), own(yard.id === 'gate-parking' ? yardMaterial(this.shared) : yard.kind === 'court' ? courtMaterial(this.shared, [0.205, 0.215, 0.115], 'court-green', -4) : pavingMaterial(this.shared, yard.kind === 'tarmac' ? [0.115, 0.108, 0.104] : yard.kind === 'red' ? [0.34, 0.12, 0.085] : yard.kind === 'pavers' ? [0.27, 0.185, 0.15] : [0.33, 0.315, 0.29], yard.id === 'gate-lanes' ? 2.4 : 5, `yard-${yard.kind}`, -4)), { order: -5 })
    for (const [id, [sport, turn]] of Object.entries(courts)) { const area = data.areas.find((a) => a.id === id); if (area) { const [x, z] = midpoint(area.polygons[0][0] as P2[]); amenities.court(sport, [x, z], district(x, z).solid, low, turn, id === 'way/765619667') } }
    const clayCourt = data.areas.find((a) => a.id === 'orbit/volleyball')
    if (clayCourt) amenities.fence(clayCourt.polygons[0][0] as P2[], district(-333, -15).solid, 3, [1])
    for (const e of world.amenities.edges) amenities.edge(e, district(e.line[0][0], e.line[0][1]).solid)
    amenities.fence(world.theatre.fence, sinkAt(world.theatre.center).solid, 1.5)
    this.fixedLamps.push(...theatre.openAirTheatre(world.theatre, sinkAt(world.theatre.center)))
    this.buildUtilities(world.utilities, assets, sinkAt, low, own, add)
    construction.works(extra.construction, sinkAt([544, 145]), low)
    for (const s of extra.sites) construction.site(s, sinkAt(s.ring[0]), low)
    this.buildStreet(data, assets, district, low, own, add)
    for (const { solid, glass, near, far } of districts.values()) {
      const place = (pair: { solid: Mesher; glass: Mesher }) => [
        ...(pair.solid.empty ? [] : [add(pair.solid.build(), solidMaterial, { cast: true })]), ...(pair.glass.empty ? [] : [add(pair.glass.build(), pane)]),
      ]
      place({ solid, glass })
      const detail = place(near), simple = place(far)
      if (detail.length && simple.length) this.facades.push({ center: simple[0].geometry.boundingSphere!.center, radius: simple[0].geometry.boundingSphere!.radius, detail, simple })
    }
    for (const sign of signs) {
      const map = own(signTexture(sign))
      const mesh = add(new PlaneGeometry(sign.width, sign.height), own(litByLamps(new MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }))), { order: 2 })
      mesh.position.set(...sign.position)
      mesh.rotation.y = sign.yaw
      mesh.updateMatrix()
    }

    if (fountain) {
      const board = landmarks.welcomeBoard, still = matchMedia('(prefers-reduced-motion: reduce)').matches, face = runningText(board, still)
      own(face.map)
      const mesh = add(new PlaneGeometry(board.width, board.height), own(new MeshBasicMaterial({ map: face.map, polygonOffset: true, polygonOffsetFactor: -2 })))
      mesh.position.set(fountain.position[0], board.y, fountain.position[1] - board.out)
      mesh.rotation.y = Math.PI
      mesh.updateMatrix()
      if (!still) this.welcome = face
    }

    this.lightLamps(tower?.position, fountain?.position, own)

    // ---------------------------------------------------------------- planting
    this.forest = new Forest(gl, assets.forest, world.species, this.foliage, forestQuality[quality])
    this.add(this.forest)
    this.plantBeds(beds, own, low)
    for (const median of data.landscape.park.medians) this.edge(median, district)
    const trees: number[][] = []
    for (let i = 0; i < assets.forest.length; i += 6) { const { canopy, palm, crown } = speciesModels[world.species[assets.forest[i + 5]]], stem = canopy?.trunk ?? palm?.trunk ?? 0; if (stem > 0.15) trees.push([assets.forest[i] / 10, assets.forest[i + 1] / 10, stem * assets.forest[i + 3] / 100 / crown]) }
    this.grass = new GrassField(this, this.foliage, this.shared, quality, world.buildings.flatMap((b) => b.polygons), trees)
    this.treads = footing.treads = new Treads(this)
    this.add(this.grass)

    this.air = low || compactAssets() ? null : new Atmosphere(this.lamps.flatMap((l) => l.tall ? [l.x + Math.cos(l.yaw) * 1.5, 8.15, l.z - Math.sin(l.yaw) * 1.5] : [l.x, 3.35, l.z]), assets.forest, world.species, assets.clouds)
    if (this.air) this.add(this.air.points)

    this.sun.castShadow = !low
    const size = quality === 'ultra' ? 4096 : 2048
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.radius = 2.2
    this.add(this.sky.mesh, this.sun, this.sun.target, this.fill)
  }

  private edge(_median: Polygon, _district: unknown) { /* Medians are planted from the inventory layout. */ }

  private buildPitches(data: CampusData, track: amenities.Track, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number }) => Mesh) {
    const lines: GroundLine[] = [], paint = (points: P2[], width: number) => { lines.push({ points, width }) }
    const court = own(courtMaterial(this.shared, [0.155, 0.151, 0.18], 'court-slate', -5)), clay = own(pavingMaterial(this.shared, [0.45, 0.17, 0.08], 9, 'clay', -4))
    const slab = own(courtMaterial(this.shared, [0.34, 0.31, 0.27], 'court-slab', -4)), sky = own(courtMaterial(this.shared, [0.05, 0.21, 0.5], 'court-sky', -5)), deep = own(courtMaterial(this.shared, [0.05, 0.12, 0.1], 'court-key', -6)), violet = own(courtMaterial(this.shared, [0.36, 0.35, 0.47], 'court-violet', -5)), cream = own(courtMaterial(this.shared, [0.52, 0.47, 0.38], 'court-cream', -6)), warm = own(courtMaterial(this.shared, [0.5, 0.43, 0.29], 'court-warm', -7)), dust = own(pavingMaterial(this.shared, [0.36, 0.23, 0.13], 9, 'dust', -4))
    for (const area of data.areas.filter((a) => a.category === 'pitch')) {
      const ring = area.polygons[0][0] as P2[], xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1])
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs)
      const rect = (x0: number, x1: number, z0: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]
      const circle = (r: number, n = 48): P2[] => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(i / n * Math.PI * 2) * r, cz + Math.sin(i / n * Math.PI * 2) * r])
      if (w > 120) {
        paint(circle(66, 90), 0.3)
        add(flat([[rect(cx - 1.5, cx + 1.5, cz - 10, cz + 10)]], 0.21), clay, { order: -4 })
      } else if (area.id === 'way/765612824') {
        const hx = Math.min(w * 0.44, 31), hz = Math.min(d * 0.47, 45)
        // Eight lanes of red-brown earth round the field.
        {
          const shut = (r: P2[]): P2[] => [...r, r[0]]
          add(flat([[shut(track.outer), shut(track.inner)]], 0.208), own(pavingMaterial(this.shared, [0.2, 0.095, 0.062], 9, 'track', -4)), { order: -5 })
          lines.push(...laneLines(track, 0.07))
        }
        for (const shape of [rect(cx - hx, cx + hx, cz - hz, cz + hz), [[cx - hx, cz], [cx + hx, cz]] as P2[], circle(8.2), rect(cx - 16, cx + 16, cz - hz, cz - hz + 13), rect(cx - 16, cx + 16, cz + hz - 13, cz + hz)]) paint(shape, 0.16)
      } else if (courts[area.id]) {
        const [sport] = courts[area.id], move = (points: P2[]): P2[] => points.map(([x, z]) => [cx + x, cz + z]), home = area.id === 'way/765619667'
        const pad: P2[] = home ? rect(cx - 8.6, cx + 8.6, cz - 15.7, cz + 15.7) : ring
        // Both tennis courts lie on one floor, drawn with the yards.
        if (sport !== 'tennis') add(flat([[pad]], 0.21), sport === 'volleyball' ? clay : slab, { order: -5 })
        if (sport === 'tennis') add(flat([[move(amenities.markings('tennis')[0])]], 0.213), court, { order: -4 })
        for (const { outer, tone } of amenities.courtFloor(sport, home)) { const layer = { end: 0, arc: 1, dot: 1, key: 2 }[tone]; add(flat([[move(outer)]], 0.2125 + layer * 0.0018), home ? { end: violet, arc: cream, dot: cream, key: warm }[tone] : tone === 'arc' ? sky : deep, { order: -4.6 + layer * 0.6 }) }
        for (const shape of amenities.markings(sport)) paint(move(shape), sport === 'tennis' ? 0.06 : 0.055)
      }
    }
    const { material, measure } = groundLineMaterial('#e9ece2', 0.82)
    add(groundLines(lines, 0.222), own(material), { order: -2 }).onBeforeRender = measure
  }

  private buildSurroundings(world: WorldData, assets: Assets, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number; cast?: boolean }) => Mesh, low: boolean) {
    const lakeMaterial = own(waterMaterial(assets.water, this.time, '#46606a', 1, this.shared.mirror)), pans = own(waterMaterial(assets.water, this.time, '#7d9aa0', 0.7, this.shared.mirror))
    for (const m of [lakeMaterial, pans]) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -20 }
    const lake = shoreline(world.lake); this.lakeShore = world.lake
    add(flat([lake.mud], 0.2), own(marshMaterial(this.shared, 'mud', -1)), { order: -9 })
    add(flat([lake.reeds], 0.215), own(marshMaterial(this.shared, 'reeds', -2)), { order: -8 })
    add(flat([lake.water], 0.24), lakeMaterial, { order: -6 })
    add(flat(lake.beds, 0.3), own(marshMaterial(this.shared, 'reeds', -4)), { order: -5 })
    add(flat([[[...world.saltPans, world.saltPans[0]]]], 0.24), pans, { order: -6 })
    const highway = own(asphaltMaterial(this.shared)), paint = own(new MeshStandardMaterial({ color: '#d9d6c8', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -30 }))
    // Bare earth where wheels leave the tar.
    const earth = new Mesher(); for (const { line, half } of locality.roads) lay(line, half + 1.9, 0.19, 0, earth)
    add(earth.build(), own(shoulderMaterial(this.shared)), { order: -7 })
    const tar = new Mesher(), marks = new Mesher()
    for (const { line, half } of locality.roads) lay(line, half, 0.2, 0, tar)
    tar.quad(...nearby.mouth, [1, 1, 1], 0, [0, 1, 0])
    for (const [a, b] of nearby.edgeLines(locality)) lay([a, b], 0.07, 0.21, 0, marks)
    for (const [a, b] of nearby.laneDashes(locality, low ? 260 : 900)) lay([a, b], 0.06, 0.21, 0, marks)
    add(tar.build(), highway, { order: -5 }); add(marks.build(), paint, { order: -4 })
    if (world.lanes.length) {
      const lanes = new Mesher()
      for (const { line, width } of world.lanes) lay(line, width / 2, 0.24, 0, lanes)
      add(lanes.build(), highway, { order: -6 })
    }
    // Every house around the campus stands where satellite pictures show it. Only its height and colour are guessed.
    const random = randomFrom('kalavakkam'), houses = new InstancedMesh(own(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), own(townMaterial(this.shared)), world.houses.length)
    const town = houses.material as Material
    const matrix = new Matrix4(), color = new Color(), tones = ['#e8e1d2', '#dccdae', '#c9d3d2', '#e4c9b0', '#c4cfba', '#dedad2', '#cf9f84', '#f0ece2', '#b9c9d6']
    const plain = world.houses.filter((h) => !nearby.housed(locality, h) && !locality.shops.some((s) => Math.hypot(h[0] - s.at[0], h[1] - s.at[1]) < 1.5))
    plain.forEach(([x, z, w, d, heading], i) => {
      const area = w * d, floors = area < 70 ? 1 : area < 260 ? 1 + Math.floor(random() * 2.4) : area < 900 ? 1 + Math.floor(random() * 3) : 1 + Math.floor(random() * 2)
      matrix.makeRotationY(-heading * Math.PI / 180).scale(scaleVector.set(w, 3.2 * floors + 0.7, d)).setPosition(x, 0.1, z)
      houses.setMatrixAt(i, matrix); houses.setColorAt(i, color.set(tones[Math.floor(random() * tones.length)]))
    })
    // Kelambakkam, Siruseri and Thiruporur, seen as pale clusters through the haze.
    const towns = low ? 0 : 900, far = new InstancedMesh(houses.geometry, houses.material, Math.max(1, towns)), pale = ['#efebe2', '#e6dfd0', '#d9dedd', '#f3f1ec', '#dccbb4', '#cfd5cf']
    const centres = Array.from({ length: 26 }, (_, i) => { const a = i * 2.39996 + random() * 0.5, d = 1700 + 2500 * Math.sqrt(random()); return [Math.cos(a) * d, Math.sin(a) * d, 90 + random() * 260] as const }).filter(([x, z]) => Math.abs(x) > 2700 || Math.abs(z) > 2300)
    for (let i = 0; i < towns; i++) {
      const [cx, cz, spread] = centres[i % centres.length], a = random() * 6.283, d = spread * Math.sqrt(-Math.log(1 - random() * 0.95)), tall = random() < 0.035
      const s = tall ? 22 + random() * 14 : 8 + random() * 12, h = tall ? 26 + random() * 24 : 3.6 * (1 + Math.floor(random() * 3.4))
      matrix.makeRotationY(random() * 0.5 + i % centres.length).scale(scaleVector.set(s, h, s * (0.6 + random() * 0.6))).setPosition(cx + Math.cos(a) * d, 0, cz + Math.sin(a) * d)
      far.setMatrixAt(i, matrix); far.setColorAt(i, color.set(pale[Math.floor(random() * pale.length)]))
    }
    far.count = towns
    far.computeBoundingSphere()
    if (towns) this.add(far)
    this.owned.push(far)
    houses.count = plain.length
    houses.computeBoundingSphere()
    this.add(houses)
    this.owned.push(houses)

    // The near houses carry parapets, stair heads, tanks and balconies: one batch for walls, one for boxes, one for drums.
    const parts = nearby.houseParts(locality, world.houses, low)
    const batch = (list: nearby.Part[], geometry: BufferGeometry, material: Material) => {
      const mesh = new InstancedMesh(geometry, material, Math.max(1, list.length))
      list.forEach(([x, y, z, sx, sy, sz, yaw, tone], i) => { mesh.setMatrixAt(i, matrix.makeRotationY(yaw).scale(scaleVector.set(sx, sy, sz)).setPosition(x, y, z)); mesh.setColorAt(i, color.set(tone)) })
      mesh.count = list.length; mesh.castShadow = !low; mesh.receiveShadow = true; mesh.computeBoundingSphere()
      this.add(mesh); this.owned.push(mesh)
      return mesh
    }
    const trim = own(new MeshStandardMaterial({ roughness: 0.9 }))
    batch(parts.bodies, houses.geometry, town); batch(parts.boxes, houses.geometry, trim)
    batch(parts.tanks, own(new CylinderGeometry(0.5, 0.5, 1, low ? 7 : 12).translate(0, 0.5, 0)), trim)

    // Power lines: every mapped pylon, fuller close by, with the cables in a single batch.
    const painted = (m: Mesher) => { const tones = new Float32Array(m.color); return m.build().setAttribute('color', new BufferAttribute(tones, 3)) }  // building empties the mesher
    const galvanised = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.3 })), reach = low ? 1300 : 2400, standing = nearby.pylons(locality, reach)
    for (const heavy of [false, true]) for (const simple of low ? [true] : [false, true]) {
      const list = standing.filter((p) => (p.kv > 150) === heavy && (low || (p.d > NEAR_TOWERS) === simple)); if (!list.length) continue
      const mesh = new InstancedMesh(own(painted(nearby.pylon(heavy ? 220 : 110, heavy ? 6 : 3, simple))), galvanised, list.length)
      list.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeRotationY(p.yaw).setPosition(p.at[0], 0.1, p.at[1])))
      mesh.castShadow = !low; mesh.computeBoundingSphere(); this.add(mesh); this.owned.push(mesh)
    }
    const cables = new LineSegments(own(nearby.wires(locality, reach, low ? 7 : 16)), own(new LineBasicMaterial({ color: '#3a3f42', transparent: true, opacity: 0.8 })))
    this.add(cables)

    const barrier = add(nearby.dividerMesh(locality).build(), own(new MeshStandardMaterial({ map: own(chevrons()), roughness: 0.85 })), { cast: !low })
    barrier.name = 'divider'
    return ({ solidMaterial, pane, signs }: { solidMaterial: Material; pane: Material; signs: Sign[] }) => {
      const sink = { solid: new Mesher(), glass: new Mesher(), signs }
      nearby.mast(locality, sink.solid); nearby.cinema(locality, sink, low); nearby.cinemaYard(locality, sink, low); nearby.flats(locality, sink, low); nearby.emptyFlats(locality, sink, low); nearby.rising(locality, sink, low); nearby.wonderla(locality, sink, low); nearby.shops(locality, world.houses, sink)
      for (const stop of locality.busStops) nearby.busStop(locality, stop, sink, low)
      add(sink.solid.build(), solidMaterial, { cast: true }); add(sink.glass.build(), pane)
    }
  }

  private buildStreet(data: CampusData, assets: Assets, district: (x: number, z: number) => { solid: Mesher; glass: Mesher }, low: boolean, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number }) => Mesh) {
    const { world } = assets, { pieces, crossings, ground } = streetPlan(data, assets)
    const atGate = new furniture.Area(world.amenities.yards.filter((y) => y.id.startsWith('gate-')).flatMap((y) => y.polygons))
    const earthWays = data.routes.filter((r) => world.amenities.unpaved.includes(r.id)).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, 8] as const)))
    const dropped = (x: number, z: number) => near(x, z, earthWays) || ground.walk.inside(x, z) || atGate.inside(x, z) || !atGate.clear(x, z, 0.5) || furniture.onCrossing(crossings.filter((c) => c.kind === 'zebra'), x, z)
    const avenue = data.routes.filter((r) => ['way/1220469457', 'way/384463571'].includes(r.id)).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2 + 1.6] as const)))
    const near = (x: number, z: number, list: readonly (readonly [readonly number[], readonly number[], number])[], extra = 0) => list.some(([a, b, w]) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w + extra
    })
    for (const polygon of world.roads) for (const ring of polygon) for (let i = 1; i < ring.length; i++) for (const piece of nearby.offHighway(locality, ring[i - 1] as P2, ring[i] as P2)) landmarks.kerbs([[[...piece]]], (x, z) => near(x, z, avenue) || x > 770 && Math.abs(z - 60) < 50, district(ring[i][0], ring[i][1]).solid, dropped)
    // Planted median down the main road.
    for (const polygon of data.dividedRoad?.median ?? []) {
      const ring = polygon[0] as P2[]
      for (let i = 1; i < ring.length; i++) landmarks.kerbs([[[ring[i - 1], ring[i]]]], () => true, district(ring[i][0], ring[i][1]).solid)
    }
    // Lane dashes along every mapped road.
    for (const route of data.routes) {
      const road = route.kind === 'road' && !world.amenities.unpaved.includes(route.id)
      for (const line of route.lines) {
        let dash = 2
        for (let i = 1; i < line.length; i++) {
          const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l
          if (l < 0.01) continue
          if (road && !low) for (; dash < l; dash += route.widthM > 6 ? 5 : 7) {
            const lanes = route.widthM >= 16 ? [-4, 4] : [0]
            for (const o of lanes) { const x = ax + ux * dash - uz * o, z = az + uz * dash + ux * o; if (furniture.onCrossing(crossings, x, z, 2.8)) continue; const n = 0.06, m = 1.1; district(x, z).solid.quad([x - ux * m + uz * n, 0.212, z - uz * m - ux * n], [x + ux * m + uz * n, 0.212, z + uz * m - ux * n], [x + ux * m - uz * n, 0.212, z + uz * m + ux * n], [x - ux * m - uz * n, 0.212, z - uz * m + ux * n], rgb('#cfcdc2'), Surf.concrete, [0, 1, 0]) }
          }
          dash = Math.max(0.5, dash - l)
        }
      }
    }
    // Lamps, benches, bins, signs and covers, each where the plan puts it.
    const words: furniture.Lettering[] = []
    for (const piece of [...pieces, ...[...world.amenities.gateLamps, ...world.amenities.parking.lamps].map(([x, z, yaw], i): furniture.Piece => ({ id: `gate-lamp:${i}`, kind: 'lamp', x, z, yaw, tall: true }))]) {
      if (piece.kind === 'lamp') this.lamps.push({ x: piece.x, z: piece.z, yaw: piece.yaw, tall: !!piece.tall })
      furniture.furnish(district(piece.x, piece.z).solid, piece, words, low)
    }
    // The gate is lit from under its own canopies.
    const entrance = data.scenicSpots.find((s) => s.id === 'main-entrance')
    if (entrance) this.lamps.push(...gateWorks.canopyLamps(entrance.position as P2, entrance.model!.yaw))
    for (const c of crossings) furniture.crossing(district(c.x, c.z).solid, c)
    if (!low) furniture.edging([...world.paths, ...data.landscape.park.paths, ...data.landscape.surfaces.filter((s) => s.kind === 'grooved').flatMap((s) => s.polygons as Polygon[]), ...world.paved].flat(), ground, (x, z) => district(x, z).solid)
    if (words.length) add(...this.letter(words, own), { order: 2 })
    const bay = world.busBay
    landmarks.coachPlaces(bay).forEach(({ x, z, yaw }, i) => { const d = district(x, z); landmarks.coach(d.solid, d.glass, x, z, yaw, i % 9 === 4 ? rgb('#eceae3') : undefined) })
    // Staff cars on the paved forecourt between the park and Administration.
    const bays = parkingBays(data)
    
    this.parked = new ParkedCars([...bays.filter((b) => b.car), ...world.amenities.cars.map(([x, z, yaw], i) => ({ ...bays.find((b) => b.car)!, x, z, yaw, paint: i * 0.37 % 1, shape: (['hatch', 'suv', 'saloon'] as const)[i % 3] }))], 0.2, low);
    this.add(this.parked)
  }

  /** Draws the names on every street sign into one picture, so they all cost a single draw. */
  private letter(words: furniture.Lettering[], own: <T extends { dispose(): void }>(t: T) => T): [BufferGeometry, Material] {
    const kinds = [...new Map(words.map((w) => [`${w.text}|${w.color}`, w])).keys()], rows = Math.ceil(kinds.length / 2), canvas = document.createElement('canvas'), tall = 72
    canvas.width = 1024; canvas.height = 2 ** Math.ceil(Math.log2(rows * tall))
    const ctx = canvas.getContext('2d')!
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    kinds.forEach((key, i) => {
      const [text, color] = key.split('|')
      const font = (size: number) => { ctx.font = `600 ${size}px "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` }
      font(50)
      // Long names are set smaller, and only a little narrower, so the letters keep their shape.
      font(50 * Math.min(1, 496 / ctx.measureText(text).width * 1.12))
      ctx.fillStyle = color
      ctx.fillText(text, 256 + (i % 2) * 512, (Math.floor(i / 2) + 0.53) * tall, 496)
    })
    const map = own(new CanvasTexture(canvas)), sheet = new Mesher()
    map.colorSpace = SRGBColorSpace; map.anisotropy = 8
    for (const w of words) {
      const i = kinds.indexOf(`${w.text}|${w.color}`), c = Math.cos(w.yaw) * w.width / 2, s = Math.sin(w.yaw) * w.width / 2, [x, y, z] = w.position, h = w.height / 2, u = (i % 2) / 2, v = 1 - Math.floor(i / 2) * tall / canvas.height
      sheet.quad([x - c, y - h, z + s], [x + c, y - h, z - s], [x + c, y + h, z - s], [x - c, y + h, z + s], [1, 1, 1], 0, [Math.sin(w.yaw), 0, Math.cos(w.yaw)], undefined, [u, v - tall / canvas.height, u + 0.5, v])
    }
    return [sheet.build(), own(litByLamps(new MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })))]
  }

  /** The wells and the open channels. */
  private buildUtilities(plan: utilities.Utilities, assets: Assets, sinkAt: (at: P2) => landmarks.Sink, low: boolean, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number; cast?: boolean }) => Mesh) {
    const pools = utilities.wells(plan.wells, sinkAt)
    // Every pool that is drawn is well water, deep in its ring.
    const still = own(waterMaterial(assets.water, this.time, '#161d17', 0.12)); still.envMapIntensity = 0.7
    if (pools.length) add(own(mergeGeometries(pools.map((p) => flat([[p.ring]], p.y)))), still)
    if (plan.outlet) utilities.drainMouth(plan.outlet, sinkAt(plan.outlet.at))
    for (const channel of plan.channels) { utilities.channelEdges(channel, sinkAt, low); if (!channel.lid) add(utilities.channelBed(channel), own(utilities.channelMaterial(channel, this.time)), { order: -5 }) }
  }

  /** Paints every lamp into the light map that all night surfaces read, and hangs a small halo on each head. */
  private lightLamps(tower: P2 | undefined, fountain: P2 | undefined, own: <T extends { dispose(): void }>(t: T) => T) {
    const extent = this.shared.extent.value, lamps: Lamp[] = this.lamps.map((l) => l.tall
      ? { x: l.x + Math.cos(l.yaw) * 1.5, y: 8.2, z: l.z - Math.sin(l.yaw) * 1.5, color: '#ffd29a', power: 430, radius: 26, reach: 8 }
      : { x: l.x, y: 3.4, z: l.z, color: '#ffdca8', power: 78, radius: 14, reach: 4.5 })
    const heads = lamps.length
    // The clock tower has its own four floodlights, laid over its faces by tower-light.ts, so its pool and floor stay dark. The steps get a little warmth from the lamps in them.
    if (tower) for (const [flight, r] of [15.5, 22.5, 29.6].entries()) for (const middle of [9, 131, 250]) for (const turn of [-30, -18, -6, 6, 18, 30]) { const a = (middle + turn) * Math.PI / 180; lamps.push({ x: tower[0] + Math.cos(a) * r, y: 3.6 - flight, z: tower[1] + Math.sin(a) * r, color: '#ffc46b', power: 2.2, radius: 11, reach: 6 }) }
    for (const [dx, dz] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) if (fountain) lamps.push({ x: fountain[0] + dx, y: 6, z: fountain[1] + dz, color: '#f1f4ff', power: 300, radius: 26, reach: 7 })
    // The small lamps on the pergola pillars, all facing the water.
    if (fountain) for (let k = 0; k < 24; k++) { const a = (7.5 + k * 15) * Math.PI / 180; lamps.push({ x: fountain[0] + Math.cos(a) * 11, y: 2.3, z: fountain[1] + Math.sin(a) * 11, color: '#d5ffe9', power: 32, radius: 21, reach: 2.6 }) }
    lamps.push(...this.fixedLamps)
    const flag = this.shopGround
    if (flag) lamps.push(...shops.mastLamps(flag.mast.at), ...flag.seats.map(([x, z]): Lamp => ({ x, y: 3.4, z, color: '#ffcf8a', power: 26, radius: 9, reach: 4 })))
    lampUniforms.uLamps.value = own(bakeLamps(lamps, extent))
    lampUniforms.uLampMap.value.copy(extent)

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!, g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,240,214,1)'); g.addColorStop(0.12, 'rgba(255,222,170,.55)'); g.addColorStop(0.4, 'rgba(255,196,120,.13)'); g.addColorStop(1, 'rgba(255,180,100,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    const map = own(new CanvasTexture(canvas)), points = own(new BufferGeometry())
    map.colorSpace = SRGBColorSpace
    points.setAttribute('position', new Float32BufferAttribute(lamps.slice(0, heads).flatMap((l) => [l.x, l.y - 0.02, l.z]), 3))
    this.halos = new Points(points, own(new PointsMaterial({ map, size: 2.6, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false })))
    this.halos.visible = false
    this.halos.renderOrder = 3
    this.add(this.halos)
    if (tower) { this.towerLight = own(towerLight(tower, map)); this.add(this.towerLight.group) }
  }

  private plantBeds(beds: landmarks.Bed[], own: <T extends { dispose(): void }>(t: T) => T, low: boolean) {
    const material = own(foliageMaterial(this.foliage)), depth = own(foliageDepthMaterial(this.foliage))
    const matrix = new Matrix4(), shapes = new Map<string, ReturnType<typeof buildSpecies>>()
    const shape = (species: string, detail: 0 | 1) => { const key = species + detail; return shapes.get(key) ?? shapes.set(key, own(buildSpecies(species, detail))).get(key)! }
    // One set for each garden, so a garden behind the camera costs nothing and a distant one is drawn simply.
    for (const here of gardens(beds)) {
      const rooted = here.filter((b) => b.y < 6 && b.species !== 'bougainvillea')
      for (const species of new Set(here.map((b) => b.species))) {
        const list = here.filter((b) => b.species === species)
        const meshes = (low ? [1] as const : [0, 1] as const).map((detail) => {
          const mesh = new InstancedMesh(shape(species, detail), material, list.length)
          // Lengths of a hedge follow its run and keep nearly one height; every other plant is turned, stretched and tilted its own way.
          list.forEach((b, i) => {
            const own = Math.sin(i * 12.9 + b.x), hedge = b.species === 'hedge' || b.species === 'golden'
            matrix.makeRotationY(b.yaw ?? i * 2.4 + b.x).scale(scaleVector.set(b.crown * (hedge ? 1 : 1 + own * 0.14), b.height * (1 + own * (hedge ? 0.03 : 0.13)), b.crown * (hedge ? 1 + own * 0.04 : 1 - own * 0.12)))
            mesh.setMatrixAt(i, matrix.setPosition(b.x, b.y, b.z))
          })
          // Each caster costs a draw. Low flowers have their contact patch, and from far off only hedges and the pergola's flowers throw a shadow anyone can see.
          mesh.castShadow = species !== 'bedding' && (detail === 0 || species === 'hedge' || species === 'golden' || species === 'bougainvillea')
          mesh.receiveShadow = true
          mesh.customDepthMaterial = depth
          mesh.computeBoundingSphere()
          this.owned.push(mesh)
          return mesh
        })
        this.add(low ? meshes[0] : new BedLevels(meshes[0], meshes[1]))
      }
      if (!rooted.length) continue
      const shade = contactShade(rooted.length)
      rooted.forEach((b, i) => shade.setMatrixAt(i, matrix.makeRotationY(b.yaw ?? 0).scale(scaleVector.set(b.crown * 1.12, 1, b.crown * 1.08)).setPosition(b.x, b.y + 0.012, b.z)))
      own(shade.geometry); own(shade.material as Material); this.owned.push(shade)
      this.add(shade)
    }
  }

  setLighting(lighting: Lighting) {
    this.before = this.environment ? blendRig(this.rig, this.rig, 0, 0) : null
    this.turn = this.before ? 0 : 1
    this.lighting = lighting
    const rig = rigs[lighting]
    this.environment?.dispose()
    this.environment = skyEnvironment(this.gl, rig, this.clouds)
    this.storm = -1
    this.applyRig(this.before ?? rig)
    return { environment: this.environment.texture, intensity: rig.environment, fog: this.fog }
  }
  private applyRig(rig: LightRig) {
    this.rig = rig
    this.sky.apply(rig)
    this.sun.color.copy(rig.sunColor)
    this.sun.intensity = rig.sunIntensity
    this.fill.color.copy(rig.skyFill)
    this.fill.groundColor.copy(rig.groundFill)
    this.fill.intensity = rig.fill
    this.shared.range.value.y = rig.night
    this.shared.sun.value.copy(rig.sun)
    // Building shadows are baked for the morning sun only.
    this.shared.bakedSun.value = this.lighting === 'day' ? (this.before ? this.turn : 1) * (1 - (rig.storm ?? 0)) : 0
    this.shared.puddle.value.copy(rig.horizon).lerp(rig.zenith, 0.25)
    this.foliage.sun.value.copy(rig.sun)
    this.foliage.sunLight.value.copy(rig.sunColor).multiplyScalar(rig.sunIntensity)
    // With the finishing pass, haze is mixed before the picture is toned; without it, after.
    this.fog.color.copy(isFinishing(this.gl) ? rig.fog : displayed(rig.fog, rig.exposure))
    setGlowFloor(this.gl, 3.4 - rig.night * 2.3)
    // Haze over land is a shade deeper than the sky behind it, which is what draws the horizon.
    if (!rig.night) this.fog.color.multiply(new Color(0.88, 0.92, 0.94))
    // Lamps come on as the last of the evening goes.
    lampUniforms.uLampsOn.value = Math.min(1, Math.max(0, (rig.night - 0.3) / 0.5))
    if (this.halos) this.halos.visible = lampUniforms.uLampsOn.value > 0.01
    this.towerLight?.set(lampUniforms.uLampsOn.value)
    this.fog.density = rig.fogDensity
    this.forest.setLight(rig)
    this.air?.apply(rig)
    this.gl.toneMappingExposure = rig.exposure
  }

  /** `focus` is what the shadow map should cover; `reach` its half-width in metres. */
  update(camera: PerspectiveCamera, elapsed: number, focus: Vector3, reach: number, street: boolean) {
    this.time.value = elapsed
    this.foliage.wind.value = elapsed
    this.sky.tick(elapsed)
    if (this.welcome) this.welcome.map.offset.x = elapsed * 0.6 / this.welcome.metres % 1
    const passed = Math.min(0.1, Math.max(0, elapsed - this.clock)), storm = street ? live.rain : 0
    this.clock = elapsed
    this.shared.wet.value += (storm - this.shared.wet.value) * Math.min(1, passed * (storm > this.shared.wet.value ? 0.5 : 0.06))
    if (this.turn < 1 || Math.abs(storm - this.storm) > 0.004) {
      this.turn = Math.min(1, this.turn + passed / 7)
      this.storm = storm
      const ease = this.turn * this.turn * (3 - 2 * this.turn)
      this.applyRig(blendRig(this.before ?? rigs[this.lighting], rigs[this.lighting], ease, storm))
    }
    const rig = this.rig, shadow = this.sun.shadow.camera
    // Haze thins with altitude, as it does over the coast.
    this.fog.density = rig.fogDensity / (1 + camera.position.y / 320)
    this.fill.intensity = skylight(rig, camera.position.y)
    for (const f of this.facades) {
      const close = f.center.distanceTo(camera.position) - f.radius < 130
      for (const m of f.detail) m.visible = close
      for (const m of f.simple) m.visible = !close
    }
    if (Math.abs(shadow.right - reach) > reach * 0.12) {
      shadow.left = shadow.bottom = -reach
      shadow.right = shadow.top = reach
      shadow.near = 1
      shadow.far = reach * 3 + 260
      shadow.updateProjectionMatrix()
      if (this.air) this.sun.shadow.radius = softRadius(shadow.near, shadow.far)
      this.sun.shadow.normalBias = Math.min(0.5, reach * 2 / this.sun.shadow.mapSize.x * 1.6)
    }
    // Snap to shadow texels so edges do not crawl as the camera moves.
    const texel = street ? reach * 2 / this.sun.shadow.mapSize.x * 4 : shadow.right * 0.16
    const x = Math.round(focus.x / texel) * texel, z = Math.round(focus.z / texel) * texel
    this.sun.target.position.set(x, 0, z)
    this.sun.position.copy(rig.sun).multiplyScalar(reach * 1.4 + 120).add(this.sun.target.position)
    this.sun.target.updateMatrixWorld()
    // From the air nothing that casts a shadow moves, so the map is redrawn only when its frame does.
    const settled = this.shadowKey.x === x && this.shadowKey.y === z && this.shadowKey.z === shadow.right && this.shadowKey.w === rig.sun.x
    this.sun.shadow.autoUpdate = false
    this.frame++
    if (!settled || (street ? this.frame % 2 === 0 : this.frame < 5 || this.frame % 240 === 0)) this.sun.shadow.needsUpdate = true
    this.shadowKey.set(x, z, shadow.right, rig.sun.x)
    this.shared.range.value.x = this.sun.castShadow ? Math.max(20, camera.position.distanceTo(focus) + reach * 0.82) : 1
    this.air?.update(camera.position, elapsed, this.sun, this.fog.density, camera.position.y < 40, this.gl.domElement.height * camera.projectionMatrix.elements[5] / 2)
    this.forest.update(camera)
    this.grass.update(camera)
    this.parked.update(camera)
  }

  /** Redraws what the puddles show. Grass is left out: it is fine, costly and never missed upside down. */
  mirror(scene: Scene, camera: PerspectiveCamera) { const { x, y, z } = camera.position; this.puddles.draw(this.gl, scene, camera, this.shared.wet.value, [this.grass], overWater(this.lakeShore, x, y, z)) }

  dispose() {
    this.puddles.dispose()
    this.forest.dispose()
    this.grass.dispose()
    if (footing.treads === this.treads) footing.treads = null
    this.parked.dispose()
    this.sky.dispose()
    this.air?.dispose()
    this.environment?.dispose()
    this.sun.dispose()
    this.owned.forEach((item) => item.dispose())
  }
}
const scaleVector = new Vector3()

/** three.js blends fog after tone mapping, so give it the colour the sky ends up on screen. */
function displayed(color: Color, exposure: number) {
  const [r, g, b] = [color.r, color.g, color.b].map((v) => v * exposure / 0.6)
  const a = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b]
    .map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081))
  return new Color(Math.min(1, Math.max(0, 1.60475 * a[0] - 0.53108 * a[1] - 0.07367 * a[2])), Math.min(1, Math.max(0, -0.10208 * a[0] + 1.10813 * a[1] - 0.00605 * a[2])), Math.min(1, Math.max(0, -0.00327 * a[0] - 0.07276 * a[1] + 1.07602 * a[2])))
}

/** Mounts the generated campus into the React scene and drives it each frame. */
export function World({ data, lighting, quality, street, onReady }: { data: CampusData; lighting: Lighting; quality: Quality; street: boolean; onReady?: () => void }) {
  const { gl, scene, invalidate, get } = useThree()
  const [assets, setAssets] = useState<Assets | null>(null)
  const [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    let live = true
    loadWorld(compactAssets()).then((a) => { if (live) setAssets(a) }, (e: Error) => { if (live) setError(e) })
    return () => { live = false }
  }, [])
  const world = useMemo(() => {
    if (!assets) return null
    splashStep(84)
    const started = performance.now(), built = new CampusWorld(gl, assets, data, quality)
    performance.measure('ssn-world-build', { start: started, end: performance.now() })
    return built
  }, [assets, data, gl, quality])
  useEffect(() => { if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { ssnWorld: { gl, world, get } }) }, [gl, world])
  useEffect(() => () => world?.dispose(), [world])
  useEffect(() => {
    if (!world) return
    const { environment, intensity, fog } = world.setLighting(lighting)
    scene.environment = environment
    scene.environmentIntensity = intensity
    scene.fog = fog
    world.forest.invalidate()
    invalidate()
    return () => { scene.environment = null; scene.fog = null }
  }, [world, lighting, scene, invalidate])
  const ready = useRef(false)
  const focus = useMemo(() => new Vector3(), []), ahead = useMemo(() => new Vector3(), [])
  useFrame(({ camera, clock }) => {
    if (!world) return
    camera.getWorldDirection(ahead)
    if (street) {
      const reach = quality === 'ultra' ? 70 : 52
      focus.copy(camera.position).addScaledVector(ahead, reach * 0.55).setY(0)
      world.update(camera as PerspectiveCamera, clock.elapsedTime, focus, reach, true)
    } else {
      const distance = Math.min(900, camera.position.y / Math.max(0.12, -ahead.y))
      focus.copy(camera.position).addScaledVector(ahead, distance).setY(0)
      world.update(camera as PerspectiveCamera, clock.elapsedTime, focus, Math.max(70, Math.min(420, distance * 0.95)), false)
    }
    // Phones and the low setting keep the plain sky shine.
    if (quality !== 'low' && !compactAssets()) world.mirror(scene, camera as PerspectiveCamera)
    if (!ready.current) { ready.current = true; onReady?.() }
  }, -1)
  if (error) throw error
  return world ? <primitive object={world as Object3D} dispose={null} /> : null
}
