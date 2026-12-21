// End-to-end race playthrough. Only steering / pedal inputs are supplied by
// the harness. Collisions, route, the three opponents, timing and gates are live.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const course = +process.env.COURSE || 0
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 832 }, deviceScaleFactor: 2 })
const errors = []
const tag = process.env.NAME || 'lap' + course
mkdirSync('captures/' + tag, { recursive: true })
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 260))
})
try {
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 30000 })
  await page.keyboard.press(process.env.CAR || '1')
  const lighting = Number(process.env.LIGHTING || 0)
  await page.click('#settings')
  await page.selectOption('#lighting', { index: lighting })
  await page.click('#close')
  await page.locator('#race').click()
  await page.locator('#course' + course).click()
  await page.locator('#startRace').click()
  await page.evaluate((pace) => {
    const g = window.game
    const pilot = new g.pilot.constructor(g.circuit)
    const tick = g.tick.bind(g)
    window.framesMs = []
    window.passed = []
    window.hits = []
    let last = 0
    function sample(t) {
      if (last && g.mode === 'race') framesMs.push(t - last)
      last = t
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    const event = g.onEvent
    g.onEvent = (e, n, source, second) => {
      event(e, n, source, second)
      if (e === 'gate' || e === 'finish') passed.push([g.lap.next, +g.timer.toFixed(2)])
      if (e === 'impact') hits.push([+g.timer.toFixed(2), +n.toFixed(2)])
    }
    g.tick = (input) => {
      tick(g.mode === 'race' ? pilot.drive(g.player, g.rival, g.weather.water, pace) : input)
    }
  }, +process.env.PACE || 0.965)
  const metres = await page.evaluate(() => game.circuit.length)
  const end = Date.now() + Math.max(166000, metres * 39)
  let prev = -1
  while (Date.now() < end) {
    const state = await page.evaluate(() => [
      game.mode,
      game.lap.next,
      game.soloRivals.map(({ lap }) => lap.passed),
      +game.timer.toFixed(2),
      +car.x.toFixed(1),
      +car.z.toFixed(1),
      game.playerBumps,
    ])
    if (state[1] !== prev) {
      prev = state[1]
      console.log(state)
      await page.screenshot({ path: 'captures/' + tag + '/gate-' + prev + '.jpg', quality: 86 })
    }
    if (state[0] === 'results') break
    await page.waitForTimeout(1000)
  }
  const result = await page.evaluate(() => {
    const sorted = framesMs.toSorted((a, b) => a - b)
    return {
      backend: stage.renderer.backend.isWebGPUBackend,
      mode: game.mode,
      circuit: game.circuit.name,
      car: car.spec.name,
      passed,
      hits,
      rivals: game.soloRivals.map(({ profile, lap, retired }) => ({
        name: profile.name,
        gates: lap.passed,
        time: lap.finish,
        retired,
      })),
      place: game.place,
      playerTime: game.lap.finish,
      won: game.leading,
      bumps: game.playerBumps,
      gates: game.circuit.gates.length,
      lighting: game.weather.lighting,
      sound: sound.ready,
      speed: game.topSpeed * 3.6,
      adapter: stage.renderer.backend.device.adapterInfo.vendor,
      width: stage.renderer.domElement.width,
      height: stage.renderer.domElement.height,
      frames: sorted.length,
      fps: (framesMs.length * 1000) / framesMs.reduce((a, b) => a + b, 0),
      p50: sorted[Math.floor(sorted.length * 0.5)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      p99: sorted[Math.floor(sorted.length * 0.99)],
    }
  })
  console.log(result, errors.slice(0, 3))
  writeFileSync('captures/' + tag + '/run.json', JSON.stringify({ ...result, errors }, null, 2))
  assert.equal(result.mode, 'results')
  assert.ok(result.backend && result.sound)
  assert.equal(result.lighting, lighting)
  assert.equal(result.passed.length, result.gates)
  assert.ok(result.passed.every(([index, t], i) => index === i + 1 && (!i || t > result.passed[i - 1][1])))
  assert.ok(result.playerTime > 45)
  assert.equal(result.rivals.length, 3)
  assert.ok(result.rivals.every((r) => r.gates > 0 || r.retired))
  assert.equal(result.place === 1, result.won)
  await page.waitForFunction(() => game.celebration > 1)
  const suspension = await page.evaluate(() => ({
    height: car.height - car.wheelY.reduce((sum, y) => sum + y, 0) / 4,
    roll: car.roll,
    velocity: Math.hypot(car.heaveV, car.rollV, car.pitchV),
  }))
  console.log('At rest', suspension)
  assert.ok(
    Math.abs(suspension.height) < 0.005 && Math.abs(suspension.roll) < 0.02 && suspension.velocity < 0.003,
  )
  await page.screenshot({ path: 'captures/' + tag + '/finish.jpg', quality: 94 })
  await page.locator('#again').click()
  assert.equal(await page.evaluate(() => game.mode), 'countdown')
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}
