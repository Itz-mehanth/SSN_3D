// The big walls. A student, 2026-12-26: one huge wall goes round the entire campus and the only way out is the main gate; the girls' hostels have
// their own wall, eight or nine feet, glass on top, with one gate; the boys' hostels have no wall towards the campus,
// only a steel fence of square wire like one round a farm, with gates in it. Between the hostels of either group there is nothing.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { makeWalkArea } from '../../apps/web/src/drive-model.ts'
import { gateSolids } from '../../apps/web/src/world/gate-works.ts'
import { pylons } from '../../apps/web/src/world/locality.ts'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import * as boundaries from '../../apps/web/src/world/boundaries.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const file = (f) => readFile(new URL(`../../${f}`, import.meta.url)), json = async (f) => JSON.parse(await file(f))
const [source, world, campus] = await Promise.all(['data/campus/boundaries.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json'].map(json))
const raw = await file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const side = (name) => world.boundaries.lines.filter((l) => l.compound === name)
const every = world.boundaries.lines.filter((l) => l.compound)
const solids = boundaries.boundarySolids(world.boundaries)
const water = [[world.lake], ...campus.areas.filter((a) => a.category === 'water').flatMap((a) => a.polygons)]
const official = (await json('data/campus/official-boundary.json')).ring
const steps = ([a, b], by = 0.5) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / by); return Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) }
const over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))
const plug = ([x, z, w]) => { const r = w / 2 + 0.4; return [[[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r], [x - r, z - r]]] }
/** Everywhere a walker gets to from `start` inside a window, with no campus edge to hold them back: only things that stand there do. */
function reach(start, [x0, z0, x1, z1], extra = [], step = 0.5) {
  const near = ([ring]) => ring.some(([x, z]) => x > x0 - 60 && x < x1 + 60 && z > z0 - 60 && z < z1 + 60), blocks = [...world.buildings.flatMap((b) => b.polygons), ...solids].filter(near)
  const fits = makeWalkArea([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], [...blocks, ...water, ...extra]), w = Math.ceil((x1 - x0) / step), seen = new Set(), key = (x, z) => Math.round((x - x0) / step) + Math.round((z - z0) / step) * w, queue = [key(...start)]
  seen.add(queue[0])
  while (queue.length) { const k = queue.pop(), i = k % w, j = (k - i) / w; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const q = a + b * w; if (a < 0 || b < 0 || a >= w || seen.has(q) || !fits(x0 + a * step, z0 + b * step)) continue; seen.add(q); queue.push(q) } }
  return (x, z) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => seen.has(key(x + a * step, z + b * step))))
}

const gatesOf = (name) => side(name).flatMap((l) => l.gates.map((g, i) => ({ at: g, name: l.gateNames?.[i] })))
/** The main gate: its lanes, and the drive with the barrier that turns off just outside it into the car park. */
const main = campus.scenicSpots.find((s) => s.id === 'main-entrance'), bodies = [...main.model.collisions.map((r) => [r]), ...gateSolids(world.amenities, main.position, main.model.yaw)]
const band = ([ax, az], [bx, bz], half = 1) => { const l = Math.hypot(bx - ax, bz - az), x = (bz - az) / l * half, z = -(bx - ax) / l * half; return [[[ax + x, az + z], [bx + x, bz + z], [bx - x, bz - z], [ax - x, az - z], [ax + x, az + z]]] }
const lanes = band([789.5, 71.3], [805.5, 32.8]), drive = band([805.5, 33.5], [829.8, 42.5])

