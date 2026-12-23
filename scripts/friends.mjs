import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'

const course = Number(process.env.COURSE || 0)
const trace = process.env.TRACE === '1'
const folder = process.env.OUT || (course === 3 ? 'captures/duel-sky' : 'captures/duel')
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--disable-renderer-backgrounding'],
})
const errors = []
const site = process.env.URL || 'http://127.0.0.1:8787'
const full = process.env.LAP === '1'
const off = process.env.OFF === '1'
const handoff = process.env.PORTABLE === '1'
const shot = (p, label) => p.screenshot({ path: folder + '/' + label + '.jpg', quality: 94 })
const racer = async (url, mobile = false) => {
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 720 } },
  )
  page.setDefaultTimeout(22000)
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 305))
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ url }) => {
        window.shared = url
      },
    })
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  return page
}
try {
  const entry = new URL(site)
  if (handoff) {
    entry.searchParams.set('course', String(course))
    entry.searchParams.set('car', '1')
    entry.searchParams.set('room', crypto.randomUUID().replaceAll('-', ''))
  }
  const a = await racer(entry.href)
  await shot(a, 'menu')
  assert.equal(await a.locator('#credit').getAttribute('href'), 'https://github.com/scottstts/Jelly-Baby')
  const viaPicker = course && !site.includes('map=skyline') && !handoff
  if (viaPicker) {
    await a.click('#race')
    await a.click('#course' + course)
  }
  if (off) {
    assert.ok(course === 2 || course === 3)
    if (viaPicker) await a.selectOption('#coursePace', { index: 2 })
    else {
      await a.click('#settings')
      await a.selectOption('#level', { index: 2 })
      await a.click('#close')
    }
  }
  if (handoff) {
    await a.locator('#roomCar1').waitFor()
    assert.equal(await a.locator('#roomCar1').getAttribute('aria-pressed'), 'true')
    assert.equal(await a.evaluate(() => game.course), course)
  } else if (viaPicker) await a.click('#inviteCircuit')
  else {
    await a.click('#friends')
    await a.click('#createRoom')
  }
  await a.click('#share')
  const invite = await a.evaluate(() => window.shared)
  if (handoff) assert.equal(new URL(invite).searchParams.get('room'), entry.searchParams.get('room'))
  else {
    assert.match(new URL(invite).pathname, /^\/\d{6}$/)
    assert.equal(new URL(invite).search, '')
  }
  await a.fill('#driverName', 's.h.1.t')
  await a.click('#ready')
  assert.match(await a.locator('#roomMessage').innerText(), /family-friendly/)
  await a.fill('#driverName', 'Nova')
  await a.click('#roomCar1')
  await a.click('#ready')
  await a.waitForFunction(() => document.getElementById('driverName').disabled)
  await shot(a, 'invite')
  console.log('Invite, share and profanity checks passed')
  const b = await racer(invite, !full && !off)
  await b.locator('#otherDriver').filter({ hasText: 'Nova' }).waitFor()
  await b.fill('#driverName', 'Nova')
  await b.click('#ready')
  await b.locator('#roomMessage').filter({ hasText: 'already' }).waitFor()
  await b.fill('#driverName', 'Sora')
  await b.click(course === 3 || trace ? '#roomCar0' : '#roomCar1')
  await shot(b, 'guest')
  assert.equal(await a.evaluate(() => game.mode), 'garage')
  await b.click('#ready')
  await b.waitForFunction(() => game.mode === 'countdown')
  const busyCode = await b.evaluate(
    () =>
      new Promise((resolve) => {
        const u = new URL(location.href)
        const ws = new WebSocket(
          location.origin.replace('http', 'ws') +
            '/api/rooms/' +
            (u.searchParams.get('room') || u.pathname.slice(1)),
        )
        ws.onclose = (e) => resolve(e.code)
        setTimeout(() => {
          ws.close()
          resolve(-1)
        }, 7000)
      }),
  )
  assert.equal(busyCode, 4005)
  const both = async (f) => Promise.all([a, b].map(f))
  const wait = async (mode) => both((p) => p.waitForFunction((m) => game.mode === m, mode))
  await wait('countdown')
  const grid = await both((p) =>
    p.evaluate(() => [
      game.online.room.start,
      game.online.self.name,
      game.circuit.track?.approach.toLocal(car).x ?? car.x - game.circuit.sample(0).x,
      game.circuit.track?.approach.toLocal(game.rival).x ?? game.rival.x - game.circuit.sample(0).x,
      car.spec.name,
      game.rival.spec.name,
    ]),
  )
  console.log('Simultaneous grid', grid)
  assert.equal(grid[0][0], grid[1][0])
  assert.equal(grid[0][2], grid[1][3])
  assert.equal(grid[0][4], grid[1][5])
  assert.equal(grid[0][5], grid[1][4])
  assert.deepEqual(await both((p) => p.evaluate(() => game.leading)), [true, false])
  for (const n of await both((p) => p.evaluate(() => game.course))) assert.equal(n, course)
  assert.ok(grid[0][2] < 0 && grid[1][2] > 0)
  await shot(a, 'grid')
  if (off) {
    await wait('race')
    await a.keyboard.down('w')
    // Without steering, the first bank on Sugar Rush runs out of road.
    if (course === 3) {
      await a.waitForFunction(() => car.ride?.s > 639)
      await a.keyboard.down('a')
    }
    await a.waitForFunction(() => car.ride?.air?.cause === 'edge')
    await a.keyboard.up('w')
    if (course === 3) await a.keyboard.up('a')
    await b.waitForFunction(() => !!game.rival.ride?.air)
    await shot(a, 'slide')
    await wait('results')
    // The WebSocket updates the game before the next rendered frame
    // creates the standings. Check the visible result on both clients.
    await both((p) => p.locator('#duelTitle').waitFor({ state: 'visible' }))
    const result = await both((p) =>
      p.evaluate(() => [
        game.online.room.winner,
        game.online.room.offTrack,
        game.leading,
        game.timer,
        document.querySelector('#duelTitle')?.textContent,
      ]),
    )
    console.log('Pro departure', result)
    for (const [i, score] of result.entries()) {
      assert.deepEqual(score.slice(0, 3), [1, 0, i === 1])
      assert.equal(score[3], result[0][3])
      assert.match(score[4], /Nova left the track/)
    }
    await both((p, i) => shot(p, 'edge-result-' + i))
    await both((p) => p.click('#again'))
    await wait('countdown')
    assert.deepEqual(await both((p) => p.evaluate(() => game.leading)), [true, false])
    await both((p) => p.waitForFunction(() => game.online.room.offTrack === undefined && !game.out))
  } else if (full) {
    await both((p, i) =>
      p.evaluate(
        ({ pace, trace }) => {
          const pilot = new game.pilot.constructor(game.circuit)
          const step = game.tick.bind(game)
          window.footage = []
          window.inversions = { local: 0, remote: 0 }
          const view = (c) => [
            c.x,
            c.z,
            c.heading,
            c.vx,
            c.vz,
            c.yaw,
            c.rpm,
            c.gear,
            c.throttle,
            c.brake,
            c.steer,
            c.slip,
            c.height,
            c.roll,
            c.pitch,
            ...c.spin,
            ...c.wheelY,
            ...(c.ride
              ? [
                  c.ride.s,
                  c.ride.u,
                  c.ride.v,
                  c.ride.du,
                  c.ride.yaw,
                  c.ride.roll,
                  c.ride.pitch,
                  c.ride.lift,
                  c.ride.vertical,
                  +c.ride.jump,
                ]
              : []),
          ]
          let tick = 0
          game.tick = (input) => {
            const controls =
              game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, pace) : input
            step(controls)
            if (game.rival.ride?.up.y < -0.9) window.inversions.remote++
            if (car.ride?.up.y < -0.9) window.inversions.local++
            if (trace && ++tick % 2 === 0 && game.mode === 'race' && game.timer < 35) {
              const round = (v) => Math.round(v * 10000) / 10000
              window.footage.push([
                round(game.timer),
                game.lap.next,
                game.aiLap.next,
                round(game.lap.s),
                round(game.aiLap.s),
                view(car).map(round),
                view(game.rival).map(round),
              ])
            }
          }
        },
        { pace: i === 0 ? 0.967 : 0.805, trace },
      ),
    )
    await wait('race')
    for (let i = 0; i < 150; i++) {
      await a.waitForTimeout(1000)
      const progress = await both((p) =>
        p.evaluate(() => [
          game.mode,
          game.lap.next,
          game.aiLap.next,
          game.timer.toFixed(1),
          Math.round(game.lap.s),
          Math.round(game.aiLap.s),
        ]),
      )
      if (i % 10 === 0) console.log(progress)
      if ([4, 12, 19, 21, 28].includes(i)) await both((p, j) => shot(p, 'driver-' + j + '-' + i))
      if (trace && i === 36)
        await both(async (p, j) =>
          writeFileSync(
            folder + '/driver-' + j + '.json',
            JSON.stringify(
              await p.evaluate(() => ({
                room: game.online.room,
                slot: game.online.slot,
                coordinates: 'world',
                frames: window.footage,
              })),
            ),
          ),
        )
      if (progress[0][0] === 'results') break
    }
    await wait('results')
    const scores = await both((p) => p.evaluate(() => [game.online.room.winner, game.timer, game.leading]))
    console.log('Finish', scores)
    assert.equal(scores[0][0], scores[1][0])
    assert.equal(scores[0][1], scores[1][1])
    assert.notEqual(scores[0][2], scores[1][2])
    if (course === 3) {
      const inversions = await both((p) => p.evaluate(() => window.inversions))
      console.log('Inverted ticks', inversions)
      for (const { local, remote } of inversions) assert.ok(local > 0 && remote > 0)
    }
    await both((p, i) => shot(p, 'result-' + i))
    await both((p) => p.click('#again'))
    await wait('countdown')
    assert.deepEqual(await both((p) => p.evaluate(() => game.leading)), [true, false])
  } else {
    await wait('race')
    await a.keyboard.down('w')
    await b.waitForFunction(() => game.aiLap.s > 21)
    await a.keyboard.up('w')
    const positions = await both((p) => p.evaluate(() => [game.lap.s, game.aiLap.s, game.timer]))
    console.log('Shared live positions', positions)
    assert.ok(Math.abs(positions[0][0] - positions[1][1]) < 6)
    assert.ok(Math.abs(positions[0][2] - positions[1][2]) < 0.24)
    await both((p, i) => shot(p, 'racer-' + i))
  }
  // Leaving via the game releases the seat. A page close also happens
  // during a refresh and keeps the driver's private ticket available.
  await b.click('#settings')
  await b.click('#home')
  await b.waitForFunction(() => !game.online)
  await b.close()
  await a.locator('#roomMessage').filter({ hasText: 'left' }).waitFor()
  await a.click('#close')
  assert.equal(new URL(a.url()).searchParams.has('room'), false)
  assert.equal(new URL(a.url()).pathname, '/')
  assert.equal(await a.evaluate(() => game.online), undefined)
  await a.click('#race')
  await a.click('#startRace')
  assert.equal(await a.evaluate(() => game.mode), 'countdown')
  assert.deepEqual(errors, [])
  console.log('Passed disconnect and return to solo')
} finally {
  console.log('Browser diagnostics', errors.slice(0, 4))
  await browser.close()
}
