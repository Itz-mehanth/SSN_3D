// Opens the live campus and writes down its geometry and a flat picture from above. See capture.js for the part that runs inside the page.
import fs from 'node:fs'
import path from 'node:path'
import { HERE, PHASE, SOURCES, WORK, chrome, site } from './places.mjs'

fs.mkdirSync(WORK, { recursive: true })
for (const f of SOURCES) fs.copyFileSync(path.join(PHASE, f), path.join(WORK, f))
const plinth = { x0: -885, z0: -440, w: 1800, h: 920, perMetre: 2.5, tile: 128 }
const { url, stop } = await site(), { browser, page } = await chrome({ width: 400, height: 300 })
try {
  await page.addInitScript(() => { localStorage.setItem('ssn-graphics', 'balanced'); localStorage.setItem('ssn-world-onboarded-v2', '1'); localStorage.setItem('ssn-notice', '9') })
  for (const f of SOURCES) await page.route(`**/world/phase-1/${f}*`, (r) => r.fulfill({ path: path.join(WORK, f) }))
  await page.goto(`${url}/?debug&weather=clear&light=day`)
  await page.waitForFunction(() => window.ssnWorld?.world && !document.querySelector('#splash'), null, { timeout: 110000 })
  const result = await page.evaluate(`(${fs.readFileSync(path.join(HERE, 'capture.js'), 'utf8').replace(/^\/\/.*\r?\n/, '')})(${JSON.stringify(plinth)})`)
  // Said here, in words, rather than as an odd error or a dry lake half a minute later.
  const missing = Object.entries({ 'the lake (a material called ssn-water…)': result.water.some((w) => w.length > 300), 'windows (a material called ssn-glass…)': Buffer.from(result.K, 'base64').includes(200), 'parked cars': result.cars.length, 'lamps': result.lamps.length, 'the houses outside': result.note.BoxGeometry }).filter(([, found]) => !found).map(([what]) => what)
  if (missing.length) throw new Error(`The live campus no longer has what capture.js looks for: ${missing.join(', ')}`)
  for (const k of ['P', 'C', 'I', 'K']) fs.writeFileSync(path.join(WORK, `${k}.bin`), Buffer.from(result[k], 'base64'))
  fs.writeFileSync(path.join(WORK, 'above.png'), Buffer.from(result.png, 'base64'))
  fs.writeFileSync(path.join(WORK, 'capture.json'), JSON.stringify({ ...plinth, size: result.size, sun: result.sun, lamps: result.lamps, water: result.water, cars: result.cars }))
  console.log(result.size, result.sun, result.lamps.length, 'lamps', result.cars.length, 'cars', result.water.length, 'sheets of water', result.note)
} finally { await browser.close(); stop() }
