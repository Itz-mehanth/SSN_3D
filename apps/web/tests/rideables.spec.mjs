import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test.use({ serviceWorkers:'block' })

const position = async stage => (await stage.getAttribute('data-player-position')).split(',').map(Number)
const vehicles = async stage => JSON.parse(await stage.getAttribute('data-rideables'))
const distance = ([x,z], [tx,tz]) => Math.hypot(tx-x,tz-z)

async function approach(page, stage, id) {
  const destination = (await vehicles(stage)).find(vehicle => vehicle.id === id).position
  const mount = page.getByRole('button', { name: 'Mount '+id, exact: true })
  const trace = []
  for (let attempt=0; attempt<12 && !await mount.isVisible(); attempt++) {
    const start = await position(stage)
    trace.push(start)
    const heading = Number(await stage.getAttribute('data-walk-heading'))
    const dx = destination[0]-start[0], dz = destination[1]-start[1]
    const forward = Math.sin(heading)*dx + Math.cos(heading)*dz
    const lateral = Math.cos(heading)*dx - Math.sin(heading)*dz
    const keys = []
    if (Math.abs(forward) > Math.abs(lateral)*0.38) keys.push(forward > 0 ? 'KeyW' : 'KeyS')
    if (Math.abs(lateral) > Math.abs(forward)*0.38) keys.push(lateral > 0 ? 'KeyA' : 'KeyD')
    // Try the direct route first, then step around a parked vehicle if it blocks the approach.
    const sidesteps = lateral > 0 ? ['KeyA','KeyD'] : ['KeyD','KeyA']
    let moved = false
    for (const direction of [keys, ...sidesteps.map(key => [key]), [forward > 0 ? 'KeyW' : 'KeyS']]) {
      for (const key of direction) await page.keyboard.down(key)
      try {
        await expect.poll(async () => await mount.isVisible() || distance(await position(stage),start)>0.55,
          {timeout:4_000}).toBe(true)
        moved = true
        break
      } catch (error) {
        if (page.isClosed()) throw error
      } finally {
        for (const key of direction) await page.keyboard.up(key)
      }
    }
    expect(moved, `Walk from ${start} toward ${id} at ${destination}`).toBe(true)
  }
  await expect(mount, `Approach ${id} at ${destination} from ${JSON.stringify(trace)}`).toBeEnabled({timeout:30_000})
  await mount.click()
  await expect(stage).toHaveAttribute('data-vehicle',id,{timeout:40_000})
}

async function capture(page, path) {
  const session = await page.context().newCDPSession(page)
  try {
    const { data } = await session.send('Page.captureScreenshot', { format:'png', fromSurface:true })
    await writeFile(path, Buffer.from(data,'base64'))
  } finally {
    await session.detach()
  }
}

async function verifyControlLayout(page) {
  const controls = page.locator('.drive-touch-controls button, .game-vehicle-action')
  await expect.poll(() => controls.evaluateAll(buttons => {
    const rects = buttons.map(button => button.getBoundingClientRect())
    return rects.every((rect, index) => {
      if (rect.width < 44 || rect.height < 44 || rect.left < 0 || rect.top < 0 ||
        rect.right > innerWidth || rect.bottom > innerHeight) return false
      const hit = document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2)
      if (!buttons[index].contains(hit)) return false
      return rects.slice(index+1).every(other => rect.right <= other.left || other.right <= rect.left ||
        rect.bottom <= other.top || other.bottom <= rect.top)
    })
  })).toBe(true)
}

