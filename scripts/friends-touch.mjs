import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const entry = new URL(process.env.URL || 'http://127.0.0.1:8787')
entry.searchParams.set('map', 'skyline')
const out = (process.env.OUT || 'captures/phones') + '/'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--disable-renderer-backgrounding'],
})
const errors = []
async function start(url, width, height) {
  const p = await browser.newPage({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1.5,
  })
  p.setDefaultTimeout(26000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error' || e.type() === 'warning') errors.push(e.text().slice(0, 90))
  })
  await p.addInitScript(() => {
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
const tap = (p, k) => p.locator('#' + k).tap()
const shot = (p, k) => p.screenshot({ path: out + k + '.jpg', quality: 93 })
const choose = async (p, n, i) => {
  await p.fill('#driverName', n)
  await tap(p, 'roomCar' + i)
  await p.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  assert.equal(await p.locator('#panel').evaluate((x) => x.scrollHeight - x.clientHeight), 0)
}
const control = async (p, key = 'KeyW') => {
  const c = await p.context().newCDPSession(p)
  const b = await p.locator('[data-hold=' + key + ']').boundingBox()
  const down = () =>
    c.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ id: 1, x: b.x + b.width / 2, y: b.y + b.height / 2 }],
    })
  const up = () => c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  return { down, up }
}
try {
  const a = await start(entry.href, 568, 320)
  await tap(a, 'friends')
  await tap(a, 'createRoom')
  await a.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  await a.selectOption('#roomRounds', '3')
  await tap(a, 'share')
  const link = await a.evaluate(() => window.invite)
  assert.match(new URL(link).pathname, /^\/\d{6}$/)
  await choose(a, 'Mira', 1)
  await tap(a, 'ready')
  await a.locator('#ready').filter({ hasText: 'Change selection' }).waitFor()
  await a.waitForTimeout(260)
  await shot(a, 'host-ready')
  const b = await start(entry.origin, 320, 568)
  await tap(b, 'friends')
  const printed = await a.locator('#roomKey').textContent()
  assert.match(printed, /^\d{3}-\d{3}$/)
  await b.fill('#inviteCode', printed)
  await shot(b, 'join')
  await tap(b, 'joinCode')
  await b.locator('#otherDriver').filter({ hasText: 'Mira' }).waitFor()
  assert.equal(b.url(), link)
  const both = (f) => Promise.all([a, b].map(f))
  await choose(b, 'Kai', 0)
  await b.locator('#otherDriver').filter({ hasText: 'Mira' }).waitFor()
  await b.waitForTimeout(260)
  await shot(b, 'guest-pick')
  await tap(b, 'ready')
  await both((p) => p.waitForFunction(() => game.mode === 'countdown'))
  const drivers = await both((p) =>
    p.evaluate(() => [
      game.online.slot,
      game.course,
      car.spec.name,
      game.rival.spec.name,
      game.online.room.start,
    ]),
  )
  assert.equal(drivers[0][4], drivers[1][4])
  assert.equal(drivers[0][2], drivers[1][3])
  assert.ok(drivers.every((x) => x[1] === 3))
  console.log('Live phone race', drivers)
  await both(async (p) => {
    await p.locator('#changeView').waitFor()
    assert.equal(await p.isVisible('#reset'), false)
    assert.equal(await p.isVisible('#regain'), false)
    await p.waitForFunction(() => document.querySelectorAll('.driverTag:not([hidden])').length === 2)
  })
  await both((p, i) => shot(p, 'grid-' + i))
  const order = async (leader) => {
    await both((p, i) =>
      p.waitForFunction(
        ({ leader, place }) =>
          game.online.room.leader === leader && document.querySelector('#place').textContent === place,
        { leader, place: leader === i ? '1' : '2' },
        { timeout: 4000 },
      ),
    )
    const places = await both((p) => p.locator('#place').textContent())
    assert.deepEqual(places, leader === 0 ? ['1', '2'] : ['2', '1'])
    console.log('Live positions on the two displays', places)
  }
  await order(0)
  await tap(b, 'changeView')
  await b.locator('#wipe').waitFor()
  await tap(b, 'wipe')
  const controls = await both((p) => control(p))
  await Promise.all(controls.map((c) => c.down()))
  await both((p) => p.waitForFunction(() => game.mode === 'race' && car.speed > 6 && game.aiLap.s > 9))
  await both((p, i) => shot(p, 'gas-' + i))
  await both((p) => p.waitForFunction(() => car.speed > 22))
  const running = await both((p) =>
    p.evaluate(() => [car.speed, game.timer, car.z, game.rival.z, game.wipers.active]),
  )
  console.log('Speeds, clocks, positions and wipers', running)
  assert.ok(running[1][4])
  assert.ok(Math.abs(running[0][1] - running[1][1]) < 0.3)
  assert.ok(running.every((d) => d[2] > 0 && d[3] > 0))
  // Make the second car pass, then have the host retake first place.
  await controls[0].up()
  const brake = await control(a, 'KeyS')
  await brake.down()
  await b.waitForFunction(() => game.lap.s > game.aiLap.s + 6)
  await order(1)
  await brake.up()
  await controls[1].up()
  await controls[0].down()
  const brakeGuest = await control(b, 'KeyS')
  await brakeGuest.down()
  await a.waitForFunction(() => game.lap.s > game.aiLap.s + 6)
  await order(0)
  await brakeGuest.up()
  await controls[0].up()
  await both((p) => p.waitForFunction(() => car.throttle < 0.1))
  await both((p, i) => shot(p, 'release-' + i))
  // A genuine detour should still show guidance, with no teleport on the
  // HUD, in help, on the map, or through the shared R / D-pad binding.
  await b.evaluate(() => car.place(-120, 22, 0))
  await b.waitForFunction(() => game.rejoin.path.length > 1 && game.lap.offerRecovery)
  await b.keyboard.press('r')
  await b.evaluate(() => document.querySelector('#reset').click())
  assert.ok(await b.evaluate(() => car.x < -110 && !game.canRecover))
  assert.equal(await b.isVisible('#regain'), false)
  await b.keyboard.press('g')
  await b.locator('#guidePane').waitFor()
  assert.equal(await b.locator('#mapRecover').count(), 0)
  assert.match(await b.innerText('#guidePane'), /cyan line/i)
  await shot(b, 'online-detour')
  const before = await b.evaluate(() => game.timer)
  await tap(b, 'openAtlas')
  await b.locator('[data-course="7"]').tap()
  assert.match(await b.textContent('#atlasLength'), /3 laps/)
  await b.waitForFunction((t) => game.timer > t + 0.33, before)
  assert.deepEqual(await b.evaluate(() => [game.paused, game.course]), [false, 3])
  for (const id of ['atlasRules', 'atlasRace', 'atlasPin', 'atlasRoam'])
    assert.equal(await b.isVisible('#' + id), false)
  await shot(b, 'online-city')
  await tap(b, 'atlasResume')
  await b.keyboard.press('/')
  await b.locator('#helpPane').waitFor()
  assert.doesNotMatch(await b.innerText('#helpPane'), /recover car|back to track|d-pad up|pause/i)
  await tap(b, 'close')
  console.log('Multiplayer detour directions and disabled reset passed')
  await tap(b, 'settings')
  assert.equal(await b.isVisible('#liveNotice'), true)
  assert.equal(await b.evaluate(() => game.paused), false)
  await tap(b, 'home')
  await b.close()
  await a.locator('#roomMessage').filter({ hasText: 'left' }).waitFor()
  await tap(a, 'close')
  await a.locator('#friends').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Both touch devices, change view, manual wipers, shared clock, throttle and return to garage passed.',
  )
} finally {
  console.log('Browser diagnostics', errors)
  await browser.close()
}
