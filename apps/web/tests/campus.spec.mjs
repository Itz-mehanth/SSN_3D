import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'

const captureDir = 'reports/visual-qa'

async function openCampus(page) {
  const errors = []
  const exteriorFiles = new Set()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.ok() && response.url().includes('/campus-models/') && response.url().endsWith('.glb')) {
      exteriorFiles.add(response.url())
    }
  })
  const snapshot = page.waitForResponse((response) => response.url().endsWith('/phase-1/campus.json') && response.ok())
  await page.goto('/')
  const data = await (await snapshot).json()
  await expect(page.getByRole('heading', { name: 'Campus overview' })).toBeVisible()
  await expect(page.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 })
  await expect(page.locator('.map-stage canvas')).toBeVisible()
  await expect.poll(() => exteriorFiles.size, { timeout: 20_000 }).toBe(
    data.buildings.filter(({ model }) => model).length + data.scenicSpots.length)
  for (const spot of data.scenicSpots) {
    expect([...exteriorFiles].some((url) => url.endsWith(spot.model.file))).toBe(true)
  }
  return { data, errors }
}

async function mapFrame(page) {
  return createHash('sha256').update(await page.locator('.map-stage canvas').screenshot()).digest('hex')
}

test('loads campus geometry, map confidence, pilot focus and the fixture viewer link', async ({ page }) => {
  test.setTimeout(65_000)
  const { data, errors } = await openCampus(page)
  await expect(page.getByText(`${data.buildings.length} mapped buildings`, { exact: false })).toBeVisible()
  await page.locator('.campus-details summary').click()
  await expect(page.getByText('Height unknown', { exact: false })).toBeVisible()
  const dimensions = await page.evaluate(() => ({
    canvas: document.querySelector('.map-stage canvas').getBoundingClientRect().width,
    stage: document.querySelector('.campus-layout').getBoundingClientRect().width,
  }))
  expect(dimensions.canvas / dimensions.stage).toBeGreaterThan(0.98)
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download map data' })).toHaveAttribute('download', '')
  expect(await page.locator('.map-stage canvas').evaluate((canvas) => Boolean(canvas.getContext('webgl2')))).toBe(true)
  await page.locator('.campus-details summary').click()
  const aerial = await mapFrame(page)
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect.poll(() => mapFrame(page), { timeout: 15_000 }).not.toBe(aerial)
  const readZoom = async () => Number(await page.locator('.map-stage').getAttribute('data-zoom'))
  const planZoom = await readZoom()
  await page.locator('.campus-details summary').click()
  const pilot = page.getByRole('button', { name: 'Career Development Centre' })
  await pilot.click()
  await expect(pilot).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: 'Institutional reference' })).toBeVisible()
  await expect.poll(readZoom).toBeGreaterThan(planZoom)
  await page.getByRole('button', { name: 'Whole campus' }).click()
  await expect(pilot).toHaveAttribute('aria-pressed', 'false')
  await page.locator('.campus-details summary').click()
  await expect.poll(readZoom).toBeCloseTo(planZoom)
  await page.getByRole('link', { name: 'Fixture viewer' }).click()
  await expect(page.getByRole('heading', { name: 'Fixture viewer' })).toBeVisible()
  expect(errors).toEqual([])
})

