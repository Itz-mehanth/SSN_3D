// Turns the normalized campus dataset into what the renderer streams: road surfaces, building
// styles, a deterministic forest and two ground maps. Offline and byte-stable for a given input.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import polygonClipping from 'polygon-clipping'
import proj4 from 'proj4'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const read = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))
const campus = await read('apps/web/public/world/phase-1/campus.json')
const extras = await read('data/campus/world-extras.json')
const frontages = await read('data/campus/frontages.json'), gardenFront = await read('data/campus/fountain-garden.json')
const osm = await read('data/campus/osm-snapshot.json')
const out = join(root, 'apps/web/public/world/phase-1')
await mkdir(out, { recursive: true })

const EXTENT = { minX: -1024, minZ: -540, width: 2048, height: 1080 }
export const SPECIES = ['rain', 'neem', 'peltophorum', 'gulmohar', 'pungan', 'alstonia', 'coconut', 'date', 'fan', 'areca', 'hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad']
const S = Object.fromEntries(SPECIES.map((name, i) => [name, i]))
const r2 = (n) => Math.round(n * 100) / 100

// ---------------------------------------------------------------- helpers
const close = (ring) => ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring : [...ring, ring[0]]
const inRing = ([x, z], ring) => {
  let hit = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1], [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit
  }
  return hit
}
const inPoly = (p, [outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h))
const segDistance = ([x, z], [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}
let seed = 603110
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

/** Buffer polylines into one clean surface: quads plus joint discs, unioned. */
function buffer(lines, half) {
  const parts = []
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az)
      if (l < 0.02) continue
      const nx = -(bz - az) / l * half, nz = (bx - ax) / l * half
      parts.push([[[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz], [ax + nx, az + nz]].map((p) => p.map(r2))])
    }
    for (const [x, z] of line) parts.push([close(Array.from({ length: 14 }, (_, i) => [r2(x + half * Math.cos(i * Math.PI / 7)), r2(z + half * Math.sin(i * Math.PI / 7))]))])
  }
  return parts
}
const roundPolys = (polys) => polys.map((poly) => poly.map((ring) => ring.map(([x, z]) => [r2(x), r2(z)])))

// ---------------------------------------------------------------- roads
const roadParts = campus.routes.filter((r) => r.kind === 'road').flatMap((r) => buffer(r.lines, r.widthM / 2 + (r.widthM <= 4 ? 0.75 : 0)))
const footprints = campus.buildings.flatMap((b) => b.polygons)
let roads = polygonClipping.union(...roadParts)
roads = polygonClipping.difference(roads, ...footprints)
if (extras.aprons) roads = polygonClipping.union(roads, ...extras.aprons.map((r) => [close(r)]))
const pathParts = campus.routes.filter((r) => r.kind === 'path' && r.id !== 'way/384463572' && !r.id.startsWith('estimate/')).flatMap((r) => buffer(r.lines, r.widthM / 2 + 0.25))
// Paths stop where paving begins. Both are drawn at the same height, so an overlap flickers.
const pavedAreas = campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)
const paths = polygonClipping.difference(polygonClipping.union(...pathParts), roads, ...footprints, ...pavedAreas)

// ---------------------------------------------------------------- buildings
const styled = campus.buildings.map((b) => {
  const entry = extras.styles[b.id] ?? { style: 'plain', floors: b.height.levels ?? 1 }
  return { id: b.id, ...entry, polygons: b.polygons }
})
const nearest = campus.driveRoads.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((p, i) => [l[i], p])))
for (const { id, outer, holes = [], ...rest } of extras.buildings) {
  // An estimate never displaces a mapped road or building.
  const free = polygonClipping.difference([close(outer), ...holes.map(close)], roads, ...footprints)
  assert.ok(free.length, `${id} has no free ground`)
  const area = ([ring]) => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2)
  const largest = free.sort((a, b) => area(b) - area(a))[0]
  styled.push({ id, ...rest, estimated: true, polygons: roundPolys([largest]) })
}
// A roof on columns keeps plants away as far as its edge.
const allFootprints = styled.flatMap((b) => b.shelter ? [[close(b.shelter.roof)]] : b.polygons)