test('the_wall_and_the_campus_follow_the_boundary_the_college_submitted', () => {
  // The owner, 2026-12-26: the submitted plan is the source of truth, so the wall takes in every part of it.
  const off = (p, r) => Math.min(...r.map((a, i) => { const b = r[(i + 1) % r.length], x = b[0] - a[0], z = b[1] - a[1], q = x * x + z * z, t = q && Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / q)); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t) }))
  assert.deepEqual(campus.boundary.ring.filter((p) => off(p, official) > 0.1), []); assert.ok(campus.boundary.areaM2 > 970000 && campus.boundary.areaM2 < 990000, `${campus.boundary.areaM2}`)
  // The rear tongue, the land up to the main road, the strip north of the girls' hostels, the bus bay.
  for (const p of [[-1200, 260], [-1000, 100], [1000, -400], [850, -250], [940, -520], [-80, -290], [780, 0]]) assert.ok(insideRing(...p, campus.boundary.ring), `${p} was left out`)
  const walls = [...side('campus'), ...side('ladies')].flatMap((l) => boundaries.stretches(l)), bare = []
  for (let i = 0; i < official.length; i++) for (const p of steps([official[i], official[(i + 1) % official.length]], 4)) {
    if (p[0] > 776 && p[1] > 49) continue // the mouth of the main gate and the food stalls outside it
    if (!walls.some(([a, b]) => { const x = b[0] - a[0], z = b[1] - a[1], q = x * x + z * z, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / q)); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t) < 9 })) bare.push(p.map(Math.round))
  }
  assert.deepEqual(bare, [], 'the official line without a wall')
})
test('one_wall_goes_round_the_whole_campus_and_the_only_way_out_is_the_main_gate', () => {
  const window = [-1430, -610, 1200, 445], land = [campus.boundary.ring, ...world.boundaries.grounds], outside = (p) => !land.some((r) => insideRing(...p, r)), far = ([x, z]) => outside([x, z]) && [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, b]) => outside([x + a, z + b]))
  const beyond = []
  for (let x = window[0] + 4; x < window[2]; x += 14) for (let z = window[1] + 4; z < window[3]; z += 14) if (far([x, z]) && !(x > 780 && z > 40) && !over([x, z], [...water, ...world.buildings.flatMap((b) => b.polygons)])) beyond.push([x, z])
  assert.ok(beyond.length > 1500)
  const shut = reach([20, -20], window, [...bodies, lanes, drive], 1)
  for (const p of [[-700, 0], [330, 232], [650, -200], [780, 0], [-300, -80], [-1200, 260], [1000, -400], [890, -20]]) assert.ok(shut(...p), `cannot walk to ${p}`)
  assert.deepEqual(beyond.filter((p) => shut(...p)), [], 'a way out other than the main gate'); assert.ok(!shut(850, 72), 'the road outside the gate')
  const near = [760, -60, 880, 110]
  for (const [name, plugged] of [['the lanes', drive], ['the car park drive', lanes]]) assert.ok(reach([775, 25], near, [...bodies, plugged], 0.5)(850, 72), `${name} of the main gate are blocked`)
  assert.ok(side('campus').every((l) => !l.gates.length), 'a gate in the campus wall that nobody has told us of')
})
test('nobody_can_leave_the_campus_from_the_boys_hostels', () => {
  const east = reach([330, 232], [225, 66, 625, 430], [], 0.8)
  for (const p of [[320, 380], [470, 340], [480, 385]]) assert.ok(east(...p), `cannot walk to ${p} inside the wall`)
  for (const p of [[240, 422], [350, 412], [470, 412], [425, 360], [560, 385], [616, 350], [621, 250], [580, 190]]) assert.ok(!east(...p), `out through the wall at ${p}`)
})
test('the_boys_hostels_are_entered_from_the_campus_only_by_their_named_gates', () => {
  const window = [203, 36, 625, 430], gates = gatesOf('gents'), names = gates.map((g) => g.name).join('; ')
  for (const word of [/9A/, /PG mess/i, /Gents 2/]) assert.match(names, word)
  assert.ok(gates.every((g) => g.name?.length > 5))
  const shut = reach([330, 232], window, gates.map((g) => plug(g.at)), 0.8)
  for (const p of [[212, 150], [212, 260], [226, 360], [300, 50], [480, 50], [222, 320]]) assert.ok(!shut(...p), `into the campus at ${p} without a gate`)
  const open = reach([330, 232], window, [], 0.8); for (const { at: [x, z], name } of gates) assert.ok(open(x + 2.4, z + 2.4) || open(x + 2.4, z - 2.4), name)
  for (const p of [[212, 150], [300, 50], [222, 320]]) assert.ok(open(...p), `no way to ${p}`)
})
test('the_girls_hostels_are_walled_all_round_with_one_gate_only', () => {
  const window = [-215, -275, 185, -88], gates = gatesOf('ladies')
  assert.equal(gates.length, 1, 'a student: there is only one gate'); assert.match(gates[0].name, /ladies/i)
  const outside = [[-60, -100], [-185, -148], [-190, -215], [-100, -260], [-25, -235], [50, -205], [156, -170], [156, -130], [100, -98], [-150, -90]]
  const shut = reach([-61.4, -155], window, gates.map((g) => plug(g.at)))
  for (const p of [[-88, -150], [-39, -200], [-20, -200], [30, -178], [100, -150], [-159, -165], [80, -125]]) assert.ok(shut(...p), `cannot walk to ${p} inside`)
  for (const p of outside) assert.ok(!shut(...p), `out through the wall at ${p}`)
  const [x, z] = gates[0].at, open = reach([-61.4, -155], window); assert.ok(open(x, z + 5) && open(x, z - 3), 'the gate does not open')
  // Eight or nine feet, said the student.
  for (const l of side('ladies')) assert.ok(l.height >= 2.44 && l.height <= 2.75, `${l.id} ${l.height}`)
})
test('compound_walls_are_higher_than_a_person_can_climb, and glass stands on the girls_walls only', () => {
  assert.ok(every.length >= 6)
  for (const l of every.filter((l) => l.compound !== 'gents')) { assert.ok(l.kind === 'wall' && l.height >= (l.compound === 'campus' ? 3.5 : 2.5), `${l.id} is ${l.height} m`); assert.equal(!!l.glass, l.compound === 'ladies', l.id) }
  for (const l of world.boundaries.lines) if (!l.compound) assert.ok(!l.glass, l.id)
  const draw = (lines, low) => { const near = { solid: new Mesher() }, s = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [], near }; boundaries.drawBoundaries({ lines, screens: [], slabs: [], wallNames: [] }, () => s, low); return s }
  // Without the gates, whose pillars stand higher than the glass.
  const plain = side('ladies').filter((l) => !l.gates.length)
  const top = (m) => m.position.reduce((h, v, i) => i % 3 === 1 ? Math.max(h, v) : h, 0), with_ = draw(plain), bare = draw(plain.map((l) => ({ ...l, glass: false })))
  assert.ok(top(with_.near.solid) > top(bare.solid) + 0.02 && with_.near.solid.index.length > bare.near.solid.index.length, 'no glass above the cap')
  assert.equal(draw(side('ladies'), true).near.solid.index.length, 0, 'phones draw the shards')
  // Some nine kilometres of wall, but the shards, the streaks and the wires of the fence are only drawn from close by.
  const all = draw(every), n = [all.solid, all.near.solid].map((m) => m.index.length / 3); assert.ok(n[0] < 24000 && n[1] < 38000, `${n}`)
})
test('a_compound_wall_never_crosses_a_road_a_path_a_house_or_water_and_no_plant_grows_in_it', () => {
  assert.ok(every.length >= 6)
  const hit = [], ways = [...world.roads, ...world.paths], houses = world.buildings.flatMap((b) => b.polygons)
  for (const l of every) for (const piece of boundaries.stretches(l)) {
    for (const p of steps(piece)) { if (over(p, ways)) hit.push(`${l.id} on a way at ${p.map(Math.round)}`); if (over(p, houses)) hit.push(`${l.id} in a house at ${p.map(Math.round)}`); if (over(p, water)) hit.push(`${l.id} in water at ${p.map(Math.round)}`) }
    const [a, b] = piece, dx = b[0] - a[0], dz = b[1] - a[1], q = dx * dx + dz * dz
    for (let i = 0; i < forest.length; i += 6) { const x = forest[i] / 10, z = forest[i + 1] / 10, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / q)); if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 0.5) hit.push(`plant in ${l.id} at ${x},${z}`) }
  }
  assert.deepEqual([...new Set(hit)], [])
})
test('every_compound_wall_says_which_stretches_were_seen_and_which_are_a_guess', () => {
  assert.ok(source.lines.filter((q) => q.compound).length >= 6)
  for (const l of source.lines.filter((q) => q.compound)) {
    assert.equal(l.seen.length, l.line.length - 1, `${l.id}: one word for each stretch`)
    assert.ok(l.seen.every((s) => ['picture', 'plan', 'map', 'student'].includes(s)), l.id)
    assert.equal(l.certainty === 'proven', l.seen.every((s) => s === 'picture'), `${l.id} claims too much`)
    if (l.seen.includes('student')) assert.ok(l.evidence.some((e) => /student/i.test(e.source)) && l.estimated.some((e) => /guess/.test(e)), l.id)
  }
})
test('a_walker_can_go_right_up_to_the_wall_where_it_stands_beyond_the_mapped_campus_edge', () => {
  const grounds = world.boundaries.grounds, fits = makeWalkArea(campus.boundary.ring, [...world.buildings.flatMap((b) => b.polygons), ...solids], [], grounds)
  for (const p of [[470, 395], [1000, -555], [-1190, 326]]) assert.ok(fits(...p), `stopped by nothing at ${p}`)
  for (const p of [[470, 405], [1000, -578], [-1190, 334]]) assert.ok(!fits(...p), `past the wall at ${p}`)
})
test('no_compound_wall_runs_through_the_foot_of_a_power_pylon', async () => {
  const l = await json('data/campus/locality.json'), hit = []
  for (const { at, kv } of pylons(l, 2400)) for (const w of every) for (const piece of boundaries.stretches(w)) if (steps(piece).some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < (kv < 150 ? 2.6 : 3.9) + 1)) hit.push(`${w.id} at ${at.map(Math.round)}`)
  assert.deepEqual([...new Set(hit)], [])
})
test('trees_fill_the_corner_between_the_boys_hostels_and_the_wall, as the picture shows', () => {
  let n = 0; const ring = [[430, 295], [606, 240], [606, 396], [430, 396]]
  for (let i = 0; i < forest.length; i += 6) if (forest[i] > 5300 && insideRing(forest[i] / 10, forest[i + 1] / 10, ring)) n++
  assert.ok(n > 120, `${n} plants`)
})
test('the_boys_hostels_have_a_wire_fence_towards_the_campus_and_no_wall', () => {
  assert.ok(side('gents').length >= 3)
  for (const l of side('gents')) { assert.equal(l.kind, 'fence', l.id); assert.ok(l.height >= 1.5 && l.height <= 2.2 && !l.glass, `${l.id} ${l.height}`) }
  // It is seen through: posts and rails, then squares of wire from close by. No panel of it is solid.
  const draw = (low) => { const s = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [], near: { solid: new Mesher() } }; boundaries.drawBoundaries({ lines: side('gents'), screens: [], slabs: [], wallNames: [] }, () => s, low); return s }
  const area = (m) => { let sum = 0; for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => m.index[i + k] * 3).map((o) => m.position.slice(o, o + 3)), u = b.map((v, k) => v - a[k]), v = c.map((q, k) => q - a[k]); sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 } return sum }
  const s = draw(false), length = side('gents').flatMap((l) => boundaries.stretches(l)).reduce((n, [a, b]) => n + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)
  assert.ok(s.near.solid.index.length > 3000, 'no wires'); assert.equal(draw(true).near.solid.index.length, 0)
  assert.ok((area(s.solid) + area(s.near.solid)) / 2 < length * 1.8 * 0.5, 'as solid as a wall')
})
test('nothing_stands_between_one_hostel_and_the_next', () => {
  for (const [name, start, inside] of [['gents', [330, 232], [225, 66, 625, 430]], ['ladies', [-61.4, -155], [-215, -275, 185, -88]]]) {
    const ring = name === 'gents' ? [[241, 70], [555, 70], [595, 300], [595, 390], [240, 390]] : [[-155, -240], [-15, -215], [140, -185], [140, -120], [-155, -140]]
    for (const l of world.boundaries.lines.filter((l) => !l.compound && l.kind !== 'hedge' && l.height > 1)) { if (['hostel-court/fence', 'gents-office/fence', 'water-works/west-wall', 'ladies/plot-south'].includes(l.id)) continue; assert.ok(!l.line.some((q) => insideRing(...q, ring)), `${l.id} stands among the ${name} hostels`) }
    assert.ok(reach(start, inside, [], 0.8)(...start))
  }
})
