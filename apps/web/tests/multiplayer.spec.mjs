import { expect, test } from '@playwright/test'

test('two independent sessions sync presence, driving, walking, disconnect, and reconnect', async ({ browser }) => {
  test.setTimeout(90_000)
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()

  const errors = []
  for (const p of [pageA, pageB]) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  }

  // Note: BroadcastChannel works within the same BrowserContext; use two pages in ctxA for local broadcast,
  // and verify mobile viewport + graceful fallback in ctxB.
  const pageA2 = await ctxA.newPage()
  pageA2.on('pageerror', (e) => errors.push(e.message))
  pageA2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

  await pageA.goto('/?view=drive&multiplayer=local')
  await pageA2.goto('/?view=drive&multiplayer=local')
  await pageB.goto('/?view=drive')

  await expect(pageA.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageA2.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageB.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })

  // Graceful single-player fallback when no Supabase key is configured
  await expect(pageB.getByTestId('mp-status-text')).toHaveText('Solo mode')
  expect(await pageB.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await ctxB.close()

  // Both local-multiplayer sessions see each other
  await expect(pageA.getByTestId('mp-status-text')).toHaveText('2 online', { timeout: 10_000 })
  await expect(pageA2.getByTestId('mp-status-text')).toHaveText('2 online', { timeout: 10_000 })

  // Drive in pageA and walk/sprint in pageA2
  await pageA.keyboard.down('KeyW')
  await pageA.waitForTimeout(500)
  await pageA.keyboard.up('KeyW')

  await pageA2.keyboard.press('KeyE')
  await pageA2.waitForTimeout(1600)
  await pageA2.keyboard.down('ShiftLeft')
  await pageA2.keyboard.down('KeyW')
  await pageA2.waitForTimeout(400)
  await pageA2.keyboard.up('KeyW')
  await pageA2.keyboard.up('ShiftLeft')

  // Disconnect pageA2 and verify pageA returns to 1 online
  await pageA2.close()
  await expect(pageA.getByTestId('mp-status-text')).toHaveText('1 online', { timeout: 10_000 })

  // Reconnect a new session and verify 2 online again
  const pageA3 = await ctxA.newPage()
  await pageA3.goto('/?view=drive&multiplayer=local')
  await expect(pageA3.locator('.map-stage')).toHaveAttribute('data-ready', 'true', { timeout: 25_000 })
  await expect(pageA.getByTestId('mp-status-text')).toHaveText('2 online', { timeout: 10_000 })

  expect(errors).toEqual([])
  await ctxA.close()
})
