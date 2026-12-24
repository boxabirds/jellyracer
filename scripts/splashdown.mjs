import assert from 'node:assert/strict'
import { candyTrack } from '../src/game/skyway.ts'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'

const out = process.env.OUT || '.work/splashdown/shots'
const mobile = !!process.env.TOUCH
const map = process.env.MAP || 'skyline'
const position = Number(process.env.S || ({ candyworks: candyTrack.fork.end + 18, tower: 458 }[map] ?? 0))
const errors = []
mkdirSync(out, { recursive: true })
const software = !!process.env.SWIFTSHADER
const browser = await launchBrowser(
  software ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] : [],
)
try {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : software
        ? { width: 640, height: 360 }
        : { width: 1280, height: 720 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  if (software) page.setDefaultTimeout(180000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message.slice(0, 500))
  })
  page.on('console', (e) => {
    if (e.type() === 'error' || e.type() === 'warning') {
      if (errors.length < 3) console.log(e.text().slice(0, 730))
      errors.push(e.text().slice(0, 180))
    }
  })
  const url = new URL('/?map=' + map + '&view=city&rounds=1', process.env.URL || 'http://127.0.0.1:5173/')
  await page.goto(url.href)
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.selectOption('#atlasPace', 'Sport')
  await page.evaluate(
    ({ light, rain }) => {
      game.frame = () => {}
      game.weather.lighting = light
      game.weather.preset = rain
      game.weather.night = +(light === 1)
    },
    { light: Number(process.env.LIGHT || 3), rain: Number(process.env.RAIN || 1) },
  )
  await page.click('#atlasRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  if (process.env.COCKPIT) await page.keyboard.press('Tab')
  const setup = await page.evaluate(
    async ({ position, side }) => {
      const renderer = stage.renderer,
        frame = renderer.getAnimationLoop()
      await renderer.setAnimationLoop(null)
      stage.motionBlur = false
      const idle = { gas: 0, turn: 0, brake: 0, drift: false }
      const pilot = new game.pilot.constructor(game.circuit)
      for (let i = 0; i < 3400 && !car.ride; i++) {
        game.tick(game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, 0.97) : idle)
      }
      if (!car.ride) throw Error('Missed approach')
      const track = car.ride.track
      const s = position || track.gap.start - 0.01
      const r = (car.ride = new car.ride.constructor(s, 0, position ? 58 : 12, track))
      r.pose(car)
      if (position) {
        r.u = side * 8.208
        r.du = side * 7
      }
      game.lap.s = game.lap.safe = s
      game.lap.next = track.gates.findIndex((m) => m > s)
      const onEvent = game.onEvent
      const events = []
      game.onEvent = (name, strength, source, second) => {
        if (source === car) events.push(name)
        onEvent(name, strength, source, second)
      }
      let moment,
        low = 1
      window.shot = async (target) => {
        for (let n = 0; n < 1800 && (moment === undefined || game.time - moment < target); n++) {
          game.tick(idle)
          if (r.air?.water) {
            moment ??= game.time - r.air.water.elapsed
            low = Math.min(low, r.pos.y)
          }
          if (target < 0 && r.air && r.vy < 0 && r.pos.y < (-r.vy - 4.9 * target) * -target) break
          if (car.ride !== r && moment === undefined) throw Error('Dry landing ' + JSON.stringify(r.pos))
        }
        if (target >= 0 && moment === undefined)
          throw Error('No entry ' + JSON.stringify([r.pos, r.air?.floor]))
        onEvent('reset', 1)
        const before = performance.now()
        for (let i = 0; i < 3; i++) {
          frame(game.time * 1000 + 5300 + i * 8)
          await renderer.backend.device.queue.onSubmittedWorkDone()
        }
        const draw = []
        stage.scene.traverseVisible((o) => {
          if (o.isMesh && ['Harbour waves', 'Breaking splash', 'Sea spray'].includes(o.material?.name))
            draw.push(o.material.name)
        })
        // Read the scene before bloom so HDR faults cannot be hidden by the display transform.
        const targetColor = stage.sceneTarget
        const { width, height } = targetColor
        const raw = await renderer.readRenderTargetPixelsAsync(targetColor, 0, 0, width, height)
        const values = new Uint16Array(raw.buffer, raw.byteOffset, raw.length)
        const stride = Math.ceil(width / 32) * 128
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width * 4; x++)
            if ((values[y * stride + x] & 0x7fff) > 0x5000)
              throw Error('HDR overflow at ' + target + ' s, pixel ' + Math.floor(x / 4) + ',' + y)
        return {
          draw,
          t: moment === undefined ? target : +(game.time - moment).toFixed(3),
          ms: Math.round(performance.now() - before),
          low: +low.toFixed(2),
          y: +car.elevation.toFixed(2),
          speed: r.air?.water?.speed,
          events,
          restored: car.ride !== r,
        }
      }
      return [game.course, game.difficulty, track.gates.length, s, r.pos]
    },
    { position, side: Number(process.env.SIDE || -1) },
  )
  console.log('Driving', map, setup)
  let result
  for (const [i, t] of JSON.parse(
    process.env.TIMES || '[-0.46,-0.16,0,0.06,0.14,0.24,0.4,0.59,0.8,1.05,1.32,1.65,2,2.22,3.65]',
  ).entries()) {
    result = await page.evaluate((t) => window.shot(t), t)
    console.log(i, result.t, result.y, result.ms)
    if (result.t >= 0.05 && result.t < 0.7)
      assert.deepEqual(result.draw.sort(), ['Breaking splash', 'Harbour waves', 'Sea spray'])
    if (result.t > 3.55 || result.t < 0) assert.deepEqual(result.draw, [])
    await page.screenshot({ path: out + '/' + String(i).padStart(2, '0') + '.jpg', quality: 94 })
  }
  console.log(result)
  assert.equal(result.events.filter((e) => e === 'splash').length, 1)
  assert.equal(result.events.includes('impact'), false)
  assert.ok(result.low < -0.1)
  if (result.t > 2.15) assert.ok(result.restored)
  assert.deepEqual(errors.slice(0, 4), [])
} finally {
  await browser.close()
}
