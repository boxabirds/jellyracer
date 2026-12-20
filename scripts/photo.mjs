import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync, statSync } from 'node:fs'
const folder = 'captures/photos'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const errors = []
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 1340, height: 822 },
      hasTouch: touch,
      isMobile: touch,
      acceptDownloads: true,
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 330))
    })
    page.setDefaultTimeout(10500)
    const key = (k) => page.keyboard.press(k)
    const click = (id) => (touch ? page.tap('#' + id) : page.click('#' + id))
    await page.goto(process.env.URL || 'http://127.0.0.1:5183')
    await page.waitForFunction(() => window.game)
    if (touch) {
      await click('settings')
      await click('photo')
    } else {
      await key('f')
      await page.keyboard.down('w')
      await page.waitForFunction(() => car.speed > 13)
      await key('h')
      await page.keyboard.up('w')
    }
    await page.locator('#photoUI').waitFor({ state: 'visible' })
    const stamp = await page.evaluate(() => [game.timer, game.time, game.paused])
    assert.equal(stamp[2], true)
    await page.waitForTimeout(100)
    if (!touch) {
      await page.mouse.move(231, 290)
      await page.mouse.down()
      await page.mouse.move(716, 214, { steps: 15 })
      await page.mouse.up()
      await page.mouse.wheel(0, -86)
    } else await click('wider')
    await page.waitForTimeout(240)
    const name = touch ? 'touch' : 'desktop'
    await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 90 })
    const saved = page.waitForEvent('download')
    await click('savePhoto')
    const download = await saved
    const path = folder + '/' + name + '.png'
    await download.saveAs(path)
    console.log(name, download.suggestedFilename(), statSync(path).size)
    assert.ok(statSync(path).size > 120000)
    assert.deepEqual(await page.evaluate(() => [game.timer, game.time, game.paused]), stamp)
    if (!touch) await key('Escape')
    else {
      await click('exitPhoto')
      assert.ok(await page.evaluate(() => game.paused))
      await click('close')
    }
    await page.waitForFunction((t) => game.time > t + 0.05, stamp[1])
    assert.equal(await page.evaluate(() => game.paused), false)
    await page.close()
  }
} finally {
  await browser.close()
  console.log('Browser diagnostics', errors.slice(0, 3))
}
assert.deepEqual(errors, [])
