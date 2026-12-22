// Put the player in reproducible positions but use the real clock, race
// scorer, navigation graph, camera and controls to test returning to a leg.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { junctions } from '../src/game/map.ts'
import { courses } from '../src/game/circuit.ts'
const dir = process.env.OUT || 'captures/rejoin'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] })
const errors = []
try {
  const p = await browser.newPage({ viewport: { width: 1380, height: 812 } })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 275))
  })
  const shot = async (name) => {
    await p.waitForTimeout(160)
    await p.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
  }
  await p.goto(process.env.URL || 'http://127.0.0.1:5183')
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await p.click('#race')
  await p.click('#course0')
  await p.click('#startRace')
  await p.waitForFunction(() => game.mode === 'race')
  const place = async (x, z, h) => {
    await p.evaluate(
      ([x, z, h]) => {
        game.rejoin.reset()
        car.place(x, z, h)
        game.onEvent('reset', 1)
      },
      [x, z, h],
    )
  }
  const verify = async (name) => {
    await p.locator('#regain').waitFor()
    await p.waitForFunction(() => game.rejoin.path.length > 1)
    const r = await p.evaluate(() => {
      const path = game.rejoin.path
      const mesh = stage.scene.getObjectByProperty('name', 'Back to track')
      return {
        path: path.map((p) => [Math.round(p.x), Math.round(p.z)]),
        safe: path.slice(1).every((point, i) => game.tour.clear(path[i], point, 1.35)),
        count: mesh?.active,
        detail: document.getElementById('nextTurn').innerText,
      }
    })
    console.log(name, JSON.stringify(r))
    assert.ok(r.safe && r.count > 0)
    await shot(name)
    return r
  }
  await place(-120, 22, 0)
  const detour = await verify('side-street')
  assert.ok(detour.path.length >= 3)
  assert.deepEqual(detour.path.at(-1), [29, -180])
  await p.keyboard.press('g')
  await p.locator('#mapRecover').waitFor()
  await shot('detour-map')
  await p.click('#mapRecover')
  await p.locator('#regain').waitFor({ state: 'hidden' })
  assert.deepEqual(
    await p.evaluate(() => [game.lap.next, game.lap.splits.length, game.rejoin.path.length]),
    [0, 0, 0],
  )
  // Let the field clear both test positions. A head-on hit in the
  // arcade spins the player around before the wrong-way arrow can show.
  await p.waitForFunction(() => game.soloRivals.every((driver) => driver.lap.s > 335), undefined, {
    timeout: 30000,
  })
  await place(0, -102, Math.PI)
  assert.match((await verify('reverse')).detail, /WRONG WAY/)
  await p.keyboard.press('r')
  await p.locator('#regain').waitFor({ state: 'hidden' })
  await place(110, -180, -Math.PI / 2)
  assert.match((await verify('past-gate')).detail, /MISSED GATE/)
  await place(18, -180, Math.PI / 2)
  await p.keyboard.down('w')
  await p.waitForFunction(() => game.lap.next === 1)
  await p.keyboard.up('w')
  await p.locator('#regain').waitFor({ state: 'hidden' })
  await shot('back-on-track')
  assert.deepEqual(
    await p.evaluate(() => [game.lap.next, game.lap.splits.length, game.rejoin.path.length]),
    [1, 1, 0],
  )
  // Enter the eastern bridge during Neon Loop. The cyan line should
  // include the distant hairpins, even while the car is still in town.
  await p.evaluate(() => {
    car.place(287.92, -60, Math.PI / 2)
    car.vx = 29
    game.onEvent('reset', 1)
  })
  await p.waitForFunction(() => car.ride?.track.alpine && game.lap.detour)
  await p.keyboard.press('g')
  await p.locator('#mapRecover').waitFor()
  await shot('other-road')
  const cyan = await p.evaluate(() => {
    const canvas = document.getElementById('guideMap')
    const { width: w, height: h } = canvas
    const { data } = canvas.getContext('2d').getImageData(0, 0, w, h)
    let left = w,
      right = 0,
      top = h,
      bottom = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 86 || data[i + 1] !== 250 || data[i + 2] !== 255) continue
      const x = (i / 4) % w,
        y = Math.floor(i / 4 / w)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return { width: right - left, height: bottom - top, margin: Math.min(left, w - right, top, h - bottom) }
  })
  console.log('Detour on the Alpine road during Neon Loop', cyan)
  assert.ok(cyan.margin >= 25 && cyan.width > 400 && cyan.height > 400)
  await p.click('#mapRecover')
  await p.waitForFunction(() => !car.ride && !game.paused)
  assert.deepEqual(await p.evaluate(() => [game.course, game.lap.next, game.lap.splits.length]), [0, 1, 1])
  await p.keyboard.press('Escape')
  await p.click('#home')
  await p.click('#race')
  await p.click('#course3')
  await p.click('#startRace')
  await p.waitForFunction(() => game.mode === 'race')
  // Start beyond the solid footing on the cross street under the ramp.
  await place(-2, 419, 0)
  await p.evaluate(() => {
    game.lap.next = 1
    game.lap.splits = [game.timer]
    game.lap.safe = 206
  })
  const ramp = await verify('ramp')
  assert.deepEqual(ramp.path.at(-1), [0, 348])
  await p.keyboard.press('r')
  await p.locator('#regain').waitFor({ state: 'hidden' })
  assert.deepEqual(
    await p.evaluate(() => [game.lap.next, game.lap.splits.length, game.rejoin.path.length]),
    [1, 1, 0],
  )
  // The unit suite checks the same junctions against city blocks. Recheck
  // them with the rendered city's lamps, trees, kiosks and parked cars.
  const routes = await p.evaluate(
    ({ junctions, total }) => {
      const g = new game.constructor()
      const blocked = []
      let count = 0
      for (let course = 0; course < total; course++) {
        g.route(course)
        game.route(course)
        game.start(true)
        for (let n = 0; n < g.circuit.gates.length; n++) {
          if (g.circuit.track?.closed) continue
          if (g.circuit.track && n > 1 && g.circuit.gates[n].s <= g.circuit.track.exit) continue
          g.lap.next = n
          for (const { x, z } of junctions) {
            g.player.place(x, z, 0)
            g.lap.detour = 'off'
            g.lap.offerRecovery = true
            g.rejoin.update(g.lap, g.player, game.tour, ++count)
            const path = g.rejoin.path
            if (path.length < 2 || !path.slice(1).every((to, i) => game.tour.clear(path[i], to, 1.35)))
              blocked.push({ course, n, x, z })
          }
        }
      }
      return { count, blocked }
    },
    { junctions, total: courses.length },
  )
  console.log('City routes checked', routes.count, 'blocked', routes.blocked.length)
  assert.equal(routes.count, 54 * junctions.length)
  assert.deepEqual(routes.blocked, [])
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
