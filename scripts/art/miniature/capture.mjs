import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
const WORK = (process.env.MINI_WORK ?? '/tmp/ssn-miniature') + '/', REPO = new URL('../../../', import.meta.url).pathname
fs.mkdirSync(WORK, { recursive: true })
const port = 4700 + Math.floor(Math.random() * 90), server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: REPO + 'apps/web', stdio: 'ignore', detached: true })
await new Promise((r) => setTimeout(r, 2500))
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } })
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 300)))
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
  await page.addInitScript(() => { localStorage.setItem('ssn-graphics', 'balanced'); localStorage.setItem('ssn-world-onboarded-v2', '1'); localStorage.setItem('ssn-notice', '9') })
  await page.goto(`http://127.0.0.1:${port}/?debug&weather=clear`)
  await page.waitForFunction(() => window.ssnWorld?.world && !document.querySelector('#splash'), null, { timeout: 110000 })
  const plinth = { x0: -885, z0: -440, w: 1800, h: 920, perMetre: 2.5, tile: 128 }
  const result = await page.evaluate(`(${fs.readFileSync(new URL('capture.js', import.meta.url), 'utf8').replace(/^\/\/.*\n/, '')})(${JSON.stringify(plinth)})`)
  for (const k of ['P', 'C', 'I', 'K']) fs.writeFileSync(`${WORK}${k}.bin`, Buffer.from(result[k], 'base64'))
  fs.writeFileSync(`${WORK}above.png`, Buffer.from(result.png, 'base64'))
  fs.writeFileSync(`${WORK}capture.json`, JSON.stringify({ ...plinth, size: result.size, sun: result.sun, lamps: result.lamps }))
  console.log(result.size, result.sun, result.lamps.length, 'lamps')
} finally { await browser.close(); try { process.kill(-server.pid) } catch {} }
