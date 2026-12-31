// Pictures of the model: what the page shows while it loads (and where 3D is missing), one for wide and one for tall screens, and the card people see when the link is shared.
import path from 'node:path'
import sharp from 'sharp'
import { OUT, chrome, site } from './places.mjs'

const { url, stop } = await site()
/** The model exactly as the page places it on a screen of this size, without names, cars moving or the page round it. */
async function draw(width, height, phone = false) {
  const { browser, page } = await chrome({ width, height }, { reducedMotion: 'reduce', deviceScaleFactor: 2, isMobile: phone, hasTouch: phone })
  try {
    await page.goto(`${url}/ar/?debug`)
    await page.waitForFunction(() => window.ssnAR && document.querySelector('#view.ready'), null, { timeout: 60000 })
    const data = await page.evaluate(() => {
      const { model, camera, renderer, scene, shade } = window.ssnAR
      renderer.setAnimationLoop(null); model.settle(0); model.names = false; shade(3); renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    })
    return sharp(Buffer.from(data.split(',')[1], 'base64')).resize(width * 2, height * 2).png().toBuffer()      // a phone may draw fewer pixels than its screen has
  } finally { await browser.close() }
}
try {
  // The crops below are the places .still takes on these screens in ar.css, so the picture and the model lie on top of each other.
  const wide = await draw(1600, 1000), tall = await draw(390, 844, true)
  await sharp(wide).extract({ left: 860, top: 420, width: 2340, height: 1240 }).resize(1170, 620).webp({ quality: 70, alphaQuality: 70, effort: 6 }).toFile(path.join(OUT, 'still.webp'))
  await sharp(tall).extract({ left: 0, top: 260, width: 780, height: 820 }).webp({ quality: 74, alphaQuality: 80, effort: 6 }).toFile(path.join(OUT, 'still-tall.webp'))
  const back = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><radialGradient id="g" cx=".55" cy=".42" r=".85"><stop offset="0" stop-color="#f4f7f9"/><stop offset="1" stop-color="#d3dde6"/></radialGradient></defs><rect width="1200" height="630" fill="url(#g)"/></svg>')
  const card = await sharp(wide).extract({ left: 860, top: 420, width: 2340, height: 1240 }).resize(1180, 625).png().toBuffer()
  await sharp(back).composite([{ input: card, left: 10, top: 0 }]).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(OUT, 'poster.jpg'))
  console.log('still.webp, still-tall.webp and poster.jpg drawn')
} finally { stop() }
