// A tap before the app module or the models load should unlock music.
// The browser's autoplay restrictions remain enabled.
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
const browser = await launchBrowser(['--autoplay-policy=document-user-activation-required'])
const site = process.env.URL || 'http://127.0.0.1:5173'
try {
  for (const duringScript of [false, true]) {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    })
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 220))
    })
    await page.addInitScript(() => {
      const native = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        if (this.src.includes('/music/menu')) {
          window.cue = this
          window.attemptedAt = performance.now()
        }
        return native.call(this)
      }
      addEventListener('pointerdown', () => (window.tappedAt = performance.now()), { once: true })
    })
    const { resolve: release, promise: stall } = Promise.withResolvers()
    const { resolve: loaded, promise: seen } = Promise.withResolvers()
    await page.route(/\.(glb|[jt]s)(\?.*)?$/, async (r) => {
      const model = r.request().url().includes('.glb')
      if (model || duringScript) {
        if (model !== duringScript) loaded()
        await stall
      }
      await r.continue()
    })
    await page.goto(site, { waitUntil: 'commit' })
    await seen
    await page.locator('#boot').tap()
    if (duringScript) release()
    await page.waitForFunction(() => window.cue && !window.cue.paused && window.cue.currentTime > 0.07)
    const pre = await page.evaluate(() => [
      !document.getElementById('boot').hidden,
      Math.round(window.attemptedAt - window.tappedAt),
    ])
    console.log(
      duringScript ? 'Tap before script' : 'Tap before models',
      'loading screen visible, time to audio.play() in ms',
      pre,
    )
    if (!duringScript) {
      assert.equal(pre[0], true)
      assert.ok(pre[1] < 400)
    }
    release()
    await page.waitForFunction(
      () => window.game && document.getElementById('boot').hidden && sound.radio.playing,
    )
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
