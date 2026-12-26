// The land outside the wall: housing plots, streams, woods and fields where the picture and the map show them, new blocks north of the campus, and Wonderla on the skyline.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import sharp from 'sharp'
import * as near from '../../apps/web/src/world/locality.ts'
import { findDriveSpawn } from '../../apps/web/src/drive-model.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const file = (path) => readFileSync(new URL(`../../${path}`, import.meta.url)), json = (path) => JSON.parse(file(path))
const l = json('data/campus/locality.json'), land = json('data/campus/surroundings.json'), world = json('apps/web/public/world/phase-1/world.json'), campus = json('apps/web/public/world/phase-1/campus.json')
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit } return hit }
const away = ([x, z], line) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
const packed = file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ at: [forest[i * 6] / 10, forest[i * 6 + 1] / 10], height: forest[i * 6 + 2] / 100, species: world.species[forest[i * 6 + 5]] }))
// The campus's own planting comes first in the file and may line the road outside the gate; what follows is the country round it.
const own = plants.findLastIndex((p) => inside(p.at, campus.boundary.mapped)), outside = plants.slice(own + 1), sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [] })
const picture = () => sharp(file('apps/web/public/world/phase-1/land-around.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true })

test('the_ground_outside_follows_the_picture: pale plots, dark woods, farm fields and water, and plain grass between', async () => {
  const { data, info } = await picture(), [x0, z0, w] = land.extent, at = ([x, z]) => { const i = (Math.floor((z - z0) / w * info.height) * info.width + Math.floor((x - x0) / w * info.width)) * 3; return [...data.subarray(i, i + 3)] }
  const sand = at([29, -1381]), wood = at([-1900, -900]), field = at([-1500, 10]), water = at([471, -470]), grass = at([-200, -870])
  assert.ok(sand[0] > 170 && sand[1] < 70, `plots ${sand}`); assert.ok(wood[1] > 170 && wood[0] < 70, `wood ${wood}`); assert.ok(field[2] > 170 && field[0] < 70, `field ${field}`)
  assert.ok(water[0] > 190 && water[1] > 190, `water ${water}`); assert.ok(Math.max(...grass) < 70, `grass ${grass}`)
})
test('no_tree_stands_on_a_housing_plot, in a pond, a stream or a new block', () => {
  for (const ring of [...land.plots, ...land.sand, ...land.ponds, ...l.rising.blocks.map((b) => b.ring)]) assert.deepEqual(outside.filter((p) => inside(p.at, ring)).map((p) => p.at), [])
  for (const s of land.streams) assert.equal(outside.filter((p) => Math.abs(p.at[0]) < 2000 && away(p.at, s.line) < s.half).length, 0, s.id)
})
test('trees_gather_where_they_do_in_the_picture: along the streams and in the groves, not scattered evenly over the plain', () => {
  const grove = land.groves[0], palms = plants.filter((p) => inside(p.at, grove)); assert.ok(palms.length > 250 && palms.filter((p) => p.species === 'coconut').length > palms.length * 0.9, `${palms.length}`)
  const stream = land.streams.find((s) => s.id === 'way/1185184954').line.slice(0, -1), bank = outside.filter((p) => p.height > 3 && away(p.at, stream) < 18).length, long = stream.slice(1).reduce((n, b, i) => n + Math.hypot(b[0] - stream[i][0], b[1] - stream[i][1]), 0)
  const plain = [[-300, -950], [-60, -950], [0, -800], [-300, -800]], open = outside.filter((p) => p.height > 3 && inside(p.at, plain)).length
  assert.ok(bank / (long * 36) > 6 * open / (300 * 150), `${bank} on ${long} m of bank, ${open} on the open plain`)
})
test('the_streets_of_the_new_plots_are_drawn, though no map has them yet', () => {
  const street = (at) => world.lanes.some(({ line }) => away(at, line) < 6); assert.ok(street([-102, -1377]) && street([-1555, -790])); assert.ok(land.lanes.length > 40)
})
test('the_new_blocks_north_of_the_wall_stand_outside_it, clear of roads and houses', () => {
  const s = sink(); near.rising(l, s); assert.ok(s.solid.index.length > 600); assert.ok(l.rising.estimated && l.rising.source.includes('2026-06-30')); assert.equal(l.rising.name, null); assert.equal(s.signs.length, 0)
  for (const { ring } of l.rising.blocks) for (const p of ring) { assert.ok(!inside(p, campus.boundary.ring)); for (const r of l.roads) assert.ok(away(p, r.line) > r.half + 2) }
  for (const h of world.houses) for (const { ring } of l.rising.blocks) assert.ok(!inside([h[0], h[1]], ring))
})
test('wonderla_stands_on_the_skyline_at_its_true_place_and_height, without its logo', () => {
  const w = l.wonderla, s = sink(); near.wonderla(l, s); assert.equal(w.id, 'way/1498226027')
  const xs = [], zs = [], ys = []; s.solid.position.forEach((v, i) => [xs, ys, zs][i % 3].push(v))
  const box = [0, 1].map((k) => w.outline.map((p) => p[k])); assert.ok(Math.min(...xs) > Math.min(...box[0]) - 5 && Math.max(...xs) < Math.max(...box[0]) + 5 && Math.min(...zs) > Math.min(...box[1]) - 5 && Math.max(...zs) < Math.max(...box[1]) + 5)
  const top = Math.max(...ys); assert.ok(top > 76 && top < 82, `${top}`); const track = ys.filter((_, i) => Math.abs(xs[i] - w.coaster.line[7][0]) < 6 && Math.abs(zs[i] - w.coaster.line[7][1]) < 6); assert.ok(Math.max(...track) < 36 && Math.max(...track) > 32, `${Math.max(...track)}`)
  assert.ok(/estimate|guess/i.test('estimate ' + w.estimated) && s.signs.length === 0); assert.ok(s.solid.index.length / 3 < 9000)
})
test('rakki_cinemas_and_wonderla_can_be_picked, under a group of their own', () => {
  assert.ok(campus.placeGroups.some((g) => g.name === 'Nearby'))
  for (const [short, at] of [['Rakki Cinemas', l.cinema.outline], ['Wonderla', l.wonderla.outline]]) { const p = campus.places.find((q) => q.short === short); assert.ok(p && p.group === 'near', short); assert.ok(inside(p.position, at) || Math.min(...at.map((q) => Math.hypot(q[0] - p.position[0], q[1] - p.position[1]))) < 40, short) }
})
test('walking_or_driving_from_a_place_outside_the_wall_starts_on_the_nearest_campus_road', () => {
  for (const p of campus.places.filter((q) => q.group === 'near')) { const s = findDriveSpawn(campus.driveRoads, p.position, () => true); assert.ok(s && inside([s.x, s.z], campus.boundary.ring), p.short) }
})
test('the_skyline_and_the_new_blocks_stay_cheap, and cheaper still on a phone', () => {
  const count = (low) => { const s = sink(); near.rising(l, s, low); near.wonderla(l, s, low); return s.solid.index.length / 3 }; assert.ok(count(false) < 16000 && count(true) < count(false) * 0.6, `${count(false)} ${count(true)}`)
  assert.ok(world.houses.length + world.lanes.length < 3700); assert.ok(outside.length <= 12750); assert.ok(file('apps/web/public/world/phase-1/land-around.webp').length < 200000)
})
test('no_square_fields_are_invented_where_the_picture_was_looked_at', async () => {
  const { data, info } = await picture(), [x0, z0, w] = land.extent, px = (v, o) => Math.floor((v - o) / w * info.width); let n = 0, mixed = 0
  for (let x = -1900; x < 1500; x += 20) for (let z = -1650; z < 450; z += 20) { const i = (px(z, z0) * info.width + px(x, x0)) * 3, [r, , b] = data.subarray(i, i + 3); n++; if (b - r > 28 && b - r < 128 && !land.fields.some((f) => inside([x, z], f) || away([x, z], [...f, f[0]]) < 12)) mixed++ }
  assert.ok(n > 10000 && mixed / n < 0.01, `${mixed} of ${n}`)
})
test('traced_shapes_say_where_they_come_from', () => { assert.match(land.note, /2026-06-30/); assert.match(land.note, /keep them local/); assert.match(land.note, /estimate/) })
