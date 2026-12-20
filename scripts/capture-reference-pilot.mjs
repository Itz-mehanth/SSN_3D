import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const output = 'test-results/reference-kit'
const stage = process.env.SSN_CAPTURE_STAGE ?? 'current'
const url = process.env.SSN_CAPTURE_URL ?? 'http://127.0.0.1:5173'
const poses = {
  corridor: { position: [7, 2.18, 133.6], target: [38, 2, 133.46] },
  plan: { position: [73, 390, 133], target: [73, 0, 133] },
  cdc: { position: [-22, 2.3, 53], target: [23, 4.5, 53] },
  library: { position: [10, 2.3, 134.8], target: [10, 2.6, 108] },
}

async function main() {
  await mkdir(output, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 720 }, serviceWorkers: 'block' })
    await page.addInitScript(() => {
      localStorage.setItem('ssn-graphics', 'low')
      localStorage.setItem('ssn-world-onboarded-v2', '1')
    })
    const loaded = new Set()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', response => {
      if (response.ok() && response.url().includes('/campus-models/')) loaded.add(response.url())
    })
    const dataset = page.waitForResponse(response => response.ok() && response.url().endsWith('/phase-1/campus.json'))
    await page.goto(`${url}/?view=drive`, { waitUntil: 'domcontentloaded', timeout: 90_000 })
    const snapshot = await (await dataset).json()
    await page.locator('.map-stage[data-ready=true] canvas').first().waitFor({ timeout: 90_000 })
    await page.waitForLoadState('networkidle')
    const cdp = await page.context().newCDPSession(page)

    for (const [shot, width, height] of [
      ['corridor', 1100, 720], ['plan', 1100, 720], ['cdc', 1100, 720],
      ['library', 1100, 720], ['corridor', 390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      const stats = await page.evaluate(async ({ shot, width, height, pose }) => {
        const resources = performance.getEntriesByType('resource').map(entry => entry.name)
        // Use the existing dev canvas and scene, including the runtime terrain and streamed GLBs.
        const fiber = await import(resources.find(url => url.includes('react-three_fiber.js')))
        const THREE = await import(resources.find(url => /\/three\.js\?/.test(url)))
        const canvas = document.querySelector('.map-stage canvas')
        const root = fiber._roots?.get(canvas)
        if (!root) throw new Error('Running canvas root not found')
        const state = root.store.getState()
        state.setFrameloop('never')
        const aspect = width / height
        const camera = shot === 'plan'
          ? new THREE.OrthographicCamera(-178, 178, 178 / aspect, -178 / aspect, 1, 750)
          : new THREE.PerspectiveCamera(shot === 'cdc' ? 56 : 64, aspect, .07, 650)
        if (shot === 'plan') camera.up.set(0, 0, -1)
        camera.position.fromArray(pose.position)
        camera.lookAt(...pose.target)
        state.gl.render(state.scene, camera)
        return { calls: state.gl.info.render.calls, triangles: state.gl.info.render.triangles }
      }, { shot, width, height, pose: poses[shot] })
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
      const suffix = width < 500 ? '-mobile' : ''
      await writeFile(`${output}/${stage}-${shot}${suffix}.png`, Buffer.from(data, 'base64'))
      console.log(stage, shot, width, height, stats)
    }
    console.log('Models loaded', loaded.size, 'routes', snapshot.routes.length)
    if (errors.length) throw new Error(errors.join('\n'))
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
