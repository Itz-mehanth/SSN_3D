// The food places, held against dated photographs. Every fact and its source: docs/food-places-evidence.md.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Mesher, rgb } from '../../apps/web/src/world/mesher.ts'
import { foodCourt, kiosk, metroCafe } from '../../apps/web/src/world/landmarks.ts'
import * as food from '../../apps/web/src/world/food-places.ts'
import { stall } from '../../apps/web/src/world/amenities.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, campus, source, code] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json'), json('data/campus/amenities.json'), readFile(new URL('../../apps/web/src/world/food-places.ts', import.meta.url), 'utf8')])
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const draw = (f) => { const s = sink(); f(s); return s }
/** Every face painted in one of the named tones: its middle and which way it looks. */
const faces = ({ solid: m }, hex) => {
  const want = rgb(hex), out = []
  for (let i = 0; i < m.index.length; i += 3) {
    const v = [m.index[i], m.index[i + 1], m.index[i + 2]], c = [0, 1, 2].map((k) => Math.max(...v.map((j) => m.color[j * 3 + k])))
    if (c.every((x, k) => Math.abs(x - want[k]) < 1e-6)) out.push({ at: [0, 1, 2].map((k) => v.reduce((s, j) => s + m.position[j * 3 + k], 0) / 3), n: [0, 1, 2].map((k) => m.normal[v[0] * 3 + k]) })
  }
  return out
}
const reach = (s, k) => { const m = s.solid.position.filter((_, i) => i % 3 === k); return [Math.min(...m), Math.max(...m)] }
const ring = (name) => world.buildings.find((b) => b.name === name).polygons[0][0]
const cafeAt = campus.scenicSpots.find((s) => s.id === 'metro-cafe').position
const { tones } = food

test('Metro Cafe covers the cream roof seen from orbit, and is cream from above', () => {
  const s = draw((k) => metroCafe(cafeAt, k)), top = faces(s, tones.cafeRoof).filter((f) => f.n[1] > 0.9)
  assert.ok(top.length); const xs = top.map((f) => f.at[0]), zs = top.map((f) => f.at[2])
  for (const v of xs) assert.ok(v > -112.6 && v < -97.8, `${v}`)
  for (const v of zs) assert.ok(v > 130.2 && v < 139.9, `${v}`)
})

test('Metro Cafe carries its white hanging name, the disc without its logo, and the words over the counter, all to the east', () => {
  const s = draw((k) => metroCafe(cafeAt, k)), words = s.signs.map((g) => g.text)
  for (const t of ['METRO CAFE', 'A Unit of Brew Lounge Cafe', 'BILLING', 'SNACKS', 'BAKERY PRODUCTS', 'JUICE', 'TEA', 'COFFEE']) assert.ok(words.includes(t), t)
  assert.equal(words.length, 8); assert.equal(s.signs[0].color, '#ffffff'); for (const g of s.signs) assert.ok(Math.sin(g.yaw) > 0.99, g.text)
  assert.ok(!code.includes('8a2b22'), 'the red fascia is back')
})

test('Metro Cafe has oblong white tables and red, yellow and olive chairs on a deck two patterned steps up', () => {
  const s = draw((k) => metroCafe(cafeAt, k)), left = faces(s, tones.red), right = faces(s, tones.yellow), olive = faces(s, tones.olive)
  assert.ok(left.length && right.length && olive.length)
  const middle = (list) => list.reduce((a, f) => a + f.at[2], 0) / list.length
  assert.ok(middle(left) > middle(right) + 2, 'red chairs stand on the left as you look at the counter, which is south')
  assert.ok(Math.abs(food.deck - 0.34) < 0.05); assert.ok(faces(s, tones.tileBlack).length > 200, 'no pattern on the steps')
  assert.ok(faces(s, tones.leaf).length > 150, 'no leaf-covered columns')
  assert.ok(food.cafeTables.length >= 4 && food.cafeTables.length <= 8)
})

test('Rishabh has the long yellow board of food pictures in front, and a navy name board over the counter on its left-hand side', () => {
  const s = draw((k) => foodCourt(ring('RISHABH FOOD COURT'), k)), board = faces(s, tones.board), side = faces(s, tones.sideBoard), roof = faces(s, tones.blueRoof).filter((f) => f.n[1] > 0.8)
  assert.ok(board.length && side.length && roof.length && food.boardPictures >= 18); const front = roof.filter((f) => f.at[0] > -103)
  assert.ok(front.length && Math.min(...board.map((f) => f.at[1])) > Math.min(...front.map((f) => f.at[1])), 'the board hangs below the eave')
  // Whoever faces the front looks west, so the left-hand side is the south.
  assert.ok(board.every((f) => f.at[0] > -102)); assert.ok(side.some((f) => f.n[2] > 0.9 && f.at[2] > 109.5 && f.at[1] > 2.7), 'no name board on the left-hand side')
  assert.deepEqual(s.signs.map((g) => g.text), ['RISHABH FOOD COURT', 'RISHABH FOOD COURT']); assert.deepEqual(s.signs.map((g) => Math.round(g.yaw * 100)).sort((a, b) => a - b), [0, 157])
  assert.ok(faces(s, tones.panel).some((f) => f.n[2] > 0.9 && f.at[2] > 107), 'no counter on the left-hand side')
})

