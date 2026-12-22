// Drive on the rendered shop floor with the actual window, street and
// quay collisions. The rain and wipers should change state at both doors.
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { mallId } from '../src/game/mall.ts'
const out = process.env.OUT || 'captures/mall'
const night = process.env.NIGHT === '1'
const cockpit = process.env.COCKPIT === '1'
const touch = process.env.TOUCH === '1'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  const page = await browser.newPage({
    viewport: touch ? { width: 844, height: 390 } : { width: 1360, height: 800 },
    hasTouch: touch,
    isMobile: touch,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 240))
  })
  const url = new URL('/?map=mall&view=city&rounds=1', process.env.URL || 'http://127.0.0.1:5173/')
  url.searchParams.set('time', night ? 'night' : 'morning')
  await page.goto(url.href)
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.selectOption('#atlasPace', 'Cruise')
  await page.evaluate(() => {
    game.weather.preset = 2
    game.weather.rain = 0.944
    game.select(3)
    game.frame = () => {}
  })
  await page.click('#atlasRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.equal(await page.evaluate(() => game.course), mallId)
  assert.equal(await page.evaluate(() => game.weather.period), night ? 1 : 3)
  if (cockpit) {
    if (touch) await page.tap('#changeView')
    else await page.keyboard.press('Tab')
    await page.waitForSelector('#hud.cockpit')
  }
  await page.evaluate(async () => {
    const renderer = stage.renderer
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    stage.motionBlur = false
    const pilot = new game.pilot.constructor(game.circuit)
    const coast = { gas: 0, brake: 0, turn: 0, drift: false }
    const events = game.onEvent
    let stacks = 0,
      transitions = 0,
      covered = false
    const resets = []
    game.onEvent = (name, ...args) => {
      if (name === 'reset') resets.push(Math.round(game.lap.s))
      events(name, ...args)
    }
    window.runMall = async (s) => {
      let ticks = 0
      while (game.mode !== 'results' && (game.mode === 'countdown' || game.lap.s < s)) {
        if (++ticks > 22000) throw Error('Stuck at ' + game.lap.s)
        game.tick(game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, 0.962) : coast)
        const inside = game.roof(car) > 0
        if (inside !== covered) transitions++
        covered = inside
        if (inside && !(ticks % 15))
          stacks = Math.max(stacks, game.crowd.active.filter((p) => p.tower && p.bouncing > 0).length)
      }
      // Snap the chase camera after each jump in render time.
      if (game.mode !== 'results') events('reset', 1)
      for (let i = 0; i < 4; i++) {
        frame(game.time * 1000 + 4400 + i * 16.67)
        await renderer.backend.device.queue.onSubmittedWorkDone()
      }
      return {
        s: Math.round(game.lap.s),
        cover: game.roof(car),
        wipers: game.wipers.active,
        x: Math.round(car.x),
        z: Math.round(car.z),
        stacks,
        transitions,
        resets,
        mode: game.mode,
        gates: game.lap.next,
        finish: game.lap.finish,
      }
    }
  })
  let result
  for (const [name, s] of Object.entries({
    quay: 32,
    doors: 68,
    stacks: 127,
    west: 244,
    turn: 313,
    atrium: 365,
    north: 469,
    east: 569,
    cross: 663,
    exit: 780,
    daylight: 906,
    city: 1390,
    finish: 2600,
  })) {
    result = await page.evaluate((d) => window.runMall(d), s)
    console.log(name, result.s, result.x, result.z, result.cover ? 'sheltered' : 'exposed', result.stacks)
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 93 })
    assert.deepEqual(errors, [])
    if (name === 'stacks' || name === 'north') {
      // Read the two rows of shop fronts before bloom and HUD compositing.
      // A few very bright strips or headlamps must not mask a dark store.
      const light = await page.evaluate(async () => {
        const target = stage.sceneTarget
        const { width, height } = target
        const raw = await stage.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)
        const hdr = new Float16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
        const stride = Math.ceil(width / 32) * 128
        return [0.14, 0.7].map((left) => {
          let count = 0,
            lit = 0,
            bright = 0
          for (let y = Math.floor(height * 0.31); y < height * 0.51; y++)
            for (let x = Math.floor(width * left); x < width * (left + 0.16); x++) {
              const i = y * stride + 4 * x
              const luma = 0.213 * hdr[i] + 0.715 * hdr[i + 1] + 0.072 * hdr[i + 2]
              if (!Number.isFinite(luma)) throw Error('Invalid shop lighting')
              if (luma > 0.08) lit++
              if (luma > 0.56) bright++
              count++
            }
          return { lit: lit / count, bright: bright / count }
        })
      })
      console.log(name, 'shop lighting', light.map(({ lit }) => Math.round(100 * lit) + '%').join(' / '))
      for (const side of light) {
        assert.ok(side.lit > 0.36, name + ' shop front too dark')
        assert.ok(side.bright > 0.008 && side.bright < 0.42, name + ' shop lights missing or blown out')
      }
    }
    const inside = s >= 100 && s < 841
    assert.equal(result.cover, +inside, name)
    if (name !== 'finish') {
      assert.equal(result.mode, 'race', name)
      assert.equal(result.wipers, !inside, name)
      assert.ok(Math.abs(s - result.s) < 2, name)
    }
  }
  assert.equal(result.mode, 'results')
  assert.equal(result.gates, 11)
  assert.equal(result.transitions, 2)
  assert.deepEqual(result.resets, [])
  assert.ok(result.stacks > 0 && result.finish > 50)
  console.log(
    'Mall Chase finished in rain in',
    result.finish.toFixed(2),
    's with one continuous indoor section',
  )
} finally {
  await browser.close()
}
