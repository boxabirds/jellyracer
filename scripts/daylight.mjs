import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const dest = 'captures/weather'
mkdirSync(dest, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('console', (e) => {
    if (['warning', 'error'].includes(e.type())) {
      errors.push(e.text().slice(0, 230))
      if (errors.length < 3) console.log(errors.at(-1))
    }
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:8787/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.click('#settings')
  assert.equal(await page.isChecked('#weatherOn'), true)
  await page.selectOption('#climate', 'Rain')
  await page.uncheck('#weatherOn')
  assert.equal(await page.isDisabled('#climate'), true)
  await page.click('#close')
  await page.click('#roam')
  await page.waitForFunction(() => game.mode === 'roam' && game.weather.water < 0.065)
  assert.ok(await page.evaluate(() => game.weather.rain < 0.005))
  await page.click('#settings')
  await page.check('#weatherOn')
  await page.selectOption('#climate', 'After rain')
  await page.selectOption('#lighting', 'Cycle')
  await page.click('#close')
  await page.evaluate(async () => {
    const renderer = stage.renderer
    window.frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    window.t = performance.now() + 20
    window.idle = { gas: 0, brake: 0, turn: 0, drift: false }
    game.weather.water = 0.89
    game.weather.cover = 0.05
  })
  for (const [label, time, x, z, h] of [
    ['sunset', 0, -2, 12, 0],
    ['side', 12, 12, -51, -0.35],
    ['quay', 78, -360, 230, 0],
    ['quay-night', 81, -290, -420, Math.PI / 2],
    ['dusk', 29, -6, -67, -0.822],
    ['morning', 147, 0, 66, 0.31],
    ['sunrise', 152, -2, 12, 0],
    ['noon', 168, -2, 12, 0],
    ['morning-quay', 137, 362, -178, 0.74],
  ]) {
    await page.evaluate(
      async ({ x, z, h, time }) => {
        car.place(x, z, h)
        game.rival.place(22, 60, 1.57)
        game.weather.lightClock = time
        for (let i = 0; i < 8; i++) {
          game.weather.lightClock = time
          game.weather.tick(0.613)
        }
        game.onEvent('reset', 1)
        for (let i = 0; i < 5; i++) {
          window.frame((window.t += 16.667))
          await stage.renderer.backend.device.queue.onSubmittedWorkDone()
        }
      },
      { x, z, h, time },
    )
    await page.screenshot({ path: dest + '/' + label + '.jpg', quality: 95 })
  }
  assert.deepEqual(errors, [])
  console.log('Weather switch and cycle, morning and night lighting passed')
} finally {
  await browser.close()
}
