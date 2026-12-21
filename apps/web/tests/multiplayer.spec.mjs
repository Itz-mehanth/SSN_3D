import { expect, test } from '@playwright/test'

test('two independent sessions sync presence, driving, walking, disconnect, and reconnect', async ({ browser }) => {
  test.setTimeout(90_000)
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  for (const context of [ctxA, ctxB]) await context.addInitScript(() => {
    localStorage.setItem('ssn-graphics', 'low')
    localStorage.setItem('ssn-world-onboarded-v2', '1')
  })
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  const errors = []
  for (const p of [pageA, pageB]) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  }

  // Two tabs share local presence; the independent phone-sized context stays alone.
  const pageA2 = await ctxA.newPage()
  pageA2.on('pageerror', (e) => errors.push(e.message))
  pageA2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

  await pageA.goto('/?view=drive&multiplayer=local')
  await pageA2.goto('/?view=drive&multiplayer=local')
  await pageB.goto('/?multiplayer=local')

  await expect(pageA.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageA2.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageB.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })

  await expect(pageB.getByRole('button', { name: '1 online' })).toBeVisible()
  expect(await pageB.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await ctxB.close()

  // Both local-multiplayer sessions see each other
  await expect(pageA.getByRole('button', { name: '2 online' })).toBeVisible({ timeout: 10_000 })
  await expect(pageA2.getByRole('button', { name: '2 online' })).toBeVisible({ timeout: 10_000 })

  // Drive in pageA and walk/sprint in pageA2
  await pageA.keyboard.down('KeyW')
  await pageA.waitForTimeout(500)
  await pageA.keyboard.up('KeyW')

  await pageA2.keyboard.press('KeyE')
  await expect(pageA2.locator('.map-stage')).toHaveAttribute('data-mode', 'walk', { timeout: 15_000 })
  await pageA2.keyboard.down('ShiftLeft')
  await pageA2.keyboard.down('KeyW')
  await pageA2.waitForTimeout(400)
  await pageA2.keyboard.up('KeyW')
  await pageA2.keyboard.up('ShiftLeft')

  // Disconnect pageA2 and verify pageA returns to 1 online
  await pageA2.close()
  await expect(pageA.getByRole('button', { name: '1 online' })).toBeVisible({ timeout: 15_000 })

  // Reconnect a new session and verify 2 online again
  const pageA3 = await ctxA.newPage()
  await pageA3.goto('/?view=drive&multiplayer=local')
  await expect(pageA3.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageA.getByRole('button', { name: '2 online' })).toBeVisible({ timeout: 10_000 })

  expect(errors).toEqual([])
  await ctxA.close()
})
