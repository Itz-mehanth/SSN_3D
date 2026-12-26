import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, FogExp2, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, Path, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3, Vector4, type Material, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three'
import type { CampusData } from '../campus-scene'
import { Forest, forestQuality, foliageMaterial, type ForestShared } from './forest'
import { buildSpecies } from './tree-models'
import { blendRig, createSky, rigs, skyEnvironment, type LightRig, type Lighting } from './sky'
import { bakeLamps, lampUniforms, type Lamp } from './night'
import { live } from '../life/live'
import { splashStep } from '../splash'
import { architectureMaterial, asphaltMaterial, glassMaterial, marshMaterial, pavingMaterial, terrainMaterial, waterMaterial, yardMaterial, type GroundShared } from './materials'
import { Mesher, Surf, rgb } from './mesher'
import { raise, randomFrom, type P2, type Polygon, type Sign, type StyledBuilding } from './architecture'
import * as landmarks from './landmarks'
import { GrassField } from './grass'
import type { CarShape } from '../vehicle-models'
import { ParkedCars } from './parked'
import { boardFace } from './boards'

export type Quality = 'low' | 'balanced' | 'ultra'
interface WorldData {
  extent: { minX: number; minZ: number; width: number; height: number }
  species: string[]; plantCount: number
  roads: Polygon[]; paths: Polygon[]; buildings: StyledBuilding[]
  lake: P2[]; highways: P2[][]; bypass: P2[]; saltPans: P2[]; plaza: P2[]
  theatre: { center: P2; radius: number; yaw: number }
  busBay: { from: P2; to: P2; count: number; yaw: number }
  frontages: landmarks.Frontages
}
interface Assets { world: WorldData; forest: Int16Array; foliage: Texture; cover: Texture; light: Texture; detail: Texture; asphalt: Texture; paving: Texture; water: Texture }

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
  let arrived = 0
  const count = <T,>(promise: Promise<T>) => promise.then((value) => { splashStep(38 + ++arrived / 9 * 40); return value })
  const get = (file: string) => again(async () => { const r = await fetch(base + file); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r })
  const promise = Promise.all([
    count(get('world/phase-1/world.json').then((r) => r.json() as Promise<WorldData>)),
    count(get('world/phase-1/forest.bin').then((r) => r.arrayBuffer()).then((b) => new Int16Array(b))),
    count(texture(`world-art/foliage${compact ? '-1k' : ''}.webp`, false, true)),
    count(texture('world/phase-1/ground-cover.webp', false)), count(texture('world/phase-1/ground-light.webp', false)),
    count(texture('world-art/ground-detail.webp', true)), count(texture('world-art/asphalt.webp', true)), count(texture('world-art/paving.webp', true)), count(texture('world-art/water-n.webp', true)),
  ]).then(([world, forest, foliage, cover, light, detail, asphalt, paving, water]) => ({ world, forest, foliage, cover, light, detail, asphalt, paving, water }))
  cache = { quality: compact, promise }
  promise.catch(() => { cache = null })
  return promise
}

