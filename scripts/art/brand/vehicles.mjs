// Hands the site's own bus, auto-rickshaw and hatchbacks to scene.py as plain triangles.
import fs from 'node:fs'
import { Matrix4, Mesh, Vector3 } from 'three'
const { buildRide } = await import(new URL('../../../apps/web/src/vehicle-models.ts', import.meta.url))
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) }), createElementNS: () => ({}) }
const out = {}
for (const [name, ride, paint] of [['bus', 'bus', '#eeb51c'], ['auto', 'auto', '#f2b41b'], ['orange', 'car', '#e2672a'], ['white', 'car', '#e9ecef'], ['red', 'car', '#b3232b'], ['blue', 'car', '#2467b0']]) {
  const rig = buildRide(ride, paint), P = [], C = [], v = new Vector3(); rig.root.updateMatrixWorld(true)
  rig.root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = o.geometry, p = g.getAttribute('position'), ix = g.index, all = [o.material].flat(), groups = g.groups.length ? g.groups : [{ start: 0, count: ix ? ix.count : p.count, materialIndex: 0 }]
    for (const q of groups) {
      const m = all[q.materialIndex ?? 0] ?? all[0]; if (!m.color || (m.transparent && m.opacity < 0.3) || m.map) continue
      for (let i = q.start; i < q.start + q.count; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld); P.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); if ((i - q.start) % 3 === 0) C.push(+m.color.r.toFixed(3), +m.color.g.toFixed(3), +m.color.b.toFixed(3), +(m.roughness ?? 0.6).toFixed(2)) }
    }
  })
  const xs = P.filter((_, i) => i % 3 === 0), zs = P.filter((_, i) => i % 3 === 2); console.log(name, P.length / 9, 'triangles', Math.min(...xs).toFixed(1), Math.max(...xs).toFixed(1), Math.min(...zs).toFixed(1), Math.max(...zs).toFixed(1)); out[name] = { P, C }
}
fs.writeFileSync(process.env.BRAND_WORK + '/data/vehicles.json', JSON.stringify(out))
