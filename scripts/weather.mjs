import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const path = 'captures/weather'
const size = { width: 1440, height: 810 }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
mkdirSync(path, { recursive: true })
try {
  const page = await browser.newPage({ viewport: size })
  page.setDefaultTimeout(10500)
  const errors = []
  page.on('console', (e) => {
    if (['error', 'warning'].includes(e.type())) {
      const msg = e.text().slice(0, 530)
      if (errors.length < 3) console.log(msg)
      errors.push(msg)
    }
  })
  page.on('pageerror', (e) => {
    console.log('page error', e.message)
    errors.push(e.message)
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const photo = async (label, delay = 200) => {
    await page.waitForTimeout(delay)
    await page.screenshot({ path: path + '/' + label + '.jpg', quality: 96 })
  }
  const press = (key) => page.keyboard.press(key)
  await page.click('#roam')
  await page.waitForFunction(() => game.mode === 'roam')
  await press('Tab')
  await photo('cockpit', 850)
  await page.evaluate(() => {
    game.difficulty = 2
    game.weather.preset = 2
  })
  await page.waitForFunction(() => game.wipers.film > 0.77)
  assert.equal(await page.evaluate(() => game.wipers.active), false)
  await photo('unwiped', 1300)
  await press('e')
  await page.waitForFunction(() => game.wipers.active && game.wipers.travel > 1.18)
  await page.evaluate(() => {
    game.wipers.cycle = 1.275
    game.paused = true
    stage.dirty = true
  })
  await photo('stroke')
  await page.evaluate(() => {
    game.paused = false
    game.wipers.cycle = 1.48
    game.paused = true
    stage.dirty = true
  })
  await photo('cleared')
  await page.evaluate(() => {
    game.paused = false
  })
  await press('e')
  await page.waitForFunction(() => game.wipers.phase === 0)
  await page.evaluate(() => {
    game.difficulty = 1
    game.wipers.reset()
  })
  await page.waitForFunction(() => game.wipers.active && game.wipers.travel > 1.38)
  await page.setViewportSize({ width: 450, height: 884 })
  await photo('portrait', 470)
  await page.setViewportSize(size)
  await press('c')
  await photo('downpour', 470)
  await page.evaluate(() => {
    game.weather.preset = 1
  })
  await page.waitForFunction(() => game.wipers.stopped > 0.2 && !game.wipers.active)
  await photo('after', 740)
  assert.deepEqual(errors, [])
  console.log('Cockpit, camera cycle, heavy rain, Pro manual and auto wipers, return to park passed.')
} finally {
  await browser.close()
}
