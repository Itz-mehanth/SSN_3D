// The canteen, the round island on its road, and the sports halls and courts west of it, read from satellite pictures sent by a student on 2026-12-27.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import polygonClipping from 'polygon-clipping'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [world, campus] = await Promise.all(['world', 'campus'].map((n) => json(`apps/web/public/world/phase-1/${n}.json`)))
const area = ([outer, ...holes]) => { const a = (r) => Math.abs(r.slice(1).reduce((s, p, i) => s + r[i][0] * p[1] - p[0] * r[i][1], 0) / 2); return a(outer) - holes.reduce((s, h) => s + a(h), 0) }
const over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))
const surface = (kind) => campus.landscape.surfaces.filter((s) => s.kind === kind).flatMap((s) => s.polygons), building = (id) => world.buildings.find((b) => b.id === id)

test('no_path_pavement_or_brick_lies_on_a_road, anywhere on the campus', () => {
  const kinds = { brick: campus.dividedRoad.brick, sidewalk: campus.dividedRoad.sidewalk, paths: world.paths, paving: surface('paving'), 'park walks': campus.landscape.park.paths, yards: world.amenities.yards.filter((y) => !y.id.startsWith('gate-')).flatMap((y) => y.polygons) }
  // The drain's lid runs out under the open tarmac of the main gate, where the tarmac covers it.
  for (const [kind, polygons] of Object.entries(kinds)) for (const piece of polygonClipping.intersection(polygons, world.asphalt)) if (!(kind === 'sidewalk' && piece[0][0][0] > 765)) assert.ok(area(piece) < 0.3, `${kind} on the road at ${piece[0][0]}: ${area(piece).toFixed(1)} m²`)
})
test('no_road_bulges_out_where_it_ends_on_a_narrower_one', () => {
  for (const p of [[-113.5, -92.2], [-115, -91.6]]) assert.ok(!over(p, world.asphalt), `tarmac at ${p}`)
})
test('a_round_island_with_one_tree_stands_where_the_canteen_road_meets_the_road_to_the_office', async () => {
  const at = [-102.6, -80.1], hole = world.asphalt.flatMap(([, ...h]) => h).find((h) => insideRing(...at, h)); assert.ok(hole, 'no island')
  const reach = hole.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1])); assert.ok(Math.max(...reach) < 5.6 && Math.min(...reach) > 3.6, `${Math.min(...reach)} to ${Math.max(...reach)} m`)
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, p = [at[0] + Math.cos(a) * 6.6, at[1] + Math.sin(a) * 6.6]; assert.ok(over(p, world.asphalt), `no road round the island at ${p}`) }
  const forest = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), cells = new Int16Array(forest.buffer.slice(forest.byteOffset, forest.byteOffset + forest.byteLength)); let trees = 0
  for (let i = 0; i < cells.length; i += 6) if (cells[i + 2] > 50 && Math.hypot(cells[i] / 10 - at[0], cells[i + 1] / 10 - at[1]) < 5) trees++
  assert.equal(trees, 1)
})
test('the_sports_hall_has_a_lower_flat_building_along_its_south, and both tennis courts share one fenced floor', () => {
  const hall = building('way/1435782880'), annexe = building('orbit/sports-annexe'); assert.ok(annexe.floors < hall.floors && !annexe.name)
  assert.ok(over([-225, -108], annexe.polygons) && !over([-225, -108], hall.polygons) && over([-225, -130], hall.polygons))
  const floor = world.amenities.yards.find((y) => y.id === 'tennis-pad').polygons, courts = campus.areas.filter((a) => ['way/765612828', 'way/765612829'].includes(a.id)); assert.equal(courts.length, 2)
  for (const { polygons: [[ring]] } of courts) { const w = Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])); assert.ok(Math.abs(w - 10.97) < 0.4); for (const p of ring) assert.ok(over(p, floor), `${p}`) }
})
test('the_walk_to_the_canteen_reaches_its_door_from_the_road', () => {
  const ground = [...world.paths, ...surface('paving')]; for (const p of [[-127, -84.5], [-134.6, -95.6], [-140.2, -100.5], [-147, -107], [-151, -110], [-154.2, -112.3]]) assert.ok(over(p, ground), `no paving at ${p}`)
  assert.ok(!over([-160, -137], building('way/765619686').polygons), 'the north wing is still too wide')
})
test('the_canteen_has_its_low_kitchen_roof_between_the_wings, a cut corner by the door and blue sheet roofs behind', async () => {
  const canteen = building('way/765619686'), kitchen = building('orbit/canteen-kitchen'); assert.ok(kitchen.floors < canteen.floors)
  for (const p of [[-166, -124], [-173, -122]]) assert.ok(over(p, kitchen.polygons) && !over(p, canteen.polygons), `${p}`)
  assert.ok(over([-155.6, -112.7], canteen.polygons) && !over([-154, -112], canteen.polygons), 'the corner by the door is square again')
  const roofs = (await json('data/campus/roofs.json')).roofs; assert.ok(roofs['way/765619686'].plain && roofs['way/765619686'].lines.length >= 3)
  assert.deepEqual(world.amenities.sheds.filter((s) => s.id.startsWith('canteen')).map((s) => s.roof), ['#8ea6c4', '#8ea6c4'])
})
test('the_canteen_has_its_name_once, at the top of the cut corner over the door', async () => {
  const { raise } = await import('../../apps/web/src/world/architecture.ts'), { Mesher } = await import('../../apps/web/src/world/mesher.ts'), signs = []
  raise(building('way/765619686'), new Mesher(), new Mesher(), signs, () => 0, true); assert.deepEqual(signs.map((s) => s.text), ['MAIN CANTEEN'])
  const [{ position: [x, y, z], yaw }] = signs; assert.ok(Math.hypot(x + 155, z + 113.1) < 0.6 && y > 6 && Math.abs(yaw - Math.PI / 4) < 0.15, `${x}, ${y}, ${z}, ${yaw}`)
})
