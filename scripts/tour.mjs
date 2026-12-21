// Check navigation, pickups, progress and the race map through real controls.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const url = process.env.URL || 'http://127.0.0.1:5183'
const errors = []
mkdirSync('captures/tour', { recursive: true })
for (const touch of [false, true]) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1300, height: 850 },
    hasTouch: touch,
    isMobile: touch,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 215))
  })
  const click = async (selector) => (touch ? page.tap(selector) : page.click(selector))
  const shot = (name) =>
    page.screenshot({ path: 'captures/tour/' + (touch ? 'mobile-' : '') + name + '.jpg', quality: 90 })
  const ready = async () => {
    await page.waitForFunction(() => document.querySelector('#boot').hidden)
  }
  try {
    page.setDefaultTimeout(10000)
    await page.goto(url)
    await ready()
    await click('#roam')
    await click('#mapWrap')
    await shot('map')
    await click('.location[data-target="0"]')
    await page.waitForFunction(() => game.tour.path.length > 1)
    assert.equal(await page.evaluate(() => game.tour.target), 0)
    await page.waitForFunction(() => game.companion.destination === 0)
    await page.keyboard.down('w')
    await page.waitForFunction(() => car.z < -32)
    await shot('star')
    if (touch) {
      await page.setViewportSize({ width: 844, height: 390 })
      await shot('landscape')
      await page.setViewportSize({ width: 390, height: 844 })
    }
    await page.waitForFunction(() => game.tour.found.size === 1)
    await page.waitForFunction(() => game.companion.destination !== 0)
    await page.keyboard.up('w')
    await page.waitForTimeout(150)
    await shot('pickup')
    if (touch) await click('#stars')
    else await page.keyboard.press('g')
    assert.equal(await page.locator('.location:disabled').count(), 1)
    for (let i = 1; i < 8; i++) {
      await click('.location[data-target="' + i + '"]')
      await page.waitForFunction(() => game.tour.path.length > 1)
      // Isolate map geometry from player skill. Walk the generated path
      // at metre intervals and verify that each segment is drivable.
      const report = await page.evaluate(() => {
        const path = game.tour.path,
          end = path.at(-1),
          blocked = []
        for (let k = 1; k < path.length; k++) {
          const a = path[k - 1],
            b = path[k]
          const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z))
          for (let j = 0; j < n; j++) {
            const x = a.x + ((b.x - a.x) * j) / n,
              z = a.z + ((b.z - a.z) * j) / n
            if (!game.obstacles.clear(x, z, 1.03)) blocked.push({ x, z })
          }
        }
        car.place(end.x, end.z, 0)
        return { blocked }
      })
      assert.deepEqual(report.blocked, [])
      await page.waitForFunction((id) => game.tour.found.has(id), i)
      await click('#stars')
    }
    await shot('complete')
    await page.reload()
    await ready()
    await click('#roam')
    assert.ok(await page.evaluate(() => game.tour.complete))
    await click('#stars')
    await click('[data-target="-2"]')
    assert.equal(await page.evaluate(() => game.tour.found.size), 0)
    await click('#challenge')
    await click('#mapWrap')
    await shot('course')
    await click('[data-target="-1"]')
    assert.equal(await page.evaluate(() => !game.paused && game.racing), true)
    await page.evaluate(() => {
      game.countdown = 0.002
      const p = game.circuit.sample(game.lap.goal.s + 31)
      car.place(p.x, p.z, p.heading)
      game.onEvent('reset', 1)
    })
    await page.locator('#regain').waitFor({ state: 'visible' })
    await shot('missed')
    await click('#regain')
    await page.locator('#regain').waitFor({ state: 'hidden' })
    assert.deepEqual(await page.evaluate(() => [game.lap.next, game.lap.splits.length, car.z]), [0, 0, 12])
    console.log(touch ? 'Touch' : 'Desktop', 'tour passed')
  } finally {
    await page.close()
  }
}
await browser.close()
assert.deepEqual(errors, [])
