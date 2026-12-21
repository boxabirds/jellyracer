// Extract the package produced by pack.mjs and test it in fresh browser
// contexts. A request for anything beyond the local origin fails the test.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import pkg from '../package.json' with { type: 'json' }
import { release } from './release.mjs'

async function verify(origin) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({
        viewport: touch ? { width: 844, height: 390 } : { width: 1440, height: 900 },
        isMobile: touch,
        hasTouch: touch,
      })
      const diagnostics = [],
        requests = new Set()
      page.on('pageerror', (e) => diagnostics.push(e.message))
      page.on('console', (m) => {
        if (['warning', 'error'].includes(m.type())) diagnostics.push(m.text().slice(0, 220))
      })
      page.on('response', (r) => {
        if (!r.ok()) diagnostics.push(r.url() + ' ' + r.status())
      })
      await page.route('**/*', (r) => {
        const u = new URL(r.request().url())
        if (u.origin === origin) {
          requests.add(u.pathname)
          return r.continue()
        }
        diagnostics.push(u.origin)
        return r.abort()
      })
      await page.addInitScript(() => {
        window.audioModules = []
        const add = Worklet.prototype.addModule
        Worklet.prototype.addModule = function (spec, ...args) {
          const url = new URL(String(spec), location.href)
          if (url.origin !== location.origin) throw new Error('unexpected external worklet')
          window.audioModules.push(url.pathname)
          return add.call(this, spec, ...args)
        }
      })
      page.on('request', (r) => {
        const u = new URL(r.url())
        if (u.origin === origin) requests.add(u.pathname)
        else if (u.protocol.startsWith('http')) diagnostics.push(u.href)
      })
      page.setDefaultTimeout(22000)
      await page.goto(origin)
      await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
      const select = (selector) => (touch ? page.tap(selector) : page.click(selector))
      if (!touch) await page.keyboard.press('2')
      else await select('#prev')
      const selected = touch ? '3' : '1'
      await page.waitForFunction(
        () =>
          sound.radio.playing &&
          sound.radio.current.title === 'Garage' &&
          sound.radio.active.audio.currentTime > 0.05,
      )
      await page.evaluate(() => {
        window.open = (url) => {
          window.onlineURL = String(url)
        }
      })
      await select('#friends')
      const online = new URL(await page.evaluate(() => window.onlineURL))
      assert.equal(online.origin, 'https://jellyracer.away.software')
      assert.match(online.pathname, /^\/\d{6}$/)
      assert.equal(online.searchParams.get('host'), '1')
      assert.equal(online.searchParams.get('car'), selected)
      assert.equal(online.searchParams.get('course'), '0')
      await select('#race')
      await select('#course1')
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll('.coursePoster img')).every((img) => img.naturalWidth > 0),
      )
      await select('#inviteCircuit')
      const harbour = new URL(await page.evaluate(() => window.onlineURL))
      assert.equal(harbour.searchParams.get('course'), '1')
      assert.equal(harbour.searchParams.get('car'), selected)
      await select('#roam')
      const switchView = () => (touch ? select('#changeView') : page.keyboard.press('Tab'))
      const switchWipers = () => (touch ? select('#wipe') : page.keyboard.press('e'))
      await switchView()
      await page.waitForFunction(() => sound.cabin)
      await switchWipers()
      await page.waitForFunction(() => game.wipers.active)
      await switchWipers()
      await page.waitForFunction(() => !game.wipers.active)
      await switchView()
      await page.waitForFunction(() => !sound.cabin && sound.radio.playing)
      await select('#mapWrap')
      await select('.location[data-target="0"]')
      await page.waitForFunction(() => game.companion.arrived && Math.abs(game.rival.speed) < 0.4)
      assert.equal(await page.evaluate(() => game.tour.found.size), 0)
      const cdp = await page.context().newCDPSession(page)
      if (touch) {
        const r = await page.locator('[data-hold=KeyW]').boundingBox()
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }],
        })
      } else await page.keyboard.down('w')
      await page.waitForFunction(() => car.z < -32)
      await page.screenshot({
        path: 'captures/offline-' + (touch ? 'touch' : 'desktop') + '.jpg',
        quality: 93,
      })
      await page.waitForFunction(() => game.tour.found.size === 1 && game.companion.destination !== 0)
      if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      else await page.keyboard.up('w')
      // The worklet has its own request path. Confirm the local module really rendered a signal.
      const audio = await page.evaluate(async () => {
        const meter = sound.ctx.createAnalyser()
        sound.worklet.connect(meter)
        await new Promise((r) => setTimeout(r, 130))
        const data = new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(data)
        return { urls: audioModules, peak: Math.max(...data.map(Math.abs)), state: sound.ctx.state }
      })
      console.log(audio)
      assert.ok(audio.peak > 0.02 && audio.peak < 0.71 && audio.state === 'running')
      for (const path of audio.urls) requests.add(path)
      const stats = await page.evaluate(() => ({
        webgpu: stage.renderer.backend.isWebGPUBackend,
        car: car.spec.name,
        engine: sound.ready,
        mode: game.mode,
        stars: [...game.tour.found],
      }))
      assert.deepEqual(stats, {
        webgpu: true,
        car: touch ? 'Boba Jet' : 'Ramune RS',
        engine: true,
        mode: 'roam',
        stars: [0],
      })
      console.log({
        touch,
        stats,
        requests: requests.size,
        models: [...requests].filter((x) => x.endsWith('.glb')).length,
        diagnostics,
      })
      assert.ok(
        readdirSync('public/models')
          .filter((x) => x.endsWith('.glb'))
          .every((x) => requests.has('/models/' + x)),
      )
      assert.ok([...requests].some((x) => x.startsWith('/assets/motor-')))
      assert.deepEqual(diagnostics, [])
      await page.reload()
      await page.waitForFunction(() => document.getElementById('boot').hidden && window.game)
      assert.equal(await page.evaluate(() => game.tour.found.has(0)), true)
      assert.deepEqual(diagnostics, [])
      await page.close()
    }
  } finally {
    await browser.close()
  }
}

const dir = mkdtempSync(join(tmpdir(), 'jellyracer-portable-'))
try {
  execFileSync('unzip', ['-qq', 'captures/Jellyracer.zip', '-d', dir])
  const game = join(dir, 'Jellyracer')
  const match = (file, exported) =>
    assert.ok(readFileSync(file).equals(readFileSync(join(game, exported))), file)
  match('scripts/play-local.mjs', 'play.mjs')
  match('LICENSE', 'web/LICENSE.txt')
  match('NOTICE.md', 'web/NOTICE.txt')
  assert.ok(
    readFileSync(join(game, 'Play Jellyracer.txt'), 'utf8').includes(
      `https://github.com/boxabirds/jellyracer/tree/v${pkg.version}`,
    ),
  )
  const assets = release().files
  const exported = readdirSync(join(game, 'web'), { recursive: true, withFileTypes: true })
  assert.equal(exported.filter((entry) => entry.isFile()).length, assets.length)
  for (const path of assets) match(path, join('web', relative('dist', path)))
  const server = spawn(process.execPath, ['play.mjs'], { cwd: game, stdio: ['ignore', 'pipe', 'inherit'] })
  const closed = once(server, 'close')
  try {
    const [data] = await Promise.race([
      once(server.stdout, 'data'),
      closed.then(() => {
        throw new Error('Portable server stopped during startup')
      }),
    ])
    const origin = String(data).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert.ok(origin)
    await verify(origin)
  } finally {
    if (server.exitCode === null) server.kill()
    await closed
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
