import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'
import * as S from '../../apps/web/src/world/shops.ts'

const json = async (name) => JSON.parse(await readFile(new URL(`../../${name}`, import.meta.url)))
const g = (await json('data/campus/amenities.json')).flagGround, world = await json('apps/web/public/world/phase-1/world.json'), campus = await json('apps/web/public/world/phase-1/campus.json')
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
const draw = (f) => { const solid = new Mesher(), signs = []; f({ solid, glass: new Mesher(), signs, beds: [] }); const b = solid.build(); b.computeBoundingBox(); return { box: b.boundingBox, signs, triangles: b.index.count / 3 } }

const crowns = Array.from({ length: forest.length / 6 }, (_, k) => forest.slice(k * 6, k * 6 + 6)).filter((f) => world.species.indexOf('coconut') > f[5]).map((f) => ({ x: f[0] / 10, z: f[1] / 10, r: f[3] / 200 }))
/** How much of a disc is hidden by tree crowns when seen from above. */
const hidden = ([x, z], r) => { let n = 0, all = 0; for (let dx = -r; dx <= r; dx += 0.5) for (let dz = -r; dz <= r; dz += 0.5) if (dx * dx + dz * dz <= r * r) { all++; if (crowns.some((c) => Math.hypot(c.x - x - dx, c.z - z - dz) < c.r)) n++ } return n / all }
const { stalls } = await json('data/campus/amenities.json'), row = ['stall/chai-truck', 'stall/fresh-crush', 'stall/juice-coffee'].map((id) => stalls.find((p) => p.id === id))
const middle = (ring) => [0, 1].map((k) => ring.reduce((t, p) => t + p[k], 0) / ring.length)
test('the_chai_truck_is_a_shop_not_a_vehicle: Chai Truck, Fresh Crush and the juice shop stand in one row as in the photograph', () => {
  assert.ok(row.every(Boolean)); assert.equal(g.shops, undefined); assert.ok(!('truck' in S) && !('shop' in S))
  // Someone facing the row (they look east) sees Chai Truck on the left, Fresh Crush in the middle.
  for (const place of row) assert.ok(Math.abs(place.yaw + Math.PI / 2) < 0.01)
  const z = row.map((p) => middle(p.ring)[1]); assert.ok(z[0] < z[1] && z[1] < z[2])
  for (const i of [1, 2]) assert.ok(Math.abs(Math.min(...row[i].ring.map((p) => p[1])) - Math.max(...row[i - 1].ring.map((p) => p[1]))) < 0.4, 'a gap in the row')
  for (const place of row) { assert.match(place.source, /2026-10-14/); assert.ok(place.guess) }
  assert.equal(row[2].name, '', 'nobody has told us the third name')
})
test('the_shops_and_the_flagpole_stand_under_trees: from the air there is a grove, not a cleared sand ground', () => {
  // Students say so, and the newest satellite picture shows closed crowns with one narrow gap.
  assert.ok(hidden([33, 22], 14) > 0.8, `east half ${hidden([33, 22], 14)}`); assert.ok(hidden([5, 22], 10) > 0.8, `west half ${hidden([5, 22], 10)}`)
  for (const place of row) assert.ok(hidden(middle(place.ring), 2) > 0.7, `${place.id} lies open`)
  assert.ok(hidden(g.flagpole.at, 1.5) > 0.7, 'the flagpole lies open')
  // The two small white roofs seen in the gap.
  for (const at of [[21.5, 17.5], [22, 30]]) assert.ok(g.parasols.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 1.5), `nothing at ${at}`)
})
test('no trunk or bush stands in a shop, a table or a pole, and no shop in a building', () => {
  for (const [ring] of S.shopSolids(g)) for (let i = 0; i < forest.length; i += 6) assert.ok(!inside([forest[i] / 10, forest[i + 1] / 10], ring), `a plant stands at ${forest[i] / 10}, ${forest[i + 1] / 10}`)
  for (const place of row) for (let i = 0; i < forest.length; i += 6) if (forest[i + 5] < 7) assert.ok(!inside([forest[i] / 10, forest[i + 1] / 10], place.ring), `a tree stands in ${place.id}`)
  for (const b of world.buildings) for (const [ring] of b.polygons) for (const place of row) if (b.id !== place.id) assert.ok(!inside(middle(place.ring), ring), `${place.id} stands in ${b.id}`)
})
test('a tall light mast and a flagpole stand by the open lot, and the mast lights it at night', () => {
  const mast = draw(({ solid }) => S.highMast(g.mast.at, solid)); assert.ok(mast.box.max.y >= 18 && mast.box.max.y < 32)
  const pole = draw(({ solid }) => S.flagpole(g.flagpole.at, solid)); assert.ok(pole.box.max.y > 8 && pole.box.max.y < 20)
  const [lamp] = S.mastLamps(g.mast.at); assert.ok(lamp.radius >= 40 && lamp.y >= 18)
  for (const p of [g.mast.at, g.flagpole.at]) for (const r of campus.routes.filter((r) => r.kind === 'road')) for (const line of r.lines) for (const [x, z] of line) assert.ok(Math.hypot(x - p[0], z - p[1]) > r.widthM / 2 + 0.3)
})
test('string lights hang in slack lines above head height', () => {
  const { bulbs } = S.festoon(g.strings); assert.ok(bulbs.length > 60)
  for (const [, y] of bulbs) assert.ok(y > 2.4 && y < 4.6, String(y))
})
test('what nobody has photographed is marked as a guess, and the shops carry no made-up names', () => {
  for (const part of [g.mast, g.flagpole, ...row]) assert.ok(part.guess, JSON.stringify(part)); assert.match(g.note, /parasols/)
})
test('Ashwin’s is a named shop near the clock tower, part of a hostel, and can be chosen', async () => {
  const shop = (await json('data/campus/amenities.json')).shopfronts.find((s) => /ashwin/i.test(s.name)); assert.ok(shop)
  assert.ok(world.buildings.some((b) => b.id === shop.id)); assert.ok(campus.places.some((p) => /ashwin/i.test(p.name)))
  assert.match(draw((k) => S.shopfront(shop, k)).signs[0].text, /ASHWIN/)
})
test('all of it is cheap to draw', () => { assert.ok(draw((k) => { S.highMast([0, 0], k.solid); S.flagpole([9, 0], k.solid); for (const p of g.parasols) S.parasol(p, k.solid) }).triangles < 9000) })
test('painted_metal_and_cloth_are_smooth: a parasol has no tile lines and a flag no bricks', () => {
  const solid = new Mesher(), paint = new Mesher(), k = { solid: S.painted(solid, paint), glass: new Mesher(), signs: [], beds: [] }
  for (const p of g.parasols) S.parasol(p, k.solid); S.flagpole(g.flagpole.at, k.solid); for (const at of g.seats) S.seat(at, k.solid)
  assert.ok(paint.surf.length > 500)
  assert.deepEqual([...new Set(solid.surf)].filter((v) => [Surf.plaster, Surf.tile, Surf.metal].includes(v)), [])
})
test('painted_things_keep_their_colour: the smooth paint mesh carries colours an ordinary material can read', () => {
  const paint = new Mesher(), k = { solid: S.painted(new Mesher(), paint), glass: new Mesher(), signs: [], beds: [] }
  for (const at of g.seats) S.seat(at, k.solid)
  const c = S.paintGeometry(paint).getAttribute('color'); let red = 0
  for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.3 && c.getX(i) > c.getZ(i) * 3) red++
  assert.ok(red > 60, `${red} red corners`)
})
test('light bulbs are round and small, not cups: widest in the middle', () => {
  const m = new Mesher(); S.hangFestoon([[[0, 0], [6, 0]]], m); const [[bx]] = S.festoon([[[0, 0], [6, 0]]]).bulbs, wide = new Map()
  for (let i = 0; i < m.surf.length; i++) if (m.surf[i] === Surf.glow && Math.abs(m.position[i * 3] - bx) < 0.06) { const y = m.position[i * 3 + 1].toFixed(3); wide.set(y, Math.max(wide.get(y) ?? 0, Math.hypot(m.position[i * 3] - bx, m.position[i * 3 + 2]))) }
  const r = [...wide].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
  assert.equal(r.length, 3); assert.ok(r[1] > r[0] * 1.5 && r[1] > r[2] * 1.5 && r[1] < 0.05, r.join())
})
