// Use every real city obstacle with a stationary player, then have that
// player collect the star. No adjustment to the companion's state.
import { chromium } from 'playwright-core'
import { cars } from '../src/game/cars.ts'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const dir = process.env.OUT || 'captures/meet'
mkdirSync(dir, { recursive: true })
try {
  const page = await browser.newPage()
  const diagnostics = []
  page.on('pageerror', (e) => diagnostics.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) diagnostics.push(m.text().slice(0, 340))
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.evaluate(async () => {
    await stage.renderer.setAnimationLoop(null)
  })
  const failed = []
  const trace = []
  const span = process.env.TARGETS || '0,1,2,3,4,5,6,7'
  const fleet = process.env.FLEET || [...cars.keys()].join(',')
  for (const car of fleet.split(',').map(Number))
    for (const target of span.split(',').map(Number)) {
      const run = await page.evaluate(
        ({ car, target, delay, other }) => {
          const g = game
          g.tour.reset()
          g.select(car)
          g.route(car)
          g.start(false)
          const ai = g.companion
          const rival = g.rival
          let parked = { x: g.player.x, z: g.player.z }
          const idle = { gas: 0, brake: 0, turn: 0, drift: false }
          const impacts = [],
            path = []
          const start = rival.impact.bind(rival)
          const update = g.crowd.tick.bind(g.crowd)
          let walkers = false
          g.crowd.tick = (...args) => {
            walkers = true
            update(...args)
            walkers = false
          }
          rival.impact = (nx, nz, speed, arm) => {
            start(nx, nz, speed, arm)
            if (!walkers && speed > 1)
              impacts.push([+g.timer.toFixed(2), +speed.toFixed(1), Math.round(rival.x), Math.round(rival.z)])
          }
          for (let i = 0; i < delay * 120; i++) g.tick(idle)
          g.tour.pick(target)
          let endpoint
          let arrival = 0,
            gap = 0,
            rejoin = 0,
            displacement = 0,
            travel = 0
          for (let i = 1; i < 155 * 120; i++) {
            const x = rival.x,
              z = rival.z
            g.tick(idle)
            displacement = Math.max(displacement, Math.hypot(g.player.x - parked.x, g.player.z - parked.z))
            travel = Math.max(travel, Math.hypot(rival.x - x, rival.z - z))
            if (i === 1) endpoint = g.tour.path.at(-1)
            if (i % 60 === 0)
              path.push([
                +(i / 120).toFixed(2),
                +rival.x.toFixed(2),
                +rival.z.toFixed(2),
                +rival.speed.toFixed(1),
                +rival.heading.toFixed(2),
                ai.path[0],
              ])
            if (!arrival && ai.arrived && Math.abs(rival.speed) < 0.61) {
              arrival = i / 120
              gap = Math.hypot(rival.x - endpoint.x, rival.z - endpoint.z)
            }
            if (arrival && i / 120 > arrival + 1 && g.tour.target === target) {
              if (other) {
                parked = endpoint
                g.player.place(endpoint.x, endpoint.z, 0)
              } else g.tour.pick(target)
            }
            if (arrival && !ai.active) {
              rejoin = i / 120 - arrival
              break
            }
            if (!arrival && i / 120 > 77) break
          }
          delete rival.impact
          delete g.crowd.tick
          return {
            arrival,
            gap,
            rejoin,
            travel,
            displacement,
            impacts,
            path,
            collected: g.tour.found.has(target),
          }
        },
        { car, target, delay: Number(process.env.DELAY || 0), other: process.env.CANCEL !== '1' },
      )
      const { path, ...record } = run
      const ok =
        run.arrival > 0 &&
        run.gap >= 4.45 &&
        run.gap <= 9.6 &&
        run.rejoin > 0 &&
        run.travel < 0.73 &&
        run.displacement < 0.1 &&
        (process.env.CANCEL === '1' || run.collected)
      if (!ok) failed.push([car, target])
      trace.push({ car, target, ...record })
      console.log(
        ok ? 'ok' : 'FAILED',
        car,
        target,
        run.arrival.toFixed(1),
        run.gap.toFixed(1),
        run.rejoin.toFixed(1),
        run.travel.toFixed(2),
        run.impacts.length,
        JSON.stringify(run.impacts.slice(0, 3)),
      )
      writeFileSync(dir + '/' + car + '-' + target + '.json', JSON.stringify(run))
    }
  writeFileSync(dir + '/results.json', JSON.stringify(trace, null, 2))
  assert.deepEqual(diagnostics, [])
  assert.deepEqual(failed, [])
} finally {
  await browser.close()
}
