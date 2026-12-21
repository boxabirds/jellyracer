// Run three uninterrupted laps, round-trip the saved selector and confirm
// a single result. Drive the same car and the same race clock throughout.
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'

const origin = process.env.URL || 'http://127.0.0.1:5173/'
const browser = await launchBrowser()
const out = process.env.OUT || 'captures/rounds'
mkdirSync(out, { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  const click = (id) => page.locator('#' + id).click()
  const ready = () => page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
  const shot = (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 92 })
  await page.goto(new URL('/?map=country', origin).href)
  await ready()
  assert.equal(await page.textContent('#courseName'), 'Meadow Run')
  await click('race')
  assert.equal(await page.inputValue('#courseRounds'), '1')
  await page.selectOption('#courseRounds', '3')
  await page.waitForFunction(() => {
    const info = document.querySelector('.coursePoster[data-slot="0"] [data-length]')
    return (
      info?.textContent.includes('3 laps') &&
      info.textContent.includes(((game.circuit.length * 3) / 1000).toFixed(2) + ' km')
    )
  })
  await page.waitForFunction(
    () => document.querySelector('.coursePoster[data-slot="0"] img').naturalWidth > 0,
  )
  await shot('picker')
  await click('close')
  await page.reload()
  await ready()
  await page.keyboard.press('2')
  await click('settings')
  await page.uncheck('#weatherOn')
  await click('close')
  await click('race')
  assert.equal(await page.inputValue('#courseRounds'), '3')
  await click('course0')
  await click('startRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.deepEqual(await page.evaluate(() => game.powers.kit.stock), [0, 0, 0])
  await page.waitForFunction(() => document.getElementById('roundInfo').textContent)
  assert.equal(await page.innerText('#roundInfo').then((t) => t.toLowerCase()), 'lap 1 / 3')
  await shot('grid')
  await page.evaluate(() => {
    const event = game.onEvent
    window.notices = []
    game.onEvent = (name, ...args) => {
      if (['start', 'finish', 'lap'].includes(name)) notices.push(name)
      return event(name, ...args)
    }
    window.pilot = new game.pilot.constructor(game.circuit)
    window.runUntil = (round, before) => {
      for (let i = 0; i < 120 * 160 && game.mode !== 'results' && game.lap.round === round; i++) {
        if (before && game.lap.next === game.circuit.gates.length - 1) break
        game.tick(
          game.mode === 'race'
            ? pilot.drive(car, game.rival, game.weather.water, 0.985)
            : { gas: 0, brake: 0, turn: 0, drift: false },
        )
      }
    }
  })
  for (let lap = 1; lap <= 3; lap++) {
    await page.evaluate((l) => window.runUntil(l, true), lap)
    await page.waitForFunction(
      (l) => document.getElementById('nextTurn').textContent.includes(l === 3 ? 'FINISH' : 'NEXT LAP'),
      lap,
      { timeout: 6000 },
    )
    await shot('line-' + lap)
    const result = await page.evaluate((l) => {
      window.runUntil(l, false)
      return {
        mode: game.mode,
        lap: game.lap.round,
        finish: game.lap.finish,
        won: game.wonGame,
        speed: car.speed,
        gates: game.lap.passed,
        elapsed: game.timer,
        notices: window.notices,
      }
    }, lap)
    console.log('Crossing', lap, result)
    assert.equal(result.gates, lap * 9)
    assert.ok(result.elapsed > lap * 60)
    if (lap < 3) {
      assert.equal(result.mode, 'race')
      assert.equal(result.lap, lap + 1)
      assert.equal(result.finish, 0)
      assert.equal(result.won, false)
      assert.ok(result.speed > 8)
      assert.deepEqual(result.notices, Array(lap).fill('lap'))
      await page
        .locator('#roundInfo')
        .filter({ hasText: 'Lap ' + (lap + 1) + ' / 3' })
        .waitFor()
      assert.equal(await page.isVisible('#resultsPane'), false)
      assert.equal(await page.evaluate(() => localStorage.getItem('jellyracer.v1.record.0')), null)
      assert.ok(await page.evaluate(() => sound.radio.driving))
      await shot('lap-' + (lap + 1))
      continue
    }
    assert.equal(result.mode, 'results')
    assert.equal(result.won, true)
    assert.deepEqual(result.notices, ['lap', 'lap', 'finish'])
    await page.locator('#resultsPane').waitFor()
    assert.equal(await page.innerText('#again'), 'Rematch')
    assert.equal(await page.isVisible('#nextCircuit'), true)
    assert.match(await page.textContent('#title'), /You win/)
    assert.match(await page.textContent('#resultMeta'), /3 laps/)
    assert.match(await page.textContent('#resultMeta'), /best lap/i)
    assert.ok(
      await page.evaluate(() => {
        const entry = JSON.parse(localStorage.getItem('jellyracer.v1.record.0'))
        return (
          entry.medal >= 0 &&
          entry.splits.length === 9 &&
          entry.time === game.lap.bestSplits().at(-1) &&
          entry.time < game.timer / 2
        )
      }),
    )
    await shot('finish')
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('#panel, #resultsPane button')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
          .map((e) => [e.id, e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight]),
      )
      await shot('final-' + width)
      assert.deepEqual(clipped, [], width + ' × ' + height + ' · ' + clipped.join(', '))
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('again')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.deepEqual(
    await page.evaluate(() => [game.lap.round, game.lap.rounds, game.lap.passed, game.wonGame]),
    [1, 3, 0, false],
  )
  await page.evaluate(() => {
    window.pilot = new game.pilot.constructor(game.circuit)
    window.runUntil(1, false)
  })
  await page.keyboard.press('Escape')
  await click('restart')
  await page.waitForFunction(() => game.mode === 'countdown' && game.lap.round === 1)
  assert.equal(await page.evaluate(() => game.lap.passed), 0)
  await page.keyboard.press('Escape')
  await click('home')
  await click('roam')
  assert.equal(await page.isVisible('#roundInfo'), false)
  assert.deepEqual(errors, [])
  console.log('Solo continuous laps, best split, one finish, rematch, restart and free roam passed')
} finally {
  await browser.close()
}
