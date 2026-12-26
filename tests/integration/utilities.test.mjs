import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'
import * as utilities from '../../apps/web/src/world/utilities.ts'
import { footprint, planStreet } from '../../apps/web/src/world/furniture.ts'
import { openAirTheatre, canopyTop } from '../../apps/web/src/world/theatre.ts'

const clip = createRequire(import.meta.url)('polygon-clipping')
const read = (file) => readFile(new URL(`../../${file}`, import.meta.url))
const json = async (file) => JSON.parse(await read(file))
const world = await json('apps/web/public/world/phase-1/world.json'), campus = await json('apps/web/public/world/phase-1/campus.json'), source = await json('data/campus/utilities.json')
const works = world.utilities, solids = utilities.utilitySolids(works)
const area = (polys) => polys.reduce((sum, [ring]) => sum + Math.abs(ring.slice(1).reduce((s, b, i) => s + (ring[i][0] * b[1] - b[0] * ring[i][1]) / 2, 0)), 0)
const inside = ([x, z], [ring]) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const points = (m) => Array.from({ length: m.position.length / 3 }, (_, i) => m.position.slice(i * 3, i * 3 + 3))

test('every channel, tank yard and well says where it was seen and what was guessed', () => {
  for (const it of [...source.channels, source.works, source.yard, source.power, ...source.wells]) { assert.ok(it.source?.length > 30, `${it.id} has no source`); assert.ok(it.estimated?.length, `${it.id} hides its estimates`) }
})

test('a strip nobody could name is reported, not drawn', () => {
  assert.equal(works.channels.length, 2)
  const strips = source.unfound.find((u) => /other strips/i.test(u.what)); assert.ok(strips?.why)
  for (const at of strips.candidates) for (const c of works.channels) for (const p of c.line) assert.ok(Math.hypot(p[0] - at[0], p[1] - at[1]) > 8, `${c.id} runs through a place left as unknown`)
})

test('the_power_plant_is_beside_snu, not across the campus from it', () => {
  const snu = campus.places.find((p) => /shiv nadar/i.test(p.name)).position, plant = campus.places.find((p) => /power plant/i.test(p.name))
  assert.ok(plant && Math.hypot(plant.position[0] - snu[0], plant.position[1] - snu[1]) < 70)
  assert.ok(!campus.places.some((p) => /electric plant/i.test(p.name)), 'the yard on the east side still claims to be the plant')
  assert.equal(works.power.units.length, 3)
  for (const id of works.power.units) {
    const b = world.buildings.find((v) => v.id === id); assert.ok(b, id)
    const s = sink(); utilities.powerHouse(b.polygons[0][0], s); const ys = points(s.solid).map((q) => q[1]), top = Math.max(...ys)
    assert.ok(top > 4 && top < 9 && s.solid.index.length / 3 > 150 && s.solid.index.length / 3 < 4000, `${id} is a plain box`); assert.ok(s.signs.some((n) => /danger/i.test(n.text)))
  }
})

test('channels keep clear of buildings and of the pavement beside the avenue', () => {
  for (const c of works.channels) for (const ring of utilities.channelRings(c, [[0, Infinity]], c.half + 0.2)) {
    for (const b of world.buildings) assert.ok(area(clip.intersection([ring], ...b.polygons.map((p) => [p]))) < 0.05, `${c.id} cuts ${b.id}`)
    if (!c.lid) for (const p of campus.dividedRoad.sidewalk) assert.ok(area(clip.intersection([ring], p)) < 0.05, `${c.id} cuts the pavement near ${p[0][0]}`)
  }
})

test('every walk or road over a channel has a cover, and only covers can be walked over', () => {
  for (const c of works.channels) {
    const open = utilities.channelRings(c, utilities.openSpans(c), c.half)
    for (const polygon of [...world.roads, ...world.paths]) for (const ring of open) assert.ok(area(clip.intersection([ring], polygon)) < 0.6, `${c.id} is open under a road or walk near ${polygon[0][0]}`)
    for (let s = 0; s < utilities.channelLength(c); s += 0.5) {
      if (c.covers.some((k) => Math.abs(s - k.from) < 0.3 || Math.abs(s - k.to) < 0.3)) continue // right on the edge of a cover
      const { x, z } = utilities.along(c.line, s), covered = c.covers.some((k) => s >= k.from && s <= k.to)
      assert.equal(solids.some((p) => inside([x, z], p)), !covered && !c.lid, `${c.id} at ${x.toFixed(1)}, ${z.toFixed(1)}: covered ${covered}`)
    }
  }
  assert.ok(works.channels[0].covers.length >= 1, 'the avenue channel is crossed by at least the road we map')
})

