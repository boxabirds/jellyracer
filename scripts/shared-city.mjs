// Complete a 32 km trip on one Free Roam save. Use only the normal
// steering, pedals, suspension and street collision field between districts.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'

const out = process.env.OUT || 'captures/shared-city'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 744 } })
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) issues.push(m.text().slice(0, 230))
  })
  await page.goto(new URL('/?map=neon&time=morning', process.env.URL || 'http://127.0.0.1:5173/').href)
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.keyboard.press('f')
  await page.waitForFunction(() => game.mode === 'roam')
  await page.evaluate(async () => {
    function makeDrive(g) {
      const car = g.player
      const legs = [
        [
          [0, 12],
          [0, -180],
          [-360, -180],
          [-360, -540],
          [-240, -540],
          [-240, -300],
          [0, -300],
          [0, -348],
        ],
        [
          [240, -348],
          [240, -60],
          [288, -60],
        ],
        [
          [288, 180],
          [-288, 180],
        ],
        [
          [-288, -60],
          [0, -60],
          [0, 348],
        ],
        [
          [-240, 348],
          [-240, 300],
          [120, 300],
          [120, 420],
          [370, 420],
        ],
        [
          [370, 300],
          [0, 300],
          [0, 12],
        ],
      ]
      const floorPilot = new g.pilot.constructor(new g.circuit.constructor(2))
      const variants = ['tower', 'alpine', 'country', 'skyline', 'candy']
      let index = 0,
        side = 0,
        last,
        ticks = 0,
        stuck = 0,
        worst = 0
      const clamp = (x, l = 0, h = 1) => Math.max(l, Math.min(h, x))
      const state = () => ({
        index,
        side,
        t: Math.round(g.timer),
        x: Math.round(car.x),
        z: Math.round(car.z),
        v: Math.round(car.speed),
        h: +car.heading.toFixed(2),
        deck: car.ride?.track.variant,
        factory: car.onFloor,
        cover: g.roof(car),
        s: Math.round(car.ride?.s || 0),
        d: Math.round(g.roamingDistance),
        bumps: g.playerBumps,
        worst,
      })
      function street() {
        const leg = legs[index]
        const [x, z] = leg[side],
          [endX, endZ] = leg[side + 1]
        const len = Math.hypot(endX - x, endZ - z),
          dx = (endX - x) / len,
          dz = (endZ - z) / len
        const left = (endX - car.x) * dx + (endZ - car.z) * dz
        const final = side === leg.length - 2
        const v = Math.max(0, car.speed)
        const look = 6.3 + 0.39 * v
        let aimX = endX + dx * (look - left),
          aimZ = endZ + dz * (look - left)
        let speed = 35
        if (!final) {
          if (left < 3) {
            side++
            return street()
          }
          speed = Math.min(speed, Math.sqrt(10 * 10 + 22 * Math.max(0, left - 12)))
          if (left < look) {
            const [nx, nz] = leg[side + 2],
              d = Math.hypot(nx - endX, nz - endZ)
            aimX = endX + ((nx - endX) * (look - left)) / d
            aimZ = endZ + ((nz - endZ) * (look - left)) / d
          }
        }
        const error = Math.atan2(aimX - car.x, car.z - aimZ) - car.heading
        const steering = Math.atan(
          (4 * car.spec.axle * Math.sin(error)) / Math.max(4, Math.hypot(aimX - car.x, aimZ - car.z)),
        )
        const max = (0.584 / (1 + Math.pow(v / 11, 1.88)) + 0.043) * car.spec.steer
        return {
          turn: clamp((steering * 1.19 - car.yaw * 0.022) / max, -1, 1),
          gas: clamp((speed - v) * 0.354),
          brake: clamp((v - speed) * 0.438),
          drift: false,
        }
      }
      return (limit = 0) => {
        for (;;) {
          const c = car.ride
          if (!index && !c && limit === 'mall' && side === 2 && car.z < -364) return state()
          if (c && c.track.variant !== variants[index]) throw Error('Wrong ramp ' + JSON.stringify(state()))
          if (c && !last) {
            last = c
            return state()
          }
          if (limit === 'factory' && car.onFloor && car.x > 833) return state()
          if (last && !c && !car.onFloor) {
            index++
            side = 0
            last = undefined
            return state()
          }
          if (
            typeof limit === 'number' &&
            limit &&
            c &&
            (limit > 0 ? c.s >= limit : c.s >= c.track.exit + limit)
          )
            return state()
          if (index === variants.length && Math.hypot(car.x, car.z - 12) < 3)
            return { ...state(), home: true }
          if (++ticks > 120 * 1100 || stuck > 120 * 6) throw Error('Stuck ' + JSON.stringify(state()))
          stuck = Math.abs(car.speed) < 1 ? stuck + 1 : 0
          const a = car.x,
            b = car.z
          const controls = car.onFloor
            ? floorPilot.drive(car, g.rival, 0, 0.94)
            : c
              ? g.pilot.drive(car, g.rival, g.weather.water, 0.94)
              : street()
          g.tick(controls)
          worst = Math.max(worst, Math.hypot(car.x - a, car.z - b))
        }
      }
    }
    const { renderer } = stage
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    stage.motionBlur = false
    game.frame = () => {}
    game.weather.enabled = false
    const events = game.onEvent
    const resets = []
    game.onEvent = (name) => {
      if (['fall', 'reset', 'start', 'finish'].includes(name)) resets.push(name)
    }
    const drive = makeDrive(game)
    const crowd = game.crowd,
      field = game.powers
    window.travel = async (limit) => {
      const result = drive(limit)
      // Reset only the camera smoothing after advancing offscreen.
      events('reset', 1)
      for (let i = 0; i < 3; i++) {
        renderer.info.reset()
        renderer._nodes.nodeFrame.update()
        frame(performance.now())
        await renderer.backend.device.queue.onSubmittedWorkDone()
        await new Promise(requestAnimationFrame)
      }
      return {
        ...result,
        course: game.course,
        mode: game.mode,
        resets,
        sameCity: game.crowd === crowd && field === game.powers,
      }
    }
  })
  const stop = async (name, station = 0) => {
    const r = await page.evaluate((s) => window.travel(s), station)
    console.log(name, r.d + ' m', r.t + ' s', r.x, r.z, r.deck ?? 'city')
    assert.equal(r.mode, 'roam')
    assert.equal(r.course, 0)
    assert.ok(r.sameCity)
    assert.deepEqual(r.resets, [])
    assert.ok(r.worst < 1.2, 'unexpected position jump of ' + r.worst + ' m in one physics step')
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 89 })
    assert.deepEqual(issues, [])
    return r
  }
  assert.equal((await stop('mall', 'mall')).cover, 1)
  for (const [road, station] of [
    ['tower', 2050],
    ['alpine', 6980],
    ['country', 1825],
    ['skyline', 856],
    ['candy', 2310],
  ]) {
    assert.equal((await stop(road + '-entry')).deck, road)
    if (road === 'candy') assert.ok((await stop('production', 'factory')).factory)
    assert.equal((await stop(road, station)).deck, road)
    assert.equal((await stop(road + '-return', -32)).deck, road)
    assert.equal((await stop(road + '-exit')).deck, undefined)
  }
  const end = await stop('home')
  assert.ok(end.home && end.d > 31000)
  console.log(
    'Mochi Mall and all five districts in one continuous trip, no respawns, scene swaps or teleports',
  )
} finally {
  await browser.close()
}
