// Five places where the model did not look like its photographs. Each test says what the photograph shows.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { nameWall } from '../../apps/web/src/world/amenities.ts'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { basin } from '../../apps/web/src/world/fountain-flow.ts'
import { fountainWalk, walkSlabs } from '../../apps/web/src/world/fountain-walk.ts'
import { vehicleBarriers } from '../../apps/web/src/world/gate-works.ts'
import { centralLibrary, fountainGarden, libraryPlinths, mainGate } from '../../apps/web/src/world/landmarks.ts'
import { Mesher, rgb } from '../../apps/web/src/world/mesher.ts'
import { furnish } from '../../apps/web/src/world/seating.ts'
import { electricYard, utilitySolids, waterWorks } from '../../apps/web/src/world/utilities.ts'

const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [world, campus, kit, works] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/amenities.json', 'data/campus/utilities.json'].map(json))
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ x: forest[i * 6] / 10, z: forest[i * 6 + 1] / 10, species: world.species[forest[i * 6 + 5]] }))
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), paint: new Mesher(), signs: [], beds: [] })
const spot = (id) => campus.scenicSpots.find((s) => s.id === id)
/** Corners painted in this colour, whatever the shade baked over it. */
const painted = (m, hex) => { const c = rgb(hex), out = []; for (let i = 0; i < m.color.length; i += 3) { const k = m.color[i + 1] / c[1]; if (k > 0.2 && Math.abs(m.color[i] / c[0] - k) < 0.01 && Math.abs(m.color[i + 2] / c[2] - k) < 0.01) out.push([m.position[i], m.position[i + 1], m.position[i + 2]]) } return out }
const span = (points, axis) => { const v = points.map((p) => p[axis]); return [Math.min(...v), Math.max(...v)] }
const [fx, fz] = spot('water-fountain').position

