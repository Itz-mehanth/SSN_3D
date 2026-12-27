// What this public repository leaves out on purpose. See docs/SAFETY.md, "What the campus model leaves out".
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url), json = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'))

test('hostel walls, gates and entry checks, and the plants that run the campus, are not mapped', () => {
  const kept = ['data/campus/boundaries.json', 'data/campus/utilities.json', 'data/campus/places.json', 'data/campus/amenities.json', 'data/campus/canteen-and-courts.json', 'data/campus/orbit-survey.json', 'data/campus/building-register/hostels.json', 'data/campus/building-register/north-east.json', 'data/campus/building-register/west-centre.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json']
  for (const path of kept) assert.doesNotMatch(readFileSync(new URL(path, root), 'utf8'), /biometric|finger|warden|sewage treatment|substation|"(ladies|gents|gents-office)\/|power-plant|electric-yard|water-works/i, path)
  const { leftOut } = json('data/campus/world-extras.json'), { buildings } = json('apps/web/public/world/phase-1/world.json')
  assert.deepEqual(buildings.filter((b) => leftOut.includes(b.id)).map((b) => b.id), [])
})
test('the college papers, with their names and phone numbers, are not in the repository', () => {
  assert.ok(!existsSync(new URL('references/official-papers', root)))
  let files
  try { files = execFileSync('git', ['ls-files'], { cwd: fileURLToPath(root), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n') } catch { return }
  assert.deepEqual(files.filter((f) => /\.(pdf|docx?|xlsx?|kml)$/i.test(f)), [])
})
