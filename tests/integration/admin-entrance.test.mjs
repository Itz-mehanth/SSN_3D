// The owner, 2026-12-26: the way into the Administration Block is at the round tiles, slightly inside the building, not halfway along a wall behind the lawn.
// Photographs a contributor supplied the same day: a wide roof on columns, black steps up to an arched glass door, a planted oval at the corner.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { adminEntrance as e, raise } from '../../apps/web/src/world/architecture.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const world = JSON.parse(await readFile(new URL('../../apps/web/public/world/phase-1/world.json', import.meta.url), 'utf8')), block = world.buildings.find((b) => b.id === e.building)
const fronts = JSON.parse(await readFile(new URL('../../data/campus/fronts.json', import.meta.url), 'utf8'))
const inRing = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const door = [(e.north[0] + e.west[0]) / 2, (e.north[1] + e.west[1]) / 2]

test('the_admin_entrance_is_at_the_round_tiles, set in under the roof', () => {
  const ring = block.polygons[0][0], tiles = world.amenities.yards.find((y) => y.id === 'office-apron').polygons, steps = fronts.terraces.filter((t) => t.id.startsWith('admin-step')).map((t) => [[...t.ring, t.ring[0]]])
  assert.ok(!inRing([e.corner[0] - 0.8, e.corner[1] - 0.8], ring), 'the corner is not cut away'); assert.ok(inRing([door[0] - 0.6, door[1] - 0.6], ring))
  const step = [door[0] + 1.1, door[1] + 1.1]; assert.ok(steps.every((p) => inRing(step, p[0])), 'no steps before the door'); assert.ok(tiles.some((p) => inRing([-62, 65.2], p[0])), 'the round tiles are gone')
  assert.ok(inRing([step[0] + 2, step[1] + 2], [...block.shelter.roof, block.shelter.roof[0]]), 'no roof over the way in')
  assert.ok(Math.hypot(door[0] - e.corner[0], door[1] - e.corner[1]) > 2, 'the door stands outside the building')
})
test('one_door_only, and_the_roof_runs_on_above_it', () => {
  const solid = new Mesher(), glass = new Mesher(), signs = []; raise(block, solid, glass, signs, (w) => w.n[0]); const P = solid.position, near = []
  for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i] - e.corner[0], P[i + 2] - e.corner[1]) < 0.5) near.push(P[i + 1])
  assert.ok(Math.max(...near) > 4.8, 'nothing above the entrance'); assert.equal(signs.filter((s) => /ADMIN/i.test(s.text)).length, 1); assert.ok(signs.every((s) => /ADMIN|^SSN$/i.test(s.text)), 'a sign nobody photographed')
  for (let i = 0; i < P.length; i += 3) assert.ok(!(P[i] > -65 && P[i + 2] < 58 && P[i + 1] > 0.4 && P[i + 1] < 0.7), `a doorstep is left on the lawn side at ${P[i + 2]}`)
})
