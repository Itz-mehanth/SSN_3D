// Turns the normalized campus dataset into what the renderer streams: road surfaces, building
// styles, a deterministic forest and two ground maps. Offline and byte-stable for a given input.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { drawnLines, roadHalf } from './campus-geometry.mjs'
import { readAmenities } from './read-amenities.mjs'
import polygonClipping from 'polygon-clipping'
import proj4 from 'proj4'
import sharp from 'sharp'
import { rigs } from '../apps/web/src/world/sky.ts'
import { crossings, lid } from './utilities.mjs'

const root = resolve(import.meta.dirname, '..')
const read = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))
const campus = await read('apps/web/public/world/phase-1/campus.json')
const extras = await read('data/campus/world-extras.json')
const mapped = await read('data/campus/mapped-around.json')
const land = await read('data/campus/surroundings.json')
const survey = await read('data/campus/orbit-survey.json'), amenities = await readAmenities(), boundaries = await read('data/campus/boundaries.json')
const osm = await read('data/campus/osm-snapshot.json')
const locality = await read('data/campus/locality.json')
const { roofs } = await read('data/campus/roofs.json')
const utilities = await read('data/campus/utilities.json'), fronts = await read('data/campus/fronts.json')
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
const nearEdge = (x, z, polys, pad) => polys.some((poly) => poly.some((ring) => ring.slice(1).some((b, i) => segDistance([x, z], ring[i], b) < pad)))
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

const scenic = (id) => campus.scenicSpots.find((s) => s.id === id)?.position
// ---------------------------------------------------------------- roads
// The way through the coach yard is trodden earth, so it is driven but never paved.
const pavedRoads = campus.routes.filter((r) => r.kind === 'road' && !amenities.unpaved?.includes(r.id)), half = (r) => roadHalf(r, survey.slabRoads)
const roadParts = pavedRoads.flatMap((r) => buffer(drawnLines(r, pavedRoads, half), half(r)))
const footprints = campus.buildings.flatMap((b) => b.polygons)
let roads = polygonClipping.union(...roadParts)
roads = polygonClipping.difference(roads, ...footprints)
// Where three roads meet at a slant a scrap of ground stays open between them, too small to be an island.
roads = roads.map(([outer, ...holes]) => [outer, ...holes.filter((h) => Math.abs(h.slice(1).reduce((sum, p, i) => sum + h[i][0] * p[1] - p[0] * h[i][1], 0) / 2) > 6)])
if (extras.aprons) roads = polygonClipping.union(roads, ...extras.aprons.map((r) => [close(r)]))
const isSlab = (r) => survey.slabRoads.ids.includes(r.id)
const slabRoads = polygonClipping.difference(polygonClipping.intersection(roads, polygonClipping.union(...campus.routes.filter(isSlab).flatMap((r) => buffer(r.lines, survey.slabRoads.widthM / 2 + 0.01)))), ...campus.routes.filter((r) => r.kind === 'road' && !isSlab(r)).flatMap((r) => buffer(r.lines, r.widthM / 2 + (r.widthM <= 4 ? 0.75 : 0))))
const asphalt = polygonClipping.difference(roads, slabRoads)
const earthLanes = polygonClipping.union(...campus.routes.filter((r) => amenities.lanes.includes(r.id)).flatMap((r) => buffer(r.lines, r.widthM / 2)))
const pathParts = campus.routes.filter((r) => r.kind === 'path' && !amenities.lanes.includes(r.id) && r.id !== 'way/384463572').flatMap((r) => buffer(r.lines, r.widthM / 2 + 0.25))
// Paths stop where paving begins. Both are drawn at the same height, so an overlap flickers.
const pavedAreas = campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)
const paths = polygonClipping.difference(polygonClipping.union(...pathParts), roads, ...footprints, ...pavedAreas, [Array.from({ length: 97 }, (_, i) => [scenic('clock-tower')[0] + 39.6 * Math.cos(i % 96 * Math.PI / 48), scenic('clock-tower')[1] + 39.6 * Math.sin(i % 96 * Math.PI / 48)])])

// ---------------------------------------------------------------- buildings
const styled = campus.buildings.map((b) => {
  const entry = extras.styles[b.id] ?? { style: 'plain', floors: b.height.levels ?? 1 }
  return { id: b.id, ...entry, polygons: b.polygons }
})
const nearest = campus.driveRoads.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((p, i) => [l[i], p])))
for (const { id, outer, holes = [], ...rest } of [...extras.buildings, ...survey.buildings, ...amenities.stalls.map(({ id, name, ring }) => ({ id, name, style: 'stall', floors: 1, outer: ring })), ...amenities.sheds.map(({ id, ring }) => ({ id: `shed/${id}`, style: 'stall', floors: 1, outer: ring }))]) {
  // An estimate never displaces a mapped road or building.
  const free = polygonClipping.difference([close(outer), ...holes.map(close)], roads, ...footprints)
  assert.ok(free.length, `${id} has no free ground`)
  const area = ([ring]) => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2)
  const largest = free.sort((a, b) => area(b) - area(a))[0]
  styled.push({ id, ...rest, estimated: true, polygons: roundPolys([largest]) })
}
// Buildings seen from orbit but not drawn in OpenStreetMap yet. The outline is real; floors and finish are estimates.
for (const { id, area, outer: seen } of mapped.inside) {
  // Some service buildings are left off a public map on purpose: docs/SAFETY.md.
  if (survey.absent[id] || extras.leftOut.includes(id)) continue
  const outer = survey.outlines[id] ?? seen
  const free = polygonClipping.difference([close(outer)], roads, ...styled.flatMap((b) => b.polygons)), size = ([ring]) => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2)
  const largest = free.sort((a, b) => size(b) - size(a))[0]
  if (!largest || size(largest) < (survey.outlines[id] ? size([close(outer)]) : area) * 0.7) continue
  const [x, z] = outer[0], villa = x > 555 && z < -190
  styled.push({ id, ...(survey.restyle[id] ?? extras.detectedStyles[id] ?? (villa ? { style: 'tile', floors: 2 } : { style: 'plain', floors: area > 150 ? 2 : 1 })), estimated: true, polygons: roundPolys([largest]) })
}
// No roof on this campus is pitched: the red seen from above is a coating on a flat terrace behind a white parapet.
for (const b of styled) {
  const tone = ['red', 'grey'].find((c) => survey.flatRoofs[c].includes(b.id)); if (tone) b.roof = tone
  // Panels, stair heads and tanks come from the pictures of each roof, never from a rule.
  if (roofs[b.id]) b.roofwork = roofs[b.id]
  assert.ok(b.style !== 'tile' || b.roof, `${b.id} has no roof seen from orbit`)
}
// Floors and heights from the college's own papers come last, so nothing guessed stands over them.
const papers = JSON.parse(await readFile(join(root, 'data/campus/official-papers.json'), 'utf8'))
for (const [id, { floors, heightM, stilt, wing }] of Object.entries(papers.buildings)) {
  const b = styled.find((q) => q.id === id); assert.ok(b, `${id} is in the papers but not drawn`)
  Object.assign(b, { floors, ...(heightM && { heightM }), ...(stilt && { stilt }) })
  if (!wing) continue
  // One mapped outline, two buildings: the lower part keeps the id and the name, and each has its own roof entry.
  const polygon = b.polygons[wing.polygon], annexe = { ...b, id: wing.id, name: undefined, floors: wing.floors, heightM: undefined, polygons: [polygon], roofwork: roofs[wing.id] }
  b.polygons = b.polygons.filter((q) => q !== polygon); styled.push(annexe)
}
// A roof on columns: the outline is the edge of the roof, and people walk up to the walls set back under it.
for (const [id, { walls, ...shelter }] of Object.entries(fronts.shelters)) {
  const b = styled.find((q) => q.id === id); assert.ok(b, `${id} has a front but is not drawn`)
  Object.assign(b, { shelter, polygons: [[close(walls)]] })
}
// A paved inner court counts as built on: nothing grows there.
const allFootprints = [...styled.flatMap((b) => b.shelter ? [[close(b.shelter.roof)]] : b.polygons), ...survey.buildings.filter((b) => b.pavedCourt).flatMap((b) => b.holes.map((h) => [close(h)]))]

