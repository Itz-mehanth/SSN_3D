// Is every building real? Each one drawn on campus carries dated evidence, and docs/building-evidence.md says plainly how much of it is known.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (f) => readFile(new URL(`../../${f}`, import.meta.url), 'utf8')
test('every_building_drawn_has_dated_evidence, down to the smallest stall', async () => {
  const world = JSON.parse(await read('apps/web/public/world/phase-1/world.json')), { register } = await import('../../scripts/write-building-evidence.mjs')
  const known = new Map((await register()).map((e) => [e.id, e]))
  assert.deepEqual(world.buildings.filter((b) => !known.has(b.id)).map((b) => b.id), [])
  assert.deepEqual(world.buildings.filter((b) => !known.get(b.id).evidence.some((e) => /20\d\d/.test(e.date) && e.what && e.source)).map((b) => b.id), [])
})
test('the_evidence_list_is_written_from_the_registers and is up to date', async () => {
  const { evidenceList } = await import('../../scripts/write-building-evidence.mjs')
  assert.equal((await read('docs/building-evidence.md')).replaceAll('\r\n', '\n'), await evidenceList())
})
