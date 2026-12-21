import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const output = process.env.SSN_CAPTURE_OUTPUT ?? 'test-results/reference-kit'
const stage = process.env.SSN_CAPTURE_STAGE ?? 'current'
const url = process.env.SSN_CAPTURE_URL ?? 'http://127.0.0.1:5173'
const zone = process.env.SSN_CAPTURE_ZONE
const lighting = process.env.SSN_CAPTURE_LIGHTING ?? 'Sunset'
const poses = {
  corridor: { position: [7, 2.18, 133.6], target: [38, 2, 133.46] },
  plan: { position: [73, 390, 133], target: [73, 0, 133] },
  cdc: { position: [-22, 2.3, 53], target: [23, 4.5, 53] },
  library: { position: [10, 2.3, 134.8], target: [10, 2.6, 108] },
  'cdc-entry': { position: [-2, 2.2, 58.925], target: [13, 4.8, 58.925] },
  'fountain-entry': { position: [-10, 2.15, 58.925], target: [-28.715, 2.1, 58.925] },
  'fountain-oblique': { position: [-55, 38, 43], target: [-17, 0, 60] },
  'fountain-beds': { position: [-20, 2.18, 58.925], target: [-30, 1.44, 65.6] },
  'fountain-water': { position: [-23, 2.9, 61], target: [-28.715, 1.4, 58.925] },
  'clock-beds': { position: [60, 6, -53], target: [33.681, 5, -59.908] },
  'clock-flowers': { position: [66, 2.8, -69], target: [60, 1.8, -67] },
}

async function main() {
  await mkdir(output, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 720 }, serviceWorkers: 'block' })
    const datasetPath = process.env.SSN_CAPTURE_DATASET
    if (datasetPath) {
      const body = await readFile(datasetPath, 'utf8')
      await page.route('**/phase-1/campus.json', route => route.fulfill({ contentType: 'application/json', body }))
    }
    await page.addInitScript(() => {
      localStorage.setItem('ssn-graphics', 'low')
      localStorage.setItem('ssn-world-onboarded-v2', '1')
    })
    const loaded = new Set()
    const modules = new Set()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && /WebGLProgram|shader error/i.test(message.text())) errors.push(message.text())
    })
    page.on('response', response => {
      if (response.ok() && response.url().includes('/campus-models/')) loaded.add(response.url())
      if (response.ok() && response.url().includes('/node_modules/')) modules.add(response.url())
    })
    const dataset = page.waitForResponse(response => response.ok() && response.url().endsWith('/phase-1/campus.json'))
    await page.goto(`${url}/?view=drive`, { waitUntil: 'domcontentloaded', timeout: 90_000 })
    const snapshot = await (await dataset).json()
    await page.locator('.map-stage[data-ready=true] canvas').first().waitFor({ timeout: 90_000 })
    await page.locator('.ssn-ink-splash').waitFor({ state: 'detached', timeout: 30_000 })
    if (lighting !== 'Sunset') {
      const settings = page.getByRole('button', { name: 'Settings', exact: true })
      await settings.click()
      await page.getByRole('button', { name: lighting, exact: true }).click()
      await page.getByRole('button', { name: 'Close settings', exact: true }).click()
    }
    await page.waitForLoadState('networkidle')
    const cdp = await page.context().newCDPSession(page)
    const fiberUrl = [...modules].find(url => /\/[^/]*react-three_fiber\.js\?/.test(url))
    const threeUrl = [...modules].find(url => /\/three\.js\?/.test(url))
    if (!fiberUrl || !threeUrl) throw new Error('Open the capture against the Vite development server')

    const shots = zone === 'landmark-detail' ? [
      ['fountain-water', 1100, 720], ['fountain-entry', 1100, 720], ['clock-beds', 1100, 720],
      ['clock-flowers', 1100, 720], ['fountain-water', 390, 844],
    ] : zone === 'fountain' ? [
      ['fountain-entry', 1100, 720], ['fountain-oblique', 1100, 720], ['fountain-beds', 1100, 720],
      ['fountain-entry', 390, 844],
    ] : zone === 'hero' ? [
      ['cdc-entry', 1100, 720], ['fountain-entry', 1100, 720], ['fountain-oblique', 1100, 720],
      ['cdc-entry', 390, 844],
    ] : [
      ['corridor', 1100, 720], ['plan', 1100, 720], ['cdc', 1100, 720],
      ['library', 1100, 720], ['corridor', 390, 844],
    ]
    for (const [shot, width, height] of shots) {
      await page.setViewportSize({ width, height })
      const stats = await page.evaluate(async ({ shot, width, height, pose, fiberUrl, threeUrl }) => {
        // Use the existing dev canvas and scene, including the runtime terrain and streamed GLBs.
        const fiber = await import(fiberUrl)
        const THREE = await import(threeUrl)
        const canvas = document.querySelector('.map-stage canvas')
        const root = fiber._roots?.get(canvas)
        if (!root) throw new Error('Running canvas root not found')
        const state = root.store.getState()
        if (shot === 'fountain-water' && width >= 500) {
          const clocks = []
          state.scene.traverse(node => {
            const uniforms = node.material?.uniforms
            if (uniforms?.waterTint || (node.isPoints && uniforms?.pixelRatio && uniforms?.tint)) clocks.push(uniforms.time)
          })
          if (clocks.length !== 2) throw new Error('Fountain water and spray shaders did not load')
          const start = clocks.map(clock => clock.value)
          const deadline = performance.now() + 3500
          const advancing = () => clocks.every((clock, index) => clock.value > start[index])
          while (!advancing() && performance.now() < deadline) {
            state.invalidate()
            await new Promise(resolve => requestAnimationFrame(resolve))
          }
          if (!advancing()) throw new Error('Fountain water and spray animation did not both advance')
        }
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
      }, { shot, width, height, pose: poses[shot], fiberUrl, threeUrl })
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