const isForecourt = (p: Polygon) => p[0].every(([x, z]) => x > -75 && x < 8 && z > -30 && z < 52)
interface Bay { x: number; z: number; yaw: number; paint: number; shape: CarShape; bay: boolean; car: boolean }
/** Every marked bay on the forecourt and the car standing in it. Drawing and collision both read this list. */
function parkingBays(data: Pick<CampusData, 'landscape' | 'routes'>): Bay[] {
  const random = randomFrom('parking'), bays: Bay[] = []
  const roads = data.routes.filter((r) => r.kind === 'road').flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2 + 0.75] as const)))
  const nearRoad = (x: number, z: number, extra: number) => roads.some(([a, b, w]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w + extra
  })
  for (let i = 0; i < 16; i++) {
    const x = -58 + i * 2.75, z = 30 - (i > 14 ? 3 : 0) + (i / 16) * -4, car = random() >= 0.2, paint = random()
    if (!nearRoad(x, z, 1)) bays.push({ x, z, yaw: Math.PI / 2 + 0.06, paint, shape: i % 5 === 2 ? 'suv' : i % 5 === 4 ? 'saloon' : 'hatch', bay: false, car })
  }
  const yard = data.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons as Polygon[]).filter(isForecourt)
  const inYard = (x: number, z: number) => yard.some((p) => { let hit = false; const r = p[0]; for (let i = 1; i < r.length; i++) if ((r[i - 1][1] > z) !== (r[i][1] > z) && x < r[i - 1][0] + (z - r[i - 1][1]) * (r[i][0] - r[i - 1][0]) / (r[i][1] - r[i - 1][1])) hit = !hit; return hit })
  for (const [row, fill] of [[17.5, 0.62], [4.5, 0.74], [-1.2, 0.7], [-13, 0.55]]) for (let i = 0; i < 27; i++) {
    const x = -66 + i * 2.7, z = row - i * 0.05, [stand, slide, face, skew, paint, kind] = Array.from({ length: 6 }, random)
    if (![[-2, -3.2], [2, -3.2], [-2, 3.2], [2, 3.2]].every(([dx, dz]) => inYard(x + dx, z + dz)) || nearRoad(x, z, 1.5)) continue
    bays.push({ x, z: z + (slide - 0.5) * 0.5, yaw: (face < 0.5 ? 1 : -1) * Math.PI / 2 + (skew - 0.5) * 0.06, paint, shape: kind < 0.36 ? 'saloon' : kind < 0.6 ? 'suv' : 'hatch', bay: true, car: stand < fill })
  }
  return bays
}

/** Everything the generated world adds that a visitor should not walk or drive through. */
export async function worldObstacles(data: Pick<CampusData, 'landscape' | 'routes'>): Promise<{ solid: Polygon[]; trunks: P2[]; steps: { height: number; polygons: Polygon[] }[] }> {
  const { world, forest } = await loadWorld(compactAssets())
  const bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => world.species.indexOf(n)))
  const trunks: P2[] = []
  for (let i = 0; i < forest.length; i += 6) {
    const x = forest[i] / 10, z = forest[i + 1] / 10
    if (Math.abs(x) < 900 && Math.abs(z) < 460 && !bushes.has(forest[i + 5])) trunks.push([x, z])
  }
  const box = (x0: number, x1: number, z0: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]]
  const { from, to } = world.busBay, fronts = landmarks.frontageFittings(world.frontages), theatre = landmarks.theatreFittings(world.theatre.center, world.theatre.yaw)
  const columns = world.buildings.flatMap((b) => (b.shelter?.columns ?? []).flatMap(({ at, size }) => at.map(([x, z]) => box(x - size / 2, x + size / 2, z - size / 2, z + size / 2))))
  return { trunks, steps: [...theatre.floors, ...fronts.floors], solid: [...theatre.solids.map((ring) => [ring]), ...columns, ...fronts.solids.map((ring) => [ring]), ...world.buildings.filter((b) => b.estimated).flatMap((b) => b.polygons), box(from[0] - 6, to[0] + 7, to[1] - 2, from[1] + 2),
    ...parkingBays(data).filter((b) => b.car).map((b) => box(b.x - 0.85, b.x + 0.85, b.z - 2, b.z + 2))] }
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

function ribbon(line: P2[], half: number, y: number, side = 0) {
  const m = new Mesher()
  for (let i = 1; i < line.length; i++) {
    const at = (k: number, o: number): [number, number, number] => {
      const p = line[k], a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [p[0] - (b[1] - a[1]) / l * (o + side), y, p[1] + (b[0] - a[0]) / l * (o + side)]
    }
    m.quad(at(i - 1, -half), at(i, -half), at(i, half), at(i - 1, half), [1, 1, 1], 0, [0, 1, 0])
  }
  return m.build()
}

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

