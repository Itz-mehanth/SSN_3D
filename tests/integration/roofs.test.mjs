import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { root } from '../../scripts/sculta.mjs'

const entry = 'apps/web/src/world/architecture.ts'

test('every tiled roof is closed when seen from above', async () => {
  const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, entry), formats: ['es'] } } }))[0]
  const { raise, insideRing } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  const { buildings } = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/world.json'), 'utf8'))
  const tiled = buildings.filter((b) => b.style === 'tile')
  assert.ok(tiled.length >= 13)
  for (const building of tiled) {
    const solid = recorder(), glass = recorder()
    raise(building, solid, glass, [], () => 0, true)
    const wallTop = 0.17 + building.floors * 3.2 - 0.3
    // Only faces that point up are drawn from above.
    const roof = solid.triangles.filter((t) => t.every(([, y]) => y > wallTop) && facesUp(t))
    for (const [outer, ...courtyards] of building.polygons) {
      const xs = outer.map(([x]) => x), zs = outer.map(([, z]) => z)
      let checked = 0, open = 0
      for (let x = Math.min(...xs) + 0.37; x < Math.max(...xs); x += 1.3) for (let z = Math.min(...zs) + 0.41; z < Math.max(...zs); z += 1.3) {
        if (!insideRing(x, z, outer) || courtyards.some((ring) => insideRing(x, z, ring))) continue
        checked++
        if (!roof.some((t) => covers(t, x, z))) open++
      }
      assert.ok(checked > 40)
      assert.equal(open, 0, `${building.id}: ${open} of ${checked} points have no roof over them`)
    }
  }
})

/** Stands in for the site's mesher and keeps the triangles with the winding the graphics card would see. */
function recorder() {
  const triangles = []
  return {
    triangles,
    quad(a, b, c, d, color, surf, n) {
      const p = c.map((v, i) => v - a[i]), q = d.map((v, i) => v - b[i])
      const face = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
      const flip = n && face.reduce((sum, v, i) => sum + v * n[i], 0) < 0
      triangles.push(...(flip ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]]))
    },
    polygon(points, indices, y) { for (const t of indices) { const at = t.map((i) => [points[i][0], y, points[i][1]]); triangles.push(facesUp(at) ? at : [at[0], at[2], at[1]]) } },
    box() {}, tri() {}, cylinder() {}, ring() {}, vertex() { return 0 },
  }
}
function facesUp([a, b, c]) { return (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-9 }
function covers([a, b, c], x, z) {
  const side = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])
  const s = [side(a, b), side(b, c), side(c, a)]
  return s.every((v) => v >= -1e-6) || s.every((v) => v <= 1e-6)
}