// ---------------------------------------------------------------- surroundings from OpenStreetMap
const nodes = new Map(osm.elements.filter((e) => e.type === 'node').map((n) => [n.id, n]))
const [ox, oz] = campus.coordinates.originENH
const local = (id) => { const n = nodes.get(id); const [e, no] = proj4('EPSG:4326', '+proj=utm +zone=44 +datum=WGS84 +units=m', [n.lon, n.lat]); return [r2(e - ox), r2(oz - no)] }
const way = (id) => osm.elements.find((e) => e.type === 'way' && e.id === id).nodes.filter((n) => nodes.has(n)).map(local)
const lake = way(652944558)
const highways = [way(829077055), way(829077056)]

// ---------------------------------------------------------------- forest
const boundary = close(campus.boundary.ring)
const { landscape } = campus
const grid = new Map(), CELL = 9
const plants = []
function insert(p) { const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(p); plants.push(p) }
function crowded(x, z, crown, factor) {
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL)
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of grid.get(`${gx + i},${gz + j}`) ?? []) {
    if (p.crown > 2 && Math.hypot(p.x - x, p.z - z) < (p.crown + crown) * factor) return true
  }
  return false
}
const bySpecies = { 'Rain tree': 'rain', Tamarind: 'rain', 'Yanai Gundumoni': 'neem', Neem: 'neem', Othiyan: 'neem', Thespesia: 'pungan', Pungan: 'pungan', Lagerstroemia: 'bougainvillea', Plumeria: 'pungan', Tabebuia: 'peltophorum', Peltophorum: 'peltophorum', Gulmohar: 'gulmohar', Spathodea: 'pungan', Alstonia: 'alstonia', 'Areca palm': 'areca', 'Fishtail palm': 'coconut', 'Washingtonia palm': 'fan', 'Phoenix dactylifera': 'date', Cycas: 'cycad' }
const scenic = (id) => campus.scenicSpots.find((s) => s.id === id)?.position
const tower = scenic('clock-tower'), fountain = scenic('water-fountain'), temple = scenic('vinayakar-temple')
// The front of the fountain garden is measured from the middle of the fountain.
{
  const from = ([x, z]) => [+(fountain[0] + x).toFixed(3), +(fountain[1] + z).toFixed(3)]
  for (const key of ['terraces', 'lowWalls', 'hedges', 'spheres', 'boards']) frontages[key].push(...gardenFront[key].map((item) => ({ ...item, ...(item.at && { at: from(item.at) }), ...(item.line && { line: item.line.map(from) }), ...(item.ring && { ring: item.ring.map(from) }) })))
}
// Narrow footpath connecting main road north edge to the temple east entrance (2-person width, estimated).
const templePath = temple ? [[753.9, 12.1], [755.3, 2.0], [755.1, -12.0], [753.6, -12.0]] : null
const nearTemplePath = (x, z, pad) => templePath && templePath.slice(1).some((b, i) => segDistance([x, z], templePath[i], b) < pad)
const inTemplePrad = (x, z, pad) => temple && x > temple[0] - 7.4 - pad && x < temple[0] + 9.2 + pad && z > temple[1] - 5.3 - pad && z < temple[1] + 5.3 + pad
const templeBlocked = (x, z, crown) => {
  if (!temple) return false
  const pad = crown > 2 ? crown * 0.48 + 1.8 : 1.5
  return inTemplePrad(x, z, pad) || Boolean(nearTemplePath(x, z, pad))
}
for (const p of [...landscape.vegetation, ...landscape.campusVegetation, ...landscape.park.vegetation]) {
  const [x, z] = p.position
  if (Math.hypot(x - fountain[0], z - fountain[1]) < 15.5 || Math.hypot(x - tower[0], z - tower[1]) < 36.5) continue
  if (!p.id?.startsWith('median-') && templeBlocked(x, z, p.crownM)) continue
  if (allFootprints.some((poly) => inPoly([x, z], poly)) || extras.lawns.slice(1).some((r) => inRing([x, z], close(r))) || [extras.plaza, ...(extras.aprons ?? [])].some((r) => inRing([x, z], close(r)))) continue
  // Nothing grows through a raised floor or a low wall, or in front of a board.
  if (frontages.terraces.some(({ ring }) => inRing([x, z], close(ring))) || [...frontages.lowWalls, ...frontages.hedges].some(({ line }) => line.slice(1).some((b, i) => segDistance([x, z], line[i], b) < p.crownM / 2)) || frontages.boards.some(({ at }) => Math.hypot(x - at[0], z - at[1]) < p.crownM / 2 + 1.6)) continue
  // The fountain lawn keeps its date palms and hedges; canopy trees stay on its edge.
  if (p.kind === 'broadleaf' && Math.hypot(x - fountain[0], z - fountain[1]) < 30) continue
  let species = bySpecies[p.species]
  let height = p.heightM, crown = p.crownM
  if (!species) {
    const roll = rand()
    if (p.kind === 'palm') species = /cdc-photo|date-palm/.test(p.id) ? 'date' : roll < 0.6 ? 'coconut' : 'fan'
    else if (p.kind === 'shrub') species = /hedge|median-shrub/.test(p.id) ? 'hedge' : roll < 0.4 ? 'hedge' : roll < 0.6 ? 'croton' : roll < 0.75 ? 'bougainvillea' : 'flower'
    else species = roll < 0.27 ? 'neem' : roll < 0.5 ? 'pungan' : roll < 0.68 ? 'rain' : roll < 0.77 ? 'peltophorum' : roll < 0.8 ? 'gulmohar' : 'alstonia'
  }
  if (species === 'bougainvillea' && p.kind === 'broadleaf') { height = 3.4; crown = 3.6 }
  insert({ x, z, height, crown, yaw: p.yaw * Math.PI / 180, species: S[species] })
}
const kept = plants.length
const roadSegments = campus.routes.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2])))
const open = [
  ...frontages.terraces.map(({ ring }) => [close(ring)]),
  ...campus.areas.filter((a) => a.category !== 'green').flatMap((a) => a.polygons),
  ...extras.soil.map((r) => [close(r)]), [close(extras.plaza)], ...(extras.aprons ?? []).map((r) => [close(r)]), ...extras.lawns.map((r) => [close(r)]),
  ...landscape.surfaces.filter((s) => s.kind !== 'lawn').flatMap((s) => s.polygons),
  ...landscape.park.paths, ...landscape.park.medians, ...(campus.dividedRoad?.sidewalk ?? []), ...(campus.dividedRoad?.median ?? []),
]
const theatre = extras.openAirTheatre
// Mown sightlines the photographs show clear of canopy: fountain lawn, park axis and gate forecourt.
const clear = (x, z, crown = 0) => Math.hypot(x - tower[0], z - tower[1]) < 39 || Math.hypot(x - fountain[0], z - fountain[1]) < 24
  || templeBlocked(x, z, Math.max(crown, 4))
  || (x > tower[0] && x < 236 && Math.abs(z - (tower[1] + (x - tower[0]) * 0.115)) < 13 + (x - tower[0]) * 0.05)
  || nearEdge(x, z, landscape.park.paths, 2.4)
  || Math.hypot(x - theatre.center[0], z - theatre.center[1]) < theatre.radius + 5
  || Math.hypot(x - 801, z - 53) < 44
