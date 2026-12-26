import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { nearestAccess, raise } from '../../apps/web/src/world/architecture.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, mapped, extras, survey] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('data/campus/mapped-around.json'), json('data/campus/world-extras.json'), json('data/campus/orbit-survey.json')])

test('a building faces the road beside it, not the middle of a long road far away', () => {
  assert.deepEqual(nearestAccess(10, 5, [[[0, 0], [400, 0]], [[30, 5], [30, 40]]]), [10, 0])
})

test('every campus building seen from orbit is standing, unless a road or another building is there', () => {
  const standing = new Set(world.buildings.map((b) => b.id)), missing = mapped.inside.filter((b) => !standing.has(b.id) && !survey.absent[b.id] && !extras.leftOut.includes(b.id))
  assert.ok(missing.length <= 2, `missing: ${missing.map((b) => b.id)}`)
  for (const id of Object.keys(survey.absent)) assert.ok(!standing.has(id), `${id} is drawn although ${survey.absent[id]}`)
  for (const id of Object.keys(extras.detectedStyles)) assert.ok(standing.has(id), `${id} is styled but not built`)
})

test('guessed outlines never replace a real one', () => {
  const guesses = world.buildings.filter((b) => b.id.startsWith('estimate/')).map((b) => b.id)
  assert.deepEqual(guesses, ['estimate/snu-twin'])
  assert.ok(world.buildings.filter((b) => /^(estimate|detected)\//.test(b.id)).every((b) => b.estimated), 'guessed heights must be marked')
})

test('houses around the campus come from the map, at their real heading and size', () => {
  assert.ok(world.houses.length > 2500 && world.lanes.length > 500)
  for (const [x, z, w, d, heading] of world.houses) assert.ok([x, z, w, d, heading].every(Number.isFinite) && w > 1 && d > 1 && w < 400)
})

test('no_building_puts_a_roof_over_the_walk_beside_it: an entrance is doors and steps, with at most a thin ledge', () => {
  for (const [style, floors] of [['academic', 3], ['academic', 1], ['service', 2], ['hostel', 3], ['hall', 1]]) {
    const solid = new Mesher(); raise({ id: `porch/${style}`, style, floors, polygons: [[[[0, 0], [40, 0], [40, 16], [0, 16], [0, 0]]]] }, solid, new Mesher(), [], () => 0)
    let far = 0
    for (let i = 0; i < solid.position.length; i += 3) { const [x, y, z] = solid.position.slice(i, i + 3); if (y > 0.7 && y < 4) far = Math.max(far, -x, x - 40, -z, z - 16) }
    assert.ok(far <= 0.95, `${style} with ${floors} floors reaches ${far.toFixed(2)} m over the ground beside it`)
  }
})
