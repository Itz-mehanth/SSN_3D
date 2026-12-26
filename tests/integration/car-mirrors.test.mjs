import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ width: 1 }), set: () => true }) }) }
const { carBody } = await import('../../apps/web/src/vehicle-models.ts')

test('every wing mirror is held to its car by an arm', () => {
  for (const detail of [0, 1, 2]) for (const shape of detail === 2 ? ['hatch'] : ['hatch', 'saloon', 'suv']) {
    const { root } = carBody('#b3221d', shape, detail); root.updateMatrixWorld(true)
    const boxes = root.children.map((o) => [o, new Box3().setFromObject(o)])
    for (const s of [1, -1]) {
      const mirror = boxes.filter(([o, b]) => o.geometry?.type === 'SphereGeometry' && s * (b.min.x + b.max.x) > 1.6); assert.equal(mirror.length, 1, `${shape} ${detail}`)
      const m = mirror[0][1], reach = (b) => s > 0 ? b.min.x : -b.max.x
      assert.ok(boxes.some(([o, b]) => o !== mirror[0][0] && b.intersectsBox(m) && b.max.x - b.min.x < 0.4 && reach(b) < reach(m) - 0.05), `the mirror of ${shape} ${detail} floats`)
    }
  }
})