test('Rishabh has its stone-pattern wall under blue sheet, and a basin outside on either side wall', () => {
  const s = draw((k) => foodCourt(ring('RISHABH FOOD COURT'), k)), basin = faces(s, tones.basin)
  assert.ok(faces(s, tones.stones[0]).length > 20 && faces(s, tones.blueSheet).length > 6 && basin.length)
  for (const f of faces(s, tones.stones[0])) assert.ok(f.at[1] < 1.4, 'the stone pattern is a low wall')
  // Whoever faces the shop looks west, so their right hand is north.
  const right = basin.filter((f) => f.at[2] < 98.8), left = basin.filter((f) => f.at[2] > 107.3); assert.ok(right.length && left.length && right.length + left.length === basin.length, 'a basin is missing, or stands somewhere else')
  assert.ok(left.every((f) => f.at[0] < -110.5), 'the basin on the left is not near the back')
})

test('the left of Rishabh’s front is an open counter, with someone behind it who takes the orders', () => {
  const court = ring('RISHABH FOOD COURT'), s = draw((k) => foodCourt(court, k)), who = food.courtKeeper(court), front = Math.max(...court.map((p) => p[0])) - 4.1
  // Whoever takes orders looks out of the front, east, and stands in the southern half, which is the left as people come.
  assert.ok(Math.abs(who.yaw - Math.PI / 2) < 0.01 && who.z > (Math.min(...court.map((p) => p[1])) + Math.max(...court.map((p) => p[1]))) / 2 && who.x < front - 0.5 && who.x > front - 1.6)
  // Nothing hangs between the counter and the band over it, seen from in front.
  const p = s.solid.position; for (let i = 0; i < p.length; i += 9) { const at = [0, 1, 2].map((a) => (p[i + a] + p[i + 3 + a] + p[i + 6 + a]) / 3); if (Math.abs(at[0] - front) < 0.25 && at[1] > 1.65 && at[1] < 2.5) assert.ok(Math.abs(at[2] - who.z) > 0.8, `something shuts the counter at ${at}`) }
})

test('two standing tables are under Rishabh’s roof, and outside stand more of them mixed with black tables to sit at', () => {
  assert.equal(food.courtTables.filter(([, out]) => out < 0).length, 2); assert.ok(food.courtTables.filter(([, out]) => out > 0).length >= 2 && food.courtPicnics.length >= 2)
  const court = ring('RISHABH FOOD COURT'), seats = food.courtSeats(court), s = draw((k) => foodCourt(court, k)), top = s.solid.position
  assert.equal(seats.length, food.courtPicnics.length * 4)
  for (const seat of seats) {
    let near = false; for (let i = 0; i < top.length; i += 3) if (Math.abs(top[i + 1] - seat.y) < 0.02 && Math.hypot(top[i] - seat.x, top[i + 2] - seat.z) < 0.2) near = true
    assert.ok(near, 'a seat hangs in the air')
    const across = [seat.x + Math.sin(seat.yaw) * 0.74, seat.z + Math.cos(seat.yaw) * 0.74]; assert.ok(food.courtSolids(court).some(([r]) => across[0] > Math.min(...r.map((p) => p[0])) && across[0] < Math.max(...r.map((p) => p[0])) && across[1] > Math.min(...r.map((p) => p[1])) && across[1] < Math.max(...r.map((p) => p[1]))), 'a sitter has no table before them')
  }
})

test('Snow Cube is a navy kiosk with a white hipped roof, and its name on the counter and on a board over a blue awning', () => {
  const s = draw((k) => kiosk(ring('SNOW CUBE'), k)), roof = faces(s, tones.snowRoof)
  assert.ok(faces(s, tones.snowNavy).filter((f) => f.n[0] > 0.9).length >= 4); assert.equal(new Set(roof.filter((f) => f.n[1] > 0.4).map((f) => f.n.map((v) => v.toFixed(1)).join())).size, 4, 'the roof does not fall to four sides')
  assert.deepEqual(s.signs.map((g) => g.text), ['snow cube', 'snow cube']); for (const g of s.signs) assert.ok(Math.sin(g.yaw) > 0.99)
  const top = Math.max(...s.solid.position.filter((_, i) => i % 3 === 1)); assert.ok(top < 3.9)
  const stripes = faces(draw((k) => stall(source.stalls.find((p) => p.id === 'stall/by-snow-cube'), k, false)), tones.stripe); assert.ok(stripes.length > 8 && stripes.every((f) => f.at[1] > 2), 'no striped awning over the stall beside it')
})

