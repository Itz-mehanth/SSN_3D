import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { makeDriveArea, makeWalkArea } from '../../apps/web/src/drive-model.ts'
import { crossing, footprint, furnish, Ground, planStreet, solidPosts } from '../../apps/web/src/world/furniture.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const file = (path) => readFileSync(new URL(`../../${path}`, import.meta.url)), json = (path) => JSON.parse(file(path))
const data = json('apps/web/public/world/phase-1/campus.json'), world = json('apps/web/public/world/phase-1/world.json'), rules = json('data/campus/street-furniture.json')
const packed = file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
const { pieces, crossings, ground } = planStreet({ data, world, forest }, rules)
const of = (...kinds) => pieces.filter((p) => kinds.includes(p.kind)), flat = ['manhole', 'grating'], tower = data.scenicSpots.find((s) => s.id === 'clock-tower').position
/** Nine points of the ground a piece covers. */
const under = (p) => { const [w, d] = footprint[p.kind], c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => [p.x + i * w * c + k * d * s, p.z - i * w * s + k * d * c])) }
const ahead = (p, d) => [p.x + Math.sin(p.yaw) * d, p.z + Math.cos(p.yaw) * d]
const draw = (p, low = false) => { const m = new Mesher(), words = []; furnish(m, p, words, low); return { m, words } }
const heights = (m) => m.position.filter((_, i) => i % 3 === 1)

test('the check knows the old mistakes: benches in the middle of the red walk, lamps in the avenue', () => {
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + 0.26; assert.ok(ground.hard(tower[0] + Math.cos(a) * 29.8, tower[1] + Math.sin(a) * 29.8)) }
  // The old rule put path lamps 1.95 m from the mapped line, however wide the paving really was there.
  let wrong = 0
  for (const [[ax, az], [bx, bz]] of ['way/765659604', 'way/765659605'].flatMap((id) => data.routes.find((r) => r.id === id).lines[0].slice(1).map((b, i, line) => [i ? line[i - 1] : data.routes.find((r) => r.id === id).lines[0][0], b]))) {
    const l = Math.hypot(bx - ax, bz - az)
    for (let s = 9; s < l; s += 19) for (const o of [-1.95, 1.95]) if (ground.hard(ax + (bx - ax) * s / l - (bz - az) / l * o, az + (bz - az) * s / l + (bx - ax) / l * o)) wrong++
  }
  assert.ok(wrong >= 8, `${wrong}`)
})

test('no_lamp_stands_on_paving, and neither does anything else a person would walk into', () => {
  for (const p of pieces) if (p.kind !== 'bollard' && !flat.includes(p.kind)) for (const [x, z] of under(p)) assert.ok(!ground.hard(x, z), `${p.id} stands on paving at ${x.toFixed(1)}, ${z.toFixed(1)}`)
})

test('nothing_stands_inside_a_building, a plant, a pitch or a median', () => {
  for (const p of pieces) {
    if (flat.includes(p.kind)) { assert.ok(ground.hard(p.x, p.z), `${p.id} is not on paving`); continue }
    for (const [x, z] of under(p)) {
      assert.ok(ground.building.clear(x, z, 0.3), `${p.id} is in a wall`)
      assert.ok(p.id.startsWith('lamp:centre:') || !ground.kept.inside(x, z), `${p.id} is on a pitch or a median`)
      if (p.kind !== 'bollard') assert.ok(!ground.planted(x, z, 0), `${p.id} is in a plant`)
    }
  }
})

test('a_bench_never_faces_away_from_its_path', () => {
  const benches = of('bench')
  assert.ok(benches.length >= 24, `${benches.length} benches`)
  for (const p of benches) {
    assert.ok([0.6, 0.8, 1, 1.3, 1.6, 1.9].some((d) => ground.hard(...ahead(p, d))), `${p.id} has no paving at its feet`)
    assert.ok(!ground.hard(...ahead(p, -0.9)), `${p.id} has its back to a path`)
  }
  // Students say there are none round the clock tower.
  assert.deepEqual(benches.filter((p) => Math.hypot(p.x - tower[0], p.z - tower[1]) < 42).map((p) => p.id), [])
})