// ---------------------------------------------------------------- surroundings from OpenStreetMap
const theatreLawn = close(survey.theatre.lawn)
const theatre = { ...extras.openAirTheatre, stage: close(survey.theatre.stage), fan: close(survey.theatre.fan), fence: survey.theatre.fence }
const nodes = new Map(osm.elements.filter((e) => e.type === 'node').map((n) => [n.id, n]))
const [ox, oz] = campus.coordinates.originENH
const local = (id) => { const n = nodes.get(id); const [e, no] = proj4('EPSG:4326', '+proj=utm +zone=44 +datum=WGS84 +units=m', [n.lon, n.lat]); return [r2(e - ox), r2(oz - no)] }
const way = (id) => osm.elements.find((e) => e.type === 'way' && e.id === id).nodes.filter((n) => nodes.has(n)).map(local)
const lake = way(652944558)
const highways = locality.roads
/** Is this point within `pad` metres of the edge of a road outside the wall? */
const byHighway = (x, z, pad) => highways.some(({ line, half }) => line.slice(1).some((b, j) => segDistance([x, z], line[j], b) < half + pad))
const pylonFeet = locality.power.flatMap((l) => l.line)
/** Drawn by hand from their own outlines, so no plain box may stand in the same place. */
const landmarksOutside = [locality.cinema, ...locality.flats].map((b) => [close(b.outline)])
const footprintOf = ([x, z, w, d, heading]) => { const a = -heading * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [close([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => [x + i * w / 2 * c + k * d / 2 * s, z - i * w / 2 * s + k * d / 2 * c]))] }
const replaced = (h) => locality.busStops.some((b) => Math.hypot(b.at[0] - h[0], b.at[1] - h[1]) < 2) || pylonFeet.some(([x, z]) => Math.hypot(x - h[0], z - h[1]) < Math.hypot(h[2], h[3]) / 2 + 3)
  || (h[0] > 1040 && h[0] < 1330 && h[1] > -340 && h[1] < -90 && polygonClipping.intersection(footprintOf(h), polygonClipping.union(...landmarksOutside)).length > 0)

// Small roofs by the gate that the newer satellite picture no longer shows, or that are drawn by hand.
const risingRings = locality.rising.blocks.map(({ ring }) => close(ring))
const offRoad = [...mapped.around, ...land.houses].filter(([x, z, w, d, heading]) => !risingRings.some((r) => inRing([x, z], r) || nearEdge(x, z, [[r]], 2)) && !amenities.gone?.[`${x},${z}`] && !byHighway(x, z, 0.4 + Math.min(w, d) / 2) && !replaced([x, z, w, d, heading])
  // The edge of the salt pans is drawn by hand, so mapped houses just inside it are left out rather than stood in water.
  && !inRing([x, z], close(extras.saltPans)))
const lanes = [...mapped.lanes.filter(({ line }) => !line.every(([x, z]) => byHighway(x, z, 3.5)) && line.filter((p) => inRing(p, close(campus.boundary.ring))).length * 2 < line.length), ...land.lanes]
const houseCells = new Map()
for (const h of offRoad) { const k = `${Math.floor(h[0] / 60)},${Math.floor(h[1] / 60)}`; (houseCells.get(k) ?? houseCells.set(k, []).get(k)).push(h) }
/** Is there a house or a lane where this tree would stand? */
const occupied = (x, z) => { const gx = Math.floor(x / 60), gz = Math.floor(z / 60); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [hx, hz, w, d] of houseCells.get(`${gx + i},${gz + j}`) ?? []) if (Math.hypot(hx - x, hz - z) < Math.hypot(w, d) / 2 + 1) return true
  return lanes.some(({ line, width }) => line.some((b, j) => j && Math.abs(b[0] - x) < 400 && Math.abs(b[1] - z) < 400 && segDistance([x, z], line[j - 1], b) < width / 2 + 1.5)) }

