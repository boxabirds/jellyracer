// Exercise four real WebGPU clients over the Worker, including two different
// ways to re-enter the room and a rematch with no new URL.
import { launchBrowser } from './browser.mjs'
import { collectBottles } from './bottles.mjs'
import { courses } from '../src/game/circuit.ts'
import { cars } from '../src/game/cars.ts'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const origin = new URL(process.env.URL || 'http://127.0.0.1:8787/').origin
const out = process.env.OUT || 'captures/party'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser([
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
])
const errors = []
const racers = []
const full = process.env.LAP === '1'
const laps = full ? Number(process.env.LAPS || 1) : 3
const course = full ? Number(process.env.COURSE || 0) : 3
const skyline = course === 3
const rural = course === 6 || course === 7
const models = full ? [1, 0, 2, 3] : [3, 3, 3, 3]
const names = ['Nova', 'Sora', 'Mira', 'Kai']
const open = async (url, index) => {
  const p = await browser.newPage({
    viewport:
      index === 0
        ? { width: 1060, height: 660 }
        : index === 2
          ? { width: 390, height: 844 }
          : { width: 720, height: 420 },
    hasTouch: index === 2,
    isMobile: index === 2,
  })
  racers.push(p)
  p.setDefaultTimeout(45000)
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push([index, m.text().slice(0, 170)])
  })
  p.on('pageerror', (e) => errors.push([index, e.message.slice(0, 170)]))
  await p.addInitScript(() => {
    localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ quality: 1, muted: true }))
    Object.defineProperty(navigator, 'share', {
      value: async ({ url }) => {
        window.invite = url
      },
    })
  })
  await p.goto(url, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  return p
}
const shot = (page, id) => page.screenshot({ path: out + '/' + id + '.jpg', quality: 92 })
const each = (fn) => Promise.all(racers.filter((p) => !p.isClosed()).map(fn))
const mode = (name) => each((p) => p.waitForFunction((n) => game.mode === n, name))
const ready = async (p, i) => {
  await p.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  await p.fill('#driverName', names[i])
  await p.click('#roomCar' + models[i])
  await p.click('#ready')
}
const rejected = (p, search) =>
  p.evaluate(
    (query) =>
      new Promise((resolve) => {
        const url = new URL('/api/rooms' + location.pathname + query, location.origin)
        url.protocol = location.protocol === 'http:' ? 'ws:' : 'wss:'
        const ws = new WebSocket(url)
        ws.onclose = (e) => resolve(e.code)
        setTimeout(() => {
          ws.close()
          resolve(-1)
        }, 5000)
      }),
    search,
  )