test('no plant stands in a channel, a tank, a well or the electric yard', async () => {
  const bin = await read('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length))
  for (let i = 0; i < forest.length; i += 6) { const at = [forest[i] / 10, forest[i + 1] / 10]; assert.ok(!solids.some((p) => inside(at, p)), `a plant grows at ${at}`) }
})

test('the treatment works stands where the crude boxes stood, with open water in every tank', () => {
  const s = sink(), water = utilities.waterWorks(works.works, s)
  assert.ok(water.length >= 10, `${water.length} surfaces of water`)
  const top = Math.max(...points(s.solid).map((p) => p[1])); assert.ok(top > 3 && top < 7, `top of works at ${top}`)
  for (const id of works.works.replaces) assert.ok(world.buildings.some((b) => b.id === id), `${id} no longer exists`)
  // Water stands inside its walls and below their top.
  for (const { ring, y, depth } of water) { assert.ok(depth > 0.2, 'a tank is brim full'); assert.ok(y > 0.5); assert.ok(solids.some((p) => inside([ring[0][0], ring[0][1]], p) || inside([(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2], p))) }
})

test('the electric yard is fenced off, carries a warning, and stands clear of roads and buildings', () => {
  const s = sink(); utilities.electricYard(works.yard, s)
  assert.ok(s.solid.index.length / 3 > 600, 'the yard is a handful of boxes'); assert.ok(s.signs.some((n) => /danger/i.test(n.text)))
  const ring = [[...works.yard.ring, works.yard.ring[0]]]
  for (const p of [...world.roads, ...world.paths, ...world.buildings.flatMap((b) => b.polygons)]) assert.ok(area(clip.intersection([ring[0]], p)) < 0.05, 'the yard overlaps a road, walk or building')
})

test('the open-air theatre is a built thing: thick roof, closed back, deck, steps, frames and lamps', () => {
  const s = sink(), lamps = openAirTheatre(world.theatre, s), at = points(s.solid), tris = s.solid.index.length / 3
  assert.ok(tris > 2500 && tris < 16000, `${tris} triangles`)
  const [l, , , r] = world.theatre.stage, width = Math.hypot(r[0] - l[0], r[1] - l[1]), u = [(r[0] - l[0]) / width, (r[1] - l[1]) / width], f = [u[1], -u[0]]
  const local = at.map(([x, y, z]) => ({ s: (x - l[0]) * u[0] + (z - l[1]) * u[1], d: -((x - l[0]) * f[0] + (z - l[1]) * f[1]), y }))
  const mid = local.filter((p) => Math.abs(p.s - width / 2) < 3)
  // At the front edge the roof has a real face, not a line.
  const lip = mid.filter((p) => p.d < 2 && p.y > canopyTop - 1.6 && p.y <= canopyTop + 0.3).map((p) => p.y); assert.ok(Math.max(...lip) - Math.min(...lip) > 0.35, 'the roof is a sheet with no edge')
  assert.ok(Math.max(...local.map((p) => p.y)) <= canopyTop + 1, 'something stands above the height a drone is kept over')
  // Triangles facing the audience fill the back wall from the deck up to the roof.
  let wall = 0
  for (let i = 0; i < s.solid.index.length; i += 3) { const t = s.solid.index.slice(i, i + 3).map((k) => local[k]); if (t.every((p) => p.d > 7.6 && p.d < 9.4 && p.y > 0.9)) wall += Math.abs((t[1].s - t[0].s) * (t[2].y - t[0].y) - (t[2].s - t[0].s) * (t[1].y - t[0].y)) / 2 }
  assert.ok(wall > 2 * width * 0.7 * 2.6, `only ${wall.toFixed(0)} m2 of back wall`)
  assert.ok(new Set(local.filter((p) => p.d < 1.5 && p.d > -2.5 && p.y > 0.2 && p.y < 1.2).map((p) => p.y.toFixed(2))).size >= 5, 'no steps up to the deck')
  assert.ok(s.solid.surf.includes(Surf.glow) && lamps.length >= 4, 'nothing lights it after dark')
  // No picture shows any seating, so none may appear out on the paving.
  assert.ok(!local.some((p) => p.d < -3 && p.y > 0.6), 'seats were invented in front of the stage')
})

test('the hollow of a channel faces up, so it is seen from above', () => {
  for (const c of works.channels) {
    const g = utilities.channelBed(c), p = g.attributes.position, i = g.index
    for (let k = 0; k < i.count; k += 3) { const [a, b, d] = [0, 1, 2].map((n) => [p.getX(i.getX(k + n)), p.getZ(i.getX(k + n))]); assert.ok((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) > 0, `${c.id} has a face turned down`) }
  }
})

test('no bench, bin or lamp stands in a channel or on its coping', async () => {
  const bin = await read('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length))
  const { pieces } = planStreet({ data: campus, world, forest }, await json('data/campus/street-furniture.json')), rings = works.channels.flatMap((c) => utilities.channelRings(c, utilities.openSpans(c), c.half + 0.24))
  for (const p of pieces) { const [w, d] = footprint[p.kind], c = Math.cos(p.yaw), n = Math.sin(p.yaw); for (const i of [-1, 0, 1]) for (const k of [-1, 0, 1]) { const at = [p.x + i * w * c + k * d * n, p.z - i * w * n + k * d * c]; assert.ok(!rings.some((r) => inside(at, r)), `${p.kind} ${p.id} stands in a channel at ${at}`) } }
})
