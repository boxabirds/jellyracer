import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'

const out = process.env.OUT || 'captures/alpine'
mkdirSync(out, { recursive: true })
const base = process.env.URL || 'http://127.0.0.1:5173/'
const browser = await launchBrowser(
  process.env.BENCH ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [],
)
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 768 } })
  page.on('pageerror', (e) => {
    console.log('page error', e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      console.log(m.type(), m.text().slice(0, 750))
      errors.push(m.text().slice(0, 220))
    }
  })
  await page.goto(new URL('/?map=alpine&time=morning', base).href, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
  assert.equal(await page.textContent('#courseName'), 'Alpine Escape')
  await page.click('#race')
  await page.waitForFunction(
    () => document.querySelector('.coursePoster[data-slot="0"] img').naturalWidth > 0,
  )
  await page.screenshot({ path: out + '/picker.jpg', quality: 92 })
  await page.click('#startRace')
  await page.evaluate(async (bench) => {
    const { game: g, stage, car: c } = window
    const renderer = stage.renderer
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    stage.motionBlur = false
    g.mode = 'race'
    g.countdown = -4
    g.circuit.place(c, 0, g.circuit.track.entry - 0.03)
    c.vx = 60 * g.circuit.track.approach.sin
    c.vz = -60 * g.circuit.track.approach.cos
    g.lap.next = 1
    g.tick({ turn: 0, gas: 0, brake: 0, drift: false })
    const Ride = c.ride.constructor
    const track = g.circuit.track
    g.frame = () => {}
    window.survey = async (s, mode) => {
      g.time += 0.042
      g.rival.place(200, 250, 0)
      g.lap.next = g.circuit.gates.findIndex((a) => a.s > s)
      g.lap.s = s
      c.ride = new Ride(s, 0, 31, track)
      const at = c.ride.point
      if (at.section.radius && at.section.radius < 60) c.ride.yaw = 0.47 * at.section.turn
      c.ride.pose(c)
      g.onEvent('reset', 1)
      Object.assign(g.weather, {
        enabled: true,
        water: 0.12,
        rain: mode === 'snow' ? 0.71 : 0,
        night: +(mode === 'night'),
        cover: mode === 'snow' ? 0.66 : 0.06,
        azimuth: mode === 'dawn' ? 1.6 : -0.55,
        elevation: mode === 'noon' ? 1.04 : 0.318,
      })
      const clock = performance.now()
      for (let i = 0; i < 3; i++) {
        renderer.info.reset()
        renderer._nodes.nodeFrame.update()
        frame(performance.now())
        await renderer.backend.device.queue.onSubmittedWorkDone()
        await new Promise(requestAnimationFrame)
      }
      const results = [at.section.name, Math.round(c.elevation), Math.round(performance.now() - clock)]
      if (bench) {
        const render = async (n) => {
          const before = performance.now()
          for (let i = 0; i < n; i++) {
            c.ride.s += 0.54
            c.ride.point = track.at(c.ride.s)
            c.ride.pose(c)
            g.onEvent('reset', 1)
            g.time += 1 / 60
            g.lap.s = c.ride.s
            renderer._nodes.nodeFrame.update()
            frame(performance.now())
            if (i % 18 === 17) await renderer.backend.device.queue.onSubmittedWorkDone()
          }
          return Math.round((n * 1000) / (performance.now() - before))
        }
        await render(18)
        results.push(await render(90), 'render fps', renderer.domElement.width, renderer.domElement.height)
      }
      return results
    }
  }, !!process.env.BENCH)
  for (const spot of (
    process.env.STATIONS ||
    '546 1950 2295 2481 3640 4030-snow 5185 5430 6450 6980 7015-snow 7190-night 8190 8915 9300 10200 11500'
  ).split(' ')) {
    const [s, mode = 'day'] = spot.split('-')
    console.log(spot, await page.evaluate(([s, m]) => window.survey(+s, m), [s, mode]))
    assert.deepEqual(errors, [])
    await page.screenshot({ path: out + '/' + spot + '.jpg', quality: 92 })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
