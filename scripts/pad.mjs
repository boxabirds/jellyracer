import { chromium } from 'playwright-core'
import { collectBottles } from './bottles.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const folder = 'captures/pad'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const diagnostics = []
try {
  const page = await browser.newPage({ viewport: { width: 1160, height: 740 } })
  page.on('pageerror', (e) => diagnostics.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) diagnostics.push(m.text().slice(0, 220))
  })
  await page.addInitScript(() => {
    window.rumbles = []
    window.pad = {
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
      vibrationActuator: { playEffect: async (kind, options) => window.rumbles.push([kind, options]) },
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, window.pad, null, null] })
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game && document.hasFocus())
  const frames = (n = 3) =>
    page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r))
    }, n)
  const button = async (n, value) => {
    await page.evaluate(
      ([n, v]) => Object.assign(window.pad.buttons[n], { pressed: v > 0.55, value: v }),
      [n, value],
    )
    await frames()
  }
  const tap = async (n) => {
    await button(n, 1)
    await button(n, 0)
  }
  const active = () => page.evaluate(() => document.activeElement.id)
  const state = () => page.evaluate(() => [game.mode, game.selected, game.course, game.paused])
  const shot = (name) => page.screenshot({ path: folder + '/' + name + '.jpg', quality: 92 })
  await tap(4)
  assert.deepEqual(await state(), ['garage', 3, 0, false])
  assert.equal(await page.locator('#model').textContent(), 'Boba Jet')
  await tap(5)
  assert.deepEqual(await state(), ['garage', 0, 0, false])
  await tap(5)
  assert.deepEqual(await state(), ['garage', 1, 0, false])
  await shot('garage')
  await tap(3)
  assert.equal(await active(), 'startRace')
  await tap(15)
  assert.equal(await active(), 'startRace')
  await tap(12)
  await tap(12)
  assert.equal(await active(), 'courseRounds')
  await tap(15)
  assert.equal(await page.inputValue('#courseRounds'), '2')
  await tap(14)
  assert.equal(await page.inputValue('#courseRounds'), '1')
  await tap(1)
  assert.deepEqual(await state(), ['garage', 1, 1, false])
  await tap(9)
  assert.equal(await active(), 'close')
  await tap(13)
  assert.equal(await active(), 'volume')
  await tap(14)
  assert.equal(await page.locator('#volume').inputValue(), '64')
  await tap(13)
  assert.equal(await active(), 'music')
  await tap(0)
  assert.equal(await page.evaluate(() => sound.radio.enabled), false)
  await tap(0)
  await tap(13)
  assert.equal(await active(), 'musicVolume')
  await tap(14)
  assert.equal(await page.locator('#musicVolume').inputValue(), '59')
  await tap(13)
  assert.equal(await active(), 'weatherOn')
  await tap(13)
  await tap(13)
  assert.equal(await active(), 'lighting')
  assert.equal(await page.locator('#lighting').inputValue(), 'Random')
  await tap(15)
  assert.equal(await page.locator('#lighting').inputValue(), 'Sunset')
  await tap(15)
  assert.equal(await page.evaluate(() => game.weather.lighting), 1)
  await tap(13)
  assert.equal(await active(), 'level')
  await tap(15)
  assert.equal(await page.evaluate(() => game.difficulty), 2)
  await shot('settings')
  await tap(1)
  await tap(2)
  assert.deepEqual(await state(), ['roam', 1, 1, false])
  const firstSong = await page.evaluate(() => sound.radio.current.title)
  await tap(11)
  assert.notEqual(await page.evaluate(() => sound.radio.current.title), firstSong)
  await tap(8)
  await tap(13)
  assert.equal(await page.evaluate(() => document.activeElement.dataset.target), '0')
  await tap(0)
  assert.equal(await page.evaluate(() => game.tour.target), 0)
  await button(7, 0.76)
  await page.evaluate(() => {
    window.pad.axes[0] = -0.5
  })
  await frames(41)
  const drive = await page.evaluate(() => [car.speed, car.throttle, car.steer])
  assert.ok(drive[0] > 0.5 && drive[1] > 0.5 && drive[1] < 0.825 && drive[2] < -0.09)
  await page.evaluate(() => {
    window.pad.axes[0] = 0
    game.onEvent('impact', 12, car)
  })
  await button(7, 0)
  assert.equal(await page.evaluate(() => window.rumbles.at(-1)[1].strongMagnitude), 0.5)
  await button(6, 0.45)
  await frames(9)
  const braking = await page.evaluate(() => [car.speed, car.brake])
  console.log({ drive, braking })
  assert.ok(braking[0] < drive[0] && braking[1] > 0.4 && braking[1] < 0.5)
  await button(6, 0)
  await button(2, 1)
  assert.ok(await page.evaluate(() => car.hand > 0.2))
  await button(2, 0)
  await tap(0)
  assert.ok(await page.evaluate(() => game.mode === 'roam' && game.nitro.remaining > 4))
  await page.waitForFunction(() => car.nitro === 1)
  await tap(5)
  assert.equal(await page.isVisible('#photoUI'), true)
  const x = await page.evaluate(() => stage.camera.position.x)
  await page.evaluate(() => {
    window.pad.axes[0] = -0.63
  })
  await frames(8)
  await page.evaluate(() => {
    window.pad.axes[0] = 0
  })
  assert.ok(Math.abs((await page.evaluate(() => stage.camera.position.x)) - x) > 0.17)
  await tap(15)
  assert.equal(await page.locator('#exposure').inputValue(), '1')
  await tap(1)
  assert.equal(await page.isVisible('#photoUI'), false)
  await tap(12)
  assert.ok(await page.evaluate(() => Math.abs(car.z - 12) < 0.1))
  assert.ok(await page.evaluate(() => !game.nitro.ready && !car.nitro))
  await button(4, 1)
  assert.deepEqual(await page.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
  for (const arrow of [14, 13, 15]) await tap(arrow)
  assert.ok(await page.evaluate(() => !car.glued && !car.smoke && !game.powers.slicks.length))
  await page.evaluate(collectBottles)
  for (const arrow of [14, 13, 15]) await tap(arrow)
  assert.ok(await page.evaluate(() => car.glued && car.smoke > 0 && game.powers.slicks.length === 1))
  assert.deepEqual(await page.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
  await tap(0)
  await button(4, 0)
  assert.deepEqual(await state(), ['countdown', 1, 1, false])
  assert.equal(await page.evaluate(() => game.nitro.ready), true)
  assert.deepEqual(await page.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
  await tap(9)
  assert.equal(await page.evaluate(() => game.paused), true)
  await tap(9)
  assert.equal(await page.evaluate(() => game.paused), false)
  await button(0, 1)
  await page.waitForFunction(() => document.getElementById('nitro').dataset.state === 'armed')
  await page.waitForFunction(() => game.mode === 'race' && game.nitro.remaining > 4)
  await button(0, 0)
  await page.evaluate(() => {
    window.pad = null
  })
  await frames()
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('usingPad')), false)
  assert.deepEqual(diagnostics, [])
  console.log(
    'Pad navigation, circuit, settings, analog drive, vibration, photo, recovery, race and disconnect OK',
    drive,
  )
} finally {
  console.log('Pad diagnostics', diagnostics.slice(0, 2))
  await browser.close()
}
