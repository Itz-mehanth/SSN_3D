import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = async (path) => JSON.parse(await readFile(new URL(`../../${path}`, import.meta.url), 'utf8'))
const [register, world, campus, amenities] = await Promise.all(['data/campus/building-register/north-east.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/amenities.json'].map(read))
const entry = new Map(register.buildings.map((b) => [b.id, b])), drawn = new Map(world.buildings.map((b) => [b.id, b]))
const middle = (b) => { const ring = b.polygons[0][0], of = (i) => { const v = ring.map((p) => p[i]); return (Math.min(...v) + Math.max(...v)) / 2 }; return [of(0), of(1)] }
const near = (id, x, z, m) => { assert.ok(drawn.has(id), `${id} is not drawn`); const [a, b] = middle(drawn.get(id)); assert.ok(Math.hypot(a - x, b - z) < m, `${id} stands at ${a.toFixed(0)},${b.toFixed(0)}`) }
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }

test('every building of the north-east is in the register', () => {
  const missing = world.buildings.filter((b) => {
    const [x, z] = middle(b)
    // The ladies hostels end at x 160; the auditorium, schools, staff homes and gate side lie east of that.
    return (x > 160 && z < -60) || (x > 640 && z < 115)
  }).filter((b) => !entry.has(b.id)).map((b) => b.id)
  assert.deepEqual(missing, [])
})

test('the register is honest: a name has evidence, a missing name has a question', () => {
  assert.equal(entry.size, register.buildings.length)
  for (const b of register.buildings) {
    assert.ok(['proven', 'likely', 'unknown'].includes(b.certainty) && b.kind && b.evidence.length, b.id)
    for (const e of b.evidence) assert.ok(e.what && e.source && e.date, b.id)
    if (b.name) assert.notEqual(b.certainty, 'unknown', b.id)
    else if (b.certainty !== 'proven') assert.match(b.question ?? '', /\?$/, `${b.id} has neither a name nor a question`)
    if (b.name === 'Staff Quarters') assert.match(b.note, /unknown\)/, b.id)
    assert.equal(drawn.has(b.id), b.drawn, b.id)
  }
})

test('every proven name in the north-east can be picked as a place', () => {
  const names = new Set(campus.places.map((p) => p.name.toLowerCase()))
  for (const b of register.buildings) if (b.name && b.certainty === 'proven' && b.kind !== 'auditorium') assert.ok(names.has(b.name.toLowerCase()), b.name)
  assert.ok(campus.places.some((p) => p.id === 'node/5147015167'), 'the auditorium')
  assert.ok(campus.places.some((p) => p.name === 'Staff Quarters Houses'))
})

test('the staff towers stand where the satellite shows them', () => {
  near('way/1441886124', 478.5, -212, 3)
  near('orbit/staff-block-c', 399, -186, 3)
  near('orbit/staff-houses-north', 613, -354, 4)
})

test('no road runs through a building of the north-east', () => {
  for (const b of register.buildings.filter((b) => b.drawn && drawn.has(b.id))) for (const route of campus.routes.filter((r) => r.kind === 'road')) for (const line of route.lines) for (let i = 1; i < line.length; i++) {
    const [a, c] = [line[i - 1], line[i]], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]))
    for (let k = 0; k <= n; k++) { const t = n ? k / n : 0; for (const [ring] of drawn.get(b.id).polygons) assert.ok(!inside([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t], ring), `${route.id} runs through ${b.id}`) }
  }
})

test('what was taken away in the north-east stays gone', () => {
  for (const id of [...register.buildings.filter((b) => b.action === 'removed').map((b) => b.id), ...Object.keys(amenities.removed)]) assert.ok(!drawn.has(id), id)
  // The drivers' shed came back: the site plan and the picture of June 2026 show it.
  assert.ok(!('way/765619670' in amenities.removed) && drawn.has('way/765619670'))
})