test('guest can ride, park and switch between the bicycle and motorcycle', async ({ page }, testInfo) => {
  test.setTimeout(300_000)
  const errors = []
  const modelRequests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed',request => {
    if (request.url().includes('/world/vehicles/')) errors.push(request.url()+' '+request.failure()?.errorText)
  })
  page.on('request', request => {
    if (/\/vehicles\/.*\.glb$/.test(request.url())) modelRequests.push(decodeURIComponent(request.url()))
  })
  await page.addInitScript(() => {
    localStorage.setItem('ssn-graphics','low')
    localStorage.setItem('ssn-world-onboarded-v2','1')
  })
  await page.setViewportSize({width:640,height:440})
  await page.goto((process.env.SSN_DEV_REVIEW_URL ?? '')+'/?view=drive',{waitUntil:'domcontentloaded'})
  const stage = page.locator('.map-stage')
  const skip = page.getByRole('button',{name:'Skip as guest'})
  if (await skip.isVisible()) await skip.click()
  await expect(stage).toHaveAttribute('data-vehicle','car',{timeout:90_000})
  await expect(stage).toHaveAttribute('data-rideables',/motorcycle/,{timeout:30_000})
  await expect(page.getByRole('status', { name: 'Loading SSN' })).toHaveCount(0)
  for (const [width, height] of [[1440,900], [844,390], [390,844]]) {
    await page.setViewportSize({ width, height })
    await verifyControlLayout(page)
    await capture(page,testInfo.outputPath(`car-controls-${width}x${height}.png`))
  }
  await page.setViewportSize({width:640,height:440})
  const frameMetrics = await page.evaluate(() => new Promise(resolve => {
    const gl = document.querySelector('.map-stage canvas')?.getContext('webgl2')
    const debug = gl?.getExtension('WEBGL_debug_renderer_info')
    const renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unreported WebGL renderer'
    const times = []
    function sample(time) {
      times.push(time)
      if (times.length < 7) requestAnimationFrame(sample)
      else resolve({ fps:Math.round(6000 / (times.at(-1)-times[0])*10)/10, renderer })
    }
    requestAnimationFrame(sample)
  }))
  console.log('Street view at 640 × 440, Low graphics, six frame intervals:', frameMetrics)
  await capture(page,testInfo.outputPath('car-baseline.png'))
  await page.getByRole('button',{name:'Exit car', exact:true}).click()
  await expect(stage).toHaveAttribute('data-mode','walk',{timeout:60_000})
  await approach(page,stage,'bicycle')
  const start = await position(stage)
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => distance(await position(stage),start), {timeout:35_000}).toBeGreaterThan(1.2)
  } finally { await page.keyboard.up('KeyW') }
  await page.keyboard.down('Space')
  try {
    await expect(page.getByRole('button',{name:'Dismount bicycle'})).toBeEnabled({timeout:30_000})
  } finally { await page.keyboard.up('Space') }
  await capture(page,testInfo.outputPath('bicycle.png'))
  await page.getByRole('button',{name:'Dismount bicycle'}).click()
  await expect(stage).toHaveAttribute('data-mode','walk',{timeout:40_000})
  const parked = (await vehicles(stage)).find(vehicle => vehicle.id==='bicycle').position
  expect(distance(parked,start)).toBeGreaterThan(1.2)
  await approach(page,stage,'motorcycle')
  const ignition = page.getByRole('button',{name:'Motorcycle ignition'})
  await expect(ignition).toHaveAttribute('aria-pressed','true')
  await ignition.click()
  await expect(ignition).toHaveAttribute('aria-pressed','false')
  await page.keyboard.press('KeyI')
  await expect(ignition).toHaveAttribute('aria-pressed','true')
  expect((await vehicles(stage)).find(vehicle=>vehicle.id==='bicycle').position).toEqual(parked)
  await page.setViewportSize({width:390,height:844})
  await expect(page.getByRole('button',{name:'Accelerate'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Handbrake'})).toHaveCount(0)
  await verifyControlLayout(page)
  const speedometer = await page.locator('.drive-hud').boundingBox()
  const topControls = await page.getByRole('button',{name:'Settings',exact:true}).boundingBox()
  expect(speedometer.y).toBeGreaterThan(topControls.y+topControls.height)
  await capture(page,testInfo.outputPath('motorcycle-mobile.png'))
  const touch = await page.context().newCDPSession(page)
  const beforeTouch = await position(stage)
  const initialHeading = Number(await stage.getAttribute('data-player-yaw'))
  // Turn toward the open paved apron, away from the bicycle parked next to the road.
  const points = await Promise.all(['Accelerate','Turn right'].map(async (name,id) => {
    const {x,y,width,height} = await page.getByRole('button',{name,exact:true}).boundingBox()
    return { x:x+width/2,y:y+height/2,id }
  }))
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2})
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points})
  try {
    await expect.poll(async () => {
      const angle = Number(await stage.getAttribute('data-player-yaw')) - initialHeading
      return {
        moved: distance(await position(stage),beforeTouch)>0.6,
        turned: Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))>0.025,
      }
    },{timeout:30_000}).toEqual({moved:true,turned:true})
  } finally {
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await touch.detach()
  }
  expect(await page.evaluate(()=>window.getSelection()?.toString())).toBe('')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false)
  expect(modelRequests.some(url=>url.includes('/vehicles/bicycles/') || url.includes('/vehicles/motorcycles/') || url.includes('/vehicles/buses/'))).toBe(false)
  expect(errors).toEqual([])
})
