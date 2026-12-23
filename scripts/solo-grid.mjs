// Check the visible four-car field, including a loss to a driver other
// than the first AI. Run the real physics clock between screenshots.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { deckHalfWidth, skylineId } from '../src/game/skyway.ts'
import { launchBrowser } from './browser.mjs'

const origin = process.env.URL || 'http://127.0.0.1:5173/'
const out = process.env.OUT || 'captures/solo-grid'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  const shot = (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 92 })
  const click = (id) => page.locator('#' + id).click()
  const frames = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  await page.goto(new URL('/?map=harbour&rounds=2&time=sunrise&car=yuzu', origin).href)
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const names = ['Mochi', 'Tora', 'Sumi']
  await page.keyboard.press('/')
  await page.waitForSelector('#helpPane')
  assert.deepEqual(await page.locator('.rivalBio b').allTextContents(), names)
  await shot('profiles')
  await click('close')
  await click('race')
  assert.deepEqual(await page.locator('#seriesInfo b').allTextContents(), names)
  await page.evaluate(() => {
    game.frame = () => {}
    game.weather.preset = 2
  })
  await click('startRace')
  await page.waitForFunction(
    () => game.mode === 'countdown' && document.querySelectorAll('.soloTag:not([hidden])').length === 3,
  )
  const initial = () =>
    page.evaluate(() => ({
      drivers: game.drivers.map((c) => c.spec.id),
      power: [game.powers.kit, ...game.soloRivals.map((r) => game.powers.rival(r.car).kit)].map(
        (k) => k.stock,
      ),
      field: document.querySelector('#fieldSize').textContent,
      portraits: [...document.querySelectorAll('.soloTag img')].filter((i) => i.naturalWidth > 0).length,
    }))
  const fresh = {
    drivers: ['yuzu', 'ramune', 'sakura', 'boba'],
    power: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
    field: '/ 4',
    portraits: 3,
  }
  assert.deepEqual(await initial(), fresh)
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [1024, 600],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await frames()
    await shot('start-' + width)
    const result = await page.evaluate(() => {
      const tags = [...document.querySelectorAll('.driverTag:not([hidden]) span')]
      const boxes = [...tags, document.getElementById('count'), document.getElementById('guidance')].map(
        (t) => t.getBoundingClientRect(),
      )
      const overlap = boxes.some((a, i) =>
        boxes.slice(i + 1).some((b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y),
      )
      const cut = boxes.some((b) => b.x < 0 || b.right > innerWidth || b.y < 0 || b.bottom > innerHeight)
      return { names: tags.map((t) => t.textContent), overlap, cut }
    })
    assert.deepEqual(
      result,
      { names: [...names, 'You'], overlap: false, cut: false },
      width + ' ' + JSON.stringify(result),
    )
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await frames()
  await page.evaluate(() => {
    window.stepGrid = (seconds) => {
      const idle = { turn: 0, gas: 0, brake: 0, drift: false }
      for (let i = 0; i < seconds * 120 && game.mode !== 'results'; i++) game.tick(idle)
    }
    stepGrid(6)
  })
  await page.waitForFunction(() => document.querySelector('#place').textContent === '4')
  await shot('last')
  await page.keyboard.press('g')
  await page.waitForSelector('#guidePane .roster')
  await shot('map')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('#guidePane .roster').tap()
  await page.waitForSelector('#guidePane .rivalBio')
  assert.deepEqual(await page.locator('#guidePane .rivalBio b').allTextContents(), names)
  assert.ok(await page.locator('#panel').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.locator('#guidePane .rivalBio').last().scrollIntoViewIfNeeded()
  await frames()
  await shot('scouting-320')
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('close')
  const result = await page.evaluate(() => {
    // Leave the approach to the timing line open for the second lap.
    game.player.place(-2.18, 36, 0)
    stepGrid(415)
    return {
      mode: game.mode,
      first: game.driverName(game.bestRival.slot),
      place: game.place,
      laps: game.bestRival.lap.round,
    }
  })
  console.log('Finish', result)
  assert.equal(result.mode, 'results')
  assert.equal(result.laps, 2)
  assert.equal(result.place, 4)
  assert.ok(['Tora', 'Sumi'].includes(result.first))
  await page.waitForSelector('#soloOrder')
  assert.match(await page.textContent('#title'), new RegExp(result.first + ' wins'))
  const order = await page.locator('#soloOrder strong').allTextContents()
  assert.equal(order[0], result.first)
  const speeds = await page.locator('#soloOrder .peak').allTextContents()
  assert.equal(speeds.length, 4)
  for (const peak of speeds.slice(0, 3)) assert.ok(parseInt(peak) >= 200, peak)
  console.log('Peak speeds', speeds)
  assert.equal(order[3], 'You')
  assert.deepEqual(order.slice(0, 3).sort(), names.toSorted())
  assert.equal(await page.isVisible('#nextCircuit'), false)
  const margins = await page.locator('#soloOrder em').allTextContents()
  for (const gap of margins.slice(1)) assert.match(gap, /^\+\d+\.\d{2} s \d+(?:\.\d)? m$/)
  console.log('Gaps at the flag', margins)
  await shot('finish')
  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await frames()
    assert.ok(await page.locator('#soloOrder').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('finish-' + width)
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('again')
  await page.waitForFunction(
    () => game.mode === 'countdown' && document.querySelector('#place').textContent === '1',
  )
  assert.deepEqual(await initial(), fresh)
  // An eliminated car drops out of the live field. Its slot and
  // portrait stay with the right driver in the final standings.
  const dnf = await page.evaluate(
    ({ id, width }) => {
      game.select(1)
      game.route(id)
      game.difficulty = 2
      game.rounds = 1
      game.start(true)
      const input = { turn: 0, gas: 0, brake: 0, drift: false }
      const pilot = new game.pilot.constructor(game.circuit)
      const rival = game.soloRivals[0]
      let pushed = false
      for (let i = 0; i < 120 * 205 && game.mode !== 'results'; i++) {
        const ride = rival.car.ride
        if (!pushed && ride && ride.s > 718) {
          ride.u = width - 0.49
          ride.du = 9
          pushed = true
        }
        game.tick(
          game.mode === 'race' ? pilot.drive(game.player, game.rival, game.weather.water, 0.972) : input,
        )
      }
      return [pushed, !!rival.retired, game.drivers.length, game.mode]
    },
    { id: skylineId, width: deckHalfWidth },
  )
  assert.deepEqual(dnf, [true, true, 3, 'results'])
  await page.waitForFunction(
    () => document.querySelector('#soloOrder div:last-child em')?.textContent === 'DNF',
  )
  assert.equal(await page.textContent('#soloOrder div:last-child strong'), 'Mochi')
  assert.equal(await page.textContent('#resultTime'), await page.textContent('#soloOrder div:first-child em'))
  await frames()
  await shot('edge')
  assert.deepEqual(errors, [])
  console.log(
    'Four distinct cars, names, portraits, live place, AI win, fresh rematch, mobile grid and Pro retirement passed',
  )
} finally {
  await browser.close()
}