// ---------------------------------------------------------------- forest
// Planting keeps to the mapped outline: what grows on the rest of the college's land is drawn from the picture, with the country round it.
const boundary = close(campus.boundary.mapped)
const { landscape } = campus
const grid = new Map(), CELL = 9
const plants = []
// No trunk stands in a wall. A crown may hang over one.
const wallLines = [...boundaries.lines, ...boundaries.screens].map((b) => b.line)
const trackRing = close(amenities.track.outer)
const besideWall = (x, z) => wallLines.some((line) => line.slice(1).some((b, i) => segDistance([x, z], line[i], b) < 0.8)) || boundaries.slabs.some(({ at }) => Math.hypot(x - at[0], z - at[1]) < 4)
// No hedge may stand on a walk that is lined with them.
const hedgedWays = campus.routes.filter((r) => survey.hedgeWalks.some((h) => h.route === r.id)).flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2])))
const { start: walkFrom, end: walkTo } = landscape.cdcPergola, slabWalk = [close([[walkFrom[0] + 0.62, walkFrom[1] - 2.1], [walkTo[0], walkFrom[1] - 2.1], [walkTo[0], walkFrom[1] + 2.1], [walkFrom[0] + 0.62, walkFrom[1] + 2.1]])]
const openLawn = close(extras.photoPlants.open), palms = [S.date, S.coconut, S.fan, S.areca]
function insert(p) { if (inRing([p.x, p.z], trackRing)) return; if (inPoly([p.x, p.z], slabWalk)) return; if (p.height > 3 && !palms.includes(p.species) && inRing([p.x, p.z], openLawn)) return; if (p.species === S.hedge && (allFootprints.some((poly) => inPoly([p.x, p.z], poly)) || nearEdge(p.x, p.z, allFootprints, 0.4))) return; if (p.species === S.hedge && hedgedWays.some(([a, b, half]) => segDistance([p.x, p.z], a, b) < half + 0.35)) return; if (amenities.sites.some(({ ring }) => inRing([p.x, p.z], close(ring)) || nearEdge(p.x, p.z, [[close(ring)]], 0.3))) return; if (p.species !== S.hedge && survey.bare.some(({ ring, trees }) => (!trees || p.height > 3 && ![S.date, S.coconut, S.fan, S.areca].includes(p.species)) && inRing([p.x, p.z], close(ring)))) return; if (p.species !== S.hedge && besideWall(p.x, p.z)) return; const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(p); plants.push(p) }
function crowded(x, z, crown, factor) {
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL)
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of grid.get(`${gx + i},${gz + j}`) ?? []) {
    if (p.crown > 2 && Math.hypot(p.x - x, p.z - z) < (p.crown + crown) * factor) return true
  }
  return false
}
const bySpecies = { 'Clipped shrub': 'hedge', 'Rain tree': 'rain', Tamarind: 'rain', 'Yanai Gundumoni': 'neem', Neem: 'neem', Othiyan: 'neem', Thespesia: 'pungan', Pungan: 'pungan', Lagerstroemia: 'bougainvillea', Plumeria: 'pungan', Tabebuia: 'peltophorum', Peltophorum: 'peltophorum', Gulmohar: 'gulmohar', Spathodea: 'pungan', Alstonia: 'alstonia', 'Areca palm': 'areca', 'Fishtail palm': 'coconut', 'Washingtonia palm': 'fan', 'Phoenix dactylifera': 'date', Cycas: 'cycad' }
const foodYards = [survey.foodYard.front, survey.foodYard.cafe, ...survey.foodYard.soil, ...extras.soil.filter(([p]) => p[0] > 700), ...amenities.soil, ...amenities.yards.map(({ ring }) => ring), ...amenities.open, ...fronts.terraces.map(({ ring }) => ring)].map(close)
const glade = close(JSON.parse(await readFile(join(root, 'data/campus/park-landscape.json'), 'utf8')).glade)
const tower = scenic('clock-tower'), fountain = scenic('water-fountain'), temple = scenic('vinayakar-temple')
// Narrow footpath connecting main road north edge to the temple east entrance (2-person width, estimated).
const templePath = temple ? [[753.9, 12.1], [755.0, 2.0], [754.9, -12.0], [753.6, -12.0]] : null
const nearTemplePath = (x, z, pad) => templePath && templePath.slice(1).some((b, i) => segDistance([x, z], templePath[i], b) < pad)
const inTemplePrad = (x, z, pad) => temple && x > temple[0] - 7.4 - pad && x < temple[0] + 9.2 + pad && z > temple[1] - 5.3 - pad && z < temple[1] + 5.3 + pad
const templeBlocked = (x, z, crown) => {
  if (!temple) return false
  const pad = crown > 2 ? crown * 0.48 + 1.8 : 1.5
  return inTemplePrad(x, z, pad) || Boolean(nearTemplePath(x, z, pad))
}
for (const p of [...landscape.vegetation, ...landscape.campusVegetation, ...landscape.park.vegetation]) {
  const [x, z] = p.position
  // Nothing from the old layouts stands on a walk that was added later.
  if (campus.routes.some((r) => r.id.startsWith('orbit/') && r.lines.some((l) => l.slice(1).some((b, i) => segDistance([x, z], l[i], b) < r.widthM / 2 + 0.5)))) continue
  if (landscape.park.paths.some((poly) => inPoly([x, z], poly)) || nearEdge(x, z, [[theatre.stage]], 5) || survey.forecourts.some(({ ring }) => inRing([x, z], close(ring)))) continue
  if (p.area === 'forecourt-island') { insert({ x, z, height: p.heightM, crown: p.crownM, yaw: p.yaw * Math.PI / 180, species: S.pungan }); continue }
  if (!p.id?.startsWith('median-') && templeBlocked(x, z, p.crownM)) continue
  if (Math.hypot(x - fountain[0], z - fountain[1]) < 15.5 || Math.hypot(x - tower[0], z - tower[1]) < 43) continue
  if (allFootprints.some((poly) => inPoly([x, z], poly)) || inRing([x, z], theatreLawn) || Math.hypot(x - extras.openAirTheatre.center[0], z - extras.openAirTheatre.center[1]) < 22 || extras.lawns.slice(1).some((r) => inRing([x, z], close(r))) || foodYards.some((r) => inRing([x, z], r) || inRing([Math.round(x * 10) / 10, Math.round(z * 10) / 10], r)) || [extras.plaza, ...(extras.aprons ?? [])].some((r) => inRing([x, z], close(r)))) continue
  // The fountain lawn keeps its date palms and hedges; canopy trees stay on its edge.
  if (p.kind === 'broadleaf' && Math.hypot(x - fountain[0], z - fountain[1]) < 30) continue
  let species = bySpecies[p.species]
  let height = p.heightM, crown = p.crownM
  if (!species) {
    const roll = rand()
    if (p.kind === 'palm') species = /cdc-photo|date-palm/.test(p.id) ? 'date' : roll < 0.6 ? 'coconut' : 'fan'
    else if (p.kind === 'shrub') species = /hedge|median-shrub|cdc-approach/.test(p.id) ? 'hedge' : roll < 0.4 ? 'hedge' : roll < 0.6 ? 'croton' : roll < 0.75 ? 'bougainvillea' : 'flower'
    else species = roll < 0.27 ? 'neem' : roll < 0.5 ? 'pungan' : roll < 0.68 ? 'rain' : roll < 0.77 ? 'peltophorum' : roll < 0.8 ? 'gulmohar' : 'alstonia'
  }
  // The pink belongs to the fountain ring and the gate; nothing in the park photographs is in flower.
  if (['bougainvillea', 'gulmohar', 'peltophorum'].includes(species) && landscape.park.vegetation.includes(p)) species = 'pungan'
  if (species === 'bougainvillea' && p.kind === 'broadleaf') { height = 3.4; crown = 3.6 }
  insert({ x, z, height, crown, yaw: p.yaw * Math.PI / 180, species: S[species] })
}
const kept = plants.length
const roadSegments = campus.routes.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2])))
const open = [
  ...campus.areas.filter((a) => a.category !== 'green').flatMap((a) => a.polygons),
  ...extras.soil.map((r) => [close(r)]), ...foodYards.map((r) => [r]), [close(extras.plaza)], ...(extras.aprons ?? []).map((r) => [close(r)]), ...extras.lawns.map((r) => [close(r)]),
  ...landscape.surfaces.filter((s) => s.kind !== 'lawn').flatMap((s) => s.polygons),
  ...landscape.park.paths, ...landscape.park.medians, ...(campus.dividedRoad?.sidewalk ?? []), ...(campus.dividedRoad?.median ?? []),
]
const groves = amenities.belts.filter((b) => b.tall).map((b) => close(b.ring))
// Mown sightlines the photographs show clear of canopy: fountain lawn, park axis and gate forecourt.
const clear = (x, z, crown = 0) => templeBlocked(x, z, Math.max(crown, 4)) || Math.hypot(x - tower[0], z - tower[1]) < 43 || inRing([x, z], glade) || Math.hypot(x - fountain[0], z - fountain[1]) < 24
  || Math.hypot(x - theatre.center[0], z - theatre.center[1]) < theatre.radius + 5 || inRing([x, z], theatreLawn) || inRing([x, z], theatre.stage) || nearEdge(x, z, [[theatre.stage]], 6)
  || Math.hypot(x - 801, z - 53) < 44 || groves.some((r) => inRing([x, z], r))
