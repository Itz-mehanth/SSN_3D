// Decisions taken from the college's own photographs of the gate and the Career Development Centre.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { mainGate } from '../../apps/web/src/world/landmarks.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, campus] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json')])
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const points = (m) => Array.from({ length: m.position.length / 3 }, (_, i) => m.position.slice(i * 3, i * 3 + 3))

test('nothing in the main gate stands in a lane: a bus passes on both sides of the granite plates', () => {
  const s = sink()
  mainGate([0, 0], 0, s)
  const blocking = points(s.solid).filter(([x, y]) => y > 0.6 && y < 7 && Math.abs(x) > 8 && Math.abs(x) < 15.5)
  assert.deepEqual(blocking, [])
})

test('the gate plates and island stay on the ground the walker and cars already collide with', () => {
  const s = sink()
  mainGate([0, 0], 0, s)
  const body = points(s.solid).filter(([x, y]) => y > 0.6 && y < 6.5 && Math.abs(x) < 7.5)
  assert.ok(body.length > 100)
  for (const [x, , z] of body) assert.ok(Math.abs(x) <= 7.05 && z > -4.1 && z < 13.6, `${x}, ${z}`)
})

test('the gate has the four granite plates of the photograph and its name faces the road', () => {
  const s = sink()
  mainGate([0, 0], 0, s)
  const tops = points(s.solid).filter(([x, y]) => Math.abs(y - 6.7) < 0.01 && Math.abs(x) <= 7.01)
  for (const side of [-1, 1]) for (const front of [true, false]) assert.ok(tops.some(([x, , z]) => x * side > 0 && (z > -1) === front), `${side} ${front}`)
  assert.ok(s.signs.some((sign) => sign.text === 'SHIV NADAR UNIVERSITY' && sign.yaw === 0))
})

test('the Career Development Centre carries its blue name on the set-back wall, north of one glass front', () => {
  const s = sink(), building = world.buildings.find((b) => b.style === 'cdc')
  raise(building, s.solid, s.glass, s.signs, (w) => w.length)
  assert.equal(s.signs.length, 1)
  const [sign] = s.signs, xs = building.polygons[0][0].map((p) => p[0]), glassWall = Math.min(...xs)
  assert.equal(sign.text, 'CAREER DEVELOPMENT CENTRE')
  assert.ok(Math.sin(sign.yaw) < -0.9, 'faces the fountain')
  assert.ok(sign.position[0] > glassWall + 3 && sign.position[2] < 57, `at ${sign.position}`)
  const fountain = campus.scenicSpots.find((spot) => spot.id === 'water-fountain').position
  assert.ok(fountain[0] < glassWall)
})

test('roads use photographed asphalt, centred so every shader that reads the grain keeps its brightness', async () => {
  const { channels: [grain] } = await sharp(await readFile(new URL('../../apps/web/public/world-art/asphalt.webp', import.meta.url))).stats()
  assert.ok(Math.abs(grain.mean - 127) < 4 && grain.stdev > 30, `${grain.mean} ${grain.stdev}`)
  assert.match(await readFile(new URL('../../apps/web/src/world/materials.ts', import.meta.url), 'utf8'), /ssnRelief = a\.r/)
})

test('tiled roofs vary tile by tile, and a glass front reads as one sheet, not a patchwork of rooms', async () => {
  const source = await readFile(new URL('../../apps/web/src/world/materials.ts', import.meta.url), 'utf8')
  assert.match(source, /floor\(vPattern \/ vec2\(\.24, \.33\)\)/)
  assert.match(source, /ssnRoom \*= 1\. - hall/)
  const s = sink(), plain = sink(), building = world.buildings.find((b) => b.style === 'cdc')
  raise(building, s.solid, s.glass, [], (w) => w.length)
  raise({ ...building, id: 'plain', style: 'academic' }, plain.solid, plain.glass, [], (w) => w.length)
  const blue = (m) => m.glass.color.filter((v, i) => i % 3 === 2 && v > 0.09).length
  assert.ok(blue(s) > 0 && blue(plain) === 0, 'only the curtain wall uses the hall glass')
})
