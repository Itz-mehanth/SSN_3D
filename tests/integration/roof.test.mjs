import assert from 'node:assert/strict'
import test from 'node:test'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const square = [[0, 0], [24, 0], [24, 16], [0, 16], [0, 0]], bent = [[0, 0], [30, 0], [30, 10], [12, 10], [12, 26], [0, 26], [0, 0]]
test('tiled roofs face the sky, so nobody looks through them from the air', () => {
  for (const [name, ring] of Object.entries({ square, bent, reversed: [...square].reverse() })) {
    const solid = new Mesher()
    raise({ id: `roof/${name}`, style: 'tile', floors: 2, polygons: [[ring]] }, solid, new Mesher(), [], () => 0)
    const g = solid.build(), p = g.getAttribute('position'), index = g.index.array
    let up = 0
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [p.getX(index[i + k]), p.getY(index[i + k]), p.getZ(index[i + k])])
      // Everything that reaches above the eaves belongs to the roof.
      if (Math.max(a[1], b[1], c[1]) < 6.75 || Math.min(a[1], b[1], c[1]) < 6.3) continue
      const y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
      assert.ok(y > -1e-6, `${name}: a piece of roof faces the ground`)
      up += y / 2
    }
    const size = Math.abs(ring.slice(1).reduce((s, q, i) => s + ring[i][0] * q[1] - q[0] * ring[i][1], 0) / 2)
    assert.ok(up > size, `${name}: roof covers ${up.toFixed(0)} of ${size} square metres`)
  }
})
void Surf