test('Fresh Crush is the green post frame of its photograph', () => {
  const place = source.stalls.find((p) => p.id === 'stall/fresh-crush'); assert.equal(place.as, 'fresh-crush'); assert.match(place.source, /2026-10-14/)
  const s = draw((k) => stall(place, k, false))
  assert.deepEqual(s.signs.map((g) => g.text), ['FRESH CRUSH', 'Pure Sugarcane Juice']); assert.ok(faces(s, tones.crushGreen).length > 40)
})

test('Chai Truck has the black board with a yellow edge, orange walls and brown ribbed counter seen left of Fresh Crush', () => {
  const place = source.stalls.find((p) => p.id === 'stall/chai-truck'), s = draw((k) => stall(place, k, false))
  assert.equal(place.as, 'chai-truck'); assert.deepEqual(s.signs.map((g) => g.text), ['CHAI TRUCK'])
  for (const tone of ['chaiWall', 'chaiEdge', 'counterBrown']) assert.ok(faces(s, tones[tone]).length > 3, tone)
})
test('the shop right of Fresh Crush has yellow posts and a dark board of fruit and juice, and no name', () => {
  const place = source.stalls.find((p) => p.id === 'stall/juice-coffee'), s = draw((k) => stall(place, k, false))
  assert.equal(place.as, 'juice-coffee'); assert.equal(s.signs.length, 0)
  assert.ok(faces(s, tones.postYellow).length > 15); assert.ok(faces(s, tones.fruitOrange).length >= 3)
})

test('Nilavans_stands_beside_the_laundry_by_Gents_Hostel_1, under the blue roof with the red canopy, and never in the CSE block', () => {
  const place = source.stalls.find((p) => p.id === 'stall/nilavan'); assert.equal(place?.as, 'nilavan')
  const [x, z] = campus.places.find((p) => p.id === 'stall/nilavan').position, wash = world.buildings.find((b) => b.id === 'way/765619665').polygons[0][0], edge = Math.max(...wash.map((p) => p[0]))
  assert.ok(x > edge + 8 && x < edge + 20 && z > 136 && z < 146, `${x}, ${z}`)
  const s = draw((k) => stall(place, k, false)), roof = faces(s, tones.nilBlue).filter((f) => f.n[1] > 0.8), red = faces(s, tones.nilRed)
  assert.ok(roof.length && red.length); assert.ok(Math.min(...red.map((f) => f.at[0])) > Math.min(...roof.map((f) => f.at[0])) + 3, 'the red canopy is on the east side')
  assert.ok(s.signs.some((g) => /NILAVAN/.test(g.text))); assert.ok(faces(s, tones.fruitOrange).length >= 6, 'no fruit on the counter')
})
test('PR_Canteen_is_a_place_to_eat, not a plain block: a kitchen, a counter, vessels, tables and stools, and its guess stays written down', () => {
  const place = source.stalls.find((p) => p.id === 'stall/pr-canteen'), s = draw((k) => stall(place, k, false)); assert.equal(place.as, 'canteen'); assert.match(place.guess, /photograph/)
  assert.ok(s.solid.index.length / 3 > 1500 && s.solid.index.length / 3 < 9000, `${s.solid.index.length / 3} triangles`); assert.ok(faces(s, tones.stoolBlue).length > 40, 'nowhere to sit')
  const sign = s.signs.find((g) => g.text === 'PR CANTEEN'), out = [Math.sin(sign.yaw), Math.cos(sign.yaw)], reach = Math.max(...faces(s, place.roof).map((f) => f.at[0] * out[0] + f.at[2] * out[1])); assert.ok(sign.position[0] * out[0] + sign.position[2] * out[1] > reach - 0.1, 'the roof hides the name')
})

test('a stall nobody photographed is drawn plain: a room, a counter, a roof and at most its name', () => {
  for (const place of source.stalls.filter((p) => !p.as)) {
    const s = draw((k) => stall({ ...place, yaw: 0, ring: [[0, 0], [6, 0], [6, 5], [0, 5]] }, k, false))
    assert.ok(s.signs.length <= 1, place.id); assert.ok(s.solid.index.length / 3 < 700, `${place.id} is furnished with guesses`)
    const [x0, x1] = reach(s, 0), [z0, z1] = reach(s, 2); assert.ok(x0 > -0.7 && x1 < 6.7 && z0 > -0.7 && z1 < 5.7, `${place.id} has tables outside`)
  }
})

