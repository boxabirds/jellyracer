// Capture the live GPU frames at several positions, without postprocessing.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
const folder = process.env.OUT || 'captures/gallery'
const width = Number(process.env.W || 1240),
  height = Number(process.env.H || 740)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: Number(process.env.DPR || 1),
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (line) => {
  if (['error', 'warning'].includes(line.type())) errors.push(line.text().slice(0, 550))
})
const photo = async (name, delay = 600) => {
  await page.waitForTimeout(delay)
  const state = await page.evaluate(() => ({
    ok: document.getElementById('boot').hidden,
    stage: !!window.stage,
  }))
  assert.ok(state.ok && state.stage)
  await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 95 })
}
mkdirSync(folder, { recursive: true })
try {
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => !!window.stage, null, { timeout: 13500 })
  await photo('garage')
  await page.keyboard.press('2')
  await photo('ramune')
  await page.keyboard.press('3')
  await photo('yuzu')
  await page.keyboard.press('1')
  await page.keyboard.press('f')
  await photo('roam', 380)
  await page.evaluate(() => car.place(-233, 0, -1.59))
  await photo('lanterns', 900)
  await page.evaluate(() => car.place(0, 314, 2.26))
  await photo('pier', 960)
  await page.evaluate(() => car.place(120, 255, Math.PI))
  await photo('wheel')
  await page.evaluate(() => {
    car.place(-360, -244, -0.34)
    game.time = 29
  })
  await photo('bay', 1100)
  await page.evaluate(() => {
    game.weather.preset = 2
    game.weather.cover = 0.92
    game.weather.rain = 0.96
    car.place(0, -97, 0)
  })
  await photo('rain')
  await page.keyboard.press('Space')
  await photo('launch', 600)
  await page.waitForFunction(() => game.mode === 'race')
  await page.keyboard.down('w')
  await photo('racing', 2600)
  await page.keyboard.up('w')
  await page.keyboard.press('l')
  await page.keyboard.press('l')
  await page.waitForFunction(() => game.weather.night > 0.98)
  await page.evaluate(() => {
    game.select(1)
    game.start(true)
    game.countdown = 0.002
    game.time = 61.35 // Train passing overhead
  })
  // Yield the first few metres to Mochi so both cars are visible.
  await page.waitForFunction(() => game.timer > 0.68)
  await page.keyboard.down('w')
  await photo('night-race', 1970)
  await page.keyboard.up('w')
  await page.evaluate(() => {
    game.select(2)
    game.start(false)
    car.place(358, 167, -0.08)
    car.vz = -31
    game.weather.preset = 1
    game.weather.rain = game.weather.beads = 0
    game.weather.cover = 0.06
    game.onEvent('reset', 1)
  })
  await photo('moon-bay', 570)
  assert.deepEqual(errors, [])
} finally {
  console.log('Browser diagnostics', errors.slice(0, 3))
  await browser.close()
}
