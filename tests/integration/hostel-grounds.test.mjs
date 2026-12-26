import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
import { hostelSolids, ladiesGate } from '../../apps/web/src/world/hostels.ts'
test('no plant grows in the ladies’ hostel forecourt or the covered way at GH1', () => {
  for (let i = 0; i < forest.length; i += 6) { const x = forest[i] / 10, z = forest[i + 1] / 10; for (const [x0, x1, z0, z1] of [[-74, -53, -138, -118], [338, 357, 82, 96]]) assert.ok(!(x > x0 && x < x1 && z > z0 && z < z1), `plant at ${x}, ${z}`) }
})
test('visitors walk round the ladies’ hostel gatehouse, not through it', async () => {
  const [[ring]] = hostelSolids(), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), g = ladiesGate
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], [g.west, g.east, g.north, g.south])
  // The walking code really uses it.
  assert.ok((await readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8')).includes('...hostelSolids()'), 'world.tsx does not use hostelSolids')
})
