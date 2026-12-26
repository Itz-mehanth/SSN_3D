// Where the table-model scripts read and write, on Windows as on Linux. Everything temporary stays outside the repository.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

export const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../../..')
export const HOME = path.join(path.parse(REPO).root, 'tmp', 'ssn-mini')
export const WORK = path.resolve(process.env.MINI_WORK ?? path.join(HOME, 'work'))
export const PHASE = path.join(REPO, 'apps/web/public/world/phase-1'), OUT = path.join(REPO, 'apps/web/public/ar')
/** What the model is made from. The world can change while the model is being made, so a copy is taken first and everything reads that. */
export const SOURCES = ['world.json', 'campus.json', 'forest.bin']
export const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/** A running copy of the site: the dev server if there is one, or our own for as long as it is needed. */
export async function site() {
  const alive = async (url) => { try { return (await fetch(url, { signal: AbortSignal.timeout(4000) })).ok } catch { return false } }
  const given = process.env.MINI_SITE ?? 'http://127.0.0.1:5199'
  if (await alive(given)) return { url: given, stop() {} }
  if (process.env.MINI_SITE) throw new Error(`Nothing answers at ${given}`)
  const port = 4700 + Math.floor(Math.random() * 90), url = `http://127.0.0.1:${port}`
  const server = spawn(process.execPath, [path.join(REPO, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.join(REPO, 'apps/web'), stdio: 'ignore' })
  for (let i = 0; i < 60 && !await alive(url); i++) await new Promise((r) => setTimeout(r, 500))
  return { url, stop() { server.kill() } }
}
/** Chrome on the real graphics chip. A page being drawn never reloads because someone saved a file. */
export async function chrome(viewport, options = {}) {
  const browser = await chromium.launch({ channel: 'chrome', args: [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport, ...options })
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 300)))
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
  await page.routeWebSocket(/.*/, () => {})
  return { browser, page }
}
