import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { groundHeights, lawnTop } from '../../apps/web/src/world/footing.ts'

const read = (path) => JSON.parse(readFileSync(new URL(`../../apps/web/public/world/phase-1/${path}`, import.meta.url), 'utf8'))
const source = (path) => readFileSync(new URL(`../../apps/web/src/${path}`, import.meta.url), 'utf8')
const campus = read('campus.json'), world = read('world.json')
const random = ((state) => () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 })(5)
const inside = (x, z, ring) => { let odd = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if (az > z !== bz > z && x < ax + (z - az) * (bx - ax) / (bz - az)) odd = !odd } return odd }
const on = (x, z, polygons) => polygons.some(([outer, ...holes]) => inside(x, z, outer) && !holes.some((h) => inside(x, z, h)))
/** Points well inside a set of polygons. */
const within = (polygons, count) => { const found = []; for (let k = 0; k < count * 400 && found.length < count; k++) { const [outer] = polygons[Math.floor(random() * polygons.length)], xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]), x = Math.min(...xs) + random() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + random() * (Math.max(...zs) - Math.min(...zs)); if (on(x, z, polygons) && [[.3, 0], [-.3, 0], [0, .3], [0, -.3]].every(([a, b]) => on(x + a, z + b, polygons))) found.push([x, z]) } return found }

test('nobody and no wheel sinks into the lawn anywhere on campus', () => {
  const { ride } = groundHeights(campus), sunk = []
  for (let i = 0; i < 4000; i++) { const x = -400 + random() * 1300, z = -300 + random() * 700; if (ride(x, z) < lawnTop - 0.001) sunk.push([x.toFixed(0), z.toFixed(0)]) }
  assert.equal(sunk.length, 0, `${sunk.length} of 4000 places are below the ground, such as ${sunk[0]}`)
  assert.match(source('world/world.tsx'), new RegExp(`translate\\(0, (${lawnTop}|lawnTop), 0\\), own\\(terrainMaterial`), 'the drawn ground lies at the same height')
})

const { Treads, groundMask } = await import('../../apps/web/src/world/footing.ts').then((m) => ({ Treads: m.Treads, groundMask: m.groundMask }))
const { grassLevels, lawnShare, turf } = await import('../../apps/web/src/world/grass.ts').then((m) => m, () => ({}))
const { Group, Mesh, MeshBasicMaterial, PlaneGeometry, BoxGeometry, Path, Shape, ShapeGeometry, Vector2, Vector4 } = await import('three')
const { default: sharp } = await import('sharp')
const flat = (polygons, y) => { const v = (ring) => ring.slice(0, -1).map(([x, z]) => new Vector2(x, -z)); return new Mesh(new ShapeGeometry(polygons.map(([o, ...h]) => { const s = new Shape(v(o)); s.holes = h.map((r) => new Path(v(r))); return s }), 1).rotateX(-Math.PI / 2).translate(0, y, 0), new MeshBasicMaterial()) }
/** The same surfaces at the same heights as world.tsx draws, which the last line of the next test checks. */
const drawn = { asphalt: [world.asphalt, 0.19], slabs: [world.slabRoads, 0.19], paths: [world.paths, 0.2], sidewalk: [campus.dividedRoad?.sidewalk ?? [], 0.205], grooved: [campus.landscape.surfaces.filter((s) => s.kind === 'grooved').flatMap((s) => s.polygons), 0.215] }
const ground = new Group(); for (const [polygons, y] of Object.values(drawn)) if (polygons.length) ground.add(flat(polygons, y))

