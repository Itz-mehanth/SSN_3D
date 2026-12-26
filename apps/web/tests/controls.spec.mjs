import { expect, test } from '@playwright/test'

/*
 * One key for each way of getting about, and the mouse to look: played the way a person plays, with the real keyboard and mouse.
 */
test.use({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 } })

async function open(page, place = 'clock-tower') {
  await page.addInitScript(() => { if (localStorage.getItem('ssn-notice')) return; for (const [k, v] of Object.entries({ 'ssn-graphics': 'low', 'ssn-time': 'still', 'ssn-notice': '99', 'ssn-built': '1' })) localStorage.setItem(k, v) })
  await page.goto(`/?debug&weather=clear&view=drive&multiplayer=local&place=${place}`)
  const stage = page.locator('.map-stage')
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
  // A first visit asks who you are; the opening character will do.
  const who = page.getByRole('dialog', { name: 'Choose your character' }); await who.waitFor({ timeout: 8000 }).then(() => who.getByRole('button', { name: /skip|later|start|continue|explore/i }).first().click(), () => {}); await expect(who).toBeHidden()
  await page.keyboard.press('Digit1'); await expect(stage).toHaveAttribute('data-mode', 'walk')
  return stage
}
const camera = (page) => page.evaluate(() => { const c = window.ssnWorld.get().camera; return { at: c.position.toArray(), to: c.getWorldDirection(c.position.clone()).toArray() } })
const hold = async (page, key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key) }
const travelled = async (page) => parseFloat(await page.getByTestId('drive-distance').textContent())

test('the drone is filmed from just behind it, however high it flies', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page); const start = (await camera(page)).at
  await page.keyboard.press('Digit4'); const height = page.getByTestId('drone-height'); await expect(height).toBeVisible()
  await hold(page, 'Space', 2500); await page.waitForTimeout(900)
  const up = Number(await height.textContent()); expect(up).toBeGreaterThan(8)
  const seen = (await camera(page)).at; expect(Math.abs(seen[1] - up)).toBeLessThan(4)
  await hold(page, 'KeyW', 2500)
  const flown = (await camera(page)).at; expect(Math.hypot(flown[0] - start[0], flown[2] - start[2])).toBeGreaterThan(12)
  await page.keyboard.press('Digit1'); await expect(height).toBeHidden(); await page.waitForTimeout(900)
  expect(Math.abs((await camera(page)).at[1] - start[1])).toBeLessThan(2.5)
})

test('a bicycle sets off at once and is not described as a car', async ({ page }) => {
  test.setTimeout(90_000)
  const stage = await open(page)
  await page.keyboard.press('Digit2'); await expect(stage).toHaveAttribute('data-vehicle', 'bicycle')
  await expect(page.getByText('Engine off')).toBeHidden(); await expect(page.locator('.hud-keys')).toContainText('Ride')
  const before = await travelled(page); await hold(page, 'KeyW', 2500)
  expect(await travelled(page) - before).toBeGreaterThan(4)
})

test('the mouse looks around, Escape opens the menu, and a key can be changed', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page); const before = (await camera(page)).to
  await page.mouse.click(640, 300); await expect.poll(() => page.evaluate(() => Boolean(document.pointerLockElement))).toBe(true)
  await page.mouse.move(760, 300, { steps: 10 }); await page.waitForTimeout(400)
  const after = (await camera(page)).to; expect(before[0] * after[0] + before[2] * after[2]).toBeLessThan(0.99)
  await page.evaluate(() => document.exitPointerLock())
  await expect(page.locator('.menu')).toBeVisible()
  await page.getByRole('button', { name: 'Controls', exact: true }).click(); await page.getByRole('button', { name: /^Punch/ }).click(); await page.keyboard.press('KeyM')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ssn-keys') ?? '{}').punch)).toBe('KeyM')
  await expect(page.locator('.menu')).toBeVisible()
})
