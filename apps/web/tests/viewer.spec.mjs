import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'

const stage = (page) => page.getByRole('region', { name: '3D fixture viewport' })
const canvas = (page) => stage(page).locator('canvas')
const captureDir = 'reports/visual-qa'

async function openViewer(page) {
  const errors = []
  const modelResponses = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.ok() && response.url().endsWith('.glb')) modelResponses.push(response.url())
  })
  await page.goto('/?view=fixtures')
  await expect(page.getByText('Synthetic test world — not SSN')).toBeVisible()
  await expect(page.getByTestId('meshes')).toHaveText('8')
  await expect(canvas(page)).toBeVisible()
  return { errors, modelResponses }
}

async function frameHash(page) {
  return createHash('sha256').update(await canvas(page).screenshot()).digest('hex')
}

test('loads real GLBs, reports geometry, and supports material changes and camera reset', async ({ page }) => {
  const { errors, modelResponses } = await openViewer(page)
  await expect(page.getByTestId('triangles')).toHaveText('148')
  await expect(page.getByTestId('materials')).toHaveText('4')
  await expect(page.getByTestId('bounds')).toHaveText('6.4 × 3.66 × 3.53 m')
  expect(await canvas(page).evaluate((element) => Boolean(element.getContext('webgl2')))).toBe(true)

  const exported = await frameHash(page)
  await page.getByRole('button', { name: 'Clay' }).click()
  await expect(page.getByRole('button', { name: 'Clay' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => frameHash(page)).not.toBe(exported)
  await page.getByRole('button', { name: 'Exported' }).click()
  await expect.poll(() => frameHash(page)).toBe(exported)

  const rect = await canvas(page).boundingBox()
  expect(rect).not.toBeNull()
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width / 2 + 120, rect.y + rect.height / 2 + 30, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => frameHash(page)).not.toBe(exported)
  await page.getByRole('button', { name: 'Reset view' }).click()
  await expect.poll(() => frameHash(page)).toBe(exported)

  for (const [id, meshCount, triangleCount, bounds] of [
    ['placement', '1', '12', '0.5 × 3 × 1.6 m'],
    ['footprint', '1', '40', '5 × 1.4 × 4 m'],
    ['smoke', '2', '24', '4 × 2.9 × 2 m'],
  ]) {
    await page.getByLabel('Sculta fixture').selectOption(id)
    await expect(page.getByTestId('meshes')).toHaveText(meshCount)
    await expect(page.getByTestId('triangles')).toHaveText(triangleCount)
    await expect(page.getByTestId('bounds')).toHaveText(bounds)
  }
  expect(new Set(modelResponses).size).toBe(4)
  expect(errors).toEqual([])
})

test('capture desktop exported and clay presets', async ({ page }) => {
  const { errors } = await openViewer(page)
  await page.screenshot({ path: `${captureDir}/phase-0-desktop-exported.png` })
  const exported = await frameHash(page)
  await page.getByRole('button', { name: 'Clay' }).click()
  await expect.poll(() => frameHash(page)).not.toBe(exported)
  await page.screenshot({ path: `${captureDir}/phase-0-desktop-clay.png` })
  expect(errors).toEqual([])
})

test('capture the mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { errors } = await openViewer(page)
  await expect(page.getByRole('button', { name: 'Reset view' })).toBeEnabled()
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  expect(horizontalOverflow).toBe(false)
  await page.screenshot({ path: `${captureDir}/phase-0-mobile.png`, fullPage: true })
  expect(errors).toEqual([])
})
