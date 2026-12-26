import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { root } from '../../scripts/sculta.mjs'

test('the clock tower stands inside its pool, and its steps can be climbed', async () => {
  const load = async (file) => {
    const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world', file), formats: ['es'] } } }))[0]
    return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  }
  const [{ clockTower, poolEdge, terraceHeight, terraceRadii }, { Mesher }] = await Promise.all([load('landmarks.ts'), load('mesher.ts')])
  const solid = new Mesher(), beds = []
  clockTower([0, 0], { solid, glass: new Mesher(), signs: [], beds })
  const top = terraceHeight(terraceRadii.length - 1), { position } = solid
  let highest = 0
  for (let i = 0; i < position.length; i += 3) {
    highest = Math.max(highest, position[i + 1])
    // Walkers are kept outside `poolEdge`, so nothing they could walk into may reach past it.
    if (position[i + 1] > top + 0.01) assert.ok(Math.hypot(position[i], position[i + 2]) < poolEdge, `something at height ${position[i + 1].toFixed(2)} reaches past the pool`)
  }
  assert.ok(highest > top + 16 && highest < 32, 'the aerial camera counts on nothing above 32 m')
  for (let i = 1; i < terraceRadii.length; i++) {
    assert.ok(terraceRadii[i - 1] - terraceRadii[i] > 0.35, 'a step is too narrow to stand on')
    assert.ok(terraceHeight(i) - terraceHeight(i - 1) < 0.35, 'a step is too high to climb')
  }
  assert.ok(terraceRadii.at(-1) > poolEdge + 2, 'no room to walk around the pool')
  // The beds leave eight ways up from the red walk, and none hangs over a step.
  const bedded = beds.filter(({ x, z }) => Math.hypot(x, z) > poolEdge)
  for (let q = 0; q < 8; q++) assert.ok(bedded.every(({ x, z }) => { const a = Math.atan2(z, x) - q * Math.PI / 4; return Math.abs(Math.sin(a)) * Math.hypot(x, z) > 1 || Math.cos(a) < 0 }), `the way up at ${q * 45} degrees is planted over`)
  for (const { x, z } of bedded) assert.ok(terraceRadii.every((r) => Math.abs(Math.hypot(x, z) - r) > 0.2), 'a plant stands on the edge of a step')
})

test('nothing is planted on the walks of the park', async () => {
  const { landscape } = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/campus.json'), 'utf8'))
  const inside = ([x, z], ring) => { let hit = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }
  const onWalk = (p) => landscape.park.paths.some(([outer, ...holes]) => inside(p, outer) && !holes.some((hole) => inside(p, hole)))
  const planted = [...landscape.vegetation, ...landscape.campusVegetation, ...landscape.park.vegetation].filter(({ position }) => onWalk(position))
  assert.equal(planted.length, 0, planted.slice(0, 3).map(({ id }) => id).join(', '))
})
