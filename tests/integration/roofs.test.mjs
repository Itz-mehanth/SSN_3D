import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { hostelOf, laundryId } from '../../apps/web/src/world/hostels.ts'
import { managementIds } from '../../apps/web/src/world/management.ts'
import { Mesher, rgb, Surf } from '../../apps/web/src/world/mesher.ts'

const read = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const world = await read('apps/web/public/world/phase-1/world.json'), { roofs } = await read('data/campus/roofs.json')
const { amenities } = world
/** Drawn by hand elsewhere, so `raise` never sees them. */
const byHand = new Set([...amenities.shopfronts.map((s) => s.id), ...amenities.stands.map((s) => s.id), laundryId])
const plain = world.buildings.filter((b) => !byHand.has(b.id) && !hostelOf(b.id) && !['stall', 'food', 'kiosk'].includes(b.style))
/** Buildings whose terrace this file is about; the auditorium, sports hall and open tanks close their own roofs. */
const flat = plain.filter((b) => !managementIds.includes(b.id) && !['auditorium', 'sports', 'tank'].includes(b.style))
const library = { 'library-hall': [[[0, 90], [20, 90], [20, 105], [0, 105], [0, 90]]], 'library-stack': [[[20, 87], [42, 87], [42, 121], [20, 121], [20, 87]]] }

const inside = (x, z, ring) => { let hit = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }
const within = (x, z, polygons) => polygons.some(([outer, ...holes]) => inside(x, z, outer) && !holes.some((h) => inside(x, z, h)))
const toWall = (x, z, polygons) => Math.min(...polygons.flat().flatMap((ring) => ring.slice(1).map((b, i) => { const a = ring[i], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(a[0] + t * (b[0] - a[0]) - x, a[1] + t * (b[1] - a[1]) - z) })))
const patches = (r) => [...r.masses, ...r.solar.map((s) => s.box ? { at: [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2], size: [s.box[2] - s.box[0], s.box[3] - s.box[1]] } : s), ...r.sheets ?? [], ...r.openings ?? []]
const spots = (r) => [...r.units, ...r.heaters ?? []]
const local = (p, x, z) => { const c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0), dx = x - p.at[0], dz = z - p.at[1]; return [dx * c - dz * s, dx * s + dz * c] }
const covers = (p, x, z, pad) => { const [lx, lz] = local(p, x, z); return Math.abs(lx) <= p.size[0] / 2 + pad && Math.abs(lz) <= p.size[1] / 2 + pad }
const draw = (b, simple) => { const solid = new Mesher(), glass = new Mesher(); raise(b, solid, glass, [], (w) => w.length, simple); return { solid, glass } }
/** Everything drawn above the terrace and clear of the parapets. */
const standing = (b, { solid }) => {
  const storey = { hostel: 3.25, tile: 3.2, admin: 4.2 }[b.style] ?? 3.75, top = 0.17 + storey * b.floors + 0.03, p = solid.position, out = []
  for (let i = 0; i < p.length; i += 3) if (p[i + 1] > top && toWall(p[i], p[i + 2], b.polygons) > 0.55 && within(p[i], p[i + 2], b.polygons)) out.push([p[i], p[i + 1], p[i + 2], i / 3])
  return out
}

test('every_raised_building_has_a_roof_read_from_a_dated_picture', () => {
  assert.ok(plain.length > 70)
  for (const id of [...plain.map((b) => b.id), ...Object.keys(library)]) {
    const r = roofs[id]; assert.ok(r, `${id} has no roof entry`)
    assert.match(r.source, /picture 20\d\d-\d\d-\d\d/, id); assert.ok(['clear', 'partly', 'hidden'].includes(r.seen), id)
    for (const key of ['masses', 'solar', 'units']) assert.ok(Array.isArray(r[key]), `${id} ${key}`)
    if (r.seen === 'hidden') assert.equal(patches(r).length + spots(r).length, 0, `${id} is hidden, yet something stands on it`)
    if (r.masses.length) assert.ok(r.estimated?.length, `${id}: heights cannot be read from above, so they are estimates`)
  }
  const known = new Set([...world.buildings.map((b) => b.id), ...Object.keys(library)]); for (const id of Object.keys(roofs)) { assert.ok(known.has(id), `${id} is no building`); assert.ok(!hostelOf(id), `${id} has its roof in hostels.ts`) }
})