test('shoe soles stand within 1 cm of whatever is drawn: lawn, road, slabs, paths, kerbs and steps', () => {
  const kerb = new Mesh(new BoxGeometry(2, 0.15, 0.3).translate(-600, 0.245, 0), new MeshBasicMaterial()), step = new Mesh(new BoxGeometry(2, 0.3, 2).translate(-600, 0.32, 4), new MeshBasicMaterial())
  const all = ground.clone(); all.add(kerb, step)
  const treads = new Treads(all), { ride } = groundHeights(campus), stand = (x, z) => Math.max(ride(x, z), treads.at(x, z))
  for (const [kind, [polygons, y]] of Object.entries(drawn)) for (const [x, z] of within(polygons, 40)) {
    const top = Math.max(...Object.values(drawn).filter(([p]) => on(x, z, p)).map(([, h]) => h), y)
    assert.ok(Math.abs(stand(x, z) - top) < 0.0101 || stand(x, z) > 0.35, `${kind} at ${x.toFixed(1)}, ${z.toFixed(1)}: feet at ${stand(x, z)}, drawn at ${top}`)
  }
  assert.ok(Math.abs(stand(-600, 0) - 0.32) < 0.001, 'on the kerb'); assert.ok(Math.abs(stand(-600, 4) - 0.47) < 0.001, 'on the step'); assert.equal(stand(-600, 30), lawnTop)
  const text = source('world/world.tsx')
  for (const line of ['...world.asphalt], 0.19', '...world.slabRoads], 0.19', "brick ?? [])], 0.205", "surface('grooved'), 0.215"]) assert.ok(text.includes(line), line)
  assert.match(source('drive-scene.tsx'), /groundHeights\(data\)/); assert.match(source('world/world.tsx'), /new Treads\(this\)/)
})