const segmentsNear = (x, z, pad) => roadSegments.some(([a, b, half]) => segDistance([x, z], a, b) < half + pad)
const [[minX, maxX], [minZ, maxZ]] = [0, 1].map((k) => { const v = boundary.map((p) => p[k]); return [Math.min(...v), Math.max(...v)] })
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
// The grove over the shops by the flagpole: every crown read from the newest satellite picture.
for (const [i, [x, z, height, crown]] of amenities.flagGround.grove.entries()) insert({ x, z, height, crown, yaw: i * 2.4 % 6.28, species: S[i % 3 ? 'pungan' : 'rain'], measured: true })
{ const { at: [x, z], tree: [height, crown] } = amenities.gentsGround.island; insert({ x, z, height, crown, yaw: 1, species: S.rain, measured: true }) }
// Single trees seen from orbit.
for (const { at: [x, z], height, crown, species } of amenities.lone) insert({ x, z, height, crown, yaw: x, species: S[species], measured: true })
const bedRing = Array.from({ length: 33 }, (_, i) => { const { at: [x, z], radius } = amenities.gentsGround.island, a = i % 32 * Math.PI / 16; return [x + Math.cos(a) * radius, z + Math.sin(a) * radius] })
// Belts of trees read from orbit where the general rule leaves the ground open.
for (const [k, { ring, step, low, tall, clear: kept = [] }] of (amenities.belts ?? []).entries()) {
  const edge = close(ring), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), roll = (x, z, n) => { const v = Math.sin(x * 12.9898 + z * 78.233 + (k * 7 + n) * 37.719) * 43758.5453; return v - Math.floor(v) }
  for (let gz = Math.min(...zs); gz < Math.max(...zs); gz += step) for (let gx = Math.min(...xs); gx < Math.max(...xs); gx += step) {
    const x = gx + (roll(gx, gz, 1) - 0.5) * step * 0.8, z = gz + (roll(gx, gz, 2) - 0.5) * step * 0.8, height = low ? 3.4 + roll(gx, gz, 3) * 2.4 : 7 + roll(gx, gz, 3) * 5, crown = height * (low ? 0.8 : 0.85)
    if (kept.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) continue
    // Tall straight trees standing close, as in the court of the School of Management.
    if (tall) { const h = 11 + roll(gx, gz, 3) * 4.5; if (inRing([x, z], edge) && !segmentsNear(x, z, 0.6)) insert({ x, z, height: h, crown: h * (0.4 + roll(gx, gz, 5) * 0.12), yaw: roll(gx, gz, 4) * 6.28, species: S.alstonia, measured: true }); continue }
    if (!inRing([x, z], edge) || crowded(x, z, crown, 0.36) || segmentsNear(x, z, 1.6) || nearEdge(x, z, allFootprints, 1.6 + crown * 0.3) || nearEdge(x, z, open, 1.1) || open.some((poly) => inPoly([x, z], poly)) || allFootprints.some((poly) => inPoly([x, z], poly))) continue
    insert({ x, z, height, crown, yaw: roll(gx, gz, 4) * 6.28, species: S[low || roll(gx, gz, 5) < 0.4 ? 'pungan' : roll(gx, gz, 5) < 0.8 ? 'neem' : 'rain'] })
  }
}
for (const ring of amenities.parking?.islands ?? []) { const [x, z] = [0, 1].map((i) => ring.reduce((s, p) => s + p[i], 0) / ring.length); insert({ x, z, height: 5.5, crown: 4.2, yaw: x, species: S.pungan }) }
for (const [i, [x, z]] of extras.photoPlants.date.entries()) insert({ x, z, height: 4.4 + (i * 0.37 % 1) * 1.4, crown: 4.4, yaw: i * 1.9, species: S.date })
for (const [i, [x, z]] of extras.photoPlants.croton.entries()) insert({ x, z, height: 1.5 + (i * 0.41 % 1) * 0.6, crown: 1.9, yaw: i * 2.3, species: S.croton })
// Clipped hedges, a plant every 0.9 m: round the theatre lawn and beside the walk to the office.
for (const line of [survey.theatre.fence, ...survey.hedges.map((h) => h.line)]) line.slice(1).forEach((b, i) => { const a = line[i], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.9); for (let k = 0; k < n; k++) insert({ x: a[0] + (b[0] - a[0]) * (k + 0.5) / n, z: a[1] + (b[1] - a[1]) * (k + 0.5) / n, height: 1.05, crown: 1.15, yaw: 0, species: S.hedge }) })
// Clipped rows on both sides of the walks that have them, broken wherever something crosses or stands: a wall, a road, another walk, a yard, a stall, a drain.
{
  const paving = landscape.surfaces.filter((q) => q.kind !== 'lawn' && q.kind !== 'kerb').flatMap((q) => q.polygons), yards = [...amenities.yards, ...amenities.stalls, ...amenities.sites].map(({ ring }) => close(ring)), { channels } = utilities
  const ways = campus.routes.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2, r.id])))
  const open = (p) => !allFootprints.some((poly) => inPoly(p, poly)) && !nearEdge(p[0], p[1], allFootprints, 0.9) && !paving.some((poly) => inPoly(p, poly)) && !yards.some((r) => inRing(p, r) || nearEdge(p[0], p[1], [[r]], 0.7))
    && !channels.some((c) => c.line.slice(1).some((b, i) => segDistance(p, c.line[i], b) < c.half + 1.1)) && !ways.some(([a, b, half]) => segDistance(p, a, b) < half + 0.62)
  for (const { route } of survey.hedgeWalks) { const r = campus.routes.find(({ id }) => id === route); if (!r) throw new Error(`No walk ${route} for its hedge`)
    for (const line of r.lines) for (const side of [-1, 1]) line.slice(1).forEach((b, i) => {
      const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) return
      const n = Math.floor(l / 0.9), off = side * (r.widthM / 2 + 0.75), at = (k) => { const t = (k + 0.5) / n; return [a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * off, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / l * off] }
      let run = []; const flush = () => { if (run.length > 2) for (const [x, z] of run) insert({ x, z, height: 0.8, crown: 0.95, yaw: 0, species: S.hedge }); run = [] }
      // A gap to step through every sixteen metres or so.
      for (let k = 0; k < n; k++) { const p = at(k); if (k % 18 === 17 || !open(p)) flush(); else run.push(p) } flush()
    }) }
}
insert({ x: survey.theatre.tree[0], z: survey.theatre.tree[1], height: 9, crown: 7.4, yaw: 1, species: S.rain })
const inBoundary = (p) => inRing([p.x, p.z], boundary)
// Character of the wood, from the drone photographs: crowns of every age grown into each other beside roads and buildings, young trees far apart on the park's one lawn, and hardly a tree in flower.
const chance = (x, z, k) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v) }
const parkRings = campus.areas.find((a) => a.id === landscape.park.areaId).polygons
const crowns = new Set(['rain', 'neem', 'pungan', 'peltophorum', 'gulmohar', 'alstonia'].map((n) => S[n]))
const thinned = new Set()
plants.forEach((p, i) => {
  if (!crowns.has(p.species) || p.measured) return
  const { x, z } = p, on = inRing([x, z], glade)
  if ((p.species === S.peltophorum || p.species === S.gulmohar) && chance(x, z, 1) > 0.14) p.species = patch(x * 1.6, z * 1.6) > 0.3 ? S.rain : chance(x, z, 2) < 0.6 ? S.neem : S.pungan
  if ((p.species === S.gulmohar || p.species === S.peltophorum) && parkRings.some((poly) => inPoly([x, z], poly))) p.species = S.pungan
  if (on) {
    if (i >= kept && chance(x, z, 3) < 0.5) thinned.add(p)
    p.height = 3.2 + chance(x, z, 4) ** 2 * 2.6; p.crown = p.height * (0.58 + chance(x, z, 5) * 0.2); if (p.species === S.rain || p.species === S.alstonia) p.species = S.pungan
    return
  }
  // More than one tree in four has won the light; the ones under it stay narrow.
  const rank = chance(x, z, 6), grown = rank > 0.72 ? 1.72 : rank < 0.28 ? 0.6 + rank : 1.12 + rank * 0.4
  p.height *= rank > 0.72 ? 1.12 : rank < 0.28 ? 0.72 + rank * 0.5 : 1
  p.crown *= grown
  // A wide crown still clears walls: only its outer leaves may touch them.
  while (p.crown > 4 && nearEdge(x, z, allFootprints, p.crown * 0.36)) p.crown *= 0.9
})
for (const p of thinned) { plants.splice(plants.indexOf(p), 1); const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; grid.set(k, grid.get(k).filter((o) => o !== p)) }
const inside = plants.length
// The empty flats and the concrete works beside them.
const builtOutside = [...locality.empty.wings.map(({ ring }) => close(ring)), close(amenities.construction.ring)]
// Beyond the wall, as the picture of 2026-06-30 shows it: woods along the streams, palms in rows, and a plain with few trees on it.
const waters = land.streams.map((q) => ({ ...q, box: [0, 1].flatMap((k) => { const v = q.line.map((p) => p[k]); return [Math.min(...v) - 20, Math.max(...v) + 20] }) }))
const alongside = ([x, z], { line }, reach) => line.some((b, i) => i && segDistance([x, z], line[i - 1], b) < reach)
const inWater = (p, pad = 0) => [...land.ponds, ...amenities.roadsideWater.map((w) => w.ring)].some((r) => inRing(p, close(r)) || (pad && nearEdge(p[0], p[1], [[close(r)]], pad))) || waters.some((q) => p[0] > q.box[0] && p[0] < q.box[1] && p[1] > q.box[2] && p[1] < q.box[3] && alongside(p, q, q.half + pad))
const bareLand = [...land.plots, ...land.sand, ...locality.rising.blocks.map((b) => b.ring), locality.rising.shed].map(close), farmland = land.fields.map(close), saltLand = land.mud.map(close), bareWays = [...land.pale, ...land.tracks]
// Campus roads run on past the old map outline to the end of the college land.
const rearWays = campus.routes.flatMap((r) => r.lines.filter((l) => l.some((p) => !inRing(p, boundary))).map((l) => [l, r.widthM / 2 + 1.6]))
const openLand = (x, z) => !(rearWays.some(([l, half]) => l.slice(1).some((b, i) => segDistance([x, z], l[i], b) < half)) || inRing([x, z], boundary) || nearEdge(x, z, [[boundary]], 5) || inRing([x, z], close(lake)) || inRing([x, z], close(extras.saltPans)) || byHighway(x, z, 10.5) || occupied(x, z) || builtOutside.some((r) => inRing([x, z], r) || nearEdge(x, z, [[r]], 3))
  || bareLand.some((r) => inRing([x, z], r)) || inWater([x, z], 1) || bareWays.some((q) => alongside([x, z], q, q.half + 0.8)))
