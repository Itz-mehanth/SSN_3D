import { expect, test } from '@playwright/test'

test('capture a drive in the Sculta campus car', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('/')
  const car = page.waitForResponse((response) => response.url().endsWith('/vehicles/campus-car.glb') && response.ok())
  await page.getByRole('button', { name: 'Drive', exact: true }).click()
  await car
  await expect(page.getByRole('heading', { name: 'Campus drive' })).toBeVisible()
  await expect(page.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 })
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('status')).toHaveText('Next junction: left')
  await page.keyboard.down('KeyW')
  const trip = page.getByTestId('drive-distance')
  await expect.poll(async () => Number.parseFloat(await trip.innerText()), { timeout: 12_000 }).toBeGreaterThan(3)
  await page.screenshot({ path: 'reports/visual-qa/campus-drive-desktop.png' })
  await page.keyboard.up('KeyW')
  await page.keyboard.down('Space')
  await expect(page.getByTestId('drive-speed')).toHaveText('0')
  await page.keyboard.up('Space')
  await page.getByRole('button', { name: 'Reset car' }).click()
  await expect(trip).toHaveText('0.0 m traveled')
  await expect(page.getByRole('status')).toHaveText('Next junction: continue ahead')
  await page.getByRole('button', { name: 'Whole campus' }).click()
  await expect(page.getByRole('heading', { name: 'Campus overview' })).toBeVisible()
  expect(errors).toEqual([])
})

test('capture the car with on-screen driving controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?view=drive')
  await expect(page.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 })
  const accelerator = page.getByRole('button', { name: 'Accelerate' })
  await accelerator.scrollIntoViewIfNeeded()
  const box = await accelerator.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect.poll(async () => Number.parseFloat(await page.getByTestId('drive-distance').innerText()),
    { timeout: 12_000 }).toBeGreaterThan(0.5)
  await page.mouse.up()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: 'reports/visual-qa/campus-drive-mobile.png', fullPage: true })
})