function signTexture(sign: Sign) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(64, Math.round(1024 * sign.height / sign.width))
  const ctx = canvas.getContext('2d')!
  let size = canvas.height * 0.82
  const font = (s: number) => `600 ${s}px "Times New Roman", "Noto Serif", serif`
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
  private welcome: { map: CanvasTexture; metres: number } | null = null
  readonly forest: Forest
  readonly grass: GrassField | null
  parked!: ParkedCars
  readonly sky: ReturnType<typeof createSky>
  readonly sun = new DirectionalLight()
  readonly fill = new HemisphereLight()
  private readonly time = { value: 0 }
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
  private readonly facades: { center: Vector3; radius: number; detail: Mesh[]; simple: Mesh[] }[] = []
  private readonly shadowKey = new Vector4()
  private frame = 0
  private readonly lamps: landmarks.LampPoint[] = []
  readonly fog = new FogExp2('#ffffff', 0.0005)

  constructor(private gl: WebGLRenderer, assets: Assets, data: CampusData, quality: Quality) {
    super()
    const { world } = assets
    const low = quality === 'low'
    this.sky = createSky(low ? 3 : 5)
    const wind = { value: 0 }
    this.shared = {
      cover: { value: assets.cover }, light: { value: assets.light }, detail: { value: assets.detail }, asphalt: { value: assets.asphalt }, paving: { value: assets.paving },
      extent: { value: new Vector4(world.extent.minX, world.extent.minZ, world.extent.width, world.extent.height) }, range: { value: new Vector2(60, 0) }, sun: { value: new Vector3() }, bakedSun: { value: 1 }, wet: { value: 0 }, puddle: { value: new Color() },
    }
    this.foliage = { atlas: assets.foliage, wind, sun: { value: new Vector3() }, sunLight: { value: new Color() } }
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
    add(flat([...world.roads], 0.19), asphalt, { order: -8 })
    const contextRoads = data.landscape.surfaces.filter((s) => s.kind === 'asphalt').flatMap((s) => s.polygons)
    if (contextRoads.length) add(flat(contextRoads, 0.188), asphalt, { order: -9 })
    const slabs = own(pavingMaterial(this.shared, [0.5, 0.46, 0.39], 2.6, 'slab')), brick = own(pavingMaterial(this.shared, [0.52, 0.4, 0.3], 1.5, 'brick')), grooved = own(pavingMaterial(this.shared, [0.36, 0.33, 0.29], 2.2, 'grooved', -4))
    const surface = (kind: string) => data.landscape.surfaces.filter((s) => s.kind === kind).flatMap((s) => s.polygons)
    // The forecourt between the park and Administration doubles as the staff car park.
    const paved = surface('paving'), forecourt = paved.filter(isForecourt)
    add(flat([...world.paths, ...paved.filter((p) => !forecourt.includes(p))], 0.2), slabs, { order: -7 })
    if (forecourt.length) add(flat(forecourt, 0.2), own(yardMaterial(this.shared)), { order: -7 })
    add(flat([...data.landscape.park.paths, ...(data.dividedRoad?.sidewalk ?? [])], 0.205), brick, { order: -6 })
    add(flat(surface('grooved'), 0.215), grooved, { order: -5 })
    this.buildPitches(data, own, add)
    this.buildSurroundings(world, assets, own, add, low)

    // ---------------------------------------------------------------- structures, merged into districts
    const solidMaterial = own(architectureMaterial(this.shared)), pane = own(glassMaterial(this.shared))
    type District = { solid: Mesher; glass: Mesher; near: { solid: Mesher; glass: Mesher }; far: { solid: Mesher; glass: Mesher } }
    const districts = new Map<string, District>()
    const district = (x: number, z: number) => {
      const key = `${Math.floor((x + 900) / 220)}:${Math.floor((z + 450) / 220)}`, pair = () => ({ solid: new Mesher(), glass: new Mesher() })
      return districts.get(key) ?? districts.set(key, { ...pair(), near: pair(), far: pair() }).get(key)!
    }
    const signs: Sign[] = [], beds: landmarks.Bed[] = []
    // Walks added by hand run past some buildings. They must not turn a building's entrance and name round to face them.
    const access = data.routes.filter(({ id }) => !id.startsWith('estimate/') || id.startsWith('estimate/park-')).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [(l[i][0] + b[0]) / 2, (l[i][1] + b[1]) / 2] as P2)))
    for (const building of world.buildings) {
      const ring = building.polygons[0][0], cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length
      const { near: close, far } = district(cx, cz)
      const near = access.reduce((best, p) => Math.hypot(p[0] - cx, p[1] - cz) < Math.hypot(best[0] - cx, best[1] - cz) ? p : best, access[0])
      const dx = near[0] - cx, dz = near[1] - cz, l = Math.hypot(dx, dz) || 1
      const facing = (w: { n: P2; length: number }) => (w.n[0] * dx + w.n[1] * dz) / l * 12 + Math.min(10, w.length * 0.25)
      raise(building, far.solid, far.glass, signs, facing, true)
      // Phones keep the simple facades everywhere; elsewhere full window depth appears up close.
      if (!low) raise(building, close.solid, close.glass, [], facing)
    }
    const spot = (id: string) => data.scenicSpots.find((s) => s.id === id)
    const sinkAt = (p: P2): landmarks.Sink => ({ ...district(p[0], p[1]), signs, beds })
    const tower = spot('clock-tower'), fountain = spot('water-fountain'), gate = spot('main-entrance'), library = spot('central-library'), cafe = spot('metro-cafe'), rishabh = spot('rishabh-food-court'), ashwins = spot('ashwins-store'), temple = spot('vinayakar-temple')
    if (tower) landmarks.clockTower(tower.position, sinkAt(tower.position))
    if (fountain) landmarks.fountainGarden(fountain.position, sinkAt(fountain.position))
    if (gate) landmarks.mainGate(gate.position, gate.model.yaw, sinkAt(gate.position))
    if (library) landmarks.centralLibrary(library.position, sinkAt(library.position), library.parts!)
    for (const [shop, draw] of [[cafe, landmarks.metroCafe], [rishabh, landmarks.rishabhFoodCourt], [ashwins, landmarks.ashwinsStore]] as const) if (shop) landmarks.turned(shop.position, shop.model.yaw, sinkAt(shop.position), draw)
    if (temple) landmarks.vinayakarTemple(temple.position, sinkAt(temple.position))
    landmarks.turned(world.theatre.center, world.theatre.yaw, sinkAt(world.theatre.center), landmarks.openAirTheatre)
    landmarks.frontages(world.frontages, sinkAt)
    const admin = world.buildings.find(({ id }) => id === 'way/765612844')
    if (admin) for (const [[x, z], height, crown] of landmarks.adminFlowers) beds.push({ species: 'bougainvillea', x, y: 4.4, z, height, crown })
    this.buildStreet(data, world, district, low)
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
      const mesh = add(new PlaneGeometry(sign.width, sign.height), own(new MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })), { order: 2 })
      mesh.position.set(...sign.position)
      mesh.rotation.y = sign.yaw
      mesh.updateMatrix()
    }

    for (const board of world.frontages.boards) {
      const map = own(boardFace(board, { ring: data.boundary.ring, roads: world.roads, paths: world.paths, lake: world.lake, buildings: world.buildings, places: data.scenicSpots }, board.shows === 'map' ? low ? 1024 : 2048 : 512))
      const mesh = add(new PlaneGeometry(board.width, board.height), own(new MeshStandardMaterial({ map, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16, polygonOffset: true, polygonOffsetFactor: -2 })))
      mesh.position.set(board.at[0], 0.17 + board.low + 0.03 + board.height / 2, board.at[1])
      mesh.rotation.y = board.yaw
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

    const shops = Object.entries(landmarks.shopLights).flatMap(([id, lights]) => { const at = spot(id); if (!at) return []; const c = Math.cos(at.model.yaw), s = Math.sin(at.model.yaw); return lights.map(([dx, dz]): P2 => [at.position[0] + dx * c + dz * s, at.position[1] - dx * s + dz * c]) })
    this.lightLamps(tower?.position, fountain?.position, shops, own)

    // ---------------------------------------------------------------- planting
    this.forest = new Forest(gl, assets.forest, world.species, this.foliage, forestQuality[quality])
    this.add(this.forest)
    this.plantBeds(beds, own, low)
    for (const median of data.landscape.park.medians) this.edge(median, district)
    this.grass = low ? null : new GrassField(this, this.foliage, this.shared, quality === 'ultra' ? 60000 : 18000, quality === 'ultra' ? 17 : 10)
    if (this.grass) this.add(this.grass)

    this.sun.castShadow = !low
    const size = quality === 'ultra' ? 4096 : 2048
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.radius = 2.2
    this.add(this.sky.mesh, this.sun, this.sun.target, this.fill)
  }

  private edge(_median: Polygon, _district: unknown) { /* Medians are planted from the inventory layout. */ }

  private buildPitches(data: CampusData, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number }) => Mesh) {
    const line = own(new MeshBasicMaterial({ color: '#e9ece2', side: DoubleSide, transparent: true, opacity: 0.82, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 }))
    const court = own(pavingMaterial(this.shared, [0.09, 0.22, 0.36], 9, 'court', -4)), clay = own(pavingMaterial(this.shared, [0.42, 0.25, 0.14], 9, 'clay', -4))
    const loop = (points: P2[], width = 0.12) => ribbon(points, width / 2, 0.222)
    for (const area of data.areas.filter((a) => a.category === 'pitch')) {
      const ring = area.polygons[0][0] as P2[], xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1])
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs)
      const rect = (x0: number, x1: number, z0: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]
      const circle = (r: number, n = 48): P2[] => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(i / n * Math.PI * 2) * r, cz + Math.sin(i / n * Math.PI * 2) * r])
      if (w > 120) {
        add(loop(circle(66, 90), 0.3), line, { order: -3 })
        add(flat([[rect(cx - 1.5, cx + 1.5, cz - 10, cz + 10)]], 0.21), clay, { order: -4 })
      } else if (area.id === 'way/765612824') {
        const hx = Math.min(w * 0.44, 31), hz = Math.min(d * 0.47, 45)
        for (const shape of [rect(cx - hx, cx + hx, cz - hz, cz + hz), [[cx - hx, cz], [cx + hx, cz]] as P2[], circle(8.2), rect(cx - 16, cx + 16, cz - hz, cz - hz + 13), rect(cx - 16, cx + 16, cz + hz - 13, cz + hz)]) add(loop(shape, 0.16), line, { order: -3 })
      } else if (w < 40) {
        add(flat([[ring]], 0.21), area.id === 'way/765612831' ? clay : court, { order: -4 })
        add(loop(ring), line, { order: -3 })
        add(loop([[cx - w / 2, cz], [cx + w / 2, cz]]), line, { order: -3 })
        add(loop(circle(1.8, 24)), line, { order: -3 })
      }
    }
  }

  private buildSurroundings(world: WorldData, assets: Assets, own: <T extends { dispose(): void }>(t: T) => T, add: (g: BufferGeometry, m: Material, o?: { order?: number; cast?: boolean }) => Mesh, low: boolean) {
    const lakeMaterial = own(waterMaterial(assets.water, this.time)), pans = own(waterMaterial(assets.water, this.time, '#7d9aa0'))
    for (const m of [lakeMaterial, pans]) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -20 }
    const lake = shoreline(world.lake)
    add(flat([lake.mud], 0.2), own(marshMaterial(this.shared, 'mud', -1)), { order: -9 })
    add(flat([lake.reeds], 0.215), own(marshMaterial(this.shared, 'reeds', -2)), { order: -8 })
    add(flat([lake.water], 0.24), lakeMaterial, { order: -6 })
    add(flat(lake.beds, 0.3), own(marshMaterial(this.shared, 'reeds', -4)), { order: -5 })
    add(flat([[[...world.saltPans, world.saltPans[0]]]], 0.24), pans, { order: -6 })
    const highway = own(asphaltMaterial(this.shared)), paint = own(new MeshBasicMaterial({ color: '#d9d6c8', polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -30 }))
    for (const [line, half] of [...world.highways.map((l) => [l, 5.6] as const), [world.bypass, 7] as const]) {
      add(ribbon(line, half, 0.26), highway, { order: -5 })
      for (const side of [-half + 0.4, half - 0.4]) add(ribbon(line, 0.08, 0.28, side), paint, { order: -4 })
    }
    // Low-rise Kalavakkam along the highway: enough massing to give the horizon scale.
    const random = randomFrom('kalavakkam'), count = low ? 160 : 420
    const houses = new InstancedMesh(own(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), own(new MeshStandardMaterial({ roughness: 0.95 })), count)
    const matrix = new Matrix4(), color = new Color(), tones = ['#e8e1d2', '#d9c7a6', '#c9d3d2', '#e4c9b0', '#b9c7b2', '#d8d4cc', '#c98f72']
    const road = world.highways[1]
    for (let i = 0; i < count; i++) {
      const k = Math.floor(random() * (road.length - 1)), t = random(), a = road[k], b = road[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const side = random() < 0.5 ? -1 : 1, off = side * (24 + random() * random() * 230) + (side > 0 ? 14 : 0)
      const x = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * off, z = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / l * off
      const inCampus = x > -850 && x < 880 && z > -400 && z < 440
      const s = inCampus ? 0 : 7 + random() * 11, h = 3.4 * (1 + Math.floor(random() * random() * 5))
      matrix.makeRotationY(Math.atan2(b[0] - a[0], b[1] - a[1]) + (random() - 0.5) * 0.2).scale(scaleVector.set(s, inCampus ? 0 : h, s * (0.7 + random() * 0.7))).setPosition(x, 0.1, z)
      houses.setMatrixAt(i, matrix)
      houses.setColorAt(i, color.set(tones[Math.floor(random() * tones.length)]))
    }
    // Kelambakkam, Siruseri and Thiruporur, seen as pale clusters through the haze.
    const towns = low ? 0 : 900, far = new InstancedMesh(houses.geometry, houses.material, Math.max(1, towns)), pale = ['#efebe2', '#e6dfd0', '#d9dedd', '#f3f1ec', '#dccbb4', '#cfd5cf']
    const centres = Array.from({ length: 26 }, (_, i) => { const a = i * 2.39996 + random() * 0.5, d = 1700 + 2500 * Math.sqrt(random()); return [Math.cos(a) * d, Math.sin(a) * d, 90 + random() * 260] as const })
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
    houses.computeBoundingSphere()
    this.add(houses)
    this.owned.push(houses)
  }

  private buildStreet(data: CampusData, world: WorldData, district: (x: number, z: number) => { solid: Mesher; glass: Mesher }, low: boolean) {
    const avenue = data.routes.filter((r) => ['way/1220469457', 'way/384463571'].includes(r.id)).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2 + 1.6] as const)))
    const near = (x: number, z: number, list: readonly (readonly [readonly number[], readonly number[], number])[], extra = 0) => list.some(([a, b, w]) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w + extra
    })
    const kerb = (a: P2, b: P2) => landmarks.kerbs([[[a, b]]], (x, z) => near(x, z, avenue), district(b[0], b[1]).solid)
    for (const polygon of world.roads) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
      let a = ring[i - 1] as P2
      const b = ring[i] as P2, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, from = a
      const along = (p: readonly number[]) => (p[0] - from[0]) * ux + (p[1] - from[1]) * uz, off = (p: readonly number[]) => Math.abs((p[0] - from[0]) * uz - (p[1] - from[1]) * ux)
      const point = (t: number): P2 => [from[0] + ux * t, from[1] + uz * t]
      // The kerb is dropped level with the ground where a walk opens onto the road.
      const openings = (data.landscape.walkMouths ?? []).filter((mouth) => mouth.every((p) => off(p) < 0.5)).map((mouth) => mouth.map((p) => Math.max(0, Math.min(l, along(p)))).sort((p, q) => p - q)).filter(([start, end]) => end - start > 0.05).sort((p, q) => p[0] - q[0])
      for (const [start, end] of openings) {
        kerb(a, point(start))
        const [x, z] = point((start + end) / 2)
        district(x, z).solid.box(x, 0.14, z, end - start, 0.08, 0.17, [0.4, 0.38, 0.34], Surf.concrete, -Math.atan2(uz, ux))
        a = point(end)
      }
      kerb(a, b)
    }
    // Planted median down the main road.
    for (const polygon of data.dividedRoad?.median ?? []) {
      const ring = polygon[0] as P2[]
      for (let i = 1; i < ring.length; i++) landmarks.kerbs([[[ring[i - 1], ring[i]]]], () => true, district(ring[i][0], ring[i][1]).solid)
    }
    // Lane dashes and street lighting along every mapped road.
    const inBuilding = (x: number, z: number) => world.buildings.some((b) => b.polygons.some((p) => { let hit = false; const r = p[0]; for (let i = 1; i < r.length; i++) if ((r[i - 1][1] > z) !== (r[i][1] > z) && x < r[i - 1][0] + (z - r[i - 1][1]) * (r[i][0] - r[i - 1][0]) / (r[i][1] - r[i - 1][1])) hit = !hit; return hit }))
    const allRoads = data.routes.filter((r) => r.kind === 'road').flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2 + 0.75] as const)))
    for (const route of data.routes) {
      const road = route.kind === 'road'
      for (const line of route.lines) {
        let next = 9, dash = 2
        for (let i = 1; i < line.length; i++) {
          const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l
          if (l < 0.01) continue
          if (road && !low) for (; dash < l; dash += route.widthM > 6 ? 5 : 7) {
            const lanes = route.widthM >= 16 ? [-4, 4] : [0]
            for (const o of lanes) { const x = ax + ux * dash - uz * o, z = az + uz * dash + ux * o; const n = 0.06, m = 1.1; district(x, z).solid.quad([x - ux * m + uz * n, 0.212, z - uz * m - ux * n], [x + ux * m + uz * n, 0.212, z + uz * m - ux * n], [x + ux * m - uz * n, 0.212, z + uz * m + ux * n], [x - ux * m - uz * n, 0.212, z - uz * m + ux * n], rgb('#cfcdc2'), Surf.concrete, [0, 1, 0]) }
          }
          dash = Math.max(0.5, dash - l)
          for (; next < l; next += road ? 30 : 19) {
            const side = Math.round(next / 10) % 2 ? 1 : -1, o = side * (route.widthM / 2 + (road ? 1.9 : 1.1)), x = ax + ux * next - uz * o, z = az + uz * next + ux * o
            if (inBuilding(x, z) || near(x, z, allRoads)) continue
            // Arms reach back over the carriageway.
            if (Math.hypot(x - 835, z - 66) < 46) continue
            this.lamps.push({ x, z, yaw: Math.atan2(-ux * -side, -uz * -side), tall: road })
            landmarks.lamp(district(x, z).solid, { x, z, yaw: Math.atan2(-ux * -side, -uz * -side), tall: road })
          }
          next -= l
        }
      }
    }
    for (const b of data.landscape.corridorProps?.benches ?? []) landmarks.bench(district(...b.position).solid, ...b.position, b.yaw)
    const tower = data.scenicSpots.find((s) => s.id === 'clock-tower')?.position
    if (tower) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + 0.26, x = tower[0] + Math.cos(a) * 34.2, z = tower[1] + Math.sin(a) * 34.2; landmarks.bench(district(x, z).solid, x, z, Math.PI / 2 - a) }
    const bay = world.busBay
    for (let i = 0; i < bay.count; i++) { const t = i / (bay.count - 1), x = bay.from[0] + (bay.to[0] - bay.from[0]) * t, z = bay.from[1] + (bay.to[1] - bay.from[1]) * t, d = district(x, z); landmarks.coach(d.solid, d.glass, x + (i % 5 === 3 ? 1.1 : 0), z, bay.yaw + Math.PI / 2 - 1.5, i % 9 === 4 ? rgb('#eceae3') : undefined) }
    // Staff cars on the paved forecourt between the park and Administration.
    const bays = parkingBays(data)
    for (const { x, z, bay } of bays) {
      const d = district(x, z)
      if (bay) for (const side of [-1.35, 1.35]) d.solid.quad([x + side - 0.05, 0.225, z - 2.3], [x + side + 0.05, 0.225, z - 2.3], [x + side + 0.05, 0.225, z + 2.3], [x + side - 0.05, 0.225, z + 2.3], rgb('#c9c5b8'), Surf.concrete, [0, 1, 0])
    }
    this.parked = new ParkedCars(bays.filter((b) => b.car), 0.2, low)
    this.add(this.parked)
  }

  /** Paints every lamp into the light map that all night surfaces read, and hangs a small halo on each head. */
  private lightLamps(tower: P2 | undefined, fountain: P2 | undefined, shops: P2[], own: <T extends { dispose(): void }>(t: T) => T) {
    const extent = this.shared.extent.value, lamps: Lamp[] = this.lamps.map((l) => l.tall
      ? { x: l.x + Math.cos(l.yaw) * 1.5, y: 8.2, z: l.z - Math.sin(l.yaw) * 1.5, color: '#ffd29a', power: 430, radius: 26, reach: 8 }
      : { x: l.x, y: 3.4, z: l.z, color: '#ffdca8', power: 78, radius: 14, reach: 4.5 })
    const heads = lamps.length
    for (const [dx, dz] of [[13, 0], [-13, 0], [0, 13], [0, -13]]) if (tower) lamps.push({ x: tower[0] + dx, y: 6, z: tower[1] + dz, color: '#ffe6bf', power: 420, radius: 26, reach: 7 })
    // Floodlights at its foot wash the clock tower to the top.
    if (tower) lamps.push({ x: tower[0], y: 9, z: tower[1], color: '#eceaff', power: 640, radius: 11, reach: 40 })
    for (const [dx, dz] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) if (fountain) lamps.push({ x: fountain[0] + dx, y: 6, z: fountain[1] + dz, color: '#f1f4ff', power: 300, radius: 26, reach: 7 })
    for (const [x, z] of shops) lamps.push({ x, y: 2.8, z, color: '#eef3ff', power: 26, radius: 9, reach: 4 })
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
  }

  private plantBeds(beds: landmarks.Bed[], own: <T extends { dispose(): void }>(t: T) => T, low: boolean) {
    const material = own(foliageMaterial(this.foliage))
    const matrix = new Matrix4()
    for (const species of new Set(beds.map((b) => b.species))) {
      const list = beds.filter((b) => b.species === species)
      const mesh = new InstancedMesh(own(buildSpecies(species, low || list.length > 900 ? 1 : 0)), material, list.length)
      list.forEach((b, i) => mesh.setMatrixAt(i, matrix.makeRotationY(i * 2.4).scale(scaleVector.set(b.crown, b.height, b.crown)).setPosition(b.x, b.y, b.z)))
      mesh.castShadow = mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      this.add(mesh)
      this.owned.push(mesh)
    }
  }

  setLighting(lighting: Lighting) {
    this.before = this.environment ? blendRig(this.rig, this.rig, 0, 0) : null
    this.turn = this.before ? 0 : 1
    this.lighting = lighting
    const rig = rigs[lighting]
    this.environment?.dispose()
    this.environment = skyEnvironment(this.gl, rig)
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
    this.fog.color.copy(displayed(rig.fog, rig.exposure))
    // Haze over land is a shade deeper than the sky behind it, which is what draws the horizon.
    if (!rig.night) this.fog.color.multiply(new Color(0.88, 0.92, 0.94))
    // Lamps come on as the last of the evening goes.
    lampUniforms.uLampsOn.value = Math.min(1, Math.max(0, (rig.night - 0.3) / 0.5))
    if (this.halos) this.halos.visible = lampUniforms.uLampsOn.value > 0.01
    this.fog.density = rig.fogDensity
    this.forest.setLight(rig)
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
    this.forest.update(camera)
    this.grass?.update(camera)
    this.parked.update(camera)
  }

  dispose() {
    this.forest.dispose()
    this.grass?.dispose()
    this.parked.dispose()
    this.sky.dispose()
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
    if (!ready.current) { ready.current = true; onReady?.() }
  }, -1)
  if (error) throw error
  return world ? <primitive object={world as Object3D} dispose={null} /> : null
}
