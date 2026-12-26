import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { root } from '../../scripts/sculta.mjs'

test('every tiled roof is closed when seen from above', async () => {
  const load = async (file) => {
    const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world', file), formats: ['es'] } } }))[0]
    return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  }
  const [{ raise, insideRing }, { Mesher }] = await Promise.all([load('architecture.ts'), load('mesher.ts')])
  const { buildings } = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/world.json'), 'utf8'))
  const tiled = buildings.filter((b) => b.style === 'tile')
  assert.ok(tiled.length >= 13)
  for (const building of tiled) {
    const solid = new Mesher(), glass = new Mesher()
    raise(building, solid, glass, [], () => 0, true)
    const wallTop = 0.17 + building.floors * 3.2 - 0.3
    // Only faces that point up are drawn from above.
    const roof = triangles(solid).filter((t) => t.every(([, y]) => y > wallTop) && facesUp(t))
    for (const [outer, ...courtyards] of building.polygons) {
      const xs = outer.map(([x]) => x), zs = outer.map(([, z]) => z)
      let checked = 0, open = 0
      for (let x = Math.min(...xs) + 0.37; x < Math.max(...xs); x += 1.3) for (let z = Math.min(...zs) + 0.41; z < Math.max(...zs); z += 1.3) {
        if (!insideRing(x, z, outer) || courtyards.some((ring) => insideRing(x, z, ring))) continue
        checked++
        if (!roof.some((t) => covers(t, x, z))) open++
      }
      assert.ok(checked > 4, `${building.id}: only ${checked} points checked`)
      assert.equal(open, 0, `${building.id}: ${open} of ${checked} points have no roof over them`)
    }
  }
})

/** The site's own mesher, read back as triangles with the winding the graphics card would see. */
const triangles = ({ position, index }) => Array.from({ length: index.length / 3 }, (_, t) => [0, 1, 2].map((k) => position.slice(index[t * 3 + k] * 3, index[t * 3 + k] * 3 + 3)))
function facesUp([a, b, c]) { return (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-9 }
function covers([a, b, c], x, z) {
  const side = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])
  const s = [side(a, b), side(b, c), side(c, a)]
  return s.every((v) => v >= -1e-6) || s.every((v) => v <= 1e-6)
}
