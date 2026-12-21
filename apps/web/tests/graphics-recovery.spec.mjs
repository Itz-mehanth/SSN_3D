import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'

test.use({ serviceWorkers: 'block' })

test('campus renders after viewport changes and WebGL recovery', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem('ssn-graphics', 'low')
    localStorage.setItem('ssn-world-onboarded-v2', '1')
  })
  await page.goto('/?view=landscape&place=central-library', { waitUntil: 'domcontentloaded' })
  const stage = page.locator('.map-stage')
  const canvas = stage.locator('canvas')
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 45_000 })
  await expect(page.getByRole('status', { name: 'Loading SSN' })).toHaveCount(0)
  const session = await page.context().newCDPSession(page)

  async function checkFrame(name) {
    let frame
    await expect.poll(async () => {
      const { data } = await session.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
      frame = Buffer.from(data, 'base64')
      const { width, height } = await sharp(frame).metadata()
      const pixels = await sharp(frame).extract({ left: Math.floor(width*.25), top: Math.floor(height*.30),
        width: Math.floor(width*.5), height: Math.floor(height*.4) }).resize(40, 28).removeAlpha().raw().toBuffer()
      const colors = new Set()
      for (let i = 0; i < pixels.length; i += 3) colors.add((pixels[i] >> 4) * 256 + (pixels[i+1] >> 4) * 16 + (pixels[i+2] >> 4))
      return colors.size
    }, { timeout: 20_000 }).toBeGreaterThan(14)
    await writeFile(info.outputPath(`${name}.png`), frame)
  }

  await checkFrame('desktop-landscape')
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect(page.locator('main')).toHaveAttribute('data-view', 'plan')
  await checkFrame('desktop-plan')
  await settings.click()
  await page.getByRole('button', { name: 'Landscape', exact: true }).click()
  await page.getByRole('button', { name: 'Explore campus on foot' }).click()
  await expect(stage).toHaveAttribute('data-mode', 'walk', { timeout: 40_000 })

  await page.setViewportSize({ width: 390, height: 844 })
  await checkFrame('portrait-walk')
  await page.setViewportSize({ width: 844, height: 390 })
  await checkFrame('rotated-walk')
  const previousCanvas = await canvas.elementHandle()
  await canvas.evaluate(element => {
    const extension = element.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (!extension) throw Error('Browser cannot simulate a WebGL context loss')
    extension.loseContext()
  })
  const interruption = page.getByRole('alert').filter({ hasText: 'Graphics interrupted' })
  await expect(interruption).toBeVisible({ timeout: 10_000 })
  await interruption.getByRole('button', { name: 'Restart graphics' }).click()
  await expect(interruption).toHaveCount(0)
  await expect.poll(() => previousCanvas.evaluate(element => element.isConnected), { timeout: 20_000 }).toBe(false)
  await checkFrame('recovered-walk')
  await expect.poll(() => canvas.evaluate(element => element.getContext('webgl2')?.isContextLost()), { timeout: 20_000 }).toBe(false)
  await previousCanvas.dispose()
  await session.detach()
  expect(errors).toEqual([])
})