const picture = await sharp(new URL('../../apps/web/public/world/phase-1/ground-cover.webp', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')).raw().toBuffer({ resolveWithObject: true })
const { minX, minZ, width, height } = world.extent
const cover = (x, z) => { const i = (Math.floor((z - minZ) / height * picture.info.height) * picture.info.width + Math.floor((x - minX) / width * picture.info.width)) * picture.info.channels; return [0, 1, 2].map((k) => picture.data[i + k] / 255) }
const trees = [[-600, 60, 0.4]]
const mask = groundMask?.(ground, new Vector4(minX, minZ, width, height), world.buildings.flatMap((b) => b.polygons), trees)
const paved = (x, z) => mask.data[(Math.floor((z - minZ) / height * mask.height) * mask.width + Math.floor((x - minX) / width * mask.width)) * 2] / 255
/** How much of the lawn's grass stands at a place, as the blade shader decides it. */
const blades = (x, z) => paved(x, z) > 0.5 ? 0 : lawnShare(...cover(x, z), 0.5, 0.5)

test('real blades stand on the mown lawn at the default graphics level, and a lighter set on phones', () => {
  const lawns = campus.landscape.grassPolygons.concat(campus.areas.filter((a) => /park|lawn/.test(a.category ?? '')).flatMap((a) => a.polygons)), spots = within(lawns, 200).filter(([x, z]) => paved(x, z) === 0 && cover(x, z)[0] > 0.7)
  assert.ok(spots.length > 60, `${spots.length} places`)
  assert.ok(spots.every(([x, z]) => blades(x, z) > 0.95))
  const thick = (q) => { const [near] = grassLevels[q]; return near.tufts * near.blades / (near.reach * 1.5) ** 2 }
  assert.ok(thick('balanced') >= 700, `${thick('balanced').toFixed(0)} blades in a square metre`); assert.ok(thick('ultra') > thick('balanced')); assert.ok(thick('low') >= 150)
  // The camera follows 4.7 m behind the walker, and the grass must still be thick well beyond them.
  for (const q of ['balanced', 'ultra']) assert.ok(Math.max(...grassLevels[q].map((l) => l.reach)) >= 20, q)
  assert.doesNotMatch(source('world/world.tsx'), /this\.grass = low \? null/)
})

test('blades grow exactly where lawn is painted, so no bare green carpet is left without them', () => {
  const painted = source('world/materials.ts').match(/float lawnMask = smoothstep\((\.\d+), (\.\d+), cover\.r \+ \(g - \.5\) \* (\.\d+) \+ \(mid\.r - \.5\) \* (\.\d+)\)/)
  assert.ok(painted, 'the lawn in the ground shader'); assert.deepEqual(painted.slice(1).map(Number), [turf.from, turf.to, turf.near, turf.mid])
})

test('no blade grows through paving, a road, a pitch or a floor', () => {
  for (const [kind, [polygons]] of Object.entries(drawn)) for (const [x, z] of within(polygons, 60)) assert.equal(blades(x, z), 0, `${kind} ${x.toFixed(1)}, ${z.toFixed(1)}`)
  for (const [x, z] of within(world.buildings.map((b) => b.polygons[0]), 120)) assert.equal(blades(x, z), 0, `building ${x.toFixed(1)}, ${z.toFixed(1)}`)
  const pitch = new Group(); pitch.add(new Mesh(new PlaneGeometry(20, 10).rotateX(-Math.PI / 2).translate(-600, 0.18, -100), new MeshBasicMaterial()))
  const m = groundMask(pitch, new Vector4(minX, minZ, width, height), [], trees), at = (x, z, k = 0) => m.data[(Math.floor((z - minZ) / height * m.height) * m.width + Math.floor((x - minX) / width * m.width)) * 2 + k]
  assert.equal(at(-600, -100), 255); assert.equal(at(-600, -94), 0); assert.ok(at(-600, 60, 1) > 200, 'taller grass at the foot of a tree'); assert.equal(at(-590, 60, 1), 0)
})

test('the grass stays inside its triangle budget at every level', () => {
  for (const [q, most] of [['low', 45_000], ['balanced', 330_000], ['ultra', 700_000]]) { const n = grassLevels[q].reduce((s, l) => s + l.tufts * l.blades, 0); assert.ok(n <= most, `${q} ${n}`) }
})

test('a near trunk spreads into roots where it meets the soil', async () => {
  const { buildSpecies, speciesModels } = await import('../../apps/web/src/world/tree-models.ts')
  for (const name of ['rain', 'neem', 'pungan', 'gulmohar']) for (const detail of [0, 1]) {
    const { height: H, crown: C, canopy } = speciesModels[name], g = buildSpecies(name, detail), p = g.attributes.position, wide = (lo, hi) => { const r = []; for (let i = 0; i < p.count; i++) { const y = p.getY(i) * H, d = Math.hypot(p.getX(i), p.getZ(i)) * C; if (y >= lo && y <= hi && d < canopy.trunk * 4) r.push(d) } return r }
    const foot = wide(-0.2, 0.06), chest = wide(0.44, 0.9)
    assert.ok(Math.max(...foot) > canopy.trunk * 1.9, `${name} ${detail} foot ${Math.max(...foot) / canopy.trunk}`); assert.ok(chest.length && Math.max(...chest) < canopy.trunk * 1.4, `${name} ${detail} chest ${Math.max(...chest) / canopy.trunk}`)
    if (!detail) assert.ok(Math.max(...foot.filter((r) => r > 0)) / Math.min(...wide(0, 0.06)) > 1.25, `${name} has separate roots, not a cone`)
  }
})

test('inside the wall no strip between lawn and bare soil turns into a paddy field', async () => {
  const { wildShare, wildGlsl } = await import('../../apps/web/src/world/footing.ts'), ring = campus.boundary.ring, bad = []
  for (const [x, z] of within([[ring]], 6000)) { const [r, g] = cover(x, z); if (on(x, z, world.buildings.flatMap((b) => b.polygons)) || Math.min(...ring.map(([a, b]) => Math.hypot(a - x, b - z))) < 25) continue; if (r + g > 0.55 && wildShare(r, g) > 0.1) bad.push([x.toFixed(0), z.toFixed(0), r.toFixed(2), g.toFixed(2)]) }
  // The blend at Rishabh, where the user stood.
  assert.equal(wildShare(0.42, 0.42), 0); assert.ok(wildShare(0.19, 0.25) > 0.8, 'the plain outside keeps its fields'); assert.equal(bad.length, 0, `${bad.length}: ${bad[0]}`)
  assert.ok(source('world/materials.ts').includes('float wild = ${wildGlsl}') && source('world/grass.ts').includes('float wild = ${wildGlsl}') && wildGlsl.includes('cover'))
})

test('blades are lit by the same baked shade as the ground they grow from, at every graphics level', () => {
  const shader = source('world/grass.ts'), soil = source('world/materials.ts')
  for (const rule of ['smoothstep(uRange.x * .72, uRange.x, d)', 'mix(1., l.r, mix(.5, 1., far))', 'mix(1., l.g, far * uBakedSun)', 'mix(vec3(.13, .16, .17), vec3(1.), canopy) * mix(vec3(.3, .35, .43), vec3(1.), castS)']) { assert.ok(soil.includes(rule), `ground: ${rule}`); assert.ok(shader.includes(rule), `grass: ${rule}`) }
})