const segmentsNear = (x, z, pad) => roadSegments.some(([a, b, half]) => segDistance([x, z], a, b) < half + pad)
const nearEdge = (x, z, polys, pad) => polys.some((poly) => poly.some((ring) => ring.slice(1).some((b, i) => segDistance([x, z], ring[i], b) < pad)))
const [[minX, maxX], [minZ, maxZ]] = campus.boundary.bounds
const patch = (x, z) => Math.sin(x * 0.021 + Math.cos(z * 0.017) * 2) + Math.sin(z * 0.029 - x * 0.011) // -2..2
for (let pass = 0; pass < 2; pass++) {
  const step = pass ? 4.6 : 7.4
  for (let gz = minZ; gz < maxZ; gz += step) for (let gx = minX; gx < maxX; gx += step) {
    const x = gx + (rand() - 0.5) * step, z = gz + (rand() - 0.5) * step, roll = rand(), size = rand(), spin = rand() * 6.283
    const density = patch(x, z)
    if (!inRing([x, z], boundary)) continue
    // North-east quarter near the bus bay is thinner scrub woodland.
    if (x > 520 && z < -150 && roll < 0.55) continue
    if (pass && roll < 0.35) continue
    const kind = pass ? (roll < 0.62 ? 'pungan' : roll < 0.8 ? 'neem' : 'scrub')
      : density > 1.15 ? (roll < 0.62 ? 'rain' : 'neem') : roll < 0.3 ? 'neem' : roll < 0.5 ? 'pungan' : roll < 0.66 ? 'rain' : roll < 0.75 ? 'peltophorum' : roll < 0.78 ? 'gulmohar' : roll < 0.9 ? 'alstonia' : 'coconut'
    const [h0, h1, c] = { rain: [9, 15, 1.12], neem: [8, 14, 0.78], pungan: [5, 9, 0.9], peltophorum: [8, 13, 0.86], gulmohar: [7, 10, 1.15], alstonia: [9, 15, 0.42], coconut: [8, 14, 0.55], scrub: [1.6, 3.4, 1.15] }[kind]
    const height = (h0 + (h1 - h0) * size) * (pass ? 0.72 : 1), crown = height * c
    if (clear(x, z, crown)) continue
    if (crowded(x, z, crown, pass ? 0.3 : 0.34)) continue
    if (open.some((poly) => inPoly([x, z], poly)) || allFootprints.some((poly) => inPoly([x, z], poly))) continue
    if (segmentsNear(x, z, 1.8 + crown * 0.16) || nearEdge(x, z, allFootprints, 1.6 + crown * 0.3) || nearEdge(x, z, open, 1.2)) continue
    insert({ x, z, height, crown, yaw: spin, species: S[kind] })
  }
}
const inside = plants.length
// Beyond the wall: palmyra and thorn scrub, a coconut grove to the north, reeds along the reservoir.
for (let i = 0; i < 60000 && plants.length < inside + 9500; i++) {
  const a = rand() * 6.2832, d = Math.sqrt(rand()), x = Math.cos(a) * d * 1750, z = Math.sin(a) * d * 1350, roll = rand(), size = rand()
  if (inRing([x, z], boundary) || nearEdge(x, z, [[boundary]], 5) || inRing([x, z], close(lake)) || inRing([x, z], close(extras.saltPans))) continue
  if ([...highways, extras.bypass].some((l) => l.slice(1).some((b, j) => segDistance([x, z], l[j], b) < 16))) continue
  const grove = x > -420 && x < 120 && z < -230 && z > -480
  const kind = grove ? 'coconut' : roll < 0.42 ? 'scrub' : roll < 0.62 ? 'neem' : roll < 0.8 ? 'pungan' : roll < 0.9 ? 'coconut' : 'rain'
  // Bunds between the fields carry lines of trees; copses fill the damp corners.
  const hedge = Math.abs(Math.sin(x * 0.026 + Math.sin(z * 0.011) * 1.4)) < 0.1 || Math.abs(Math.sin(z * 0.034 + Math.sin(x * 0.009) * 1.2)) < 0.1
  if (!grove && !hedge && patch(x * 0.7, z * 0.7) + patch(z * 1.9, x * 1.6) * 0.6 < 0.35 && roll > 0.12) continue
  const height = kind === 'scrub' ? 2 + size * 2.5 : 6 + size * 7, crown = height * ({ scrub: 1.2, coconut: 0.55, rain: 1.1 }[kind] ?? 0.85)
  if (crowded(x, z, crown, 0.36)) continue
  insert({ x, z, height, crown, yaw: rand() * 6.283, species: S[kind] })
}
// The far plain: copses rather than trees, each drawn as one broad crown, thinning towards the horizon.
const surroundings = plants.length
for (let i = 0; i < 30000 && plants.length < surroundings + 3200; i++) {
  const a = rand() * 6.2832, d = 1300 + 1950 * rand() ** 0.8, x = Math.cos(a) * d, z = Math.sin(a) * d, roll = rand(), size = rand()
  if (Math.abs(x) > 3250 || Math.abs(z) > 3250 || Math.hypot(x / 1750, z / 1350) < 1 || inRing([x, z], close(lake)) || inRing([x, z], close(extras.saltPans))) continue
  const hedge = Math.abs(Math.sin(x * 0.013 + Math.sin(z * 0.004) * 1.7)) < 0.09 || Math.abs(Math.sin(z * 0.016 + Math.sin(x * 0.005) * 1.4)) < 0.09
  if (!hedge && patch(x * 0.21, z * 0.21) < 0.55) continue
  const height = 7 + size * 6, crown = height * (1.5 + roll * 2.6)
  if (crowded(x, z, crown, 0.3)) continue
  insert({ x, z, height, crown, yaw: 0, species: S[roll < 0.5 ? 'pungan' : 'neem'] })
}
// The library, cafe and shops are not in the mapped footprints, so nothing kept their floors clear.
const floors = [['central-library', -27, 27, -26, 26], ['metro-cafe', -8, 8, -5, 13.5], ['rishabh-food-court', -7.6, 7.6, -5.4, 15.5], ['ashwins-store', -15, 7.5, -4.2, 6]].map(([id, ...box]) => {
  const { position, model } = campus.scenicSpots.find((s) => s.id === id)
  return [position, Math.cos(model.yaw), Math.sin(model.yaw), ...box]
})
const indoors = ({ x, z, height }) => height > 0.9 && (inTemplePrad(x, z, 2) || nearTemplePath(x, z, 3.2) || floors.some(([[cx, cz], c, s, x0, x1, z0, z1]) => { const lx = (x - cx) * c - (z - cz) * s, lz = (x - cx) * s + (z - cz) * c; return lx > x0 && lx < x1 && lz > z0 && lz < z1 }))
const standing = plants.filter((p) => !indoors(p))
const bin = new Int16Array(standing.length * 6)
standing.forEach((p, i) => bin.set([p.x * 10, p.z * 10, p.height * 100, p.crown * 100, p.yaw * 1000, p.species].map(Math.round), i * 6))
await writeFile(join(out, 'forest.bin'), Buffer.from(bin.buffer))