const NEARBY = 9500, spread = (rings) => { const xs = rings.map((p) => p[0]), zs = rings.map((p) => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] }
for (const ring of land.groves) { const [x0, x1, z0, z1] = spread(ring); for (let gx = x0; gx < x1; gx += 7.6) for (let gz = z0; gz < z1; gz += 7.6) {
  const x = gx + (chance(gx, gz, 1) - 0.5) * 1.6, z = gz + (chance(gx, gz, 2) - 0.5) * 1.6; if (!inRing([x, z], close(ring)) || chance(gx, gz, 3) < 0.06 || !openLand(x, z)) continue
  insert({ x, z, height: 8.5 + chance(gx, gz, 4) * 4.5, crown: 5.6 + chance(gx, gz, 5) * 1.2, yaw: chance(gx, gz, 6) * 6.283, species: S.coconut }) } }
const wooded = (x, z, crown, roll, size) => { const tall = 5 + size * 7, wide = tall * crown * (0.85 + roll * 0.3); if (!crowded(x, z, wide, 0.3)) insert({ x, z, height: tall, crown: wide, yaw: roll * 6.283, species: S[roll < 0.4 ? 'pungan' : roll < 0.75 ? 'neem' : roll < 0.9 ? 'rain' : 'alstonia'] }) }
for (const { line, half } of [...land.belts, ...land.streams.map(({ line }) => ({ line, half: 13 }))]) line.slice(1).forEach((b, i) => { const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l || Math.hypot(a[0], a[1]) > 2300 && Math.hypot(b[0], b[1]) > 2300) return
  for (let k = 0; k < l * half / 13; k++) { const t = rand(), o = (rand() + rand() - 1) * half * 1.15, x = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * o, z = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / l * o; if (plants.length < inside + NEARBY && Math.hypot(x, z) < 2300 && openLand(x, z)) wooded(x, z, 0.85, rand(), rand()) } })
