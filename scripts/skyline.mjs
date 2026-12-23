import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--disable-renderer-backgrounding'],
})
const course = Number(process.env.COURSE || 3)
const folder =
  process.env.OUT ||
  'captures/' + (course === 3 ? 'skyline' : course === 5 ? 'tower' : 'country') + (process.env.SERIES || '')
mkdirSync(folder, { recursive: true })
const errors = []
try {
  const page = await browser.newPage({
    viewport: process.env.VERTICAL ? { width: 620, height: 1102 } : { width: 1440, height: 810 },
  })
  page.setDefaultTimeout(28000)
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      if (errors.length < 4) console.log(m.text().slice(0, 740))
      errors.push(m.text().slice(0, 290))
    }
  })
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const snap = async (name) => page.screenshot({ path: folder + '/' + name + '.jpg', quality: 95 })
  await page.click('#course')
  await snap('selector')
  await page.click('#course' + course)
  await page.evaluate(
    ({ light, preset, carId }) => {
      game.weather.lighting = light
      game.weather.preset = preset
      game.weather.night = +(light === 1)
      if (carId) game.select(carId)
    },
    {
      light: Number(process.env.LIGHT || 1),
      preset: Number(process.env.RAIN || 1),
      carId: Number(process.env.CAR || 0),
    },
  )
  await page.click('#startRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  if (process.env.WIDE) await page.keyboard.press('c')
  if (process.env.COCKPIT) {
    await page.keyboard.press('c')
    await page.keyboard.press('c')
  }
  await page.evaluate(async (fall) => {
    const renderer = stage.renderer
    // A jump between samples can exceed the spare distance between the
    // sky dome and the mirror's far plane. Check at the actual rear pass.
    const draw = renderer.render.bind(renderer)
    renderer.render = (scene, camera) => {
      if (camera === stage.rear) {
        const sky = stage.sky
        if (
          sky.position.distanceTo(camera.position) + sky.geometry.parameters.radius * sky.scale.x >=
          camera.far
        )
          throw new Error('Sky clips the rear mirror at ' + Math.round(game.lap.s) + ' m')
      }
      return draw(scene, camera)
    }
    window.frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    // advanceTo owns the simulation clock. The four draws used to settle
    // the effects must not also advance the car beyond the requested shot.
    game.frame = () => {}
    const drive = game.tick.bind(game)
    const pilot = new game.pilot.constructor(game.circuit)
    const idle = { gas: 0, brake: 0, turn: 0, drift: false }
    let lost = undefined,
      launched = false
    game.tick = () => {
      const input = game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, 0.966) : idle
      if (fall && !lost && car.ride?.jump && car.ride.track.dive) {
        input.turn = 1
      } else if (fall && !lost && car.ride && !car.ride.track.dive && car.ride.s > 644) {
        // Approach too slowly to clear the loop, even if a rival bumps
        // the car from behind. Coasting on the climb lets gravity win.
        const approach = car.ride.s < 790
        input.gas = approach && car.ride.v < 20 ? 0.78 : 0
        input.brake = car.ride.v > 22 ? 1 : 0
        input.turn = 0
      }
      drive(input)
      if (car.ride?.air) lost = car.ride.air
      if (lost && !car.ride?.air) launched = true
    }
    window.advanceTo = async (target) => {
      const before = performance.now()
      let n = 0
      const pending = () =>
        fall ? !lost || (!launched && lost.age < target) : game.mode === 'countdown' || game.lap.s < target
      while (game.mode !== 'results' && pending() && n++ < 24000) game.tick()
      game.onEvent('reset', 1)
      const t = game.time * 1000 + 4400
      for (let j = 0; j < 4; j++) {
        window.frame(t + j * 16.667)
        await renderer.backend.device.queue.onSubmittedWorkDone()
      }
      return [
        Math.round(game.lap.s),
        Math.round(car.elevation),
        Math.round(car.groundSpeed * 3.6),
        game.mode,
        Math.round(performance.now() - before),
        lost?.cause || '',
        lost?.bounces || 0,
        launched,
      ]
    }
  }, !!process.env.FALL)
  const shots = process.env.SHOTS
    ? JSON.parse(process.env.SHOTS)
    : process.env.FALL
      ? { release: 0.03, turn: 0.48, drop: 1.5, pre: 2.9, impact: 3.7, rise: 4.5, settle: 5.8, upright: 7.6 }
      : course === 5
        ? {
            bridge: 489,
            spire: 722,
            climb: 1197,
            roof: 1800,
            takeoff: 1922,
            air: 2050,
            target: 2180,
            mouth: 2258,
            entry: 2368,
            tunnel: 2660,
            curve: 2931,
            return: 3410,
            ramp: 3950,
            arch: 3970,
            crossing: 3996,
            portal: 4012,
            cutting: 4028,
            joint: 4044,
            merge: 4052,
            level: 4068,
            boulevard: 4084,
            street: 4230,
            end: 4745,
          }
        : course === 6
          ? {
              grid: 1,
              approach: 342,
              bridge: 453,
              river: 533,
              landing: 637,
              bend: 740,
              orchard: 880,
              wood: 1174,
              pine: 1260,
              high: 1458,
              pass: 1628,
              ridge: 1822,
              mill: 1904,
              descent: 2090,
              farm: 2382,
              town: 2630,
              village: 2774,
              arches: 3120,
              crossing: 3221,
              home: 3414,
              merge: 3450,
              street: 3478,
              end: 4130,
            }
          : {
              grid: 1,
              ramp: 336,
              launch: 472,
              air: 546,
              ascent: 661,
              loop: 720,
              entry: 789,
              vertical: 832,
              top: 888,
              down: 943,
              exit: 990,
              hotel: 1024,
              bore: 1138,
              twist: 1232,
              roll: 1320,
              spin: 1397,
              span: 1498,
              crest: 1600,
              city: 1774,
              dive: 1890,
              portal: 1930,
              tube: 2070,
              subway: 2305,
              deep: 2600,
              slope: 2864,
              daybreak: 2940,
              climb: 2958,
              second: 3209,
              summit: 3395,
              return: 3825,
              bridge: 3988,
              street: 4190,
              crossing: 4610,
              end: 4852,
            }
  for (const [label, s] of Object.entries(shots)) {
    const info = await page.evaluate((s) => window.advanceTo(s), s)
    console.log(label, ...info)
    await snap(label)
    // Count the actual draw lengths. InstancedMesh.count is capacity
    // even when frustum culling has left the camera with an empty street.
    if (
      !process.env.FALL &&
      !process.env.SHOTS &&
      ((course === 5 && label === 'air') || (course === 3 && label === 'dive'))
    ) {
      const visible = await page.evaluate(() => {
        const counts = { 'Market arcades': 0, 'Citrus cabs': 0, 'Gummy neighbours': 0 }
        stage.scene.traverseVisible((mesh) => {
          if (!mesh.isInstancedMesh) return
          const name = mesh.name || mesh.material.name
          if (name in counts) counts[name] += mesh.geometry.instanceCount
        })
        return counts
      })
      console.log('Street life', visible)
      for (const [name, count] of Object.entries(visible)) assert.ok(count > 0, name + ' missing at ' + label)
    }
    if (info[3] === 'results') break
    if (process.env.FALL) {
      assert.equal(info[5], course === 5 ? 'short' : 'slow')
      if (label === 'upright') assert.ok(info[6] >= 2 && info[7])
    } else assert.ok(Math.abs(info[0] - s) < 12)
    if (errors.length) break
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
