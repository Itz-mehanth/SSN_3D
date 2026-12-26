import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { stampVehicle } from '../../apps/web/src/life/touching.ts'

const root = new URL('../../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8')
const sources = readdirSync(new URL('apps/web/src/', root), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).map((f) => f.replaceAll('\\', '/'))

test('everyone on the campus is one of the people the project started with, and no sculpted or Humanoit figure is loaded', () => {
  for (const gone of ['apps/web/public/characters/figures', 'assets/source/sculta/characters', 'apps/web/src/figure.ts']) assert.ok(!existsSync(new URL(gone, root)), gone)
  for (const file of sources) assert.doesNotMatch(read(`apps/web/src/${file}`), /characters\/figures|humanoit|makeFigure|lookFor\(/i, file)
})
test('passers-by and auto drivers wear the same body as the player', () => {
  for (const file of ['player-character.tsx', 'campus-scene.tsx', 'life/traffic-view.tsx']) assert.match(read(`apps/web/src/${file}`), /kenney/, file)
  assert.match(read('apps/web/src/campus-scene.tsx'), /models\/character-medium\.glb/)
  assert.match(read('apps/web/src/life/traffic-view.tsx'), /models\/character-medium\.glb/)
})
test('every wheel has a dark patch where it touches the ground', () => {
  for (const ride of ['hatch', 'auto', 'bus']) { const all = []; stampVehicle((...a) => all.push(a), { x: 5, z: 5, yaw: 0.7 }, ride, () => 0.17); assert.ok(all.length >= (ride === 'auto' ? 4 : 5), `${ride} ${all.length}`); assert.ok(all.every((s) => Math.hypot(s[0] - 5, s[2] - 5) < 6)) }
})