// ---------------------------------------------------------------- ground maps
const { width: W, height: H } = EXTENT
const px = ([x, z]) => `${(x - EXTENT.minX).toFixed(1)},${(z - EXTENT.minZ).toFixed(1)}`
const pathOf = (polys) => polys.map((poly) => poly.map((ring) => `M${ring.map(px).join('L')}Z`).join('')).join('')
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`)
const lawnPolys = [
  ...campus.areas.filter((a) => a.category !== 'water' && a.id !== 'way/765619672').flatMap((a) => a.polygons), ...landscape.grassPolygons,
  ...extras.lawns.map((r) => [close(r)]), ...(campus.dividedRoad?.verge ?? []),
]
const verge = polygonClipping.union(...campus.routes.flatMap((r) => buffer(r.lines, r.widthM / 2 + 4.5)))
// R mown lawn, G bare laterite soil, B concrete. Black is shaded woodland floor.
const cover = svg(`<defs><filter id="s"><feGaussianBlur stdDeviation="1.3"/></filter><filter id="w" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#304000"/>
  <path d="${pathOf([[boundary]])}" fill="#1c0800" filter="url(#w)"/>
  <path d="${pathOf(verge)}" fill="#b01000" filter="url(#s)"/>
  <path d="${pathOf(lawnPolys)}" fill="#ff0000" filter="url(#s)"/>
  <path d="${pathOf([...extras.soil, ...extras.trodden].map((r) => [close(r)]))}" fill="#00ff00" filter="url(#w)"/>
  <path d="${pathOf(allFootprints)}" fill="#404000" stroke="#404060" stroke-width="3" filter="url(#s)"/>
  <path d="${pathOf([[close(extras.plaza)]])}" fill="#0000ff"/>
  <path d="${pathOf([...roads, ...paths, ...landscape.surfaces.filter((s) => s.kind !== 'lawn' && s.kind !== 'kerb').flatMap((s) => s.polygons), ...landscape.park.paths, ...(campus.dividedRoad?.sidewalk ?? [])])}" fill="#000050"/>
  ${temple ? `<rect x="${(temple[0] - 7.4 - EXTENT.minX).toFixed(1)}" y="${(temple[1] - 5.3 - EXTENT.minZ).toFixed(1)}" width="16.6" height="10.6" fill="#000050"/>` : ''}
  ${templePath ? `<polyline points="${templePath.map(px).join(' ')}" fill="none" stroke="#000050" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  <circle cx="${tower[0] - EXTENT.minX}" cy="${tower[1] - EXTENT.minZ}" r="37.1" fill="#000050"/>`)
