// The scale model on /ar/. It is made from the campus by `npm run art:miniature`, by hand, so nothing but these tests notices when it falls behind.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import sharp from 'sharp'
import { placeNames, plateBox } from '../../apps/web/src/ar/names.ts'

const at = (path) => new URL(`../../${path}`, import.meta.url), file = (path) => readFileSync(at(path)), json = (path) => JSON.parse(file(path))
const hash = (path) => createHash('sha256').update(file(path)).digest('hex'), ar = 'apps/web/public/ar/', phase = 'apps/web/public/world/phase-1/'
const life = json(`${ar}life.json`), campus = json(`${phase}campus.json`)
const redo = 'The model on /ar/ is out of date. Rebuild it with: npm run art:miniature'

test('the_table_model_is_made_from_the_present_world', () => {
  assert.ok(existsSync(at(`${ar}made-from.json`)), redo)
  const { from } = json(`${ar}made-from.json`)
  assert.deepEqual(Object.keys(from).sort(), ['campus.json', 'forest.bin', 'world.json'])
  for (const [name, was] of Object.entries(from)) assert.equal(was, hash(phase + name), `${name} has changed. ${redo}`)
})
test('the_table_model_files_belong_together: no file was left over from an earlier build', () => {
  const { files } = json(`${ar}made-from.json`)
  assert.deepEqual(Object.keys(files).sort(), ['campus-android.glb', 'campus.glb', 'campus.usdz', 'life.json', 'night.webp', 'poster.jpg', 'still-tall.webp', 'still.webp'])
  for (const [name, was] of Object.entries(files)) assert.equal(was, hash(ar + name), `${name} is not the one that was built. ${redo}`)
})
test('the_table_model_stays_light_enough_for_a_phone', () => {
  const most = { 'campus.glb': 2.32e6, 'campus-android.glb': 3.44e6, 'campus.usdz': 6.44e6, 'night.webp': 120e3, 'life.json': 30e3, 'poster.jpg': 120e3, 'still.webp': 75e3, 'still-tall.webp': 75e3 }
  for (const [name, bytes] of Object.entries(most)) assert.ok(statSync(at(ar + name)).size <= bytes, `${name} weighs ${statSync(at(ar + name)).size}, at most ${bytes}`)
  const glb = file(`${ar}campus.glb`), doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))), count = (m) => doc.accessors[m.primitives[0].indices].count / 3
  const triangles = doc.meshes.reduce((sum, m) => sum + count(m), 0)
  assert.ok(triangles <= 85000, `${triangles} triangles`); assert.ok(doc.meshes.length <= 4, `${doc.meshes.length} draws`)
})
test('every_name_on_the_table_model_is_a_place_on_the_campus', () => {
  const labels = json('scripts/art/miniature/labels.json')
  assert.ok(labels.length >= 8)
  for (const { id } of labels) assert.ok(campus.places.some((p) => p.id === id), `${id} is not in the places list`)
  assert.deepEqual(life.names.map((n) => n[4]), labels.map((l) => l.id), redo)
  for (const [text, x, y, z, id] of life.names) { const p = campus.places.find((q) => q.id === id).position; assert.ok(Math.hypot(p[0] - x, p[1] - z) < 0.2, `${text} stands off its place`); assert.ok(y >= 0 && y < 60, `${text} at ${y} m`) }
})
test('names_never_cover_each_other_or_another_named_building', () => {
  let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  let before = []
  for (let round = 0; round < 400; round++) {
    const wide = round % 2 ? 390 : 1100, marks = Array.from({ length: 12 }, () => ({ x: random() * wide, y: random() * 420, wide: 46 + random() * 80 }))
    const spots = placeNames(marks, round % 3 ? before : []); before = spots
    assert.equal(spots[0] >= 0, true, 'the most useful name is always there')
    const shown = spots.flatMap((l, i) => l < 0 ? [] : [[i, plateBox(marks[i], l)]])
    for (const [i, a] of shown) for (const [j, b] of shown) if (i !== j) {
      assert.ok(a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1], `names ${i} and ${j} overlap`)
      assert.ok(!(marks[j].x > a[0] && marks[j].x < a[2] && marks[j].y > a[1] && marks[j].y < a[3]), `name ${i} hides building ${j}`)
      assert.ok(!(marks[j].x > a[0] && marks[j].x < a[2] && marks[j].y < a[1] && b[1] > a[3]), `the stem of ${j} runs through name ${i}`)
    }
  }
})
test('names_stay_put_while_nothing_moves', () => {
  const marks = [{ x: 0, y: 0, wide: 80 }, { x: 20, y: 4, wide: 80 }, { x: 40, y: 0, wide: 80 }, { x: 300, y: 0, wide: 60 }], first = placeNames(marks)
  assert.deepEqual(placeNames(marks, first), first)
})
test('the_model_maker_still_finds_what_it_looks_for_in_the_live_world: it goes by these names', () => {
  const materials = file('apps/web/src/world/materials.ts').toString(), world = file('apps/web/src/world/world.tsx').toString(), capture = file('scripts/art/miniature/capture.js').toString()
  assert.match(materials, /customProgramCacheKey = \(\) => [`']ssn-water/); assert.match(materials, /customProgramCacheKey = \(\) => [`']ssn-glass/)
  for (const name of new Set([...capture.matchAll(/\bworld\.(facades|parked|lamps|shared|rig|forest|grass|sky|air|fill|sun)\b/g)].map((m) => m[1]))) assert.match(world, new RegExp(`^  (private |readonly |private readonly )*${name}[!:= ]`, 'm'), `CampusWorld has no ${name} any more; capture.js reads it`)
})
test('no_tree_on_the_table_model_is_an_orange_dot', async () => {
  // The pictures of the leaves are the third image in the file.
  const glb = file(`${ar}campus-android.glb`), length = glb.readUInt32LE(12), doc = JSON.parse(glb.subarray(20, 20 + length)), start = 28 + length
  const material = doc.materials.find((m) => m.name === 'trees'), image = doc.images[doc.textures[material.pbrMetallicRoughness.baseColorTexture.index].source], view = doc.bufferViews[image.bufferView]
  const { data } = await sharp(glb.subarray(start + (view.byteOffset ?? 0), start + (view.byteOffset ?? 0) + view.byteLength)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let orange = 0
  for (let i = 0; i < data.length; i += 3) if (data[i] > 110 && data[i] > data[i + 1] * 1.6) orange++
  assert.ok(orange / (data.length / 3) < 0.004, `${(orange / data.length * 300).toFixed(2)}% of the leaves are orange`)
})
