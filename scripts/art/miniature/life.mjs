// Car loops, lamp posts and place names for the tabletop model, in campus metres. Run after build.py.
import fs from 'node:fs'
import { Roads } from '../../../apps/web/src/life/roads.ts'
const WORK = (process.env.MINI_WORK ?? '/tmp/ssn-miniature') + '/', REPO = new URL('../../../', import.meta.url)
const campus = JSON.parse(fs.readFileSync(new URL('apps/web/public/world/phase-1/campus.json', REPO))), capture = JSON.parse(fs.readFileSync(WORK + 'capture.json')), frame = JSON.parse(fs.readFileSync(WORK + 'frame.json'))
const roads = new Roads(campus), near = (x, z) => { const n = roads.nearest(x, z); return n.a }
const trips = [[[790, 50], [-20, -20]], [[-600, 130], [120, -90]], [[60, 250], [560, -100]], [[-240, 100], [300, 10]], [[250, 230], [690, 40]], [[620, -260], [150, 0]], [[-130, 200], [420, 240]], [[-420, 160], [230, 120]]]
const routes = []
for (const [a, b] of trips) {
  const i = near(...a), j = near(...b), out = roads.route(i, j), back = roads.route(j, i)
  if (!out || !back) continue
  const loop = []
  for (const path of [out, back]) { const t = roads.track(path); if (t) for (let k = 0; k < t.points.length / 2; k += 4) loop.push(+t.points[k * 2].toFixed(1), +t.points[k * 2 + 1].toFixed(1)) }
  routes.push(loop)
}
const at = (id) => { const s = [...campus.scenicSpots, ...campus.landmarks].find((v) => v.id === id); if (s) return s.position; const b = campus.buildings.find((v) => v.id === id), r = b.polygons[0][0], xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] }
const names = [['main-entrance', 'Main gate', 14], ['node/5147015167', 'Auditorium', 14], ['clock-tower', 'Clock tower', 25], ['way/1435780741', 'CSE', 14], ['way/1435780742', 'IT', 14], ['way/1435780748', 'CDC', 12], ['water-fountain', 'Fountain', 5], ['central-library', 'Library', 9], ['metro-cafe', 'Metro Cafe', 4], ['node/5147015166', 'Mechanical', 13]].map(([id, text, y]) => { const [x, z] = at(id); return [text, +x.toFixed(1), y, +z.toFixed(1)] })
const lamps = capture.lamps.flatMap(([x, z, tall]) => [Math.round(x), Math.round(z), tall])
fs.writeFileSync(new URL('apps/web/public/ar/life.json', REPO), JSON.stringify({ ...frame, routes, names, lamps }))
console.log(routes.map((r) => r.length / 2), names, lamps.length / 3)
