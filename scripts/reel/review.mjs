// Exercise the exact offline preview from the user's extracted sharing kit.
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.env.ROOT || 'captures/showreel'
const path = mkdtempSync(join(tmpdir(), 'Jellyracer preview '))
const expected = [
  'Jellyracer-landscape-cover.jpg',
  'Jellyracer-landscape-short.mp4',
  'Jellyracer-landscape.mp4',
  'Jellyracer-portrait-cover.jpg',
  'Jellyracer-portrait-short.mp4',
  'Jellyracer-portrait.mp4',
  'Jellyracer-short.srt',
  'Jellyracer.srt',
  'Post.txt',
  'Preview.html',
]
let browser
try {
  execFileSync('unzip', ['-q', join(root, 'Jellyracer-social.zip'), '-d', path])
  assert.deepEqual(readdirSync(path).sort(), expected)
  for (const file of expected)
    assert.ok(readFileSync(join(root, file)).equals(readFileSync(join(path, file))), file)
  const exe = webkit.executablePath()
  browser = process.env.WEBKIT
    ? await webkit.launch({
        executablePath: existsSync(exe) ? exe : exe.replace('webkit-2405', 'webkit-2388'),
      })
    : await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({
    offline: true,
    hasTouch: true,
    viewport: { width: 1280, height: 800 },
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('request', (req) => {
    if (req.url().startsWith('http')) errors.push('External request for ' + req.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL(join(path, 'Preview.html')).href)
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1))
  assert.equal(await page.locator('nav button').count(), 11)
  assert.equal(await page.locator('main').getAttribute('data-mode'), 'both')
  assert.ok(await page.locator('.brand').evaluate((img) => img.naturalWidth > 0))
  const check = async (mode) => {
    const values = await page.evaluate(() =>
      Array.from(document.querySelectorAll('video'), (v) => ({
        visible: v.offsetWidth > 0,
        paused: v.paused,
        muted: v.muted,
        time: v.currentTime,
      })),
    )
    for (let i = 0; i < 2; i++) {
      const active = mode === 'both' || mode === ['landscape', 'portrait'][i]
      assert.equal(values[i].visible, active, JSON.stringify(values))
      assert.equal(values[i].paused, !active, JSON.stringify(values))
      assert.equal(values[i].muted, i !== Number(mode === 'portrait'), JSON.stringify(values))
    }
    if (mode === 'both') assert.ok(Math.abs(values[0].time - values[1].time) < 0.1, JSON.stringify(values))
    assert.equal(await page.locator('#alert').textContent(), '')
  }
  const jump = async (title, start, mode) => {
    await page.getByText(title).tap()
    await page.waitForFunction(
      ([start, mode]) => {
        const videos = Array.from(document.querySelectorAll('video')).filter((v) => v.offsetWidth)
        return (
          videos.length === (mode === 'both' ? 2 : 1) &&
          videos.every((v) => v.currentTime > start + 0.28 && v.currentTime < start + 2 && !v.seeking)
        )
      },
      [start, mode],
    )
    await check(mode)
  }
  await page.locator('#cc').click()
  await jump('Rain & wipers', 10, 'both')
  await page.waitForFunction(() => document.querySelector('#subtitle').textContent.includes('Wipers sweep'))
  await page.locator('#play').click()
  const stopped = await page.locator('#landscape').evaluate((v) => v.currentTime)
  await page.keyboard.press('Shift+ArrowRight')
  assert.ok(
    Math.abs((await page.locator('#landscape').evaluate((v) => v.currentTime)) - stopped - 1 / 60) < 0.002,
  )
  await jump('Two players', 15.34, 'both')
  await page.locator('[data-edition="short"]').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#landscape').currentTime > 0.15 &&
      document.querySelector('#landscape').duration < 15,
  )
  await check('both')
  assert.equal(await page.locator('nav button').count(), 5)
  for (const link of ['#save-cc', '#save-tall', '#save-wide'])
    assert.match(await page.locator(link).getAttribute('href'), /-short\./)
  await jump('Rain & wipers', 1.34, 'both')
  assert.match(await page.locator('#subtitle').textContent(), /Wipers sweep/)
  await jump('Two players', 4, 'both')
  await jump('Sky loop', 6.67, 'both')
  await page.locator('[data-edition="full"]').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#landscape').currentTime > 0.15 &&
      document.querySelector('#landscape').duration > 42,
  )
  await check('both')
  assert.equal(await page.locator('#save-cc').getAttribute('href'), 'Jellyracer.srt')
  await page.locator('[data-view="landscape"]').click()
  await check('landscape')
  await page.locator('[data-view="both"]').click()
  await check('both')
  await page.locator('#mute').click()
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.muted)))
  await page.locator('#mute').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForSelector('[data-mode="portrait"]')
  await jump('Sky loop', 32, 'portrait')
  await page.locator('#play').tap()
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1280, 800],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    for (const view of ['portrait', 'landscape', 'both']) {
      if (width <= 560 && view === 'both') continue
      await page.locator('[data-view="' + view + '"]').click()
      const fits = await page.evaluate(() => {
        const els = [...document.querySelectorAll('button, a, input, video')].filter((e) => e.offsetWidth > 0)
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          els.every((e, i) => {
            const a = e.getBoundingClientRect()
            return (
              a.left >= -1 &&
              a.right <= innerWidth + 1 &&
              els.slice(i + 1).every((other) => {
                const b = other.getBoundingClientRect()
                return (
                  Math.min(a.right, b.right) <= Math.max(a.left, b.left) + 1 ||
                  Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top) + 1
                )
              })
            )
          })
        )
      })
      assert.ok(fits, width + 'x' + height + ' ' + view)
    }
  }
  await page.locator('#position').evaluate((el) => {
    el.value = 42.25
    el.dispatchEvent(new Event('input'))
  })
  await page.locator('#play').click()
  await page.waitForFunction(
    () =>
      document.querySelector('#landscape').ended &&
      document.querySelector('#play').dataset.playing === 'false',
  )
  await page.locator('#play').click()
  await page.waitForFunction(() => document.querySelector('#landscape').currentTime < 1)
  await check('both')
  assert.deepEqual(errors, [])
  console.log(
    'Offline ZIP OK. Files match, both lengths and compositions, chapters, captions, sound, frame step, replay and 8 screen sizes passed.',
  )
} finally {
  await browser?.close()
  rmSync(path, { recursive: true, force: true })
}
