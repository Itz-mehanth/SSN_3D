// Electronics and Communication Engineering: three narrow wings with tree courts between them and a block of its own behind, as in the pictures of 2025-07-31 and 2026-06-30.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'

const world = JSON.parse(await readFile(new URL('../../apps/web/public/world/phase-1/world.json', import.meta.url))), main = world.buildings.find((b) => b.id === 'way/525641243'), annexe = world.buildings.find((b) => b.id === 'way/525641243/annexe')
// Two buildings in the papers, looked at together here: they share one mapped outline.
const ece = { polygons: [...main.polygons, ...annexe.polygons], roofwork: Object.fromEntries(['masses', 'solar', 'units'].map((k) => [k, [...main.roofwork[k], ...annexe.roofwork[k]]])) }
const inside = (p) => ece.polygons.some((rings) => insideRing(p[0], p[1], rings[0]))
const area = (r) => Math.abs(r.slice(1).reduce((s, q, i) => s + r[i][0] * q[1] - q[0] * r[i][1], 0) / 2)

test('the_ece_block_is_wings_and_courts_and_not_one_slab', () => {
  assert.equal(main.polygons.length, 1); assert.equal(main.floors, 2); assert.equal(annexe.floors, 3, 'the papers give the southern annexe one floor more')
  const total = ece.polygons.reduce((s, p) => s + area(p[0]), 0); assert.ok(total > 3800 && total < 5000, `${total.toFixed(0)} m2`)
  for (const court of [[-55, 165], [-23, 170], [65, 165], [30, 180], [-5, 180], [-30, 200], [70, 195], [-20, 151], [15, 151], [40, 151]]) assert.ok(!inside(court), `a roof covers the trees at ${court}`)
  for (const wing of [[-60, 150], [-31, 165], [-50, 182], [-14, 165], [1, 165], [16, 165], [31, 152], [48, 165], [75, 148], [65, 180], [0, 195], [35, 205]]) assert.ok(inside(wing), `nothing stands at ${wing}`)
})
test('every_panel_of_ece_lies_on_a_wing', () => {
  for (const { box: [a, b, c, d] } of ece.roofwork.solar) for (const p of [[a, b], [c, b], [c, d], [a, d]]) assert.ok(inside(p), `panel corner ${p}`)
  for (const { at } of ece.roofwork.masses) assert.ok(inside(at), `tank ${at}`)
  for (const u of ece.roofwork.units ?? []) assert.ok(inside(u), `unit ${u}`)
})