// Thick growth round the gate, as in the picture of 2026-06-30: closed crowns south of the avenue, thorn scrub across the highway.
for (const { ring, kind } of land.thickets) { const [x0, x1, z0, z1] = spread(ring); for (let k = 0; k < (x1 - x0) * (z1 - z0) / (kind === 'scrub' ? 26 : 22); k++) { const x = x0 + chance(k, x0, 11) * (x1 - x0), z = z0 + chance(k, z0, 12) * (z1 - z0), roll = chance(x, z, 13), size = chance(x, z, 14); if (!inRing([x, z], close(ring)) || !openLand(x, z)) continue
  if (kind === 'wood') wooded(x, z, 0.95, roll, size * 0.8); else { const height = 1.7 + size * 2.3, crown = height * 1.35; if (!crowded(x, z, crown, 0.26)) insert({ x, z, height, crown, yaw: roll * 6.283, species: S[roll < 0.72 ? 'scrub' : 'pungan'] }) } } }
for (const [n, ring] of land.woods.entries()) { const [x0, x1, z0, z1] = spread(ring), far = n > 1; for (let k = 0; k < (x1 - x0) * (z1 - z0) / (far ? 95 : 42); k++) { const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0); if (plants.length < inside + NEARBY && inRing([x, z], close(ring)) && openLand(x, z)) wooded(x, z, far ? 1.25 : 0.95, rand(), rand()) } }
for (let i = 0; i < 60000 && plants.length < inside + NEARBY; i++) {
  const a = rand() * 6.2832, d = Math.sqrt(rand()), x = Math.cos(a) * d * 1750, z = Math.sin(a) * d * 1350, roll = rand(), size = rand()
  if (!openLand(x, z)) continue
  // Farm land keeps its trees on the bunds; salt ground grows next to nothing. The west is dotted with small palmyras, the north is open grass.
  const farm = farmland.some((r) => inRing([x, z], r)), bund = Math.abs(Math.sin(x * 0.026 + Math.sin(z * 0.011) * 1.4)) < 0.03
  const likely = saltLand.some((r) => inRing([x, z], r)) ? 0.01 : farm ? (bund ? 0.35 : 0) : (x < -420 ? 0.22 : z > 420 ? 0.2 : 0.075) * (1 + 0.55 * patch(x * 1.3, z * 1.3))
  if (chance(x, z, 7) > likely) continue
  const kind = roll < 0.5 ? 'scrub' : roll < (x < -420 ? 0.74 : 0.6) ? 'fan' : roll < 0.8 ? 'neem' : roll < 0.95 ? 'pungan' : 'coconut'
  const height = kind === 'scrub' ? 1.4 + size * 2.4 : kind === 'fan' || kind === 'coconut' ? 6 + size * 6 : 3.5 + size ** 1.6 * 7, crown = height * ({ scrub: 1.2, coconut: 0.55, fan: 0.38 }[kind] ?? 0.85) * (0.8 + chance(x, z, 8) * 0.5)
  if (crowded(x, z, crown, 0.2)) continue
  insert({ x, z, height, crown, yaw: rand() * 6.283, species: S[kind] })
}
// The far plain: copses rather than trees, each drawn as one broad crown, thinning towards the horizon.
const surroundings = plants.length
for (let i = 0; i < 30000 && plants.length < surroundings + 3200; i++) {
  const a = rand() * 6.2832, d = 1300 + 1950 * rand() ** 0.8, x = Math.cos(a) * d, z = Math.sin(a) * d, roll = rand(), size = rand()
  if (Math.abs(x) > 3250 || Math.abs(z) > 3250 || Math.hypot(x / 1750, z / 1350) < 1 || inRing([x, z], close(lake)) || inRing([x, z], close(extras.saltPans))) continue
  if (occupied(x, z) || inWater([x, z], 2) || bareLand.some((r) => inRing([x, z], r)) || (inRing([x, z], close(locality.wonderla.outline)))) continue
  const reserve = land.reserve.some((r) => inRing([x, z], close(r)))
  const hedge = Math.abs(Math.sin(x * 0.013 + Math.sin(z * 0.004) * 1.7)) < 0.09 || Math.abs(Math.sin(z * 0.016 + Math.sin(x * 0.005) * 1.4)) < 0.09
  if (reserve ? chance(x, z, 9) > 0.55 : !hedge && patch(x * 0.21, z * 0.21) < 0.55) continue
  const height = 7 + size * 6, crown = height * (1.5 + roll * 2.6)
  if (crowded(x, z, crown, 0.3)) continue
  insert({ x, z, height, crown, yaw: 0, species: S[roll < 0.5 ? 'pungan' : 'neem'] })
}
// The library and cafe are not in the mapped footprints, so nothing kept their floors clear.
const library = scenic('central-library'), cafe = scenic('metro-cafe')
const indoors = ({ x, z, height }) => height > 0.9 && (inTemplePrad(x, z, 2) || nearTemplePath(x, z, 3.2) || [[library, -25, 23, -15, 23], [cafe, -8.5, 10, -5, 6.5]].some(([[cx, cz], x0, x1, z0, z1]) => x > cx + x0 && x < cx + x1 && z > cz + z0 && z < cz + z1))
// Nor may a tree stand in the foot of a pylon, up among its cables, or in the cinema, the flats and the bus stops.
const strung = locality.power.flatMap(({ line }) => line.slice(1).map((b, i) => [line[i], b]))
const inTheWay = ({ x, z, height, crown }) => pylonFeet.some(([a, b]) => Math.hypot(a - x, b - z) < 4.5 + crown * 0.3) || (height > 11 && strung.some(([a, b]) => segDistance([x, z], a, b) < 7))
  || locality.busStops.some((b) => Math.hypot(b.at[0] - x, b.at[1] - z) < 11) || nearEdge(x, z, landmarksOutside, 5) || landmarksOutside.some((p) => inRing([x, z], p[0]))
