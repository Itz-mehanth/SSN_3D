// The names that float over the campus on the first screen.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { wallsReach } from '../../apps/web/src/world/architecture.ts'
import { libraryParts, towerShaft } from '../../apps/web/src/world/landmarks.ts'
import { behindWalls, othersThan } from '../../apps/web/src/sight.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../apps/web/public/world/phase-1/${file}`, import.meta.url), 'utf8'))
const [world, campus] = await Promise.all([json('world.json'), json('campus.json')])
const library = campus.scenicSpots.find((s) => s.id === 'central-library').position
const walls = [...world.buildings, ...libraryParts(library)].map((b) => ({ ring: b.polygons[0][0], top: wallsReach(b) })), place = (id) => campus.places.find((p) => p.id === id)
const hidden = (eye, id, height = 16) => { const { position } = place(id); return behindWalls(eye, [position[0], height, position[1]], othersThan(position, walls)) }

test('a name behind a building is hidden, and the name of the building itself is not', () => {
  // Beside the fountain at about roof height, looking east: the Career Development Centre fills the view.
  const eye = [-52, 9, 60]
  for (const id of ['node/5147015167', 'main-entrance', 'cse-parking', 'open-air-theatre']) assert.ok(hidden(eye, id, 6), `${id} shows through the Career Development Centre`)
  assert.ok(!hidden(eye, 'way/1435780748')); assert.ok(!hidden(eye, 'water-fountain', 7))
  // From high up, looking down over the roofs, nothing is in the way.
  for (const { id } of campus.places.filter((p) => p.group === 'main')) assert.ok(!hidden([200, 700, 500], id), id)
})

test('a line of sight that only grazes over a roof is free, and one that dips below it is not', () => {
  const box = [{ ring: [[10, -5], [20, -5], [20, 5], [10, 5]], top: 12 }]
  assert.ok(!behindWalls([0, 13, 0], [40, 13, 0], box)); assert.ok(behindWalls([0, 11, 0], [40, 11, 0], box))
  assert.ok(behindWalls([0, 20, 0], [40, 0, 0], box), 'it comes down through the far wall')
  assert.ok(!behindWalls([0, 5, 0], [9, 5, 0], box), 'the building is further away than the point')
  assert.ok(!behindWalls([0, 5, 20], [40, 5, 20], box), 'the building is off to the side')
})

test('Rishabhs and Ashwins are listed with the landmarks as well as with the food, and both auditoriums say which they are', () => {
  for (const [id, name] of [['detected/1062b44d-06cb', 'Rishabhs'], ['detected/9311d0e8-b5dc', 'Ashwins']]) assert.deepEqual([place(id).name, place(id).group, place(id).also], [name, 'food', ['main']])
  for (const key of ['short', 'name']) { assert.equal(place('node/5147015167')[key], 'Main Auditorium'); assert.equal(place('way/765612838')[key], 'Mini Auditorium') }
  for (const { also = [] } of campus.places) for (const id of also) assert.ok(campus.placeGroups.some((g) => g.id === id))
})

test('a marker may shorten the name of a place, but never calls it something else', async () => {
  const words = (t) => t.toLowerCase().replaceAll("'", '').match(/[a-z0-9]+/g), spoken = { pg: 'postgraduate' }
  for (const { id, short, name } of campus.places) {
    const full = words(name), initials = full.filter((w) => w !== 'and' && w !== 'of').map((w) => w[0]).join('')
    for (const w of words(short)) assert.ok(full.some((f) => f.startsWith(w) || f.startsWith(spoken[w] ?? w)) || initials.includes(w), `${id}: "${short}" is not in "${name}"`)
  }
  assert.equal(new Set(campus.places.map((p) => p.short.toLowerCase())).size, campus.places.length)
  assert.equal(place('water-fountain').short, 'Fountain'); assert.equal(place('way/1435780748').short, 'CDC'); assert.equal(place('vinayakar-temple').short, 'Temple')
  const landing = await readFile(new URL('../../apps/web/src/landing.tsx', import.meta.url), 'utf8')
  assert.match(landing, /button\.textContent = place\.short/); assert.match(landing, /<h1>\{focus \? focus\.name/); assert.match(landing, /onSelect\(place\)\}>\{place\.short\}</)
})

test('the clock tower hides the names behind it, but not its own or those beside it', () => {
  const at = campus.scenicSpots.find((s) => s.id === 'clock-tower').position, tower = [towerShaft(at)], eye = [at[0] + 60, 14, at[1]]
  assert.ok(behindWalls(eye, [at[0] - 80, 8, at[1]], tower)); assert.ok(!behindWalls(eye, [at[0] - 80, 8, at[1] + 20], tower))
  assert.equal(othersThan(at, tower).length, 0, 'the tower hides its own name')
})