await sharp(cover).removeAlpha().webp({ quality: 88 }).toFile(join(out, 'ground-cover.webp'))
// Light reaching the ground: canopy shade is dropped away from the morning sun, buildings add contact shadow.
const sun = [0.62, 0.62]
const canopy = plants.filter((p) => p.crown > 1.8 && p.x > EXTENT.minX && p.x < EXTENT.minX + W && p.z > EXTENT.minZ && p.z < EXTENT.minZ + H)
  .map((p) => `<circle cx="${(p.x - sun[0] * p.height * 0.62 - EXTENT.minX).toFixed(1)}" cy="${(p.z - sun[1] * p.height * 0.62 - EXTENT.minZ).toFixed(1)}" r="${(p.crown * 0.47).toFixed(1)}"/>`).join('')
const trunks = canopy.length && plants.filter((p) => p.crown > 1.8).map((p) => `<circle cx="${(p.x - EXTENT.minX).toFixed(1)}" cy="${(p.z - EXTENT.minZ).toFixed(1)}" r="${Math.min(2.4, p.crown * 0.24).toFixed(1)}"/>`).join('')
const cast = styled.map((b) => { const h = b.floors * 3.6; return [1, 0.8, 0.6, 0.4, 0.2].map((t) => `<path transform="translate(${-sun[0] * h * t},${-sun[1] * h * t})" d="${pathOf(b.polygons)}"/>`).join('') }).join('')
const shade = svg(`<defs><filter id="a"><feGaussianBlur stdDeviation="0.9"/></filter><filter id="b"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#fff"/>
  <g fill="#000" fill-opacity=".86" filter="url(#a)">${canopy}</g>
  <g fill="#000" fill-opacity=".3" filter="url(#b)">${trunks}</g>
  <path d="${pathOf(allFootprints)}" fill="#000" fill-opacity=".55" filter="url(#b)"/>`)