try {
  const a = await open(origin + '/?map=' + courses[course].key, 0)
  await a.click('#settings')
  await a.selectOption('#level', { index: 2 })
  await a.click('#close')
  await a.click('#friends')
  await a.click('#createRoom')
  await a.click('[data-count="4"]')
  await a.locator('[data-count="4"][aria-pressed=true]').waitFor()
  if (laps > 1) await a.selectOption('#roomRounds', String(laps))
  await a.click('#share')
  const url = await a.evaluate(() => window.invite)
  assert.match(new URL(url).pathname, /^\/\d{6}$/)
  const code = new URL(url).pathname.slice(1)
  const label = code.slice(0, 3) + '-' + code.slice(3)
  assert.equal(await a.textContent('#roomKey'), label)
  assert.equal(a.url(), url)
  assert.equal(await rejected(a, '?create=1'), 4006)
  await ready(a, 0)
  const b = await open(url, 1)
  await b.locator('#otherDriver').filter({ hasText: names[0] }).waitFor()
  assert.ok(await b.isDisabled('#roomRounds'))
  assert.equal(await b.inputValue('#roomRounds'), String(laps))
  await ready(b, 1)
  await b.locator('#ready').filter({ hasText: 'Change selection' }).waitFor()
  assert.equal(await a.evaluate(() => game.mode), 'garage')
  const c = await open(origin, 2)
  await c.click('#friends')
  await c.fill('#inviteCode', '001-02')
  await c.click('#joinCode')
  await c.locator('#codeError').filter({ hasText: 'six digits' }).waitFor()
  await c.fill('#inviteCode', url)
  assert.equal(await c.inputValue('#inviteCode'), label)
  await c.fill('#inviteCode', '')
  await c.locator('#inviteCode').pressSequentially(code)
  assert.equal(await c.inputValue('#inviteCode'), label)
  await shot(c, 'join')
  await c.click('#joinCode')
  await ready(c, 2)
  const d = await open(origin + '/' + label, 3)
  await d.locator('#otherDriver').filter({ hasText: names[2] }).waitFor()
  assert.equal(d.url(), url)
  assert.equal(await rejected(a, ''), 4004)
  await d.fill('#driverName', 'mIrA')
  await d.click('#ready')
  await d.locator('#roomMessage').filter({ hasText: 'already' }).waitFor()
  await shot(a, 'lobby')
  await shot(c, 'mobile')
  await ready(d, 3)
  await mode('countdown')
  const grid = await each((p) =>
    p.evaluate(() => [
      game.online.room.start,
      game.online.slot,
      game.circuit.track?.approach.toLocal(car).x ?? car.x - game.circuit.sample(0).x,
      game.drivers.map((c) => [c.spec.name, c.x, c.z]),
    ]),
  )
  console.log(
    'Four on the same grid',
    grid.map((g) => g.slice(0, 3)),
  )
  const skies = await each((p) => p.evaluate(() => [game.course, game.weather.lighting, game.weather.period]))
  console.log('Shared time of day', skies)
  for (const s of skies) assert.deepEqual(s, [course, 5, skies[0][2]])
  assert.equal(new Set(grid.map((g) => g[0])).size, 1)
  assert.equal(new Set(grid.map((g) => g[2])).size, 4)
  for (const [, , , drivers] of grid) {
    assert.deepEqual(drivers, grid[0][3])
    assert.equal(drivers.length, 4)
    assert.deepEqual(
      drivers.map(([name]) => name),
      models.map((model) => cars[model].name),
    )
  }
  for (const stock of await each((p) => p.evaluate(() => game.powers.kit.stock)))
    assert.deepEqual(stock, [0, 0, 0, 0])
  if (full) {
    await each((p, i) =>
      p.evaluate((index) => {
        const tick = game.tick.bind(game)
        const pilot = new game.pilot.constructor(game.circuit)
        window.observed = { inverted: 0, covered: 0, diving: 0, bridge: 0, ridge: 0, powers: 0 }
        window.belts = { mint: 0, pink: 0 }
        let summit = false
        game.tick = (input) => {
          if (game.mode === 'race' && game.timer > index * 1.15) {
            const other = game.opponents
              .map((o) => o.car)
              .sort((a, b) => Math.hypot(car.x - a.x, car.z - a.z) - Math.hypot(car.x - b.x, car.z - b.z))[0]
            input = pilot.drive(car, other, game.weather.water, 0.99 - index * 0.054)
            const f = car.ride?.track.fork
            if (f && car.ride.s > f.start - 95 && car.ride.s < f.start + 10) {
              const side = index % 2 ? 1 : -1
              input.turn =
                car.ride.s > f.start - 12
                  ? side * 0.6
                  : Math.max(-1, Math.min(1, (side * 3.44 - car.ride.u) * 0.23 - car.ride.du * 0.15))
            }
          }
          tick(input)
          if (game.mode === 'race' && game.circuit.skyline) {
            if (game.circuit.track.alpine) {
              if (index === 0 && !summit && car.ride?.s > 6775) {
                summit = true
                for (const action of [0, 1, 2]) game.usePower(action)
              }
              if (game.drivers[0].glued) window.observed.powers |= 1
              if (game.powers.slicks.some((s) => s.owner === game.drivers[0] && s.s > 6700))
                window.observed.powers |= 2
              if (game.drivers[0].smoke) window.observed.powers |= 4
            }
            for (const [i, driver] of game.drivers.entries()) {
              const r = driver.ride
              if (r?.track.candy && Math.abs(r.belt) > 5) {
                const key = r.outside ? 'mint' : 'pink'
                const point = r.track.at(r.s, r.outside)
                const d = Math.hypot(point.pos.x - driver.x, point.pos.z - driver.z)
                if (d < 9) window.belts[key] |= 1 << i
              }
              if (driver.ride?.up.y < -0.9) window.observed.inverted |= 1 << i
              if (driver.ride?.tube > 0.8) window.observed.covered |= 1 << i
              if (driver.ride?.jump && driver.ride.track.dive) window.observed.diving |= 1 << i
              if (driver.ride?.track.rural) {
                if (driver.ride.s > 445 && driver.ride.s < 600 && driver.elevation > 8)
                  window.observed.bridge |= 1 << i
                if (
                  driver.ride.track.alpine
                    ? driver.elevation > 440
                    : driver.ride.s > 1610 && driver.ride.s < 2060 && driver.elevation > 56
                )
                  window.observed.ridge |= 1 << i
              }
            }
          }
        }
      }, i),
    )
  }
  await shot(a, 'grid')
  await mode('race')
  await each((p) => p.waitForFunction(() => document.querySelector('#fieldSize').textContent === '/ 4'))
  if (full) {
    const gridGates = await a.evaluate(() => game.circuit.gates.length)
    let verified = 1
    for (let seconds = 0; seconds < laps * (course === 7 ? 520 : 185); seconds += 5) {
      await a.waitForTimeout(5000)
      const race = await a.evaluate(() => [
        game.mode,
        game.timer.toFixed(2),
        game.online.room.gates,
        game.online.room.order,
      ])
      console.log('Race', ...race)
      if (race[0] === 'results') break
      if (verified < laps && race[2].some((gates) => gates >= verified * gridGates)) {
        const sample = await each((p) =>
          p.evaluate(() => [
            game.online.room.start,
            game.mode,
            game.online.room.winner,
            game.wonGame,
            game.lap.round,
            game.lap.rounds,
            game.timer,
            document.querySelector('#resultsPane').hidden,
          ]),
        )
        for (const view of sample) {
          assert.deepEqual(view.slice(0, 4), [grid[0][0], 'race', -1, false])
          assert.equal(view[5], laps)
          assert.ok(view[6] > 10 && view[7])
        }
        console.log('Crossing without a stop or winner', sample)
        verified++
        await shot(a, 'lap-' + verified)
      }
      if ([0, 20, 40, 60, 80, 100, 160, 170, 180, 190, 200, 210, 220].includes(seconds))
        await shot(a, 'race-' + seconds)
    }
    await mode('results')
    const results = await each((p) =>
      p.evaluate(() => [
        game.online.room.winner,
        game.online.room.order,
        game.online.room.gates,
        game.timer,
        game.circuit.gates.length,
      ]),
    )
    for (const r of results) assert.deepEqual(r, results[0])
    assert.equal(verified, laps)
    const [winner, order, gates, , finish] = results[0]
    assert.equal(order[0], winner)
    assert.equal(gates[winner], finish * laps)
    assert.deepEqual(
      await each((p) => p.evaluate(() => game.wonGame)),
      models.map((_, i) => i === winner),
    )
    const margins = await each(async (p) => {
      await p.waitForSelector('#standings em')
      assert.ok(await p.locator('#standings').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      return p.locator('#standings em').allTextContents()
    })
    for (const m of margins) assert.deepEqual(m, margins[0])
    assert.equal(margins[0].length, 4)
    for (const gap of margins[0].slice(1)) assert.match(gap, /^\+\d+\.\d{2} s \d+(?:\.\d)? m$/)
    console.log('Four-player finish', results[0], margins[0])
    if (course === 2) {
      const belts = await each((p) => p.evaluate(() => window.belts))
      console.log('Conveyors seen by each driver', belts)
      for (const lines of belts) assert.deepEqual(lines, { mint: 5, pink: 10 })
    }
    if (skyline || course === 5 || rural) {
      const observations = await each((p) => p.evaluate(() => window.observed))
      console.log('Driver visibility throughout the course', observations)
      for (const entry of observations)
        assert.deepEqual(entry, {
          inverted: skyline ? 15 : 0,
          covered: rural ? 0 : 15,
          diving: course === 5 ? 15 : 0,
          bridge: rural ? 15 : 0,
          ridge: rural ? 15 : 0,
          powers: course === 7 ? 7 : 0,
        })
    }
  } else {
    await Promise.all([a, b, c].map((p, i) => p.evaluate(collectBottles, [i])))
    // Three different drivers trigger a power at the same instant. The
    // third driver uses the touch HUD, the others use keyboard commands.
    await Promise.all([a.keyboard.press('1'), b.keyboard.press('2'), c.tap('#power2')])
    await each((p) =>
      p.waitForFunction(
        () =>
          game.drivers[0].glued &&
          game.drivers[2].smoke > 0 &&
          game.powers.clouds.length &&
          game.powers.slicks[0]?.owner === game.drivers[1],
      ),
    )
    const active = await each((p) =>
      p.evaluate(() => {
        const oil = game.circuit.track.approach.toLocal(game.powers.slicks[0])
        return [game.powers.kit.stock.join(''), +oil.x.toFixed(2), +oil.z.toFixed(2)]
      }),
    )
    console.log('Personal stock, shared slick and smoke across all clients', active)
    assert.deepEqual(
      active.map((row) => row[0]),
      ['0000', '0000', '0000', '0000'],
    )
    for (const value of active) assert.deepEqual(value.slice(1), [2.18, 18.2])
    await shot(a, 'powers')
    await d.keyboard.down('w')
    await d.keyboard.press('Space')
    await Promise.all(
      [a, b, c].map((p) =>
        p.waitForFunction(() =>
          game.opponents.some((o) => o.slot === 3 && o.car.driveRatio === 3 && o.lap.s > 4),
        ),
      ),
    )
    await a.waitForFunction(() => game.online.room.leader === 3)
    await d.keyboard.up('w')
    const places = await each((p) => p.evaluate(() => [game.place, game.online.room.order]))
    console.log('Fourth seat passes the field on nitro', places)
    assert.deepEqual(places.map((p) => p[0]).sort(), [1, 2, 3, 4])
    await shot(a, 'race')
    // Pro retirements leave the last driver racing until the full distance.
    for (const [index, p] of [a, b, c].entries()) {
      await p.evaluate(() => {
        game.out = true
        game.online.offTrack()
      })
      if (index < 2) await d.waitForFunction((count) => game.opponents.length === count, 2 - index)
      if (index === 0) {
        await a.locator('#nextTurn').filter({ hasText: 'Kai' }).waitFor()
        assert.equal(await a.isVisible('#nitro'), false)
        assert.equal(await a.isVisible('#powers'), false)
        await a.waitForFunction(
          () =>
            game.viewCar !== car &&
            game.viewLap !== game.lap &&
            Number(document.getElementById('speed').textContent) > 0,
        )
        await shot(a, 'spectating')
      }
    }
    await d.waitForFunction(() => game.opponents.length === 0)
    assert.deepEqual(await d.evaluate(() => [game.mode, game.online.room.winner, game.wonGame]), [
      'race',
      -1,
      false,
    ])
    await d.evaluate(() => {
      game.out = true
      game.online.offTrack()
    })
    await mode('results')
    await each((p) => p.locator('#title').filter({ hasText: 'No finishers' }).waitFor())
    assert.equal(await d.innerText('#again'), 'Rematch')
    assert.deepEqual(await each((p) => p.evaluate(() => game.wonGame)), [false, false, false, false])
    console.log('All drivers retired without an early winner')
  }
  await shot(d, 'winner')
  await shot(c, 'result-mobile')
  await each((p) => p.click('#again'))
  await mode('countdown')
  for (const kit of await each((p) =>
    p.evaluate(() => [
      game.lap.round,
      game.lap.rounds,
      game.lap.passed,
      ...game.powers.kit.stock,
      game.powers.slicks.length,
      game.powers.clouds.length,
    ]),
  ))
    assert.deepEqual(kit, [1, laps, 0, 0, 0, 0, 0, 0, 0])
  assert.ok(racers.every((p) => p.url() === url))
  await each((p) => p.locator('#nitro').waitFor())
  await mode('race')
  if (!full) {
    await b.evaluate(collectBottles, [1])
    await b.evaluate(() => game.circuit.place(car, -2.1, 120))
    await a.evaluate(() => {
      game.circuit.place(car, -2.1, 92)
      car.vx = 18 * Math.sin(car.heading)
      car.vz = -18 * Math.cos(car.heading)
    })
    await a.waitForFunction(() => game.powers.kit.stock[0] === 1)
    await Promise.all([a.keyboard.press('1'), b.keyboard.press('2')])
    await a.waitForFunction(() => car.oil > 0 && car.glue > 0 && !car.glued)
    await shot(a, 'oil')
    console.log('Refill and an opponent’s oil slick overriding glue passed')
  }
  const leave = async (p) => {
    await p.click('#settings')
    await p.click('#home')
    await p.close()
  }
  await leave(b)
  await a.waitForFunction(() => game.drivers.length === 3 && game.online.room.order.length === 3)
  await leave(d)
  await a.waitForFunction(() => game.drivers.length === 2 && game.online.room.order.length === 2)
  await leave(c)
  await a.locator('#roomMessage').filter({ hasText: 'left' }).waitFor()
  await a.click('#close')
  assert.equal(new URL(a.url()).pathname, '/')
  await a.reload({ waitUntil: 'domcontentloaded' })
  await a.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await a.locator('#recentGames').filter({ hasText: 'Recent games' }).click()
  await shot(a, 'recents')
  const item = a.locator('.rejoinRoom[data-code="' + code + '"]')
  assert.ok((await item.innerText()).includes(courses[course].name))
  assert.equal(await item.locator('strong').innerText(), label)
  const e = await open(url, 1)
  await e.click('[data-count="3"]')
  assert.equal(await e.inputValue('#roomRounds'), String(laps))
  await e.locator('[data-count="3"][aria-pressed=true]').waitFor()
  await ready(e, 1)
  await item.click()
  await a.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  assert.equal(a.url(), url)
  assert.equal(await a.inputValue('#driverName'), 'Nova')
  assert.equal(await a.locator('#roomCar' + models[0]).getAttribute('aria-pressed'), 'true')
  await a.click('#ready')
  await a.locator('#roomMessage').filter({ hasText: '1 more' }).waitFor()
  const f = await open(url, 2)
  await ready(f, 2)
  await mode('countdown')
  for (const config of await each((p) =>
    p.evaluate(() => [game.course, game.difficulty, game.drivers.length]),
  )) {
    assert.deepEqual(config, [course, 2, 3])
  }
  await shot(a, 'three')
  console.log(
    'One-click rematch, 4→3→2, recent game after reload and a new three-driver start on the same Pro circuit passed',
  )
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.log('Browser errors', errors.slice(0, 5))
  await browser.close()
}
