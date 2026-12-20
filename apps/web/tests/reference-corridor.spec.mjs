import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('the Library approach is playable from the mapped CSE corridor', async ({ page }, info) => {
  test.setTimeout(100_000)
  const errors = []
  const loaded = new Set()
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.ok() && response.url().includes('/campus-models/')) loaded.add(response.url().split('/').at(-1))
  })
  await page.addInitScript(() => {
    localStorage.setItem('ssn-graphics', 'low')
    localStorage.setItem('ssn-world-onboarded-v2', '1')
  })
  await page.setViewportSize({ width: 1100, height: 720 })
  const dataset = page.waitForResponse(response => response.ok() && response.url().endsWith('/phase-1/campus.json'))
  await page.goto('/?view=landscape&place=central-library', { waitUntil: 'domcontentloaded' })
  const { scenicSpots } = await (await dataset).json()
  const library = scenicSpots.find(place => place.id === 'central-library')
  await page.getByRole('button', { name: 'Explore campus on foot' }).click({ timeout: 40_000 })
  const stage = page.locator('.map-stage')
  await expect(stage).toHaveAttribute('data-mode', 'walk', { timeout: 40_000 })
  const position = async () => (await stage.getAttribute('data-player-position')).split(',').map(Number)
  const [startX,startZ] = await position()
  expect(startX).toBeCloseTo(library.walkEntry.position[0], 1)
  expect(startZ).toBeCloseTo(library.walkEntry.position[1], 1)
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => startZ-(await position())[1], { timeout: 35_000 }).toBeGreaterThan(18)
  } finally {
    await page.keyboard.up('KeyW')
  }
  expect((await position())[0]).toBeCloseTo(startX, 1)
  await expect.poll(() => loaded.has(library.model.file)).toBe(true)

  const session = await page.context().newCDPSession(page)
  for (const [name,width,height] of [['desktop',1100,720],['mobile',390,844]]) {
    await page.setViewportSize({ width,height })
    await expect(stage).toHaveAttribute('data-mode', 'walk')
    await expect(page.getByRole('button', { name: 'Jump', exact:true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    if (name === 'mobile') {
      const joystick = page.getByLabel('Movement joystick')
      await expect(joystick).toBeVisible()
      const bounds = await joystick.boundingBox()
      const [, beforeTouchZ] = await position()
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: true })
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height * 0.16 },
      ] })
      try {
        await expect.poll(async () => beforeTouchZ - (await position())[1]).toBeGreaterThan(1)
      } finally {
        await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
      }
      const thumb = joystick.locator('.game-stick-thumb')
      await expect(thumb).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
    }
    const { data } = await session.send('Page.captureScreenshot', { format: 'png', fromSurface:true })
    await writeFile(info.outputPath('library-'+name+'.png'),Buffer.from(data,'base64'))
  }
  await session.detach()
  expect(errors).toEqual([])
})
