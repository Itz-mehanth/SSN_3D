// The owner, 2026-12-26: the site opens at the visitor's own time of day, and there is a dawn as well.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { firstLight, nextLight, timeNames, times } from '../../apps/web/src/world/clock.ts'
import { rigs } from '../../apps/web/src/world/sky.ts'

const at = (h, m = 0) => new Date(2026, 11, 26, h, m), text = (f) => readFile(new URL(`../../${f}`, import.meta.url), 'utf8')
test('the_site_opens_at_the_visitors_own_time_of_day', async () => {
  for (const [h, want] of [[0, 'night'], [4, 'night'], [5, 'dawn'], [6, 'dawn'], [7, 'day'], [12, 'day'], [16, 'day'], [17, 'sunset'], [18, 'sunset'], [19, 'night'], [23, 'night']]) assert.equal(firstLight(at(h, 30), ''), want, `${h}:30`)
  assert.match(await text('apps/web/src/campus.tsx'), /useState<Lighting>\(\(\)=>firstLight\(new Date\(\),window\.location\.search\)\)/)
})
test('a_time_named_in_the_address_wins_and_nonsense_is_ignored', () => {
  for (const t of times) assert.equal(firstLight(at(12), `?light=${t}`), t)
  assert.equal(firstLight(at(23), '?light=noon'), 'night')
})
test('there_are_four_times_of_day_that_follow_each_other, and both menus offer all of them', async () => {
  assert.deepEqual(times.map((t) => timeNames[t]), ['Dawn', 'Morning', 'Dusk', 'Night'])
  let t = 'dawn'; const seen = []; for (let i = 0; i < 4; i++) { seen.push(t); t = nextLight(t) } assert.deepEqual(seen, [...times]); assert.equal(t, 'dawn')
  for (const f of ['apps/web/src/landing.tsx', 'apps/web/src/menu.tsx']) assert.match(await text(f), /times\.map/)
})
test('dawn_is_a_low_sun_in_the_east, and dusk one in the west', () => {
  assert.ok(rigs.dawn.sun.x > 0.7 && rigs.sunset.sun.x < -0.7); assert.ok(rigs.dawn.sun.y > 0.15 && rigs.dawn.sun.y < 0.35); assert.ok(rigs.dawn.sunIntensity < rigs.day.sunIntensity && rigs.dawn.night < 0.4)
})
test('pictures_made_by_scripts_never_depend_on_the_hour_they_are_made', async () => {
  for (const f of ['scripts/art/miniature/capture.mjs', 'scripts/capture-reference-pilot.mjs', 'scripts/scene-shots.mjs']) assert.match(await text(f), /light=/, f)
})
