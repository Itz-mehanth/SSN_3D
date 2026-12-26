import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three'
import { mirrors, PUDDLE_Y, reflect } from '../../apps/web/src/world/puddles.ts'

test('a lamp is reflected in the puddle exactly where the sight line bounces off the water', () => {
  const eye = new PerspectiveCamera(50, 16 / 9, 0.1, 500), mirror = new PerspectiveCamera(), at = new Matrix4()
  eye.position.set(3, 1.7, 12); eye.lookAt(-2, 1, -20); eye.updateMatrixWorld()
  reflect(eye, mirror, at)
  const lamp = new Vector3(-4, 6, -18), image = lamp.clone().setY(2 * PUDDLE_Y - lamp.y)
  const t = (eye.position.y - PUDDLE_Y) / (eye.position.y - image.y), water = eye.position.clone().lerp(image, t)
  const seen = lamp.clone().project(mirror), spot = new Vector4(water.x, water.y, water.z, 1).applyMatrix4(at)
  assert.ok(Math.abs(spot.x / spot.w - (seen.x * 0.5 + 0.5)) < 1e-5 && Math.abs(spot.y / spot.w - (seen.y * 0.5 + 0.5)) < 1e-5)
})

test('the second drawing is paid for only in the rain and near the ground', () => {
  assert.equal(mirrors(0, 1.7), false)
  assert.equal(mirrors(1, 120), false)
  assert.equal(mirrors(1, 1.7), true)
})

test('lawns soak rain up: only roads and paths mirror strongly, and low quality never draws twice', async () => {
  const [materials, world] = await Promise.all(['materials.ts', 'world.tsx'].map((f) => readFile(new URL(`../../apps/web/src/world/${f}`, import.meta.url), 'utf8')))
  assert.match(materials, /ssnHard = mix\(\.005, 1\., paveMask\);`, 'terrain'\)/)
  assert.match(world, /quality !== 'low' && !compactAssets\(\)\) world\.mirror/)
})