const castMap = svg(`<defs><filter id="a"><feGaussianBlur stdDeviation="0.6"/></filter></defs><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000" filter="url(#a)">${cast}</g>`)
const lum = async (s) => sharp(s).removeAlpha().extractChannel(0).raw().toBuffer()
const [shadeRaw, castRaw] = [await lum(shade), await lum(castMap)]
const packed = Buffer.alloc(W * H * 3)
for (let i = 0; i < W * H; i++) { packed[i * 3] = shadeRaw[i]; packed[i * 3 + 1] = castRaw[i]; packed[i * 3 + 2] = 128 }
await sharp(packed, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82 }).toFile(join(out, 'ground-light.webp'))

await writeFile(join(out, 'world.json'), JSON.stringify({
  extent: EXTENT, species: SPECIES, plantCount: plants.length, campusPlantCount: inside,
  roads: roundPolys(roads), paths: roundPolys(paths), buildings: styled,
  lake, highways, bypass: extras.bypass, saltPans: extras.saltPans, plaza: close(extras.plaza), theatre, busBay: extras.busBay,
  frontages: { ...frontages, note: undefined, terraces: frontages.terraces.map((t) => ({ ...t, ring: close(t.ring) })) },
}))
console.log(`World: ${styled.length} buildings (${extras.buildings.length} estimated), ${inside} campus plants (${kept} from the inventory layout), ${plants.length - inside} in the surroundings.`)
void nearest
