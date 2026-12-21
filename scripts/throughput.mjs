// Count complete game renders with and without vsync. Drain the queue at both
// boundaries so buffered work cannot inflate the rate. This measures the rate
// of the game loop including simulation and UI, not monitor refresh.
import { trackFor } from '../src/game/skyway.ts'
import { chromium } from 'playwright-core'
import { collectBottles } from './bottles.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const vsync = process.env.VSYNC === '1'
const course = Number(process.env.COURSE || 0)
const highway = trackFor(course)
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 832 }, deviceScaleFactor: 2 })
  const diagnostics = []
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) diagnostics.push(m.text().slice(0, 390))
  })
  page.on('pageerror', (e) => diagnostics.push(e.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  if (course) {
    await page.click('#course')
    await page.click('#course' + course)
    await page.click('#close')
  }
  for (const key of [process.env.CAR || '2', 't', 't', 'l', 'l', 'Space']) await page.keyboard.press(key)
  if (process.env.COCKPIT === '1') {
    await page.keyboard.press('c')
    await page.keyboard.press('c')
  }
  await page.evaluate(() => {
    const pilot = new game.pilot.constructor(game.circuit)
    const tick = game.tick.bind(game)
    game.tick = (input) =>
      tick(game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, 0.965) : input)
  })
  await page.waitForFunction(
    (s) => game.timer > s,
    Number(process.env.START_TIME || (highway?.candy ? 19 : highway ? 10.5 : 1.5)),
    { timeout: 110000 },
  )
  if (process.env.POWERS) {
    await page.evaluate(collectBottles)
    for (const key of ['1', '2', '3']) await page.keyboard.press(key)
    assert.ok(await page.evaluate(() => car.glued && car.smoke > 0 && game.powers.slicks.length === 1))
  }
  const result = await page.evaluate(
    async ({ seconds, vsync }) => {
      const { renderer } = stage
      const { device } = renderer.backend
      const { queue } = device
      const draw = stage.render.bind(stage)
      const elapsed = []
      const wait = []
      let measuredTime = 0,
        frameCount = 0
      const sizes = new Set()
      await queue.onSubmittedWorkDone()
      const t = performance.now(),
        before = game.timer
      let prior = t
      const pending = new Promise((resolve) => {
        stage.render = (...args) => {
          const start = performance.now()
          draw(...args)
          const now = performance.now()
          // In a paced run, measure the wall time from the start of the
          // renderer until its GPU work is done and the event loop is free.
          if (vsync) queue.onSubmittedWorkDone().then(() => wait.push(performance.now() - start))
          sizes.add(renderer.domElement.width + ' × ' + renderer.domElement.height)
          elapsed.push(now - prior)
          prior = now
          frameCount++
          if (now - t >= seconds * 1000) {
            stage.render = draw
            measuredTime = game.timer - before
            queue.onSubmittedWorkDone().then(() => resolve(performance.now() - t))
          }
        }
      })
      const wall = await pending
      elapsed.sort((a, b) => a - b)
      wait.sort((a, b) => a - b)
      const percentile = (q, series = elapsed) => +series[Math.floor(series.length * q)].toFixed(2)
      return {
        vsync,
        backend: renderer.backend.isWebGPUBackend,
        adapter: device.adapterInfo.vendor,
        resolutions: Array.from(sizes),
        car: car.spec.name,
        rain: game.weather.rain,
        night: game.weather.night,
        mode: game.mode,
        sound: sound.ready,
        gates: game.lap.next,
        frames: frameCount,
        wallSeconds: wall / 1000,
        simulationSeconds: measuredTime,
        framesPerSecond: (frameCount * 1000) / wall,
        medianMs: percentile(0.5),
        p95Ms: percentile(0.95),
        p99Ms: percentile(0.99),
        queueCompletionMs: vsync
          ? [percentile(0.5, wait), percentile(0.95, wait), percentile(0.99, wait)]
          : undefined,
      }
    },
    { seconds: Number(process.env.SECONDS_TO_RUN || 15), vsync },
  )
  console.log(result, diagnostics)
  assert.ok(result.backend && result.sound && result.night > 0.98 && result.rain > 0.9)
  assert.ok(result.gates >= 1)
  assert.ok(result.simulationSeconds / result.wallSeconds > 0.98)
  assert.deepEqual(diagnostics, [])
  mkdirSync('captures', { recursive: true })
  const prefix = highway?.candy ? 'candyworks-' : highway ? 'skyline-' : ''
  writeFileSync(
    process.env.OUT || 'captures/' + prefix + (vsync ? 'paced.json' : 'throughput.json'),
    JSON.stringify(result, null, 2) + '\n',
  )
} finally {
  await browser.close()
}
