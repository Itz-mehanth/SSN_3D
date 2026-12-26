// What stands along the highway, as in the street photographs of May 2026: the Food Park, the one name wall at the gate, and Rakki Cinemas behind its open yard.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as amenities from '../../apps/web/src/world/amenities.ts'
import * as near from '../../apps/web/src/world/locality.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [world, kit, l] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'data/campus/amenities.json', 'data/campus/locality.json'].map(json))
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const o = l.cinema.outline, mid = [(o[2][0] + o[3][0]) / 2, (o[2][1] + o[3][1]) / 2]

test('the_university_name_is_on_the_island_only: the wall seen from the highway in both scripts is that one, and the wall beside the road names the colleges', () => {
  // The street photographs show one low wall in English and Tamil. A closer picture shows it on the island, and a second wall with the colleges on the left.
  assert.equal(kit.walls.length, 1); const [w] = kit.walls; assert.ok(!w.faces.some((t) => /SHIV NADAR|சிவ்/i.test(t))); assert.ok(w.height < 2)
})
test('the_food_park_faces_the_highway: striped awning, shutter, board on the roof', () => {
  const p = kit.stalls.find((s) => s.id === 'stall/food-park'); assert.equal(p.as, 'food-park')
  assert.ok(Math.sin(p.yaw) * (863 - 850) + Math.cos(p.yaw) * (117 - 95) > 20, 'it turns its back on the road')
  const s = sink(); amenities.stall(p, s, false)
  const board = s.signs.find((g) => g.text === 'FOOD PARK'); assert.ok(board.position[1] > 3.6 && board.width > 3)
  assert.ok(s.solid.index.length / 3 > 400 && s.solid.index.length / 3 < 6000)
  assert.ok(world.amenities.stalls.some((q) => q.as === 'food-park'))
})
test('nothing_was_built_in_the_yard_before_rakki', () => {
  const [e, f] = [o[4] ?? o[0], o[3]], W = Math.hypot(e[0] - f[0], e[1] - f[1]), c = [(e[0] + f[0]) / 2, (e[1] + f[1]) / 2], u = [(e[0] - f[0]) / W, (e[1] - f[1]) / W], out = [-0.822, -0.569]
  for (const h of world.houses) { const x = h[0] - c[0], z = h[1] - c[1], a = x * u[0] + z * u[1], b = x * out[0] + z * out[1]; assert.ok(!(Math.abs(a) < 24 && b > -1 && b < 27), `house ${h}`) }
})
test('rakki_wears_a_dark_screen_with_gold_chevrons over a grey hall', () => {
  const s = sink(); near.cinema(l, s); const tones = new Set(), c = s.solid.color
  for (let i = 0; i < c.length; i += 3) tones.add([c[i], c[i + 1], c[i + 2]].map((v) => v.toFixed(2)).join())
  assert.ok(near.rakkiChevrons.length >= 18); assert.ok(tones.size > 6); assert.ok(s.signs.some((g) => g.text === 'RAKKI') && s.signs.some((g) => g.text === 'KIDS PLAY ZONE'))
  const far = sink(); near.cinema(l, far, true); assert.ok(far.solid.index.length < s.solid.index.length * 0.6); assert.ok(s.solid.index.length / 3 < 9000)
})
