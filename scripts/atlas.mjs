// Exercise selections on the actual painted chart, using touch, mouse
// and keyboard input. Selects and the focused list can scroll independently.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import { courses, Circuit } from '../src/game/circuit.ts'
import { arcade, mallId } from '../src/game/mall.ts'

const out = process.env.OUT || 'captures/atlas'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const issues = []
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(16000)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) issues.push(m.text().slice(0, 186))
  })
  const tap = (q) => page.locator(q).tap()
  const key = (k) => page.keyboard.press(k)
  const shot = async (n) => {
    await page.waitForTimeout(390)
    await page.screenshot({ path: out + '/' + n + '.jpg', quality: 91 })
    assert.deepEqual(issues, [])
  }
  const course = (i) => '#atlasCourses [data-course="' + i + '"]'
  const check = async (i) => {
    assert.equal(await page.textContent('#atlasName'), courses[i].name)
    assert.equal(await page.getAttribute(course(i), 'aria-pressed'), 'true')
    assert.equal(await page.locator('#atlasCourses [aria-pressed=true]').count(), 1)
  }
  const view = async (mode) => {
    const b = page.locator('#atlasViews [data-view=' + mode + ']')
    await b.tap()
    await page.waitForFunction(
      (mode) => document.querySelector('[data-view=' + mode + ']').ariaPressed === 'true',
      mode,
    )
    await page.waitForTimeout(360)
  }
  await page.addInitScript(() => {
    window.markers = {}
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (label, x, y, ...more) {
      if (this.canvas.id === 'atlasPlot' && /^0[1-9]$/.test(label))
        window.markers[Number(label) - 1] = { x, y }
      return fill.call(this, label, x, y, ...more)
    }
  })
  const origin = process.env.URL || 'http://127.0.0.1:5173/'
  await page.goto(new URL('/?view=city&map=alpine&rounds=2', origin).href)
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.waitForSelector('#atlasPlot')
  await check(7)
  assert.match(await page.textContent('#atlasLength'), /East grid.*2 laps/)
  assert.equal(await page.inputValue('#atlasRounds'), '2')
  const length = ((2 * new Circuit(7).length) / 1000).toFixed(2)
  assert.ok((await page.textContent('#atlasLength')).includes(length))
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [844, 390],
    [568, 320],
    [320, 568],
    [375, 667],
    [390, 844],
  ]) {
    await page.evaluate(() => {
      window.markers = {}
    })
    await page.setViewportSize({ width, height })
    await view('world')
    await shot('map-' + width)
    const state = await page.evaluate(() => {
      const bad = []
      for (const q of [
        '#titlebar',
        '#atlasPane',
        '.atlasFooter',
        '#atlasViews',
        '#atlasRules',
        '#atlasCourses',
      ]) {
        const e = document.querySelector(q)
        if (
          e.scrollWidth > e.clientWidth + 1 ||
          (q !== '#atlasCourses' && e.scrollHeight > e.clientHeight + 1)
        )
          bad.push([q, e.clientWidth, e.clientHeight, e.scrollWidth, e.scrollHeight])
      }
      for (const e of document.querySelectorAll(
        '#atlasViews button,#atlasIn,#atlasOut,#atlasRace,#atlasRoam,#atlasRounds,#atlasPace,#close,#previews',
      )) {
        const r = e.getBoundingClientRect()
        const target = document.elementFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.5)
        if (
          r.left < -0.5 ||
          r.top < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.bottom > innerHeight + 0.5 ||
          !e.contains(target)
        )
          bad.push([e.id || e.textContent, target?.id, r.toJSON()])
      }
      const canvas = document.querySelector('#atlasPlot'),
        r = canvas.getBoundingClientRect()
      for (const [key, p] of Object.entries(window.markers)) {
        const e = document.elementFromPoint(r.x + p.x, r.y + p.y)
        if (e !== canvas) bad.push([key, e?.id])
      }
      return { bad, markers: Object.keys(window.markers).length }
    })
    console.log('Chart', width, height, state)
    assert.deepEqual(state.bad, [])
    assert.equal(state.markers, 9)
    if (width === 1440 || width === 390) {
      const { x, y } = await page.evaluate(() => markers[6])
      await page.tap('#atlasPlot', { position: { x, y } })
      await check(6)
      await view('city')
      await shot('city-' + width)
      await tap(course(4))
      await view('course')
      await shot('mall-' + width)
      await view('world')
      await tap(course(2))
      await check(2)
      await view('course')
      await shot('candyworks-' + width)
      await view('world')
      await shot('candy-city-' + width)
    }
  }
  const client = await page.context().newCDPSession(page)
  const rect = await page.locator('#atlasPlot').boundingBox()
  const x = rect.x + rect.width * 0.5,
    y = rect.y + rect.height * 0.5
  const touch = (type, d) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: d
        ? [
            { id: 1, x: x - d, y },
            { id: 2, x: x + d, y },
          ]
        : [],
    })
  await touch('touchStart', 27)
  for (const radius of [40, 56, 74, 98]) await touch('touchMove', radius)
  await touch('touchEnd', 0)
  await page.waitForFunction(() => !document.getElementById('atlasOut').disabled)
  await check(2)
  await shot('pinch')
  await tap('#atlasOut')
  await tap('#atlasIn')
  await view('world')
  await page.mouse.move(x, y)
  await page.mouse.wheel(0, -300)
  await page.waitForFunction(() => !document.getElementById('atlasOut').disabled)
  await key('0')
  await key('9')
  await check(8)
  await key('8')
  await check(7)
  await key('ArrowRight')
  await check(8)
  await key('ArrowRight')
  await check(0)
  await key('ArrowLeft')
  await check(8)
  await key('ArrowLeft')
  await check(7)
  await page.selectOption('#atlasPace', 'Cruise')
  await page.selectOption('#atlasRounds', '3')
  await tap('#previews')
  assert.equal(await page.inputValue('#courseRounds'), '3')
  assert.equal(await page.inputValue('#coursePace'), 'Cruise')
  await page.selectOption('#courseRounds', '2')
  await tap('#openAtlas')
  await check(7)
  assert.equal(await page.inputValue('#atlasRounds'), '2')
  await key('Escape')
  await key('g')
  await check(7)
  await tap('#atlasRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  assert.deepEqual(
    await page.evaluate(() => [game.course, game.lap.rounds, game.difficulty, game.drivers.length]),
    [7, 2, 0, 4],
  )
  await page.waitForFunction(() => game.mode === 'race')
  await key('g')
  await tap('#openAtlas')
  await tap(course(3))
  await check(3)
  assert.deepEqual(await page.evaluate(() => [game.paused, game.course, game.lap.rounds]), [true, 7, 2])
  assert.equal(await page.isVisible('#atlasPin'), false)
  await tap('#atlasResume')
  await key('Escape')
  await tap('#home')
  await tap('#browseCity')
  await tap(course(0))
  await tap('#atlasRoam')
  await page.waitForFunction(() => game.mode === 'roam')
  const pin = async (i) => {
    await tap('#mapWrap')
    await tap('#openAtlas')
    await tap(course(i))
    await check(i)
    await shot('directions-' + i)
    await tap('#atlasPin')
  }
  const before = await page.evaluate(() => [car.x, car.z])
  await pin(6)
  await page.waitForFunction(() => game.tour.path.length >= 2)
  await shot('roam')
  const result = await page.evaluate(() => ({
    x: car.x,
    z: car.z,
    goal: game.tour.path.at(-1),
    course: game.tour.course,
    paused: game.paused,
  }))
  assert.ok(Math.hypot(before[0] - result.x, before[1] - result.z) < 1)
  assert.deepEqual([result.goal.x, result.goal.z, result.course, result.paused], [-288, 180, 6, false])
  await pin(6)
  assert.equal(await page.evaluate(() => game.tour.destination), undefined)
  await pin(mallId)
  await page.waitForFunction(() => game.tour.path.length >= 2)
  const mall = await page.evaluate(() => {
    const path = game.tour.path
    const { x, z } = path.at(-1)
    return {
      goal: [x, z],
      movement: [car.x, car.z],
      clear: path.slice(1).every((to, i) => game.tour.clear(path[i], to, 1.3)),
    }
  })
  assert.deepEqual(mall.goal, [arcade.west, arcade.front - 20])
  assert.ok(mall.clear)
  assert.ok(Math.hypot(before[0] - mall.movement[0], before[1] - mall.movement[1]) < 1)
  await pin(0)
  await page.waitForFunction(() => game.tour.path.length >= 2)
  assert.deepEqual(await page.evaluate(() => [game.tour.destination.x, game.tour.destination.z]), [29, -180])
  assert.deepEqual(issues, [])
  console.log(
    'Map deep link, list, badges, pinch, wheel, keys, previews, laps, race and Free Roam directions passed',
  )
} finally {
  await browser.close()
}
