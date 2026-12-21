import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { randomLighting } from '../src/game/weather.ts'
const folder = 'captures/platform'
mkdirSync(folder, { recursive: true })
const url = process.env.URL || 'http://127.0.0.1:5183'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 786 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(9300)
  const errors = []
  const remote = new Set()
  page.on('request', (request) => {
    const address = new URL(request.url())
    if (/^https?:$/.test(address.protocol) && address.origin !== new URL(url).origin)
      remote.add(address.origin)
  })
  await page.addInitScript(() => {
    window.gamepadReads = 0
    Object.defineProperty(navigator, 'getGamepads', {
      value() {
        window.gamepadReads++
        throw new DOMException('Gamepads unavailable in this frame', 'SecurityError')
      },
    })
    const context = HTMLCanvasElement.prototype.getContext
    window.renderAPIs = new Set()
    HTMLCanvasElement.prototype.getContext = function (...args) {
      window.renderAPIs.add(String(args[0]))
      return context.apply(this, args)
    }
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 240))
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  const ready = () => page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await ready()
  assert.ok(await page.evaluate(() => stage.renderer.backend.isWebGPUBackend))
  assert.equal(await page.evaluate(() => Array.from(renderAPIs).some((api) => api.includes('webgl'))), false)
  assert.ok(await page.evaluate(() => renderAPIs.has('webgpu')))
  const key = (key) => page.keyboard.press(key)
  assert.equal(await page.evaluate(() => stage.motionBlur), false)
  // Watch inside the page. A busy GPU can delay a round trip to the
  // test runner beyond the whole lifetime of a short notification.
  await page.evaluate(() => {
    const note = document.getElementById('note')
    window.shown = []
    new MutationObserver(() => {
      if (note.getBoundingClientRect().height > 0 && getComputedStyle(note).visibility === 'visible')
        window.shown.push(note.textContent)
    }).observe(note, { attributes: true, childList: true, subtree: true })
  })
  await key('t')
  await page.waitForFunction(() => window.shown.includes('After rain'))
  assert.equal(await page.evaluate(() => game.weather.lighting), randomLighting)
  await key('l')
  await page.waitForFunction(() => window.shown.includes('Sunset lighting'))
  await key('l')
  await page.waitForFunction(() => game.weather.night > 0.96)
  assert.equal(await page.evaluate(() => game.weather.lighting), 1)
  await key('f')
  await page.waitForFunction(() => game.timer > 0.45)
  assert.equal(await page.evaluate(() => window.gamepadReads), 1)
  await key('Escape')
  await page.waitForTimeout(220)
  const time = await page.evaluate(() => {
    window.renderCount = 0
    const draw = stage.render.bind(stage)
    stage.render = (...params) => {
      renderCount++
      draw(...params)
    }
    return game.time
  })
  await page.waitForTimeout(460)
  assert.deepEqual(await page.evaluate(() => [game.time, window.renderCount]), [time, 0])
  await page.setViewportSize({ width: 1080, height: 689 })
  await page.waitForFunction(() => window.renderCount > 0)
  await page.check('#motion')
  await page.check('#monitor')
  await page.selectOption('#camera', { label: 'Wide' })
  await page.selectOption('#quality', { label: 'Performance' })
  await page.selectOption('#level', { label: 'Pro' })
  await page.waitForTimeout(185)
  await page.screenshot({ path: folder + '/pause.jpg' })
  await page.click('#resume')
  await page.waitForFunction((t) => game.time > t + 0.07, time)
  await key('m')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => [
      sound.enabled,
      stage.scale,
      stage.motionBlur,
      game.difficulty,
      game.weather.preset,
    ]),
    [false, 0.713, true, 2, 1],
  )
  await page.click('#settings')
  assert.equal(await page.locator('#camera').inputValue(), 'Wide')
  assert.equal(await page.locator('#climate').inputValue(), 'After rain')
  assert.equal(await page.locator('#lighting').inputValue(), 'Moonlight')
  assert.equal(await page.evaluate(() => game.weather.night), 1)
  assert.equal(await page.locator('#motion').isChecked(), true)
  assert.equal(await page.locator('#monitor').isChecked(), true)
  assert.deepEqual(Array.from(remote), [])
  assert.deepEqual(errors, [])
  console.log('Pause, resize, resume, reduced motion, settings and reload passed')
  await page.close()
  for (const noAdapter of [false, true]) {
    const test = await browser.newPage()
    await test.addInitScript((mock) => {
      Object.defineProperty(navigator, 'gpu', {
        value: mock ? { requestAdapter: async () => null } : undefined,
      })
      const get = HTMLCanvasElement.prototype.getContext
      window.fallbacks = 0
      HTMLCanvasElement.prototype.getContext = function (...args) {
        if (String(args[0]).includes('webgl')) window.fallbacks++
        return get.apply(this, args)
      }
    }, noAdapter)
    await test.goto(url)
    const msg = await test.waitForFunction(
      () => {
        const text = document.getElementById('boot').textContent
        return text.includes('WebGPU') ? text : false
      },
      null,
      { timeout: 6500 },
    )
    console.log(await msg.jsonValue())
    assert.deepEqual(await test.evaluate(() => [window.fallbacks, !!window.game]), [0, false])
    await test.close()
  }
} finally {
  await browser.close()
}
