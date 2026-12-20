import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'

const folder = 'captures/street'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const errors = []
const page = await browser.newPage({ viewport: { width: 1320, height: 814 } })
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 420))
})
const shot = (name) => page.screenshot({ path: folder + '/' + name + '.jpg', quality: 96 })
try {
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.stage)
  await page.keyboard.press('f')
  await page.evaluate(() => {
    car.place(-5.3, -17.2, -Math.PI / 2)
    game.onEvent('reset', 1)
    game.crowd.all = []
  })
  await page.waitForTimeout(280)
  await shot('before')
  for (const [kind, w] of [
    ['tree', 8.5],
    ['lamp', 11],
    ['vendor', 16],
  ]) {
    await page.evaluate((frequency) => {
      const prop = game.obstacles
        .near(-12, -17)
        .find((b) => b.flex?.frequency === frequency && b.x < 0 && b.x > -16)
      if (!prop) throw Error('Object not found at ' + frequency)
      window.fixture = prop
      // The approach to the vending machine just clears the planter.
      car.place(prop.x + 6, prop.z - (frequency === 16 ? 0.48 : 0), -Math.PI / 2)
      game.onEvent('reset', 1)
      car.vx = -16
    }, w)
    // Initial fixture displacement precedes the end of shell compression.
    // Require an actual rebound before the fixture swings back.
    await page.waitForFunction(() => window.fixture.flex.x < -0.091 && car.vx > 3, null, { timeout: 1800 })
    const contact = await page.evaluate(() => [
      car.vx,
      fixture.flex.x,
      Math.max(...car.gel.points.map(Math.abs)),
    ])
    console.log(kind, 'rebound & deflection', contact)
    assert.ok(contact[0] > 3 && contact[2] > 0.075)
    await shot(kind)
    await page.waitForFunction(() => fixture.flex.x > 0.02, null, { timeout: 1500 })
    await page.waitForTimeout(130)
  }
  await page.waitForTimeout(1020)
  assert.ok(await page.evaluate(() => Math.abs(fixture.flex.x) < 0.01))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  console.log('Diagnostics', errors)
}