test('capture campus overview and CDC pilot', async ({ page }) => {
  const { errors } = await openCampus(page)
  await page.screenshot({ path: `${captureDir}/phase-1-aerial.png`, fullPage: true })
  const aerial = await mapFrame(page)
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect.poll(() => mapFrame(page)).not.toBe(aerial)
  await page.screenshot({ path: `${captureDir}/phase-1-plan.png`, fullPage: true })
  await page.getByRole('button', { name: 'Aerial', exact: true }).click()
  await page.locator('.campus-details summary').click()
  await page.getByRole('button', { name: 'Career Development Centre' }).click()
  await page.locator('.campus-details summary').click()
  await expect.poll(() => mapFrame(page)).not.toBe(aerial)
  await page.screenshot({ path: `${captureDir}/phase-1-pilot.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('capture campus on a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { errors } = await openCampus(page)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  expect(overflow).toBe(false)
  await page.screenshot({ path: `${captureDir}/phase-1-mobile.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('capture the pilot landscape and verify orbiting and reference links', async ({ page }) => {
  test.setTimeout(100_000)
  const { data, errors } = await openCampus(page)
  const stage = page.locator('.map-stage')
  const readZoom = async () => Number(await stage.getAttribute('data-zoom'))
  const aerialZoom = await readZoom()
  await page.getByRole('button', { name: 'Landscape', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'CDC landscape' })).toBeVisible()
  const plantingCount = data.landscape.vegetation.length + data.landscape.campusVegetation.length + data.landscape.park.vegetation.length
  await expect(page.getByText(`${plantingCount} estimated plantings`, { exact: false })).toBeVisible()
  await page.locator('.campus-details summary').click()
  await expect(page.getByRole('link', { name: 'CDC approach from above' })).toBeVisible()
  await expect(page.getByRole('link', { name: '2023 campus inventory' })).toBeVisible()
  await expect(page.getByText(`${data.landscape.campusVegetation.length} estimated roadside trees`, { exact: false })).toBeVisible()
  await expect(page.getByText(`${data.landscape.park.vegetation.length} estimated plants, two planted medians`, { exact: false })).toBeVisible()
  await page.locator('.campus-details summary').click()
  await expect.poll(readZoom).toBeGreaterThan(aerialZoom * 2)
  await page.screenshot({ path: `${captureDir}/pilot-landscape-overview.png`, fullPage: true })
  const landscape = await mapFrame(page)
  const canvas = await page.locator('.map-stage canvas').boundingBox()
  expect(canvas).not.toBeNull()
  const center = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 }
  await page.mouse.move(center.x, center.y)
  await page.mouse.down()
  await page.mouse.move(center.x + 49, center.y - 16, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => mapFrame(page), { timeout: 20_000 }).not.toBe(landscape)
  const beforeZoom = await readZoom()
  await page.mouse.move(center.x + 100, center.y + 100)
  await page.mouse.wheel(0, -610)
  await expect.poll(readZoom).toBeGreaterThan(beforeZoom)
  await page.screenshot({ path: `${captureDir}/pilot-landscape-orbit.png` })
  await page.mouse.wheel(0, 820)
  await expect.poll(readZoom).toBeLessThan(beforeZoom)
  await page.mouse.move(center.x, center.y + 45)
  await page.mouse.down()
  await page.mouse.move(center.x, center.y - 120, { steps: 10 })
  await page.mouse.up()
  await page.screenshot({ path: `${captureDir}/pilot-landscape-shallow.png` })
  const fountain = page.getByRole('button', { name: 'Water Fountain', exact: true })
  await fountain.click()
  await expect(fountain).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(readZoom).toBeGreaterThan(beforeZoom * 2)
  await page.screenshot({ path: `${captureDir}/campus-fountain-garden.png` })
  const clockTower = page.getByRole('button', { name: 'Clock Tower', exact: true })
  await clockTower.click()
  await expect(clockTower).toHaveAttribute('aria-pressed', 'true')
  await expect(fountain).toHaveAttribute('aria-pressed', 'false')
  await page.screenshot({ path: `${captureDir}/campus-clock-tower.png` })
  await page.getByRole('button', { name: 'Vama Sundari Park', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Vama Sundari Park', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(readZoom).toBeLessThan(beforeZoom)
  await page.screenshot({ path: `${captureDir}/campus-vama-sundari-park.png` })
  await page.getByRole('button', { name: 'Whole campus' }).click()
  await expect(page.getByRole('heading', { name: 'Campus overview' })).toBeVisible()
  await expect.poll(readZoom).toBeCloseTo(aerialZoom)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?view=landscape')
  await expect(page.getByRole('heading', { name: 'CDC landscape' })).toBeVisible()
  await expect(page.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 12_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: `${captureDir}/pilot-landscape-mobile.png`, fullPage: true })
  expect(errors).toEqual([])
})
