// Photographs fixed views of the running site, for comparing one version with the next.
// node scripts/scene-shots.mjs <output folder> [view,view] [quality] [address]
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [out = 'reports/scene-shots', only = '', quality = 'ultra', site = 'http://127.0.0.1:5199'] = process.argv.slice(2)
/** x, y, z of the eye, then what it looks at. */
const views = {
  tower: [[92, 3, -52], [33, 13, -60]], fountain: [[-62, 3, 86], [-28, 4, 58]], academic: [[-6, 2, 70], [50, 9, 66]], library: [[44, 2.2, 146], [21, 4, 100]],
  gate: [[846, 3, 70], [792, 6, 50]], avenue: [[206, 2, -33], [120, 6, -46]], aerial: [[300, 150, 150], [6, 4, -34]], far: [[520, 260, 420], [0, 0, 0]], outside: [[620, 90, 330], [980, 0, 420]],
  houses: [[640, 40, -150], [600, 4, -280]], staff: [[340, 45, -170], [420, 6, -240]], benches: [[70, 2.6, -36], [52, 1, -44]], hedge: [[-8, 2.2, 84], [-26, 1, 62]],
  management: [[395, 60, -10], [318, 6, -105]], sunset: [[92, 3, -52], [33, 13, -60], 'sunset'], night: [[92, 3, -52], [33, 13, -60], 'night'],
}
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const names = Object.keys(views).filter((name) => !only || only.split(',').includes(name)), errors = new Set()
/** Each time of day needs its own page; the views in it only move the camera. */
await Promise.all(['dawn', 'day', 'sunset', 'night'].map(async (light) => {
  const mine = names.filter((name) => (views[name][2] ?? 'day') === light)
  if (!mine.length) return
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('pageerror', (e) => errors.add(e.message)); page.on('console', (m) => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errors.add(m.text().slice(0, 900)) })
  await page.addInitScript((q) => { localStorage.setItem('ssn-graphics', q); localStorage.setItem('ssn-time', 'still'); localStorage.setItem('ssn-notice', '99') }, quality)
  await page.goto(`${site}/?debug&weather=clear&light=${light}&cam=${views[mine[0]].slice(0, 2).join()}`)
  await page.waitForFunction(() => window.ssnWorld?.world, null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  await page.addStyleTag({ content: 'body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' })
  for (const name of mine) {
    const info = await page.evaluate(async ([eye, to]) => {
      const { gl, get } = window.ssnWorld, { camera } = get()
      // The orbit camera is held in place from here on.
      window.ssnHold = () => { camera.position.set(...eye); camera.lookAt(...to); camera.updateMatrixWorld() }
      if (!window.ssnHeld) { window.ssnHeld = true; const render = gl.render.bind(gl); gl.render = (scene, view) => { if (view === camera) window.ssnHold(); render(scene, view) } }
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)); await wait(900)
      const started = performance.now(); let frames = 0
      await new Promise((done) => { const f = () => { frames++; if (performance.now() - started > 500) done(); else requestAnimationFrame(f) }; requestAnimationFrame(f) })
      return `${Math.round(frames / (performance.now() - started) * 1000)} fps, ${gl.info.render.calls} calls, ${gl.info.render.triangles} triangles`
    }, views[name])
    await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88 })
    console.log(name, info)
  }
}))
console.log('errors:', [...errors].slice(0, 6))
await browser.close()
