// Deterministic 4x slow motion. Set only the initial poses, coasting speed,
// and a trackside camera. Simulate one real 120 Hz step per exported frame.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const dir = process.env.OUT || 'captures/rebound'
mkdirSync(dir, { recursive: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 260))
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.evaluate((night) => {
    const rival = game.rival
    const z = -6
    game.start(false)
    game.weather.lighting = game.weather.night = +night
    game.time = game.crowd.time = 0.28
    car.place(-5.48, z, Math.PI / 2)
    rival.place(5.92, z, -Math.PI / 2)
    car.vx = 12
    rival.vx = -14
    game.onEvent('reset', 1)
    const pedals = { gas: 0, brake: 0, turn: 0, drift: false }
    game.pilot.drive = () => pedals
    stage.motionBlur = false
    const camera = stage.camera
    let pending,
      ready = false
    const simulate = game.tick.bind(game)
    game.tick = () => {
      if (pending && !ready) {
        simulate(pedals)
        ready = true
      }
    }
    const render = stage.render.bind(stage)
    const canvas = stage.renderer.domElement
    stage.render = () => {
      if (!pending || !ready) return
      const t = game.timer
      const span = 12.6 + 3.9 * Math.min(1, t * 1.86 - 0.48) ** 2
      camera.position.set(1.6 - 2.17 * t, 1.42 + t * 0.61, z + span)
      camera.lookAt((car.x + rival.x) * 0.5, 1.238, z)
      camera.fov = 32
      camera.updateProjectionMatrix()
      render()
      const strain = (c) => Math.max(...c.gel.points.map(Math.abs))
      pending({
        trace: [t, rival.x - car.x, car.vx, rival.vx, strain(car), strain(rival), car.contact.speed],
        data: canvas.toDataURL('image/jpeg', 0.957).split(',')[1],
      })
      pending = null
      ready = false
    }
    window.advance = () =>
      new Promise((resolve) => {
        pending = resolve
      })
  }, !!process.env.NIGHT)
  const traces = []
  for (let i = 0; i < 135; i++) {
    const frame = await page.evaluate(() => window.advance())
    const file = dir + '/frame-' + String(i).padStart(3, '0') + '.jpg'
    writeFileSync(file, Buffer.from(frame.data, 'base64'))
    traces.push(frame.trace)
  }
  writeFileSync(dir + '/trace.json', JSON.stringify(traces))
  const impact = traces.findIndex((t) => t[6] > 15)
  const peak = Math.max(...traces.map((t) => t[4]))
  console.log({ impact, peak, rebound: traces[impact + 12] })
  assert.ok(impact > 3 && peak > 0.23 && traces[impact + 12][3] > traces[impact + 12][2])
  assert.ok(traces.at(-1)[4] < 0.04 && traces.at(-1)[5] < 0.04)
  assert.deepEqual(errors, [])
} finally {
  console.log('Diagnostics', errors.slice(0, 2))
  await browser.close()
}
execFileSync('ffmpeg', [
  '-y',
  '-v',
  'error',
  '-framerate',
  '30',
  '-i',
  dir + '/frame-%03d.jpg',
  '-frames:v',
  '135',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '16',
  '-movflags',
  '+faststart',
  dir + '/rebound.mp4',
])