test('everything_on_a_roof_lies_inside_its_own_outline', () => {
  for (const [id, r] of Object.entries(roofs)) {
    const polygons = library[id] ? [library[id]] : world.buildings.find((b) => b.id === id).polygons
    for (const p of patches(r)) for (const i of [-1, 0, 1]) for (const k of [-1, 0, 1]) {
      const c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0), lx = i * p.size[0] / 2, lz = k * p.size[1] / 2, x = p.at[0] + lx * c + lz * s, z = p.at[1] - lx * s + lz * c
      assert.ok(within(x, z, polygons), `${id}: a patch at ${p.at} leaves its roof`)
    }
    for (const [x, z] of spots(r)) assert.ok(within(x, z, polygons) && toWall(x, z, polygons) > 0.5, `${id}: a unit at ${x}, ${z}`)
  }
})

test('no_roof_piece_is_drawn_twice: the roof lights listed with the amenities are not in the roof list too', () => {
  for (const light of amenities.skylights) for (const [x, z] of light.at) for (const p of patches(roofs[light.on])) {
    const gap = Math.max(Math.abs(p.at[0] - x) - (p.size[0] + light.size[0]) / 2, Math.abs(p.at[1] - z) - (p.size[1] + light.size[1]) / 2)
    assert.ok(gap > -0.6, `${light.on}: ${p.at} lies over the roof light at ${x}, ${z}`)
  }
})

test('nothing_stands_on_a_roof_that_no_picture_shows', () => {
  for (const b of flat) {
    assert.deepEqual(b.roofwork, roofs[b.id], `${b.id} is not built from its roof entry`)
    for (const simple of [true, false]) {
      assert.equal(standing(b, draw({ ...b, roofwork: undefined }, simple)).length, 0, `${b.id} invents things on a roof without an entry`)
      const work = patches(b.roofwork), marks = spots(b.roofwork)
      for (const [x, y, z] of standing(b, draw(b, simple))) assert.ok(work.some((p) => covers(p, x, z, 0.5)) || marks.some((m) => Math.hypot(m[0] - x, m[1] - z) < 2.4) || (b.roofwork.lines ?? []).some((l) => toWall(x, z, [[l]]) < 0.3), `${b.id}: something at ${[x, y, z].map((v) => v.toFixed(1))} is on no picture`)
    }
  }
})

test('what_the_pictures_show_is_drawn, each piece in its place', () => {
  for (const b of flat) {
    const { solid } = draw(b, true), p = solid.position, base = 3
    for (const piece of patches(b.roofwork)) { let n = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 1] > base && covers(piece, p[i], p[i + 2], 0.05)) n++; assert.ok(n >= 4, `${b.id}: nothing drawn at ${piece.at}`) }
  }
})

test('near_and_far_roofs_agree: the same panels in both, and no roof changes a window', () => {
  const panels = ({ solid }) => solid.surf.flatMap((s, i) => s === Surf.solar ? [solid.position.slice(i * 3, i * 3 + 3).map((v) => v.toFixed(2)).join()] : []).sort()
  const high = (b, m) => Math.max(0, ...standing(b, m).map((v) => v[1]))
  for (const b of flat) {
    const near = draw(b, false), far = draw(b, true)
    assert.deepEqual(panels(near), panels(far), b.id); assert.ok(panels(far).length >= b.roofwork.solar.length * 4, b.id)
    if (b.roofwork.masses.some((m) => !m.tank)) assert.ok(Math.abs(high(b, near) - high(b, far)) < 0.6, b.id)
    for (const [simple, whole] of [[true, far], [false, near]]) { const bare = draw({ ...b, roofwork: undefined }, simple); assert.deepEqual(bare.glass.position, whole.glass.position, `${b.id}: the roof moved a window`); assert.deepEqual(bare.glass.color, whole.glass.color, `${b.id}: the roof relit a window`) }
  }
})

test('a_front_carries_a_frame_over_its_parapet_only_where_one_was_photographed, and then near and far', () => {
  const crown = (b, simple) => { const { solid } = draw({ ...b, roofwork: undefined }, simple), ys = solid.position.filter((_, i) => i % 3 === 1); return Math.max(...ys) - (0.17 + 3.75 * b.floors) }
  for (const b of flat.filter((q) => q.style === 'academic')) for (const simple of [true, false]) assert.equal(crown(b, simple) > 2, ['relation/19682650', 'relation/19682649'].includes(b.id), `${b.id} ${simple ? 'far' : 'near'}`)
})

test('the_auditorium_roof_has_no_tank_and_no_machines: the picture of 2026 shows an empty red terrace beside the hall', () => {
  const b = plain.find((q) => q.style === 'auditorium'), black = rgb('#17181a').map((v) => v.toFixed(4)).join()
  for (const simple of [true, false]) { const { solid } = draw(b, simple), c = solid.color; for (let i = 0; i < c.length; i += 3) if (solid.position[i + 1] > 8.4) assert.notEqual([c[i], c[i + 1], c[i + 2]].map((v) => v.toFixed(4)).join(), black, 'a black tank or grille stands on the roof') }
})