// Channels and wells, each with the covers its crossings need.
const services = { channels: utilities.channels.map((c) => ({ ...c, covers: c.lid ? lid(c, campus.routes) : [...crossings(c, campus.routes), ...(c.slabs ?? []).map(([from, to]) => ({ from, to, routes: [] }))].sort((a, b) => a.from - b.from) })), outlet: utilities.outlet, wells: utilities.wells }
const ditch = (x, z, reach) => services.channels.some((c) => c.line.slice(1).some((b, i) => segDistance([x, z], c.line[i], b) < c.half + reach))
const inService = ({ x, z, crown }) => amenities.roadsideWater.some(({ ring }) => inRing([x, z], close(ring))) || ditch(x, z, 0.6 + Math.min(1, crown * 0.12)) || services.wells.some((w) => Math.hypot(x - w.at[0], z - w.at[1]) < w.radius + 1)
const standing = plants.filter((p) => !indoors(p) && !inTheWay(p) && !inService(p))
// A clipped hedge is a row that has grown together. A plant with no neighbour inside its own crown is an ordinary round shrub, not a cube.
const hedgePlants = standing.filter((p) => p.species === S.hedge), lone = hedgePlants.filter((p) => !hedgePlants.some((q) => q !== p && Math.hypot(p.x - q.x, p.z - q.z) < p.crown + 0.05))
for (const p of lone) p.species = S.croton
const bin = new Int16Array(standing.length * 6)
standing.forEach((p, i) => bin.set([p.x * 10, p.z * 10, p.height * 100, p.crown * 100, p.yaw * 1000, p.species].map(Math.round), i * 6))
await writeFile(join(out, 'forest.bin'), Buffer.from(bin.buffer))

// The big lot is one even floor. Its paving joins the walks round the fountain, so it is cut out of them here; the seam lies under the ring of flowers.
const pavedAll = landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons), lotFrame = [close([[-75, -30], [8, -30], [8, 50.3], [-75, 50.3]])]
// The walk to the Career Development Centre has slabs of its own, laid by fountain-walk.ts.
const bigLot = { lot: roundPolys(polygonClipping.intersection(pavedAll, lotFrame)), paved: roundPolys(polygonClipping.difference(pavedAll, lotFrame, slabWalk)) }
// ---------------------------------------------------------------- ground maps
// The cafe's deck and paving: grass would come up through both.
const foodFloors = [[[cafe[0] - 8, cafe[1] - 4.6], [cafe[0] + 10, cafe[1] - 4.6], [cafe[0] + 10, cafe[1] + 5.7], [cafe[0] - 8, cafe[1] + 5.7]]]
const { width: W, height: H } = EXTENT
const px = ([x, z]) => `${(x - EXTENT.minX).toFixed(1)},${(z - EXTENT.minZ).toFixed(1)}`
const pathOf = (polys) => polys.map((poly) => poly.map((ring) => `M${ring.map(px).join('L')}Z`).join('')).join('')
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`)
const lawnPolys = [
  ...campus.areas.filter((a) => a.category !== 'water' && a.id !== 'way/765619672').flatMap((a) => a.polygons), ...landscape.grassPolygons,
  ...extras.lawns.map((r) => [close(r)]), [theatreLawn], ...(campus.dividedRoad?.verge ?? []),
]
const verge = polygonClipping.union(...campus.routes.flatMap((r) => buffer(r.lines, r.widthM / 2 + 4.5)))
// R mown lawn, G bare laterite soil, B concrete. Black is shaded woodland floor.
const cover = svg(`<defs><filter id="s"><feGaussianBlur stdDeviation="1.3"/></filter><filter id="w" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter></defs>
  <rect width="${W}" height="${H}" fill="#304000"/>
  <path d="${pathOf([[boundary]])}" fill="#1c0800" filter="url(#w)"/>
  <path d="${pathOf(verge)}" fill="#b01000" filter="url(#s)"/>
  <path d="${pathOf(lawnPolys)}" fill="#ff0000" filter="url(#s)"/>
  <path d="${pathOf([...extras.soil, ...survey.foodYard.soil, ...amenities.soil].map((r) => [close(r)]))}" fill="#00ff00" filter="url(#w)"/>
  <path d="${pathOf(amenities.sites.map(({ ring }) => [close(ring)]))}" fill="#00ff00" stroke="#00ff00" stroke-width="2" filter="url(#s)"/>
  <path d="${pathOf(earthLanes)}" fill="#00ff00" filter="url(#s)"/>
  <path d="${pathOf(allFootprints)}" fill="#404000" stroke="#404060" stroke-width="3" filter="url(#s)"/>
  <path d="${pathOf([[close(extras.plaza)]])}" fill="#0000ff"/>
  <path d="${pathOf(landscape.islands)}" fill="#ff0000"/>
  <path d="${pathOf([...roads, ...paths, ...landscape.surfaces.filter((s) => s.kind !== 'lawn' && s.kind !== 'kerb').flatMap((s) => s.polygons), ...landscape.park.paths, ...(campus.dividedRoad?.sidewalk ?? []), ...foodFloors.map((r) => [close(r)])])}" fill="#000050"/>
  <path d="${pathOf([...services.wells.map(({ at: [x, z], radius: r }) => Array.from({ length: 20 }, (_, i) => [x + Math.cos(i / 10 * Math.PI) * (r + 1), z + Math.sin(i / 10 * Math.PI) * (r + 1)]))].map((r) => [close(r)]))}" fill="#00ff00"/>
  ${services.channels.map((c) => `<polyline points="${c.line.map(([x, z]) => `${x - EXTENT.minX},${z - EXTENT.minZ}`).join(' ')}" fill="none" stroke="#00ff00" stroke-width="${c.half * 2 + 1.2}"/>`).join('')}
  ${temple ? `<rect x="${(temple[0] - 7.4 - EXTENT.minX).toFixed(1)}" y="${(temple[1] - 5.3 - EXTENT.minZ).toFixed(1)}" width="16.6" height="10.6" fill="#000050"/>` : ''}
  ${templePath ? `<polyline points="${templePath.map(px).join(' ')}" fill="none" stroke="#000050" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  <circle cx="${tower[0] - EXTENT.minX}" cy="${tower[1] - EXTENT.minZ}" r="40" fill="#c00000"/>`)
