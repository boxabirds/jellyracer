// Browser acceptance run. The smoke test uses public buttons, keys and
// pointer events. It inspects live positions in addition to taking captures.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
mkdirSync('captures/play', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const errors = []
const mobile = !!process.env.TOUCH
const page = await browser.newPage({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  hasTouch: mobile,
  isMobile: mobile,
})
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 280))
})
const capture = async (id) => {
  await page.waitForTimeout(200)
  await page.screenshot({ timeout: 30000, path: 'captures/play/' + (mobile ? 'mobile-' : '') + id + '.png' })
}
const click = (id) => page.locator('#' + id).click()
const key = (code) => page.keyboard.press(code)
const state = () => page.evaluate(() => [game.mode, game.paused, car.spec.id, game.course])
try {
  page.setDefaultTimeout(7500)
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => document.querySelector('#boot').hidden)
  await capture('menu')
  await click('next')
  assert.equal((await state())[2], 'ramune')
  await capture('ramune')
  await click('next')
  assert.equal((await state())[2], 'yuzu')
  await capture('yuzu')
  await click('next')
  assert.equal((await state())[2], 'boba')
  await capture('boba')
  await click('next')
  assert.equal((await state())[2], 'sakura')
  await click('prev')
  assert.equal((await state())[2], 'boba')
  await click('prev')
  await click('course')
  await capture('courses')
  await click('course2')
  await click('close')
  assert.equal((await state())[3], 2)
  await click('roam')
  if (mobile) {
    await page.locator('[data-hold=KeyW]').waitFor({ state: 'visible' })
    const r = await page.locator('[data-hold=KeyW]').boundingBox()
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: r.x + 12, y: r.y + 19 }],
    })
    await page.waitForTimeout(1400)
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await page.keyboard.down('w')
    await page.waitForTimeout(1500)
    await page.keyboard.up('w')
  }
  const speed = await page.evaluate(() => car.speed)
  console.log('Roam speed m/s', speed)
  assert.ok(speed > 4)
  await capture('roam')
  await click('settings')
  assert.equal((await state())[1], true)
  await page.selectOption('#climate', { label: 'Rain' })
  await capture('settings')
  await click('home')
  await click('prev')
  await click('race')
  // The recovery checks below need a long northbound opening straight
  // with no gate before 38 m. Sugar Pier now faces east.
  await click('course1')
  await click('startRace')
  assert.equal((await state())[3], 1)
  await capture('start')
  await page.waitForFunction(() => game.mode === 'race')
  await page.keyboard.down('w')
  await page.waitForFunction(() => game.rival.z < 4 && car.z < 6 && sound.ready)
  await page.keyboard.up('w')
  // The first recovery goes back to the grid. Once enough of the straight
  // is verified, the next one should keep some progress. Trigger both by
  // distance so that screenshot time cannot select the wrong case.
  await key('r')
  assert.ok(await page.evaluate(() => car.z > 11.5 && game.lap.next === 0 && Math.abs(car.speed) < 0.1))
  await page.keyboard.down('w')
  await page.waitForFunction(() => game.lap.safe > 38)
  await page.keyboard.up('w')
  await capture('race')
  await key('Escape')
  const before = await page.evaluate(() => game.lap.safe)
  await click('resume')
  await key('r')
  const after = await page.evaluate(() => ({
    s: game.lap.s,
    next: game.lap.next,
    z: car.z,
    speed: car.speed,
  }))
  console.log('Recovery on first straight', before, after)
  assert.equal(after.next, 0)
  assert.ok(after.s >= 18 && after.s <= before - 10)
  assert.ok(Math.abs(after.z - (12 - after.s)) < 0.1 && Math.abs(after.speed) < 0.1)
  await key('v')
  await key('c')
  await key('m')
  assert.equal(await page.evaluate(() => sound.enabled), false)
  await page.setViewportSize({ width: 838, height: 397 })
  await capture('wide')
  await click('settings')
  await click('home')
  await capture('landscape')
  console.log('PASS', await state())
} finally {
  console.log('Browser diagnostics', errors.slice(0, 6))
  await browser.close()
}
assert.equal(errors.length, 0)