test('the back of a bench is behind the sitter, and the seat is at sitting height', () => {
  const { m } = draw({ id: 'b', kind: 'bench', x: 0, z: 0, yaw: 0 }), slats = [], y = heights(m)
  for (let i = 0; i < m.surf.length; i++) if (m.surf[i] === Surf.wood) slats.push(m.position.slice(i * 3, i * 3 + 3))
  const seat = slats.filter((p) => p[1] < 0.68), back = slats.filter((p) => p[1] > 0.72), mean = (list, k) => list.reduce((s, p) => s + p[k], 0) / list.length
  const top = Math.max(...seat.map((p) => p[1])) - 0.21
  assert.ok(top > 0.41 && top < 0.48, `seat at ${top.toFixed(2)} m`)
  assert.ok(Math.abs(Math.max(...slats.map((p) => p[0])) * 2 - 1.5) < 0.02)
  assert.ok(mean(back, 2) < mean(seat, 2) - 0.2)
  assert.ok(Math.max(...y) < 1.2)
})

test('everything meets the ground: nothing hovers and nothing is buried', () => {
  for (const p of pieces) { const y = heights(draw(p).m), low = y.reduce((a, b) => Math.min(a, b), 9); assert.ok(flat.includes(p.kind) ? low > 0.195 && low < 0.215 : low <= 0.201 && low > (p.kind === 'chamber' ? 0.04 : 0.05), `${p.id} starts at ${low.toFixed(3)}`) }
})

test('things people use are never behind a hedge', () => {
  for (const p of of('bench', 'bins', 'water', 'cycles', 'hydrant')) for (let d = 0; d < 3 && !ground.hard(...ahead(p, d)); d += 0.2) assert.ok(!ground.planted(...ahead(p, d), 0), `${p.id} cannot be reached`)
})

test('every road has lamps, and their light hangs where the night map paints it', () => {
  const lamps = of('lamp')
  assert.ok(lamps.length > 260)
  for (const tall of [true, false]) for (const low of [true, false]) {
    const { m } = draw({ id: 'l', kind: 'lamp', x: 0, z: 0, yaw: 0, tall }, low), lit = []
    for (let i = 0; i < m.surf.length; i++) if (m.surf[i] === Surf.glow) lit.push(m.position.slice(i * 3, i * 3 + 3))
    const at = [0, 1, 2].map((k) => lit.reduce((s, p) => s + p[k], 0) / lit.length), want = tall ? [1.5, 8.2, 0] : [0, 3.4, 0]
    assert.ok(Math.hypot(...at.map((v, k) => v - want[k])) < 0.25, `light at ${at.map((v) => v.toFixed(2))}`)
  }
  // The arm of a street light reaches over the road it stands beside.
  for (const p of lamps.filter((l) => l.tall)) assert.ok([1.5, 3, 5, 7].some((d) => ground.road.inside(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d)), `${p.id} lights a lawn`)
  for (const p of lamps) assert.ok(!lamps.some((q) => q !== p && Math.hypot(p.x - q.x, p.z - q.z) < 6.9), `${p.id} stands beside another lamp`)
})

test('sign text only uses names in the campus data, and fingers point at the place', () => {
  const names = new Set([...data.scenicSpots, ...data.landmarks, data.landscape.park, ...world.buildings.filter((b) => b.name)].map((p) => p.name.toUpperCase()))
  for (const s of data.landscape.corridorProps.signs) names.add(s.label)
  const words = pieces.flatMap((p) => draw(p).words)
  assert.ok(words.length > 60)
  for (const { text } of words) { assert.ok(names.has(text.toUpperCase()), text); assert.ok(!/[-–—]|\p{Extended_Pictographic}/u.test(text), text) }
  assert.equal(of('signpost').length, rules.signposts.length); assert.equal(of('nameboard').length, 2)
  for (const post of of('signpost')) {
    const { m } = draw(post, true); let far = [0, 0, 0]
    // The first finger is the top one: its tip is the furthest point at that height.
    for (let i = 0; i < m.position.length; i += 3) { const d = Math.hypot(m.position[i] - post.x, m.position[i + 2] - post.z); if (Math.abs(m.position[i + 1] - 2.69) < 0.11 && d > far[2]) far = [m.position[i] - post.x, m.position[i + 2] - post.z, d] }
    const f = post.fingers[0], l = Math.hypot(f.x - post.x, f.z - post.z)
    assert.ok((far[0] * (f.x - post.x) + far[1] * (f.z - post.z)) / far[2] / l > 0.99, post.id)
  }
})