await sharp(cover).removeAlpha().webp({ quality: 88 }).toFile(join(out, 'ground-cover.webp'))
// The land round the campus, one colour for each kind: red bare earth, green woodland, blue farm fields, yellow water, magenta salt ground. A little blue stands for country nobody has looked at closely, which the shader fills with a mix.
{
  const [x0, z0, w, h] = land.extent, SIZE = 2048, shapes = (rings, tone, soft) => `<g fill="${tone}"${soft ? ` filter="url(#${soft})"` : ''}>${rings.map((r) => `<path d="M${r.map(([x, z]) => `${x - x0} ${z - z0}`).join('L')}Z"/>`).join('')}</g>`, way = (line, width, tone) => `<polyline points="${line.map(([x, z]) => `${x - x0},${z - z0}`).join(' ')}" fill="none" stroke="${tone}" stroke-width="${width}" stroke-linejoin="round"/>`
  const picture = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${w} ${h}"><defs><filter id="s"><feGaussianBlur stdDeviation="2"/></filter><filter id="w"><feGaussianBlur stdDeviation="9"/></filter></defs>
    <rect width="${w}" height="${h}" fill="#00004c"/>${shapes(land.seen, '#000', 'w')}
    ${shapes(offRoad.map((o) => { const [cx, cz, a, b, turn] = o; return footprintOf([cx, cz, a + 12, b + 12, turn])[0] }), '#800000', 'w')}
    ${shapes(land.fields, '#0000ff', 's')}${shapes([...land.woods, ...land.reserve], '#00ff00', 'w')}${shapes(land.groves, '#009000', 's')}
    <g filter="url(#w)">${land.belts.map((b) => way(b.line, b.half * 2, '#00ff00')).join('')}${land.streams.map((b) => way(b.line, 24, '#00d000')).join('')}</g>
    ${shapes(land.mud, '#ff00ff', 's')}${shapes([...land.plots, ...land.sand, locality.wonderla.outline], '#ff0000', 's')}
    ${shapes(locality.wonderla.green, '#004800', 's')}${land.pale.map((b) => way(b.line, b.half * 2 + 1, '#ff0000')).join('')}${land.tracks.map((b) => way(b.line, b.half * 2, '#a00000')).join('')}${land.streams.map((b) => way(b.line, b.half * 2, '#ffff00')).join('')}${shapes(land.ponds, '#ffff00')}</svg>`)
  await sharp(picture).removeAlpha().webp({ quality: 86, smartSubsample: true }).toFile(join(out, 'land-around.webp'))
}
// Light reaching the ground: canopy shade is dropped away from the morning sun, buildings add contact shadow.
// Metres of shadow for each metre of height, straight from the light the site uses.
const sun = [rigs.day.sun.x / rigs.day.sun.y, rigs.day.sun.z / rigs.day.sun.y], turned = Math.atan2(sun[1], sun[0]) * 180 / Math.PI, stretch = 1 / rigs.day.sun.y
const canopy = plants.filter((p) => p.crown > 1.8 && p.x > EXTENT.minX && p.x < EXTENT.minX + W && p.z > EXTENT.minZ && p.z < EXTENT.minZ + H)
  .map((p) => `<ellipse transform="translate(${(p.x - sun[0] * p.height * 0.62 - EXTENT.minX).toFixed(1)},${(p.z - sun[1] * p.height * 0.62 - EXTENT.minZ).toFixed(1)}) rotate(${turned.toFixed(1)})" rx="${(p.crown * 0.44 * (1 + (stretch - 1) * 0.6)).toFixed(1)}" ry="${(p.crown * 0.44).toFixed(1)}"/>`).join('')
const trunks = canopy.length && plants.filter((p) => p.crown > 1.8).map((p) => `<circle cx="${(p.x - EXTENT.minX).toFixed(1)}" cy="${(p.z - EXTENT.minZ).toFixed(1)}" r="${Math.min(2.4, p.crown * 0.24).toFixed(1)}"/>`).join('')
const cast = styled.map((b) => { const h = b.floors * 3.6; return Array.from({ length: 12 }, (_, i) => (i + 1) / 12).map((t) => `<path transform="translate(${-sun[0] * h * t},${-sun[1] * h * t})" d="${pathOf(b.polygons)}"/>`).join('') }).join('')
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
  roads: roundPolys(roads), asphalt: roundPolys(asphalt), slabRoads: roundPolys(slabRoads), paths: roundPolys(paths), buildings: styled,
  libraryRoofs: Object.fromEntries(['library-hall', 'library-stack'].map((id) => [id, roofs[id]])),
  houses: offRoad, lanes,
  lake, saltPans: extras.saltPans, plaza: close(extras.plaza), theatre, ...bigLot, busBay: extras.busBay,
  utilities: services, boundaries, landExtent: land.extent,
  amenities: { ...amenities, note: undefined, redrawn: undefined, shifted: undefined, widths: undefined, rerouted: undefined, areas: undefined, soil: undefined, lone: undefined, open: undefined, kept: undefined, removed: undefined, gone: undefined, belts: undefined, yards: amenities.yards.map((y) => ({ ...y, polygons: roundPolys(polygonClipping.difference([close(y.ring)], roads, ...allFootprints, [bedRing])), ring: undefined })) },
}))
console.log(`World: ${styled.length} buildings (${extras.buildings.length} estimated, ${styled.filter((b) => b.id.startsWith('detected/')).length} detected from orbit), ${offRoad.length} houses and ${lanes.length} lanes around it, ${inside} campus plants (${kept} from the inventory layout), ${plants.length - inside} in the surroundings.`)
void nearest
