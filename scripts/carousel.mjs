// Exercise real pointer capture, keyboard shortcuts and a first tap on the
// game surface under Chrome's normal media activation restrictions.
import { courses } from '../src/game/circuit.ts'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import pkg from '../package.json' with { type: 'json' }
const out = 'captures/circuits'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--autoplay-policy=document-user-activation-required'],
})
const errors = []
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 140))
  })
  const client = await page.context().newCDPSession(page)
  const tap = (id) => page.locator('#' + id).tap()
  const key = (code) => page.keyboard.press(code)
  const wait = async (i) => {
    await page.waitForFunction(
      (i) =>
        game.course === i &&
        document.querySelector('#course' + i).ariaPressed === 'true' &&
        document.querySelector('.coursePoster[data-slot="0"] img').naturalWidth > 0,
      i,
    )
    await page.waitForTimeout(430)
    assert.ok(
      await page.evaluate(
        () =>
          Math.abs(
            document.querySelector('.coursePoster[data-slot="0"]').getBoundingClientRect().left +
              document.querySelector('.coursePoster[data-slot="0"]').getBoundingClientRect().width / 2 -
              innerWidth / 2,
          ) < 1,
      ),
    )
  }
  const swipe = async (direction) => {
    const r = await page.locator('#courseWindow').boundingBox()
    const send = (type, f) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          f === undefined ? [] : [{ x: r.x + r.width * (0.5 + f * direction), y: r.y + r.height * 0.43 }],
      })
    await send('touchStart', 0.2)
    for (let k = 1; k <= 6; k++) await send('touchMove', 0.2 - k / 15)
    await page.evaluate(() => {
      const active = document.querySelector('.coursePoster[data-slot="0"]')
      const centre = () => {
        const bounds = active.getBoundingClientRect()
        return bounds.left + bounds.width / 2 - innerWidth / 2
      }
      // Sample the old card immediately before and after releasing the
      // swipe. A carousel can land correctly yet snap back on release.
      const values = (window.swipePositions = [])
      window.addEventListener('pointerup', () => values.push(centre()), { capture: true, once: true })
      window.addEventListener('pointerup', () => values.push(centre()), { once: true })
    })
    await send('touchEnd')
    const [before, after] = await page.evaluate(() => window.swipePositions)
    assert.ok(before * direction < -r.width * 0.24)
    assert.ok(Math.abs(after - before) < 3, 'Swipe jumped from ' + before + ' to ' + after)
  }
  const shot = async (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 94 })
  page.setDefaultTimeout(12000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.touchscreen.tap(195, 394)
  await page.waitForFunction(
    () =>
      sound.radio.current.title === 'Garage' &&
      sound.radio.active.audio.currentTime > 0.04 &&
      sound.ctx.state === 'running',
  )
  const repo = 'https://github.com/boxabirds/jellyracer'
  const github = page.getByRole('link', { name: /Jellyracer on GitHub/ })
  assert.equal(await github.getAttribute('href'), repo)
  assert.equal(await github.getAttribute('target'), '_blank')
  assert.equal(await page.locator('#credit').getAttribute('href'), 'https://github.com/scottstts/Jelly-Baby')
  // Exercise a real new tab without depending on GitHub or the network.
  await page.context().route(repo, (route) => route.fulfill({ contentType: 'text/html', body: 'GitHub' }))
  for (const open of [() => github.tap(), () => github.press('Enter')]) {
    const [tab] = await Promise.all([page.waitForEvent('popup'), open()])
    await tab.waitForURL(repo)
    assert.equal(await tab.evaluate(() => window.opener === null), true)
    await tab.close()
    await page.bringToFront()
    assert.equal(await page.evaluate(() => game.mode), 'garage')
  }
  await tap('settings')
  assert.equal(await page.locator('#composer').textContent(), 'Original music by Julian Harris')
  const source = page.getByRole('link', { name: 'Source code' })
  assert.equal(await source.getAttribute('href'), `${repo}/tree/v${pkg.version}`)
  const credits = page.getByRole('link', { name: 'Credits' })
  const [notice] = await Promise.all([page.waitForEvent('popup'), credits.tap()])
  await notice.waitForURL(new URL('/NOTICE.txt', page.url()).href)
  assert.match(await notice.locator('body').innerText(), /Copyright © 2026 Julian Harris/)
  await notice.close()
  await page.bringToFront()
  const license = page.getByRole('link', { name: 'GPLv3 only' })
  const [terms] = await Promise.all([page.waitForEvent('popup'), license.tap()])
  await terms.waitForURL(new URL('/LICENSE.txt', page.url()).href)
  assert.match(
    await terms.locator('body').innerText(),
    /GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/,
  )
  await terms.close()
  await page.bringToFront()
  await source.focus()
  await key('Tab')
  assert.equal(await page.locator('#panel :focus').getAttribute('id'), 'photo')
  await key('Shift+Tab')
  assert.equal(await source.evaluate((a) => a === document.activeElement), true)
  await tap('close')
  await tap('race')
  await wait(0)
  await shot('swipe-0')
  await swipe(-1)
  await wait(courses.length - 1)
  await shot('swipe-' + (courses.length - 1))
  await swipe(1)
  await wait(0)
  await tap('followingCircuit')
  await wait(1)
  await shot('swipe-1')
  await tap('course2')
  await wait(2)
  await shot('swipe-2')
  await page.locator('#coursePace').selectOption({ index: 2 })
  await tap('close')
  await key('Enter')
  await page.locator('#tracksPane').waitFor()
  await wait(2)
  await key('ArrowLeft')
  await wait(1)
  await page.evaluate(() => {
    // Enter can dispatch a native button click after keydown. Inspect
    // the game event itself, before the next frame has a chance to run.
    const emit = game.onEvent
    game.onEvent = (event, ...args) => {
      emit(event, ...args)
      if (event === 'start') {
        window.closedAtStart = ['garage', 'github'].every((id) => document.getElementById(id).hidden)
        game.onEvent = emit
      }
    }
  })
  await key('Enter')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.equal(await page.evaluate(() => window.closedAtStart), true)
  assert.deepEqual(await page.evaluate(() => [game.racePace, game.course]), [2, 1])
  assert.equal(await page.isVisible('#github'), false)
  await key('Tab')
  const cabin = async (show) =>
    page.waitForFunction((show) => document.getElementById('changeView').ariaPressed === String(show), show)
  await cabin(true)
  for (const state of [true, false]) {
    await key('e')
    await page.waitForFunction((state) => game.wipers.active === state, state)
  }
  await key('Tab')
  await cabin(false)
  await tap('changeView')
  await cabin(true)
  await tap('wipe')
  await page.waitForFunction(() => game.wipers.active)
  await key('Escape')
  await key('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.id === 'changeView'), false)
  await tap('home')
  await github.waitFor()
  await key('Space')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.deepEqual(errors, [])
  console.log(
    'First tap, GitHub link, credits, carousel, difficulty, Enter, Tab, E, mobile cockpit and quick race passed',
  )
} finally {
  await browser.close()
}