test('the_main_canteen_is_on_the_map: students call it MC, and it can be picked under Food', async () => {
  // "Main canteen is not there" (2026-12-26) meant that it was missing here, as the student made clear the same day.
  const places = await json('data/campus/places.json'), place = places.groups.find((g) => g.name === 'Food').places.find((p) => p.id === 'way/765619686')
  assert.equal(place?.short, 'MC'); assert.match(place.name, /Main Canteen/)
  assert.equal(world.buildings.find((b) => b.id === 'way/765619686').name, 'MAIN CANTEEN')
  assert.ok(places.groups.find((g) => g.name === 'Food').places.some((p) => /^Ashwin/.test(p.short)), 'Ashwin’s is a food place')
})

test('names of the small food places float just above their roofs', async () => {
  const landing = await readFile(new URL('../../apps/web/src/landing.tsx', import.meta.url), 'utf8')
  for (const id of ['metro-cafe', 'orbit/snow-cube', 'detected/1062b44d-06cb', 'stall/fresh-crush', 'stall/chai-truck', 'stall/pr-canteen']) { const h = landing.match(new RegExp(`'${id}': (\\d+)`)); assert.ok(h && Number(h[1]) <= 7, id) }
})

test('no notice board carries the name of a food place, for no picture shows one', async () => {
  const furniture = await readFile(new URL('../../apps/web/src/world/furniture.ts', import.meta.url), 'utf8')
  assert.match(furniture, /!\['food', 'kiosk', 'stall'\]\.includes\(b\.style\)\) front\('board'/)
})

test('the spots seen over the cafe and the strips over Rishabh light them at night, lettering included', async () => {
  const lamps = [...food.cafeLamps(cafeAt), ...food.courtLamps(ring('RISHABH FOOD COURT'))]
  assert.ok(lamps.length >= 6); for (const l of lamps) assert.ok(l.x > -113 && l.x < -97 && l.y > 2.4 && l.y < 3.6 && l.power > 0)
  const view = await readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8')
  assert.match(view, /litByLamps\(new MeshStandardMaterial\(\{ map, transparent: true/); assert.match(view, /landmarks\.cafeLamps\(/); assert.match(view, /landmarks\.courtLamps\(/)
})

test('people walk up on the cafe deck and stop at its counter', () => {
  assert.equal(food.cafeFloor(12, 0), 0); assert.ok(food.cafeFloor(4.85, 0) > 0.3 && food.cafeFloor(4.85, 0) < food.cafeFloor(3, 0)); assert.ok(Math.abs(food.cafeFloor(3, 0) - 0.51) < 0.01)
  const [wall] = campus.scenicSpots.find((s) => s.id === 'metro-cafe').model.collisions, xs = wall.map((p) => p[0])
  assert.ok(Math.max(...xs) - cafeAt[0] < 1 && Math.min(...xs) - cafeAt[0] < -7)
})

test("Snow Cube's stall is joined to it: the counter faces Rishabh, and a glass case of puffs, pakoda and pizza faces east", () => {
  const place = source.stalls.find((p) => p.id === 'stall/by-snow-cube'); assert.equal(place.as, 'snow-snacks'); assert.match(place.source, /student/i)
  const s = draw((k) => stall(place, k, false)), snow = ring('SNOW CUBE'), court = ring('RISHABH FOOD COURT'), xs = place.ring.map((p) => p[0]), zs = place.ring.map((p) => p[1])
  assert.ok(Math.abs(Math.min(...zs) - Math.max(...snow.map((p) => p[1]))) < 0.05, 'it stands apart from Snow Cube'); assert.ok(Math.min(...court.map((p) => p[1])) > Math.max(...zs) + 2, 'no room to stand between the counter and Rishabh')
  const counter = faces(s, tones.snackCounter).filter((f) => f.n[2] > 0.9); assert.ok(counter.length && counter.every((f) => f.at[2] > (Math.min(...zs) + Math.max(...zs)) / 2), 'the counter does not look at Rishabh')
  for (const tone of ['puff', 'pakoda', 'pizza']) { const food = faces(s, tones[tone]); assert.ok(food.length > 4, tone); assert.ok(food.every((f) => f.at[0] > Math.max(...xs) - 0.7), `${tone} is not in the east case`) }
  assert.equal(s.glass.index.length, 0, 'the window glass here is solid, so a pane would hide the snacks')
  const wall = [...faces(s, tones.blueSheet), ...faces(s, '#ecebe6')].filter((f) => f.at[2] < Math.min(...zs)); assert.ok(wall.length && wall.every((f) => f.at[0] < Math.max(...snow.map((p) => p[0])) - 0.4), "the back wall sticks out over Snow Cube's front")
  assert.equal(s.signs.length, 0, 'nobody has told us a name')
})
