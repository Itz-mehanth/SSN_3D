// Turns downloaded Overture Maps extracts into the small committed snapshot that build-world.mjs reads.
//   pip install overturemaps
//   overturemaps download --bbox=80.175,12.735,80.218,12.769 -f geojson --type=building -o <folder>/ov_building.geojson
//   overturemaps download --bbox=80.175,12.735,80.218,12.769 -f geojson --type=segment -o <folder>/ov_segment.geojson
//   node scripts/import-map.mjs <folder>
// Outlines come from Google Open Buildings and OpenStreetMap. Nobody has recorded their heights, so floors stay an estimate from size.
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import polygonClipping from 'polygon-clipping'
import proj4 from 'proj4'

const root = resolve(import.meta.dirname, '..'), from = resolve(process.argv[2] ?? '')
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
const [campus, extras, found, ways] = await Promise.all([json(join(root, 'apps/web/public/world/phase-1/campus.json')), json(join(root, 'data/campus/world-extras.json')), json(join(from, 'ov_building.geojson')), json(join(from, 'ov_segment.geojson'))])
const [ox, on] = campus.coordinates.originENH, r1 = (n) => Math.round(n * 10) / 10
const local = ([lon, lat]) => { const [e, n] = proj4('EPSG:4326', '+proj=utm +zone=44 +datum=WGS84 +units=m', [lon, lat]); return [r1(e - ox), r1(on - n)] }
const area = (ring) => Math.abs(ring.slice(1).reduce((s, p, i) => s + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2)
const total = (polys) => polys.reduce((s, [outer, ...holes]) => s + area(outer) - holes.reduce((h, r) => h + area(r), 0), 0)
const inRing = ([x, z], ring) => { let hit = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }
const close = (ring) => [...ring, ring[0]]
/** The tightest rectangle round an outline: centre, length, width and heading. */
function box(ring) {
  let best = null
  for (let i = 1; i < ring.length; i++) {
    const a = Math.atan2(ring[i][1] - ring[i - 1][1], ring[i][0] - ring[i - 1][0]), c = Math.cos(a), s = Math.sin(a), u = ring.map(([x, z]) => x * c + z * s), v = ring.map(([x, z]) => z * c - x * s)
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), size = (u1 - u0) * (v1 - v0)
    if (!best || size < best.size) { const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2; best = { size, x: mu * c - mv * s, z: mu * s + mv * c, w: u1 - u0, d: v1 - v0, a } }
  }
  return best
}
const boundary = campus.boundary.ring[0][0] === campus.boundary.ring.at(-1)[0] ? campus.boundary.ring : close(campus.boundary.ring)
const known = campus.buildings.flatMap((b) => b.polygons)
const spots = campus.scenicSpots.flatMap((s) => s.outline ?? [])
const { 'central-library': library, 'metro-cafe': cafe, 'clock-tower': tower, 'water-fountain': fountain, 'main-entrance': gate } = Object.fromEntries(campus.scenicSpots.map((s) => [s.id, s.position]))
const clearOf = [[library, 27], [cafe, 12], [tower, 43], [fountain, 18], [gate, 45], [extras.openAirTheatre.center, 25]]
const roads = campus.routes.filter((r) => r.kind === 'road').flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b, r.widthM / 2])))
const gap = ([x, z], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0; return Math.hypot(x - ax - dx * t, z - az - dz * t) }

const inside = [], around = []
for (const f of found.features) {
  if (f.geometry.type !== 'Polygon') continue
  const ring = f.geometry.coordinates[0].map(local), size = area(ring), b = box(ring), middle = [b.x, b.z], { dataset, confidence } = f.properties.sources[0]
  if (inRing(middle, boundary)) {
    if (dataset === 'OpenStreetMap' || size < 45 || confidence < 0.65 || clearOf.some(([p, r]) => Math.hypot(p[0] - b.x, p[1] - b.z) < r)) continue
    if (total(polygonClipping.intersection([ring], ...[[...known, ...spots]])) > size * 0.12) continue
    if (roads.some(([p, q, half]) => gap(middle, p, q) < half + Math.min(b.w, b.d) * 0.35)) continue
    inside.push({ id: `detected/${f.id.slice(0, 13)}`, area: Math.round(size), confidence: Math.round(confidence * 100) / 100, outer: ring.slice(0, -1) })
  } else if (size > 18) around.push([Math.round(b.x), Math.round(b.z), r1(b.w), r1(b.d), Math.round(b.a * 180 / Math.PI) % 180])
}
// Lanes and streets outside the gates, thinned to what can be seen from a drone.
const width = { trunk: 9, primary: 8, secondary: 7, tertiary: 6, residential: 4.5, unclassified: 4.5, living_street: 4, service: 3.5 }, lanes = []
for (const f of ways.features) {
  const kind = f.properties.class
  if (f.properties.subtype !== 'road' || !width[kind] || kind === 'trunk') continue
  const line = f.geometry.coordinates.map(local), thin = line.filter((p, i) => !i || i === line.length - 1 || gap(p, line[i - 1], line[i + 1]) > 0.8)
  if (thin.every((p) => inRing(p, boundary)) || campus.routes.some((r) => r.lines.some((l) => l.some((p) => Math.hypot(p[0] - thin[0][0], p[1] - thin[0][1]) < 1.5) && l.some((p) => Math.hypot(p[0] - thin.at(-1)[0], p[1] - thin.at(-1)[1]) < 1.5)))) continue
  lanes.push({ width: width[kind], line: thin.map((p) => p.map(Math.round)) })
}
inside.sort((a, b) => a.id < b.id ? -1 : 1); around.sort((a, b) => a[0] - b[0] || a[1] - b[1]); lanes.sort((a, b) => a.line[0][0] - b.line[0][0] || a.line[0][1] - b.line[0][1])
const lines = (list) => `[\n    ${list.map((v) => JSON.stringify(v)).join(',\n    ')}\n  ]`
await writeFile(join(root, 'data/campus/mapped-around.json'), `{
  "source": "Overture Maps buildings and transportation, downloaded 2026-12-24, bbox 80.175,12.735,80.218,12.769",
  "attribution": "Google Open Buildings, OpenStreetMap contributors, Overture Maps Foundation",
  "licence": "ODbL-1.0",
  "note": "Outlines detected from satellite pictures. Local metres (+X east, +Z south). around: centre x, centre z, length, width, heading in degrees. No heights are recorded in the source.",
  "inside": ${lines(inside)},
  "around": [${around.map((v) => JSON.stringify(v)).join(',')}],
  "lanes": ${lines(lanes)}
}\n`)
console.log(`${inside.length} on campus, ${around.length} around it, ${lanes.length} lanes`)
