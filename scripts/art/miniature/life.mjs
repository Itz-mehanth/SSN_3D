// Car loops, lamp posts and place names for the tabletop model, in campus metres. Run after build.py.
import fs from 'node:fs'
import path from 'node:path'
import { HERE, OUT, WORK } from './places.mjs'
import { Roads } from '../../../apps/web/src/life/roads.ts'
const read = (name) => JSON.parse(fs.readFileSync(path.join(WORK, name), 'utf8')), campus = read('campus.json'), capture = read('capture.json'), frame = read('frame.json')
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
// Names come from the places list of the site, and stand on whatever is really built there.
const bytes = fs.readFileSync(path.join(WORK, 'P.bin')), points = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
const roof = (x, z) => { let top = 0; for (let i = 0; i < points.length; i += 3) if (Math.abs(points[i] - x) < 10 && Math.abs(points[i + 2] - z) < 10 && points[i + 1] < 60) top = Math.max(top, points[i + 1]); return +top.toFixed(1) }
const names = JSON.parse(fs.readFileSync(path.join(HERE, 'labels.json'), 'utf8')).map(({ id, text }) => { const place = campus.places.find((p) => p.id === id); if (!place) throw new Error(`labels.json names ${id}, which is not in the places list`); const [x, z] = place.position; return [text, +x.toFixed(1), roof(x, z), +z.toFixed(1), id] })
const lamps = capture.lamps.flatMap(([x, z, tall]) => [Math.round(x), Math.round(z), tall])
fs.writeFileSync(path.join(OUT, 'life.json'), JSON.stringify({ ...frame, routes, names, lamps }))
console.log(routes.map((r) => r.length / 2), names, lamps.length / 3)
