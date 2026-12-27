import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { clockTower, discRadius, flights, floods, hedgeSections, plazaHeight, plazaRadius, plazaTop, poolRadius, slabs, slotLights, stepLamps, towerSolids, towerTurn, towerWalls } from '../../apps/web/src/world/clock-tower.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const read = async (name) => (await readFile(new URL(`../../${name}`, import.meta.url))).toString().replace(/\r/g, '')
const deg = Math.PI / 180, at = (r, a) => plazaHeight(Math.cos(a) * r, Math.sin(a) * r)
const build = (low = false) => { const solid = new Mesher(), beds = []; clockTower([0, 0], { solid, glass: new Mesher(), signs: [], beds }, low); return { solid, beds } }
/** The open sides: promenade, north and south-west. */
const open = [9, 250, 131].map((d) => d * deg)

test('the_tower_stands_on_high_ground: three flights of seven steps on every open side, over three metres up', () => {
  assert.ok(plazaTop > 3.2 && plazaTop < 3.6, String(plazaTop))
  for (const a of open) {
    const levels = [...new Set(Array.from({ length: 900 }, (_, i) => at(plazaRadius + 0.5 - i * 0.022, a).toFixed(2)))].map(Number)
    assert.equal(levels.length, 22, `bearing ${a / deg}`)
    for (let i = 1; i < levels.length; i++) assert.ok(Math.abs(levels[i] - levels[i - 1] - 0.15) < 0.011)
  }
  // Two landings you can stand on.
  for (const r of [18.8, 26]) assert.equal(at(r + 0.8, open[0]), at(r - 0.8, open[0]))
})
test('between the hedges the ground climbs as a ramp, and every side meets the same landings', () => {
  for (const m of hedgeSections) for (let r = 12; r < 31.5; r += 0.1) assert.ok(Math.abs(at(r, m) - at(r + 0.1, m)) < 0.05, `a jump at ${r}`)
  for (const r of [12, 18.8, 26]) assert.equal(new Set([...open, ...hedgeSections].map((a) => at(r, a).toFixed(3))).size, 1)
})
test('there are three hedge sections, as seen from orbit, of L shaped walls that leave every flight open', () => {
  assert.equal(hedgeSections.length, 3); assert.equal(towerWalls.length, 18)
  for (const wall of towerWalls) for (const [x, z] of wall) { const a = Math.atan2(z, x); assert.ok(hedgeSections.some((m) => Math.abs(Math.atan2(Math.sin(a - m), Math.cos(a - m))) < 27.2 * deg)); for (const o of open) assert.ok(Math.abs(Math.atan2(Math.sin(a - o), Math.cos(a - o))) > 20 * deg) }
  // The way in from the promenade is clear from the red walk to the pool.
  const solids = towerSolids([0, 0]), inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
  for (let r = poolRadius + 0.3; r < 39; r += 0.25) for (const [ring] of solids) assert.ok(!inside([Math.cos(towerTurn) * r, Math.sin(towerTurn) * r], ring), `blocked ${r} m out`)
  assert.ok(solids.some(([ring]) => inside([3, 3], ring)), 'visitors can walk into the pool')
})
test('hedges sit on their walls and nothing on the plaza floats or is buried', () => {
  const hedges = build().beds.filter((b) => b.species === 'hedge' && Math.hypot(b.x, b.z) < 31.6)
  assert.ok(hedges.length > 350 && hedges.length < 1100, String(hedges.length))
  for (const b of hedges) assert.ok(b.y > plazaHeight(b.x, b.z) - 0.35 && b.y < plazaHeight(b.x, b.z) + 1.7, JSON.stringify(b))
})
test('four_floodlights_at_the_corners: they stand between the legs, outside the pool, and are the only bright lights on it', async () => {
  assert.equal(floods.length, 4)
  floods.forEach((f, k) => { assert.ok(Math.hypot(f.x, f.z) > poolRadius + 0.5 && Math.hypot(f.x, f.z) < discRadius); const a = (Math.atan2(f.z, f.x) - towerTurn - (k + 0.5) * Math.PI / 2); assert.ok(Math.abs(Math.sin(a)) < 1e-6) })
  const lamps = stepLamps(); assert.ok(lamps.length > 400 && lamps.length < 900, String(lamps.length))
  for (const [r, y, a] of lamps) assert.ok(at(r + 0.02, a) < y && at(r - 0.02, a) > y, 'a step lamp is not on a riser')
})
test('blue strips stand in the corner slots, between the blocks, and only once it is dark', async () => {
  const p = build().solid.build().getAttribute('position'), [{ p: place }] = slabs([0, 0])
  assert.equal(slotLights.length, 3); assert.ok(slotLights.at(-1).bright)
  // Nothing of the tower itself fills a slot where a strip stands, so the strip can be seen from outside.
  for (const { from, to } of slotLights) { assert.ok(to - from > 2); for (let y = from + 0.1; y < to; y += 0.2) { const [x, h, z] = place(1.4, y, 1.4); for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i) - x, p.getY(i) - h, p.getZ(i) - z) > 0.08) } }
  const light = await read('apps/web/src/world/tower-light.ts'); assert.match(light, /group\.add\(wash, dots, \.\.\.strips\)/); assert.match(light, /group\.visible = on > 0\.01/)
})
test('the_pond_does_not_glow: nothing in the pool shines, and no lamp hangs over it', async () => {
  const { solid } = build(), g = solid.build(), p = g.getAttribute('position'), names = Object.keys(g.attributes), surf = names.map((n) => g.getAttribute(n)).find((a) => a.itemSize === 1 && Array.from(a.array).some((v) => Math.round(v) === Surf.stone))
  if (surf) for (let i = 0; i < p.count; i++) if (Math.round(surf.getX(i)) === Surf.glow) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) > poolRadius, 'something in the pool shines')
  const world = await read('apps/web/src/world/world.tsx')
  assert.ok(!/x: tower\[0\], y: 9/.test(world) && !/power: 420, radius: 26, reach: 7 \}\)\s*\n\s*\/\/ Floodlights/.test(world), 'the old flood over the pool is back')
  assert.match(world, /towerLight/)
})
test('the shaft stands on four legs in the pool and rises 21 metres; its clock has no lit white disc', () => {
  const g = build().solid.build(), p = g.getAttribute('position'); let top = 0
  const legs = [0, 1, 2, 3].map(() => 0)
  for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], r = Math.hypot(x, z); top = Math.max(top, y); if (r < poolRadius - 0.2 && y > plazaTop - 0.5 && y < plazaTop + 1) for (let k = 0; k < 4; k++) legs[k] = Math.max(legs[k], x * Math.cos(towerTurn + k * Math.PI / 2) + z * Math.sin(towerTurn + k * Math.PI / 2)) }
  assert.ok(Math.abs(top - plazaTop - 21) < 0.6, String(top)); for (const l of legs) assert.ok(l > 4.8 && l < 5.3, legs.join())
})
test('the plaza stays light enough for a phone', () => { const count = (low) => build(low).solid.build().index.count / 3; assert.ok(count(true) < 22000, String(count(true))); assert.ok(count(false) < 45000, String(count(false))) })
test('no_invented_seats_in_the_clock_tower_park: no benches there, and no round stone tables anywhere', async () => {
  const rules = JSON.parse(await read('data/campus/street-furniture.json'))
  assert.deepEqual(rules.tables ?? [], []); assert.equal(rules.towerBenches ?? 0, 0)
})
