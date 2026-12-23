// Sets the one line of type over the finished render and writes the link preview. compose.mjs picture.png
import fs from 'node:fs'
import { chromium } from '@playwright/test'
const REPO = new URL('../../../', import.meta.url).pathname, OUT = process.argv[3] ?? REPO + 'apps/web/public/brand/preview.jpg'
const data = (path, type) => `data:${type};base64,${fs.readFileSync(path).toString('base64')}`
const html = `<style>
  @font-face { font-family: Sans; src: url(${data(REPO + 'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2', 'font/woff2')}); font-weight: 400 700; }
  body { margin: 0; width: 1200px; height: 630px; position: relative; overflow: hidden; background: url(${data(process.argv[2], 'image/png')}) 0 0 / 1200px 630px; font-family: Sans; color: #fff; }
  body::before { content: ""; position: absolute; inset: 0 0 auto; height: 170px; background: linear-gradient(#0d4a94a0, #0d4a9400); }
  div { position: absolute; left: 44px; right: 44px; top: 34px; display: flex; align-items: center; gap: 18px; font-size: 45px; font-weight: 700; letter-spacing: -.025em; line-height: 1; }
  img { width: 66px; height: 66px; border-radius: 15px; }
</style><div><img src="${data(REPO + 'apps/web/public/brand/mark.svg', 'image/svg+xml')}">Walk through the campus in 3D</div>`
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } }); await page.setContent(html); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300)
  let quality = 88; do { await page.screenshot({ path: OUT, type: 'jpeg', quality }); quality -= 3 } while (fs.statSync(OUT).size > 290_000 && quality > 60)   // chat apps skip heavy pictures
  console.log(OUT, fs.statSync(OUT).size, 'bytes at quality', quality + 3)
} finally { await browser.close() }