test('the_fountain_walk_is_wide_slabs_with_grass_between_and_thick_white_kerbs', () => {
  const { start, end } = campus.landscape.cdcPergola, slabs = walkSlabs(start, end)
  assert.ok(slabs.length > 20)
  for (let i = 1; i < slabs.length; i++) { const gap = slabs[i].x - slabs[i].deep / 2 - slabs[i - 1].x - slabs[i - 1].deep / 2; assert.ok(gap > 0.04 && gap < 0.2, `joint of ${gap}`) }
  assert.ok(slabs.every((s) => s.wide > 3 && s.wide > s.deep * 2.5))
  const s = sink(); fountainWalk(start, end, s.solid)
  const covers = ([x, z]) => world.paved.some(([ring]) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false))
  for (const x of [-15, -8, 0, 8]) assert.ok(!covers([x, fz]), 'the old paving lies over the slabs')
  const kerb = painted(s.solid, '#dfe0da'), [z0, z1] = span(kerb, 2)
  assert.ok(z0 < fz - 1.9 && z1 > fz + 1.9 && z1 - z0 < 5, 'no kerb on both sides'); assert.ok(span(kerb, 1)[1] > 0.4, 'the kerb is flat')
})
test('the_fountain_walk_has_clipped_hedges_and_no_flowers_along_it, and date palms stand on the lawn', () => {
  const beside = plants.filter((p) => p.x > fx + 15 && p.x < 4 && Math.abs(Math.abs(p.z - fz) - 2.6) < 0.6)
  assert.deepEqual([...new Set(beside.map((p) => p.species))], ['hedge'])
  for (const side of [-1, 1]) assert.ok(beside.filter((p) => Math.sign(p.z - fz) === side).length > 20)
  assert.deepEqual(plants.filter((p) => p.x > fx + 14 && p.x < 11 && Math.abs(p.z - fz) < 2), [], 'something grows in the middle of the walk')
  assert.ok(plants.filter((p) => p.species === 'date' && Math.hypot(p.x - fx, p.z - fz) < 50).length >= 7)
  assert.deepEqual(plants.filter((p) => ['rain', 'neem', 'pungan', 'peltophorum', 'alstonia', 'gulmohar'].includes(p.species) && p.x > -18 && p.x < 11 && p.z > 67 && p.z < 86), [], 'a spreading tree hides the library')
})
test('the_fountain_has_a_high_wall_slim_pale_pillars_and_golden_hedges_round_its_paving', () => {
  assert.ok(basin.top - 0.2 > 0.75, 'the wall of the basin is knee high')
  const s = sink(); fountainGarden([0, 0], s)
  const gold = s.beds.filter((b) => b.species === 'golden').map((b) => Math.hypot(b.x, b.z)); assert.ok(gold.length > 20 && gold.every((r) => r > 5.4 && r < 6.3))
  // A pillar stands at 7.5 degrees, turned to face the water.
  const a = 7.5 * Math.PI / 180, pillar = painted(s.solid, '#cfcfc6').map(([x, , z]) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]).filter(([r, t]) => Math.abs(r - 11.55) < 0.5 && Math.abs(t) < 0.5)
  assert.ok(pillar.length, 'no pale pillar'); const [t0, t1] = span(pillar, 1); assert.ok(t1 - t0 <= 0.45, `${t1 - t0} m wide`)
})
test('the_career_centre_is_glass_across_its_whole_projecting_corner', () => {
  const s = sink(), b = world.buildings.find((q) => q.style === 'cdc'); raise(b, s.solid, s.glass, s.signs, (w) => w.length)
  const pane = []; for (let i = 0; i < s.glass.position.length; i += 3) if (s.glass.normal[i] < -0.9 && s.glass.position[i] < 13.2) pane.push(s.glass.position.slice(i, i + 3))
  const [z0, z1] = span(pane, 2), [y0, y1] = span(pane, 1)
  assert.ok(z0 < 62.3 && z1 > 72.6, `glass only from ${z0} to ${z1}`); assert.ok(y0 < 0.7 && y1 > 11, `and from ${y0} to ${y1} high`)
})
test('the_library_wing_stands_on_groups_of_white_columns_with_palms_growing_through_its_edge, and nobody walks through them', () => {
  const at = spot('central-library').position, s = sink(); centralLibrary(at, s, world.libraryRoofs)
  const plinths = libraryPlinths(at); assert.ok(plinths.length >= 6)
  const corner = plinths.map(([r]) => r[0]).filter(([x, z]) => x < at[0] - 20 && z < at[1] - 10); assert.ok(corner.length, 'no columns at the corner towards the fountain')
  assert.ok(s.beds.filter((b) => b.species === 'areca').length >= 6)
  assert.deepEqual(furnish({ library: at }).solids, plinths)
})
test('the_gate_has_the_colleges_on_the_left_and_the_university_in_two_scripts_in_the_middle', () => {
  const g = spot('main-entrance'), [x, z] = g.position, y = g.model.yaw, local = (px, pz) => [(px - x) * Math.cos(y) - (pz - z) * Math.sin(y), (px - x) * Math.sin(y) + (pz - z) * Math.cos(y)]
  const s = sink(); mainGate(g.position, y, s)
  const tamil = s.signs.find((q) => q.text === 'சிவ் நாடார் பல்கலைக்கழகம்'), english = s.signs.find((q) => q.text === 'SHIV NADAR UNIVERSITY')
  assert.ok(tamil && tamil.position[1] < english.position[1] && Math.abs(local(tamil.position[0], tamil.position[2])[0]) < 0.1)
  assert.equal(kit.walls.length, 1); const [w] = kit.walls, t = sink(); nameWall(w, t)
  assert.deepEqual(t.signs.map((q) => q.text), ['SSN College of Engineering', 'SSN School of Management', 'SSN School of Advanced Career Education', 'ssn'])
  for (const q of t.signs) { const [a, b] = local(q.position[0], q.position[2]); assert.ok(a < -16 && a > -21 && b > 13 && b < 25, `at ${a}, ${b}`); assert.ok(Math.sin(q.yaw - y) > 0.5 && Math.cos(q.yaw - y) > 0, 'turned away from people coming in') }
  const inside = ([px, pz], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > pz) !== (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax ? !hit : hit }, false), l = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1])
  for (let k = 0; k <= 10; k++) for (const d of [-0.3, 0.3]) {
    const p = [w.from[0] + (w.to[0] - w.from[0]) * k / 10 - (w.to[1] - w.from[1]) / l * d, w.from[1] + (w.to[1] - w.from[1]) * k / 10 + (w.to[0] - w.from[0]) / l * d]
    assert.ok(!world.asphalt.some(([r]) => inside(p, r)), 'the wall stands on the road'); assert.ok(!world.buildings.some((b) => b.polygons.some(([r]) => inside(p, r))), 'the wall stands inside a shed')
  }
})
test('the_yellow_barriers_carry_white_boards_with_a_blue_ssn', () => {
  const s = sink(); vehicleBarriers(kit.barricades, s)
  assert.equal(s.signs.length, kit.barricades.length * 2); assert.ok(s.signs.every((q) => q.text === 'ssn' && q.style === 'logo' && q.color === '#1b6fb5'))
  assert.ok(painted(s.solid, '#f1f2ef').length && painted(s.solid, '#e2b11c').length)
})
test('the_generators_are_mustard_boxes_under_a_tin_roof_with_silver_exhausts_behind_a_green_fence', () => {
  const s = sink(); electricYard(works.yard, s)
  const [[x0, z0, x1, z1]] = works.yard.generators, box = painted(s.solid, '#c4983c'), roof = painted(s.solid, '#9ba1a2'), pipe = painted(s.solid, '#c9ced0')
  assert.ok(box.length); assert.ok(span(box, 0)[0] >= x0 - 0.3 && span(box, 0)[1] <= x1 + 0.3 && span(box, 2)[0] >= z0 - 0.3 && span(box, 2)[1] <= z1 + 0.3)
  assert.ok(roof.length && span(roof, 0)[0] < x0 && span(roof, 0)[1] > x1 && span(roof, 1)[0] > 3.4, 'the sets stand in the open')
  const [low, high] = span(pipe, 1); assert.ok(pipe.length > 60 && low < 2.6 && high > 5, 'no silver exhaust')
  const upright = pipe.filter(([, y]) => y < 2.6); assert.ok(span(upright, 0)[1] - span(upright, 0)[0] > 0.2 && span(upright, 2)[1] - span(upright, 2)[0] > 0.2, 'an upright pipe has no thickness')
  assert.ok(painted(s.solid, '#1f7a55').length > 200, 'the fence is not green')
  assert.ok(works.yard.photo?.length > 30)
})
test('the_sewage_plant_has_its_two_green_filters_the_carbon_one_taller, on a plinth, clear of the tanks', () => {
  const { filters, tanks, ground } = works.works; assert.deepEqual(filters.vessels.map((v) => [v.label, v.radius]), [['PSF', 0.75], ['ACF', 0.65]]); assert.ok(filters.vessels[1].height > filters.vessels[0].height)
  const [x0, z0, x1, z1] = filters.plinth; for (const { box: [a, b, c, d] } of tanks) assert.ok(x0 > c || x1 < a || z0 > d || z1 < b, 'the plinth cuts a tank')
  assert.ok(x0 > ground[0][0] && x1 < ground[2][0] && z0 > ground[0][1] && z1 < ground[2][1]); assert.ok(works.works.estimated.some((e) => /filters stand/.test(e)))
  const s = sink(); waterWorks(works.works, s); const green = painted(s.solid, '#2f7767'); assert.ok(green.length > 200 && span(green, 1)[1] > 3)
  assert.ok(utilitySolids(world.utilities).some(([r]) => r.some(([x, z]) => Math.abs(x - x0) < 0.4 && Math.abs(z - z0) < 0.4)), 'people walk through the filters')
})
