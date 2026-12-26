// The hostels, held against the register of what satellite pictures, listings and photographs prove.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing, raise } from '../../apps/web/src/world/architecture.ts'
import * as H from '../../apps/web/src/world/hostels.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import * as S from '../../apps/web/src/world/shops.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [register, world, campus, amenities] = await Promise.all(['data/campus/building-register/hostels.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/amenities.json'].map(json))
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const of = (id) => world.buildings.find((b) => b.id === id), entry = (id) => register.buildings.find((b) => b.id === id)
const within = (x, z, b) => b.polygons.some(([o, ...h]) => insideRing(x, z, o) && !h.some((r) => insideRing(x, z, r)))
const box = (b) => { const r = b.polygons.flatMap((p) => p[0]); return [0, 1].flatMap((k) => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))]) }
const plants = []; for (let i = 0; i < forest.length; i += 6) plants.push([forest[i] / 10, forest[i + 1] / 10])
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })

test('no_hostel_name_is_invented: a proven name has two kinds of proof, and a nameless building asks a question', () => {
  for (const b of register.buildings) {
    assert.ok(b.evidence.length && b.evidence.every((e) => e.what && e.source && e.date), b.id)
    if (b.name === null) assert.ok(b.certainty !== 'proven' && (/Ask: .+\?/.test(b.note) || !b.drawn), `${b.id} has no name and no question`)
    else if (b.certainty === 'proven' && b.kind !== 'tank') assert.ok(new Set(b.evidence.map((e) => e.source)).size > 1, `${b.id} rests on one source`)
  }
})
test('every hostel building in the register is on the map, and what is not there is not drawn', () => {
  for (const b of register.buildings) assert.equal(Boolean(of(b.id)), b.drawn, b.id)
})
test('every named hostel and the laundry can be picked under Hostels, the messes and Ashwin’s under Food', () => {
  const stay = campus.places.filter((p) => p.group === 'stay')
  for (const b of register.buildings.filter((b) => b.name && b.kind !== 'tank' && b.drawn)) assert.ok((b.kind === 'mess' || /^Ashwin/.test(b.name) ? campus.places.filter((p) => p.group === 'food') : /hostel/i.test(`${b.name} ${b.kind}`) ? stay : campus.places).some((p) => p.id === b.id), `${b.name} cannot be picked`)
  for (const n of [1, 2, 3]) assert.ok(stay.some((p) => p.name === `Ladies Hostel Block ${n}`), `Block ${n}`)
})
test('ashwins_is_part_of_the_hostel: it is joined to Ladies Hostel 4 by a roof, and names it', () => {
  const shop = amenities.shopfronts.find((s) => /ashwin/i.test(s.name)), { joins } = shop, hostel = of(joins.hostel)
  assert.equal(entry(joins.hostel).name, 'Ladies Hostel 4'); assert.ok(joins.guess)
  assert.ok(within(joins.at, joins.from - 0.4, hostel), 'the covered way stops short of the hostel wall'); assert.ok(!within(joins.at, joins.from + 0.6, hostel))
  const k = sink(); S.shopfront(shop, k)
  const zs = [], p = k.solid.position; for (let i = 0; i < p.length; i += 3) if (p[i + 1] > 2.6 && Math.abs(p[i] - joins.at) < 2.5) zs.push(p[i + 2])
  assert.ok(Math.min(...zs) < joins.from + 0.3 && zs.some((z) => z > joins.from + 8 && z < joins.from + 14), 'no roof runs from the hostel to the shop')
  assert.match(campus.places.find((q) => q.id === shop.id).name, /Ladies Hostel/)
})
test('ashwins_front_follows_its_dated_photograph: red boards, blue trusses, no maker’s name, and open ground under the roof', async () => {
  const shop = amenities.shopfronts[0], k = sink(); S.shopfront(shop, k); assert.match(shop.dated, /2017/)
  assert.deepEqual(k.signs.map((s) => s.text), ["ASHWIN'S", '&', 'FOOD COURT'])
  let blue = 0; const c = k.solid.color; for (let i = 0; i < c.length; i += 3) if (c[i + 2] > c[i] * 4) blue++
  assert.ok(blue > 300 && k.solid.index.length / 3 < 9000, `${blue}`)
  const [ring] = S.shopRoom(shop.ring); assert.ok(insideRing(63, -139, ring) && !insideRing(63, -134.5, ring))
  assert.ok((await readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8')).includes('shops.shopRoom('))
})
test('no_tree_stands_in_front_of_ashwins or in its covered way', () => {
  const shop = amenities.shopfronts[0], { joins } = shop, xs = shop.ring.map((p) => p[0]), front = Math.max(...shop.ring.map((p) => p[1]))
  for (const [x, z] of plants) { assert.ok(!(x > Math.min(...xs) - 1 && x < Math.max(...xs) + 1 && z > front && z < front + 7), `plant at ${x}, ${z}`); assert.ok(!(Math.abs(x - joins.at) < 2.2 && z > joins.from && z < front), `plant in the way at ${x}, ${z}`) }
})
test('gents_hostel_9_has_its_finished_shape: a court open to the west, notches to the east, and an inner court under the open dome', () => {
  const b = of('orbit/south-block'), inn = (x, z) => within(x, z, b)
  for (const p of [[255, 319], [290, 312], [255, 362], [297, 363], [303, 345], [272, 349]]) assert.ok(inn(...p), `wall missing at ${p}`)
  for (const p of [[252, 340], [290, 325], [298, 355.6], [280, 349]]) assert.ok(!inn(...p), `court closed at ${p}`)
  assert.ok(b.floors > of('way/1435780747').floors, 'it is taller than Gents Hostel 8')
  const { at, eye } = H.hostels[b.id].atrium; assert.ok(!inn(...at) && eye[1] > eye[0] * 1.3)
  const hall = of('orbit/south-block-hall'); assert.ok(hall.floors <= 2 && box(hall)[2] > box(b)[3] - 1)
  assert.ok(plants.every(([x, z]) => !world.buildings.some((q) => q.id.startsWith('orbit/south-block') && within(x, z, q))))
})
test('the paved drive runs round Gents Hostel 9', () => {
  const paving = campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)
  for (const [x, z] of [[239.5, 325], [242, 370], [275, 395]]) assert.ok(paving.some(([o, ...h]) => insideRing(x, z, o) && !h.some((r) => insideRing(x, z, r))), `no paving at ${x}, ${z}`)
})
test('the_laundry_has_washing_on_its_lines: one tall sheet-roofed shed, as from orbit, with clothes to the east', () => {
  const b = of('way/765619665'), k = sink(); H.laundry(b.polygons[0][0], k, false)
  const [, x1] = box(b), p = k.solid.position; let top = 0, cloth = 0
  for (let i = 0; i < p.length; i += 3) { top = Math.max(top, p[i + 1]); if (p[i] > x1 + 2 && p[i + 1] > 0.6 && p[i + 1] < 2.2) cloth++ }
  assert.ok(top > 4.5 && top < 6.6, `${top}`); assert.ok(cloth > 200)
  const far = sink(); H.laundry(b.polygons[0][0], far, true); assert.ok(far.solid.index.length < k.solid.index.length / 2 && k.solid.index.length / 3 < 6000)
  for (const [x, z] of plants) assert.ok(!(x > x1 && x < 396 && z > 139 && z < 155), `plant among the washing at ${x}, ${z}`)
  for (const [x, z] of plants) assert.ok(!(x > 371 && x < 386 && z > 155 && z < 161), `plant before the laundry at ${x}, ${z}`)
})
test('the ladies’ hall has a ridged sheet roof and no tanks, as seen from orbit', () => {
  const m = new Mesher(); raise(of('way/765619677'), m, new Mesher(), [], () => 0, false)
  let sloped = 0, dark = 0; for (let i = 0; i < m.position.length; i += 3) { if (m.normal[i + 1] > 0.8 && m.normal[i + 1] < 0.995 && Math.abs(m.normal[i]) > 0.1) sloped++; if (m.color[i] < 0.012 && m.position[i + 1] > 9.5) dark++ }
  assert.ok(sloped >= 8, 'flat'); assert.equal(dark, 0)
})
test('ladies’ blocks 2 and 3 carry their names on doorways on the shared court', () => {
  const signs = []; for (const id of ['way/765619679', 'way/765619678']) raise(of(id), new Mesher(), new Mesher(), signs, () => 0, true)
  for (const n of [2, 3]) assert.equal(signs.filter((s) => s.text === `LADIES HOSTEL - ${n}`).length, 1)
})
