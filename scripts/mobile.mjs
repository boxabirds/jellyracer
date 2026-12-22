import { launchBrowser } from './browser.mjs'
import { collectBottles } from './bottles.mjs'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const site = process.env.URL || 'http://127.0.0.1:8787/'
const dir = 'captures/mobile'
mkdirSync(dir, { recursive: true })
const ios = !!process.env.WEBKIT
const tag = ios ? 'webkit' : 'chrome'
const sizes = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [568, 320],
  [640, 360],
  [667, 375],
  [740, 360],
  [844, 390],
  [932, 430],
  [768, 1024],
  [1024, 768],
]
const errors = []
const browser = await launchBrowser()
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  p.setDefaultTimeout(18000)
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 225))
  })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    window.mockPermission = 'denied'
    Object.defineProperty(window, 'DeviceMotionEvent', {
      configurable: true,
      value: { requestPermission: async () => window.mockPermission },
    })
    window.motion = (degrees) => {
      const r = (degrees * Math.PI) / 180
      const e = new Event('devicemotion')
      const a = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180
      Object.assign(e, {
        accelerationIncludingGravity: { x: Math.sin(r - a) * 9.81, y: -Math.cos(r - a) * 9.81, z: 0 },
      })
      dispatchEvent(e)
    }
  })
  await p.goto(site, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const shot = (name) => p.screenshot({ path: dir + '/' + tag + '-' + name + '.jpg', quality: 93 })
  const tap = async (selector) => p.locator(selector).tap()
  const size = async (width, height) => {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))))
  }
  const issues = []
  async function scan(mode) {
    for (const [w, h] of sizes) {
      await size(w, h)
      const failed = await p.evaluate((mode) => {
        const problems = []
        const selector =
          mode === 'settings' || mode === 'friends' || mode === 'join' || mode === 'tracks'
            ? '#panel button,#panel input,#panel select,#panel label,#panel a,#panel #title,#roomCourse,#waitFor span'
            : mode === 'garage'
              ? '#buttons button,#github,#garage button,#credit,#model,.identity h1,.specInfo'
              : '#rank,#mirrorMount,#navigation,#buttons button,#touch button,#powers button,#radioToast,#mapWrap,#gauge,#nitro,#count:not(:empty),#note,#drift:not(:empty),#regain'
        const regions = [...document.querySelectorAll(selector)]
          .map((el) => ({
            id: el.id || el.dataset.hold || el.htmlFor || el.tagName,
            box: el.getBoundingClientRect(),
          }))
          .filter((o) => o.box.width > 0 && o.box.height > 0)
        const panel = document.getElementById('panel')
        if (mode === 'friends') {
          for (const el of document.querySelectorAll('#roomCars button,#carLabel')) {
            if (el.scrollWidth > el.clientWidth + 1) problems.push(el.id + ' text clipped')
          }
        }
        if ((mode === 'friends' || mode === 'join') && panel.scrollHeight > panel.clientHeight + 2)
          problems.push('lobby needs vertical scrolling')
        if (document.getElementById('panel').scrollWidth > document.getElementById('panel').clientWidth + 2)
          problems.push('panel scrolls horizontally')
        for (const [i, { id, box: b }] of regions.entries()) {
          if (
            b.left < -1 ||
            b.right > innerWidth + 1 ||
            ((b.top < -1 || b.bottom > innerHeight + 1) && !['settings', 'friends', 'tracks'].includes(mode))
          )
            problems.push(id + ' outside ' + JSON.stringify(b))
          for (const { id: bId, box: q } of regions.slice(i + 1)) {
            const dx = Math.min(q.right, b.right) - Math.max(q.left, b.left)
            const dy = Math.min(q.bottom, b.bottom) - Math.max(q.top, b.top)
            if (dx > 1.5 && dy > 1.5)
              problems.push(id + ' overlaps ' + bId + ' ' + Math.round(dx) + 'x' + Math.round(dy))
          }
        }
        return problems
      }, mode)
      if (failed.length) issues.push([mode, w, h, failed])
      if ([320, 390, 568, 844].includes(w)) await shot(mode + '-' + w)
    }
  }
  await scan('garage')
  await tap('#race')
  await p.selectOption('#courseRounds', '10')
  await scan('tracks')
  await tap('#course3')
  await tap('#close')
  assert.equal(await p.evaluate(() => game.course), 3)
  await tap('.dot[data-id="3"]')
  assert.equal(await p.locator('#model').innerText(), 'Boba Jet')
  assert.match(await p.locator('#garageNitro').textContent(), /3×.*7\.5s.*15s/)
  await scan('garage')
  await size(390, 844)
  await tap('#settings')
  await tap('#tilt')
  await p.locator('#tiltHelp').filter({ hasText: 'denied' }).waitFor()
  assert.equal(await p.isChecked('#tilt'), false)
  await p.evaluate(() => {
    window.mockPermission = 'granted'
  })
  await tap('#tilt')
  await p.evaluate(() => window.motion(4))
  await p.locator('#recenter').waitFor()
  await scan('settings')
  await size(390, 844)
  await tap('#recenter')
  await p.evaluate(() => window.motion(0))
  await tap('#close')
  await tap('#friends')
  await scan('join')
  assert.equal(await p.locator('#inviteCode').getAttribute('inputmode'), 'numeric')
  await p.fill('#inviteCode', '007123')
  assert.equal(await p.inputValue('#inviteCode'), '007-123')
  await tap('#createRoom')
  await p.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  assert.equal(await p.inputValue('#roomRounds'), '10')
  await p.selectOption('#roomRounds', '3')
  assert.equal(await p.locator('#roomCar3').getAttribute('aria-pressed'), 'true')
  assert.match(await p.locator('#roomNitro').textContent(), /3×.*7\.5s.*15s/)
  await scan('friends')
  await size(568, 320)
  await p.locator('#driverName').fill('Mira')
  await tap('#roomCars button:nth-child(2)')
  assert.match(await p.locator('#roomNitro').textContent(), /2×.*5s.*20s/)
  await tap('#roomCar3')
  await tap('#ready')
  await p.locator('#ready').filter({ hasText: 'Change selection' }).waitFor()
  assert.equal(await p.inputValue('#roomRounds'), '3')
  assert.ok(await p.isDisabled('#roomRounds'))
  assert.ok(await p.locator('#driverName').isDisabled())
  assert.equal(await p.locator('#roomCar3').getAttribute('aria-pressed'), 'true')
  assert.ok(
    await p.locator('#panel').evaluate((el) => el.scrollTop === 0 && el.scrollHeight <= el.clientHeight + 1),
  )
  await shot('ready-568')
  await tap('#ready')
  await p.locator('#driverName:enabled').waitFor()
  console.log(tag, 'landscape room selection, ready and change passed')
  await size(390, 844)
  await tap('#close')
  await tap('#roam')
  await p.waitForFunction(() => game.mode === 'roam')
  console.log(
    tag,
    'viewport, adapters, touch',
    await p.evaluate(() => [
      innerWidth,
      innerHeight,
      !!navigator.gpu,
      navigator.maxTouchPoints,
      matchMedia('(any-pointer: coarse)').matches,
    ]),
  )
  await p.locator('[data-hold=KeyW]').waitFor()
  const steer = async (d) => {
    await p.evaluate(async (degrees) => {
      // Keep sending sensor samples for a quarter of a simulation second
      // even when rendering is busy rebuilding after a viewport resize.
      const start = game.time
      for (let i = 0; i < 48 && (i < 13 || game.time - start < 0.25); i++) {
        window.motion(degrees)
        await new Promise((r) => setTimeout(r, 20))
      }
    }, d)
    return p.evaluate(() => car.steer)
  }
  await steer(0)
  const positive = await steer(24),
    negative = await steer(-24)
  console.log(tag, 'steering angle', positive, negative)
  assert.ok(positive > 0.22)
  assert.ok(negative < -0.2)
  await steer(0)
  console.log(tag, 'motion calibration, left and right, denied and granted passed')
  assert.deepEqual(await p.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
  assert.equal(await p.locator('#power1').getAttribute('aria-disabled'), 'true')
  const empty = await p.locator('#power1').boundingBox()
  await p.touchscreen.tap(empty.x + empty.width / 2, empty.y + empty.height / 2)
  assert.equal(await p.evaluate(() => game.powers.slicks.length), 0)
  await p.evaluate(collectBottles)
  await p.waitForFunction(() => document.querySelectorAll('#powers [data-status=ready]').length === 3)

  if (!ios) {
    const c = await p.context().newCDPSession(p)
    const contact = async (hold, id) => {
      const b = await p.locator('[data-hold="' + hold + '"]').boundingBox()
      return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    const touch = (type, touchPoints = []) => c.send('Input.dispatchTouchEvent', { type, touchPoints })
    const gas = await contact('KeyW', 1)
    const right = await contact('KeyD', 2)
    await touch('touchStart', [gas])
    await touch('touchStart', [gas, right])
    await steer(-25)
    await p.waitForFunction(() => car.speed > 1 && car.steer > 0.3)
    const bolt = await p.locator('#nitro').boundingBox()
    await touch('touchStart', [
      gas,
      right,
      { id: 3, x: bolt.x + bolt.width / 2, y: bolt.y + bolt.height / 2 },
    ])
    await p.waitForFunction(() => car.driveRatio === 3 && car.throttle > 0.9 && car.steer > 0.22)
    await shot('multitouch')
    await touch('touchCancel')
    await p.waitForFunction(() => document.querySelectorAll('#touch .pressed').length === 0)
    await touch('touchStart', [await contact('ShiftLeft', 4)])
    await p.waitForFunction(() => car.hand > 0.6)
    await touch('touchEnd')
    await p.waitForFunction(() => car.hand < 0.1)
    const oil = await p.locator('#power1').boundingBox()
    await touch('touchStart', [gas])
    await touch('touchStart', [gas, { id: 5, x: oil.x + oil.width / 2, y: oil.y + oil.height / 2 }])
    await p.waitForFunction(() => game.powers.slicks.length === 1 && car.throttle > 0.6)
    await touch('touchEnd')
    await c.detach()
    console.log('multi-touch gas, steering override, nitro, drift and cancellation passed')
  } else {
    await tap('#nitro')
    await p.waitForFunction(() => car.driveRatio === 3 && game.nitro.remaining > 5)
    await tap('#power1')
  }
  await tap('#power0')
  await tap('#power2')
  await p.waitForFunction(() => car.glued && car.smoke > 0 && game.powers.slicks.length === 1)
  assert.deepEqual(await p.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
  console.log(tag, 'touch glue, oil and smoke passed')
  await scan('roam')
  await size(390, 844)
  await tap('#changeView')
  await p.locator('#wipe').waitFor()
  await tap('#wipe')
  await p.waitForFunction(() => game.wipers.active)
  await tap('#wipe')
  await p.waitForFunction(() => !game.wipers.active)
  await tap('#challenge')
  await p.waitForFunction(() => game.mode === 'countdown' && game.nitro.ready)
  if (ios) {
    await tap('#nitro')
    await p.waitForFunction(() => game.mode === 'race')
    assert.equal(await p.evaluate(() => game.nitro.ready), true)
  } else {
    const c = await p.context().newCDPSession(p)
    const bolt = await p.locator('#nitro').boundingBox()
    await c.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: bolt.x + bolt.width / 2, y: bolt.y + bolt.height / 2 }],
    })
    await p.waitForFunction(() => document.getElementById('nitro').dataset.state === 'armed')
    await shot('armed')
    await p.waitForFunction(() => game.mode === 'race' && car.driveRatio === 3)
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await c.detach()
    console.log('Touch launch fired at Go')
  }
  await p.evaluate(() => {
    // Keep all temporary launch labels visible, even on a slow resize.
    const tick = game.tick.bind(game)
    game.tick = (controls) => {
      tick(controls)
      game.countdown = -0.23
    }
    const node = document.getElementById('radioToast')
    node.textContent = 'Hippity Happity Hop'
    node.hidden = false
    window.keepRadio = window.setInterval(() => {
      node.hidden = false
    }, 60)
  })
  await scan('race')
  await p.evaluate(() => {
    game.tick = () => {}
    game.countdown = -8
    game.driftTimer = 1
    game.drift = 165
    document.getElementById('radioToast').textContent = 'Haphazard Happiness'
    document.getElementById('wipe').click()
  })
  await scan('drift')
  await p.evaluate(() => {
    game.driftTimer = 0
    car.place(-120, 22, 0)
    game.lap.update(car, 18)
    game.lap.update(car, 20)
    game.rejoin.update(game.lap, car, game.tour, 20)
    game.onEvent('reset', 1)
  })
  await p.locator('#regain').waitFor()
  await scan('detour')
  await tap('#regain')
  assert.equal(await p.evaluate(() => game.rejoin.path.length), 0)
  console.log('Result', tag, 'layout issues', JSON.stringify(issues), errors)
  assert.deepEqual(errors, [])
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