test('zebra crossings run from kerb to kerb where a path meets a road', () => {
  const zebras = crossings.filter((c) => c.kind === 'zebra')
  assert.ok(zebras.length >= 5 && crossings.length - zebras.length >= 8)
  for (const c of crossings) for (const [from, to] of c.spans) {
    for (let o = from + 0.2; o < to; o += 0.4) assert.ok(ground.road.inside(c.x - c.uz * o, c.z + c.ux * o), `${c.id} leaves the road`)
    assert.ok(to - from > 3, `${c.id} is too short`)
  }
  // The library walk ends at the road past the hostels and has to cross that one, not the road that carries on beyond it.
  const hostels = zebras.find((c) => c.id === 'crossing:way/384463572:1')
  assert.ok(Math.abs(hostels.uz) > 0.9, 'the crossing is painted on the wrong road')
  for (const a of crossings) for (const b of crossings) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) > 6)
})

test('bollards keep vehicles out but let people through', () => {
  const list = of('bollard')
  assert.ok(list.length >= 10)
  for (const p of list) {
    assert.ok(!ground.road.inside(p.x, p.z), `${p.id} is on a road`)
    for (const q of list) assert.ok(p === q || Math.hypot(p.x - q.x, p.z - q.z) > 1.2, `${p.id} leaves no way through`)
  }
})

test('solid posts never close a path or a road', () => {
  const posts = solidPosts(pieces), edge = data.boundary.ring, walk = makeWalkArea(edge, posts), free = makeWalkArea(edge, []), drive = makeDriveArea(edge, posts), open = makeDriveArea(edge, [])
  assert.ok(posts.length > 260 && posts.every(([ring]) => ring.length === 5 && ring.every((p) => p.length === 2)))
  for (const r of data.routes) for (const line of r.lines) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az)
    for (let s = 0; s < l; s += 1) {
      const x = ax + (bx - ax) * s / l, z = az + (bz - az) * s / l
      assert.ok(walk(x, z) || !free(x, z), `${r.id} is closed to walkers at ${x.toFixed(1)}, ${z.toFixed(1)}`)
      if (r.kind === 'road') for (const o of [-1, 0, 1]) { const pose = { x: x + Math.cos(yaw) * o, z: z - Math.sin(yaw) * o, yaw }; assert.ok(drive(pose) || !open(pose), `${r.id} is closed to cars`) }
    }
  }
})

test('the street keeps to its triangle budget, and phones draw far less', () => {
  const count = (low) => { const m = new Mesher(); for (const p of pieces) furnish(m, p, [], low); for (const c of crossings) crossing(m, c); return m.index.length / 3 }
  assert.ok(count(false) < 180000, `${count(false)}`); assert.ok(count(true) < 50000, `${count(true)}`)
})

test('every piece keeps one name of its own, the same on every visit', () => {
  assert.equal(new Set([...pieces, ...crossings].map((p) => p.id)).size, pieces.length + crossings.length)
  assert.deepEqual(planStreet({ data, world, forest }, rules).pieces, pieces)
  assert.match(rules.note, /estimate/)
  assert.ok(new Ground({ data, world, forest }).hard(33.7, -59.9))
})

test('the_avenue_to_the_clock_tower_has_its_lamps_down_the_middle, as the student said', () => {
  const beds = data.landscape.park.medians.map(([ring]) => ring), centre = pieces.filter((p) => p.id.startsWith('lamp:centre:'))
  const mid = (ring, x) => { const z = ring.slice(1).flatMap((b, i) => { const a = ring[i]; return (a[0] > x) !== (b[0] > x) ? [a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])] : [] }); return z.length === 2 ? (z[0] + z[1]) / 2 : NaN }
  assert.ok(centre.length >= 6, `${centre.length} lamps in the middle`)
  for (const p of centre) assert.ok(beds.some((ring) => Math.abs(mid(ring, p.x) - p.z) < 0.3), `${p.id} is off the middle`)
})

test('park_lamps_are_slim_pale_posts, as in the photographs, never black lanterns', () => {
  for (const low of [true, false]) {
    const { m } = draw({ id: 'l', kind: 'lamp', x: 0, z: 0, yaw: 0, tall: false }, low); let wide = 0, dark = 1
    for (let i = 0; i < m.surf.length; i++) if (m.position[i * 3 + 1] > 0.3 && m.surf[i] !== Surf.glow) { if (m.position[i * 3 + 1] < 3.1) wide = Math.max(wide, Math.hypot(m.position[i * 3], m.position[i * 3 + 2])); dark = Math.min(dark, m.color[i * 3]) }
    assert.ok(wide < 0.08, `the post is ${wide} m thick`); assert.ok(dark > 0.2, `a colour of ${dark}`)
  }
})
