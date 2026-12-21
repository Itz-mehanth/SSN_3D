import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block', viewport: { width: 880, height: 620 } })

test('the fountain walk enters the pergola and stops at the basin', async ({ page }) => {
  test.setTimeout(100_000)
  const errors = []
  const modelFiles = new Set()
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', result => {
    if (result.ok() && result.url().includes('/campus-models/')) modelFiles.add(result.url().split('/').at(-1))
  })
  await page.addInitScript(() => {
    localStorage.setItem('ssn-graphics', 'low')
    localStorage.setItem('ssn-world-onboarded-v2', '1')
  })
  const response = page.waitForResponse(result => result.ok() && result.url().endsWith('/phase-1/campus.json'))
  await page.goto('/?view=landscape&place=water-fountain', { waitUntil: 'domcontentloaded' })
  const { buildings, scenicSpots } = await (await response).json()
  const fountain = scenicSpots.find(place => place.id === 'water-fountain')
  const cdc = buildings.find(building => building.id === 'way/1435780748').model
  expect(cdc.glassMaterials).toEqual(['g0', 'g1', 'g2', 'g3', 'g4'])
  await expect.poll(() => modelFiles.has(fountain.model.file), { timeout: 20_000 }).toBe(true)
  await page.getByRole('button', { name: 'Explore campus on foot' }).click({ timeout: 40_000 })
  const stage = page.locator('.map-stage')
  await expect(stage).toHaveAttribute('data-mode', 'walk', { timeout: 40_000 })
  const position = async () => (await stage.getAttribute('data-player-position')).split(',').map(Number)
  const [startX, startZ] = await position()
  expect(startX).toBeCloseTo(fountain.walkEntry.position[0], 1)
  expect(startZ).toBeCloseTo(fountain.walkEntry.position[1], 1)
  const [poolX, poolZ] = fountain.position
  const distanceToPool = async () => {
    const [x, z] = await position()
    return Math.hypot(x - poolX, z - poolZ)
  }
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(distanceToPool, { timeout: 35_000 }).toBeLessThan(4.4)
    await expect.poll(distanceToPool, { timeout: 4_000 }).toBeLessThan(4.24)
    // Keep walking into the rim long enough to detect an undersized or missing collider.
    await page.waitForTimeout(750)
  } finally {
    await page.keyboard.up('KeyW')
  }
  expect(await distanceToPool()).toBeGreaterThanOrEqual(4.16)
  const [, stoppedZ] = await position()
  expect(stoppedZ).toBeCloseTo(startZ, 1)

  await page.keyboard.down('KeyS')
  try {
    await expect.poll(distanceToPool, { timeout: 15_000 }).toBeGreaterThan(13)
  } finally {
    await page.keyboard.up('KeyS')
  }
  expect(errors).toEqual([])
})
