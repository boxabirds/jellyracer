// Probe the music signal after the browser decodes each file and applies
// station volume. A changing track label alone is not enough.
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync } from 'node:fs'

const url = process.env.URL || 'http://127.0.0.1:5183'
const folder = process.env.WEBKIT ? 'captures/fm-webkit' : 'captures/fm'
mkdirSync(folder, { recursive: true })
const browser = await launchBrowser(['--autoplay-policy=document-user-activation-required'])
const diagnostics = []
const songs = readdirSync('music/in-game')
  .filter((f) => /\.(m4a|mp3)$/i.test(f))
  .map((f) => f.slice(0, f.lastIndexOf('.')))
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => diagnostics.push(e.message))
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) diagnostics.push(m.text().slice(0, 220))
})
page.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) diagnostics.push(r.status() + ' ' + r.url())
})
const key = (value) => page.keyboard.press(value)
const click = (id) => page.locator('#' + id).click()
const shot = (file) => page.screenshot({ path: folder + '/' + file + '.jpg', quality: 94 })
const loaded = () => page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
const title = () => page.evaluate(() => sound.radio.current.title)
const listen = async (name, minimum = 0.002) => {
  await page.waitForFunction(
    ([name, minimum]) => {
      const r = sound.radio
      if (r.current.title !== name || !r.playing || r.active.audio.currentTime < 0.25) return false
      if (!window.meter) {
        window.meter = sound.ctx.createAnalyser()
        r.output.connect(meter)
      }
      const data = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(data)
      return Math.max(...data.map(Math.abs)) > minimum
    },
    [name, minimum],
    { timeout: 13000 },
  )
  const status = await page.evaluate(() => {
    const r = sound.radio
    return [r.current.title, r.active.audio.currentSrc, r.active.audio.currentTime]
  })
  console.log('Decoded', ...status)
}
const slider = async (id, value) => {
  await page.locator('#' + id).evaluate((el, v) => {
    el.value = String(v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

try {
  await page.goto(url)
  await loaded()
  await click('next')
  await listen('Garage', 0.045)
  await shot('garage')
  await click('radio')
  assert.equal(await page.evaluate(() => sound.radio.enabled), false)
  await click('radio')
  await listen('Garage')
  await click('race')
  assert.equal(await title(), 'Garage')
  await click('startRace')
  await listen('Starting line')
  await shot('starting-line')
  await page.waitForFunction(() => game.mode === 'race')
  const played = []
  for (let i = 0; i <= songs.length; i++) {
    if (i === 1) {
      // Let the browser reach the real end of the file.
      await page.evaluate(() => {
        const audio = sound.radio.active.audio
        audio.currentTime = audio.duration - 0.85
      })
    } else if (i !== 0) {
      if (i % 2) await click('radio')
      else await key('n')
    }
    if (i) await page.waitForFunction((prev) => sound.radio.current.title !== prev, played.at(-1))
    const name = await title()
    await listen(name)
    assert.equal(await page.locator('#nowPlaying').innerText(), name)
    assert.ok(songs.includes(name))
    played.push(name)
    if (!i) await shot('on-air')
  }
  assert.deepEqual(played.slice(0, -1).sort(), songs.sort())
  await key('Escape')
  await slider('musicVolume', 27)
  await shot('music-settings')
  assert.equal(await page.evaluate(() => sound.radio.volume), 0.27)
  assert.equal(await page.evaluate(() => sound.volume), 0.69)
  await page.uncheck('#music')
  assert.equal(await page.evaluate(() => sound.radio.decks.every((d) => d.audio.paused)), true)
  assert.equal(await page.evaluate(() => sound.enabled), true)
  await page.reload()
  await loaded()
  await click('settings')
  assert.equal(await page.isChecked('#music'), false)
  assert.equal(await page.inputValue('#musicVolume'), '27')
  await page.check('#music')
  await slider('musicVolume', 66)
  await slider('volume', 0)
  await click('close')
  await listen('Garage')
  await click('roam')
  const free = await title()
  assert.ok(songs.includes(free))
  await listen(free)
  await key('m')
  assert.equal(await page.evaluate(() => sound.radio.playing), false)
  await key('m')
  await listen(free)
  await key('Enter')
  await listen('Starting line')
  await page.evaluate(() => {
    // Race the same physics at an accelerated rate to reach the real results screen.
    const driver = new game.pilot.constructor(game.circuit)
    for (let i = 0; i < 18000 && game.mode !== 'results'; i++) {
      game.tick(
        game.mode === 'race'
          ? driver.drive(car, game.rival, game.weather.water, 0.972)
          : { gas: 0, brake: 0, turn: 0, drift: false },
      )
    }
  })
  await listen('Finish line')
  await click('again')
  await listen('Starting line')
  await key('Escape')
  await click('home')
  await listen('Garage')
  assert.deepEqual(diagnostics, [])
  console.log(
    'Passed menu, grid, rotation, natural advance, rematch, results, mute, volume and saved preferences',
  )
} finally {
  console.log('Radio diagnostics', diagnostics.slice(0, 5))
  await browser.close()
}
