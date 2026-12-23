// Simulate at the normal physics step, omitting intermediate video frames.
import { courses, Circuit } from '../src/game/circuit.ts'
import { paceDriver } from './pace-driver.mjs'
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
const folder = process.env.OUT || 'captures/records'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const diagnostics = []
try {
  const page = await browser.newPage({ viewport: { width: 1290, height: 812 } })
  page.on('pageerror', (e) => diagnostics.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) diagnostics.push(m.text().slice(0, 200))
  })
  const shot = (name) => page.screenshot({ path: folder + '/' + name + '.jpg', quality: 91 })
  const ready = () => page.waitForFunction(() => window.game)
  const click = (id) => page.click('#' + id)
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await ready()
  await page.keyboard.press('2')
  const gateCounts = courses.map((_, i) => new Circuit(i).gates.length)
  for (let i = 0; i < gateCounts.length; i++) {
    if (i === 0) await click('race')
    else assert.equal(await page.evaluate(() => game.course), i)
    await click('course' + i)
    await click('startRace')
    await page.evaluate(paceDriver, 2.04)
    const result = await page.evaluate(() => {
      const g = game
      let guard = 0
      const timeout = 120 * Math.max(191, g.circuit.length / 25)
      while (g.mode !== 'results' && guard++ < timeout) {
        g.tick(window.driveLap())
      }
      return [g.leading, g.mode, g.lap.splits.length, g.timer]
    })
    console.log(result)
    assert.deepEqual(result.slice(0, 3), [true, 'results', gateCounts[i]])
    await page.locator('#again').waitFor()
    assert.match(await page.locator('#resultMeta').innerText(), /New personal best/)
    await page.waitForTimeout(425)
    await shot('podium' + i)
    assert.ok(await page.locator('#nextCircuit').isVisible())
    if (i === 0 || i === gateCounts.length - 1) {
      assert.equal(
        (await page.locator('#nextCircuit span').textContent()).trim(),
        i === 0 ? 'Next · Harbour Run' : 'View trophies',
      )
      for (const [width, height] of [
        [320, 568],
        [352, 640],
        [390, 844],
        [568, 320],
        [640, 360],
        [667, 375],
        [844, 390],
        [852, 411],
        [768, 1024],
        [1024, 768],
      ]) {
        await page.setViewportSize({ width, height })
        const clipped = await page.evaluate(() => {
          const panel = document.getElementById('panel')
          const elements = [panel, ...document.querySelectorAll('#resultsPane button')]
          return elements
            .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
            .map((el) => [el.id, el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight])
        })
        assert.deepEqual(
          clipped,
          [],
          'Clipped results at ' + width + 'x' + height + ' ' + JSON.stringify(clipped),
        )
        if (width === 320 || width === 568) await shot('podium' + i + '-' + width)
      }
      await page.setViewportSize({ width: 1290, height: 812 })
    }
    await click('nextCircuit')
    await page.locator('#tracksPane').waitFor()
    assert.equal(await page.locator('#seriesInfo strong').textContent(), i + 1 + ' / ' + gateCounts.length)
  }
  await page.reload()
  await ready()
  await click('course')
  assert.equal(await page.locator('.trackTime:visible').count(), gateCounts.length)
  assert.equal(await page.locator('.trackMedal:visible').count(), gateCounts.length)
  await shot('times')
  // Check both sides of the name and medal breakpoints with a full set
  // of trophies. A button's scrollWidth misses centred overhangs.
  for (const [width, height] of [
    [1512, 982],
    [1024, 768],
    [854, 591],
    [853, 700],
    [844, 390],
    [681, 780],
    [680, 780],
    [568, 320],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    const errors = await page.locator('#courseTabs button').evaluateAll((buttons) => {
      const errors = []
      for (const button of buttons) {
        const box = button.getBoundingClientRect()
        const rect = (selector) => button.querySelector(selector).getBoundingClientRect()
        const name = rect('span'),
          number = rect('b'),
          cup = rect('svg')
        if (innerWidth >= 854 && innerHeight > 590 && !name.width) errors.push(button.id + ' missing name')
        if (name.width && Math.min(name.left - box.left, box.right - name.right) < 3)
          errors.push(button.id + ' crowded name')
        if (!cup.width || cup.top < box.top || cup.right > box.right || cup.bottom > box.bottom)
          errors.push(button.id + ' clipped trophy')
        if (
          Math.max(cup.left - number.right, cup.top - number.bottom, number.top - cup.bottom) < 1 ||
          (name.width && name.top < cup.bottom)
        )
          errors.push(button.id + ' overlapping trophy')
      }
      return errors
    })
    assert.deepEqual(errors, [], 'Course tabs at ' + width + 'x' + height + ' ' + errors.join(', '))
  }
  await page.setViewportSize({ width: 352, height: 762 })
  await shot('narrow')
  await click('course0')
  await click('startRace')
  const data = await page.evaluate(() => {
    const pilot = new game.pilot.constructor(game.circuit)
    for (let i = 0; i < 3400 && game.lap.next === 0; i++)
      game.tick(
        game.mode === 'race'
          ? pilot.drive(car, game.rival, game.weather.water, 0.961)
          : { gas: 0, brake: 0, turn: 0, drift: false },
      )
    return [game.mode, game.timer, game.lap.next, car.x, car.z, document.getElementById('note').textContent]
  })
  console.log(data)
  await shot('delta')
  await page.getByText(/s vs best/).waitFor({ timeout: 2700 })
  await shot('split')
  assert.deepEqual(diagnostics, [])
} finally {
  console.log('Diagnostics', diagnostics.slice(0, 3))
  await browser.close()
}
