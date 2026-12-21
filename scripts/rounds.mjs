// Run three complete solo races through the normal physics and gates, including
// a final round where the series winner comes second. No saved state required.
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
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (id) => page.locator('#' + id).click()
  const ready = () => page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
  const shot = (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 92 })
  await page.goto(new URL('/?map=country', origin).href)
  await ready()
  assert.equal(await page.textContent('#courseName'), 'Meadow Run')
  await click('race')
  assert.equal(await page.inputValue('#courseRounds'), '1')
  await page.selectOption('#courseRounds', '3')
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
  for (let round = 1; round <= 3; round++) {
    await page
      .locator('#roundInfo')
      .filter({ hasText: 'Round ' + round + ' / 3' })
      .waitFor()
    if (round === 2) {
      await page.keyboard.press('Escape')
      await click('restart')
      await page.waitForFunction(() => game.mode === 'countdown' && game.series.round === 2)
      assert.deepEqual(await page.evaluate(() => game.series.points), [1, 0])
    }
    await shot('grid-' + round)
    const result = await page.evaluate(
      (pace) => {
        const pilot = new game.pilot.constructor(game.circuit)
        for (let i = 0; i < 120 * 220 && game.mode !== 'results'; i++) {
          game.tick(
            game.mode === 'race'
              ? pilot.drive(car, game.rival, game.weather.water, pace)
              : { gas: 0, brake: 0, turn: 0, drift: false },
          )
        }
        return [game.mode, game.leading, game.wonGame, game.series.points, game.lap.finish, game.aiLap.finish]
      },
      round === 3 ? 0.54 : 0.985,
    )
    console.log('Round', round, result)
    assert.deepEqual(result.slice(0, 4), ['results', round !== 3, true, [Math.min(round, 2), +(round === 3)]])
    await page.locator('#standings .you').waitFor()
    assert.equal(await page.isVisible('#nextCircuit'), round === 3)
    assert.equal(await page.innerText('#again'), round < 3 ? 'Next round' : 'Rematch')
    await shot('standings-' + round)
    if (round === 3) {
      assert.match(await page.textContent('#title'), /You win/)
      assert.match(await page.textContent('#roundResult'), /Mochi won round 3/)
      assert.deepEqual(await page.locator('#standings strong').allTextContents(), ['2 pts', '1 pt'])
    }
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('#panel, #resultsPane button')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
          .map((e) => e.id),
      )
      if (round === 3) await shot('final-' + width)
      assert.deepEqual(clipped, [], width + ' × ' + height + ' · ' + clipped.join(', '))
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    if (round === 1) await page.keyboard.press('Enter')
    else await click('again')
  }
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.deepEqual(await page.evaluate(() => [game.series.round, game.series.points]), [1, [0, 0]])
  await page.keyboard.press('Escape')
  await click('home')
  await click('roam')
  assert.equal(await page.isVisible('#roundInfo'), false)
  assert.deepEqual(errors, [])
  console.log('Solo rounds, restart, standings, rematch and free roam passed')
} finally {
  await browser.close()
}
