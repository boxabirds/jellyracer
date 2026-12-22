// Verify real controls, cockpit visibility and the WebGPU particle and
// road passes. Pose the drivers along the opening straight between shots.
import { strict as assert } from 'node:assert'
import { collectBottles } from './bottles.mjs'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import { countryId } from '../src/game/skyway.ts'

const out = process.env.OUT || 'captures/powers'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const issues = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => {
    console.log('pageerror', e.message)
    issues.push(e.message)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      console.log(m.type(), m.text().slice(0, 650))
      issues.push(m.text().slice(0, 250))
    }
  })
  const origin = process.env.URL || 'http://127.0.0.1:5173/'
  const key = (k) => page.keyboard.press(k)
  const shot = async (name) => {
    await page.evaluate(() => window.drawTest())
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 94 })
    assert.deepEqual(issues, [])
    console.log(
      name,
      await page.evaluate(() => [
        ...game.powers.kit.stock,
        game.powers.slicks.length,
        game.powers.clouds.length,
      ]),
    )
  }
  await page.goto(new URL('/?map=alpine&time=morning', origin).href)
  await page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
  await key('2')
  assert.equal(await page.evaluate(() => car.spec.id), 'ramune')
  await key('Space')
  await page.waitForFunction(() => game.mode === 'countdown')
  await key('1')
  assert.equal(await page.evaluate(() => car.glue), 0)
  await page.evaluate(async () => {
    const g = window.game,
      renderer = stage.renderer
    const render = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    g.frame = () => {}
    stage.motionBlur = false
    window.drawTest = async () => {
      for (let i = 0; i < 5; i++) {
        renderer.info.reset()
        renderer._nodes.nodeFrame.update()
        render(performance.now())
        await renderer.backend.device.queue.onSubmittedWorkDone()
        await new Promise(requestAnimationFrame)
      }
    }
    g.mode = 'race'
    g.countdown = -5
    g.time = 22
    g.circuit.place(g.rival, 4, 153)
    Object.assign(game.weather, {
      water: 0.42,
      rain: 0,
      night: 0,
      cover: 0.27,
      elevation: 0.4,
      azimuth: 0.57,
    })
    window.at = (x, z, v = 22) => {
      const frame = g.circuit.track.approach
      const p = frame.point(x, z)
      car.place(p.x, p.z, frame.heading)
      car.vx = v * frame.sin
      car.vz = -v * frame.cos
      car.speed = v
      g.lap.s = 12 - z
      g.onEvent('reset', 0)
    }
    window.at(-2.1, -74)
  })
  await shot('refill')
  for (const n of ['1', '2', '3']) await key(n)
  assert.deepEqual(
    await page.evaluate(() => [...game.powers.kit.stock, car.glue, car.smoke, game.powers.slicks.length]),
    [0, 0, 0, 0, 0, 0, 0],
  )
  assert.equal(await page.locator('#powers [data-status=empty][aria-disabled=true]').count(), 4)
  await page.evaluate(() => {
    window.at(-2.1, -84.6)
    game.tick({ turn: 0, gas: 1, brake: 0, drift: false })
  })
  assert.deepEqual(await page.evaluate(() => game.powers.kit.stock), [1, 0, 0, 0])
  assert.equal(await page.evaluate(() => game.powers.available(0)), false)
  await shot('taken')
  await key('1')
  assert.equal(await page.evaluate(() => car.glued), true)
  await shot('glue')
  await page.evaluate(collectBottles, [1, 2])
  await key('2')
  const oilZ = await page.evaluate(() => game.circuit.track.approach.toLocal(game.powers.slicks[0]).z)
  assert.ok(oilZ > -80 && oilZ < -77)
  await key('3')
  assert.equal(await page.evaluate(() => car.smoke), 5)
  assert.equal(await page.evaluate(() => game.powers.kit.stock.join()), '0,0,0,0')
  await page.evaluate(() => {
    for (let i = 0; i < 60; i++) game.tick({ turn: 0, gas: 1, brake: 0, drift: false })
  })
  await shot('emit')
  await page.evaluate(() => {
    game.time += 2
    game.powers.clouds.length = 0
    game.powers.slicks.length = 0
    window.at(-2, -40)
    game.circuit.place(game.rival, -2, 75)
    game.powers.apply(game.rival, 1)
  })
  await shot('oil')
  await page.evaluate(() => {
    car.glue = 4
    for (let i = 0; i < 88; i++) game.tick({ turn: 0, gas: 1, brake: 0, drift: false })
  })
  assert.equal(await page.evaluate(() => car.oil > 0 && !car.glued && car.glue > 0), true)
  await shot('slip')
  await page.evaluate(() => {
    window.at(-2, -44)
    game.time += 3
    game.powers.slicks.length = 0
    game.circuit.place(game.rival, -2, 100)
    game.powers.apply(game.rival, 2)
    for (let i = 0; i < 120; i++) {
      Object.assign(game.rival, game.circuit.track.approach.point(-2, -42 - (i * 46) / 119))
      game.powers.tick(game.drivers, 1 / 120, car)
    }
  })
  await shot('following')
  await key('Tab')
  await shot('windscreen')
  await page.evaluate(() => {
    game.powers.clouds.length = 0
  })
  await shot('clear')
  await key('Tab')
  await page.evaluate(() => {
    const g = game
    window.at(0, -347.93, 54)
    g.lap.next = 1
    g.tick({ turn: 0, gas: 1, brake: 0, drift: false })
    const track = g.circuit.track,
      Ride = car.ride.constructor
    const item = g.powers.items.find((i) => i.s > 6750)
    const set = (c, s, u) => {
      c.ride = new Ride(s, u, 38, track)
      c.ride.pose(c)
    }
    set(car, item.s - 24, item.u)
    set(g.rival, item.s - 8, item.u + 2)
    g.lap.next = g.circuit.gates.findIndex((a) => a.s > item.s - 24)
    g.lap.s = item.s - 24
    g.powers.apply(g.rival, 1)
    car.glue = 3
    g.time += 2
    g.onEvent('reset', 1)
  })
  await shot('alpine')
  await page.evaluate(() => {
    game.restart()
    game.mode = 'race'
    game.countdown = -4
    game.time = 36
    window.at(2.1, -297)
    game.lap.next = 1
    game.circuit.place(game.rival, -4, 338)
    game.weather.night = 1
  })
  await shot('night')
  await page.evaluate(collectBottles, [2])
  await key('Numpad3')
  assert.equal(await page.evaluate(() => car.smoke), 5)
  const verge = await page.evaluate(async (id) => {
    const g = game
    g.route(id)
    g.start(true)
    g.mode = 'race'
    g.countdown = -5
    Object.assign(g.weather, { rain: 0, water: 0, night: 0, cover: 0.1, enabled: false })
    window.at(0, -347.9, 53)
    g.lap.next = 1
    g.tick({ turn: 0, gas: 1, brake: 0, drift: false })
    const track = g.circuit.track,
      Ride = car.ride.constructor
    const coast = async (u) => {
      car.place(0, 0, 0)
      car.ride = new Ride(1840, u, 53, track)
      car.ride.pose(car)
      g.lap.next = g.circuit.gates.findIndex((a) => a.s > 1840)
      g.lap.s = 1840
      g.onEvent('reset', 1)
      for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 3; j++) g.tick({ turn: 0, gas: 0, brake: 0, drift: false })
        await window.drawTest()
      }
      const spray = stage.scene.children.find((m) => m.material?.name === 'Wheel mist')
      const color = spray.geometry.getAttribute('cloud')
      let dirt = 0
      for (let i = 0; i < spray.active; i++)
        if (color.getX(i) > 0.08 && color.getX(i) > 1.8 * color.getY(i)) dirt++
      return { speed: car.groundSpeed, grass: car.ride.grass, dirt }
    }
    return { tarmac: await coast(0), grass: await coast(6.5) }
  }, countryId)
  console.log('Meadow Run at 53 m/s after 0.3 seconds', verge)
  assert.equal(verge.tarmac.dirt, 0)
  assert.ok(verge.grass.dirt > 5 && verge.grass.grass > 0 && verge.tarmac.speed - verge.grass.speed > 3)
  await shot('verge')
  await page.evaluate(() => {
    game.finish()
  })
  await shot('podium')
  assert.equal(await page.isVisible('#power0'), false)
  console.log('Power keys, stock, smoke, oil, glue override, mountain and results passed')
} finally {
  await browser.close()
}
