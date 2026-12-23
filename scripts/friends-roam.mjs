// Two independent WebGPU views plus two more WebSockets. Verify the live
// drive rather than forcing a new game when someone joins or leaves.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import { collectBottles } from './bottles.mjs'
import { displayCode } from '../src/net/protocol.ts'
const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const out = process.env.OUT
if (out) mkdirSync(out, { recursive: true })
const browser = await launchBrowser([
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
])
const errors = []
const shot = async (page, name) => {
  if (out) await page.screenshot({ path: out + '/' + name + '.jpg', quality: 86 })
}
async function open(url = origin, touch = false) {
  const p = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1024, height: 640 },
    hasTouch: touch,
    isMobile: touch,
  })
  p.setDefaultTimeout(90000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 150))
  })
  await p.addInitScript(() => {
    localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ quality: 1, muted: true }))
    Object.defineProperty(navigator, 'share', {
      value: async (details) => {
        window.lastShare = details
      },
    })
    const paint = CanvasRenderingContext2D.prototype.fillText
    window.namesOnMap = []
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.id === 'atlasPlot' && ['Yuki', 'Hana', 'Fenn'].includes(args[0]))
        window.namesOnMap.push(args[0])
      return paint.apply(this, args)
    }
  })
  await p.goto(url, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  return p
}
const choose = async (p, name, model) => {
  await p.waitForSelector('#ready:enabled')
  assert.equal(await p.isVisible('#roomRounds'), false)
  assert.equal(await p.textContent('#roomCourse'), 'Free roam')
  await p.fill('#driverName', name)
  await p.click('#roomCar' + model)
  await p.click('#ready')
}
const live = (p, n) =>
  p.waitForFunction(
    (k) =>
      game.mode === 'roam' &&
      game.drivers.length === k &&
      game.opponents.length === k - 1 &&
      game.online?.room.roam &&
      game.onlineActive &&
      !game.racing &&
      !game.paused,
    n,
  )
const leave = async (p) => {
  await p.click('#settings')
  assert.equal(await p.isVisible('#reset'), false)
  assert.equal(await p.isVisible('#restart'), false)
  assert.match(await p.innerText('#home'), /Leave drive/i)
  await p.click('#home')
  await p.waitForFunction(() => game.mode === 'garage' && !game.online)
}
try {
  const a = await open(origin + '/?map=railroad&rounds=5')
  await a.click('#friends')
  await shot(a, 'choose')
  await a.click('#createRoam')
  await a.waitForSelector('#ready:enabled')
  const url = a.url(),
    code = new URL(url).pathname.slice(1)
  assert.match(code, /^\d{6}$/)
  assert.equal(await a.textContent('#roomKey'), displayCode(code))
  await choose(a, 'Nori', 1)
  const b = await open(origin, true)
  await b.tap('#friends')
  await b.setViewportSize({ width: 320, height: 480 })
  const fits = () =>
    b.evaluate(() => {
      const panel = document.getElementById('panel')
      const heading = document.getElementById('title').getBoundingClientRect()
      const close = document.getElementById('close').getBoundingClientRect()
      const bar = document.getElementById('roomBar').getBoundingClientRect()
      return (
        panel.scrollWidth <= panel.clientWidth + 1 &&
        panel.scrollHeight <= panel.clientHeight + 1 &&
        heading.right < close.left &&
        (!bar.width || heading.bottom <= bar.top + 1 || heading.right + 4 < bar.left)
      )
    })
  assert.ok(await fits(), 'Small portrait invite form')
  await b.fill('#inviteCode', displayCode(code))
  await b.tap('#joinCode')
  await b.waitForSelector('#ready:enabled')
  assert.ok(await fits(), 'Small portrait room')
  await b.setViewportSize({ width: 568, height: 320 })
  assert.ok(await fits(), 'Small landscape room')
  await b.setViewportSize({ width: 390, height: 844 })
  await shot(b, 'touch-room')
  await choose(b, 'Yuki', 0)
  await Promise.all([live(a, 2), live(b, 2)])
  const start = await a.evaluate(() => game.online.room.start)
  assert.equal(start, await b.evaluate(() => game.online.room.start))
  assert.deepEqual(
    await a.evaluate(() => [
      game.course,
      game.online.room.rounds,
      game.online.room.order,
      game.powers.kit.stock,
    ]),
    [0, 1, undefined, [0, 0, 0, 0]],
  )
  await a.keyboard.press('Enter')
  await a.keyboard.press('Escape')
  await a.keyboard.press('r')
  assert.equal(await a.isVisible('#shade'), false)
  await a.keyboard.down('w')
  await b.waitForFunction(() => game.opponents[0].car.z < 1)
  await a.keyboard.up('w')
  await b.tap('#challenge')
  const share = await b.evaluate(() => window.lastShare)
  assert.equal(share.url, url)
  assert.match(share.text, /Explore/)
  await b.tap('#settings')
  await b.tap('#shareDrive')
  assert.equal(await b.evaluate(() => window.lastShare.url), url)
  await b.tap('#close')
  await shot(b, 'touch-drive')
  console.log('Two drivers can move and share the same live drive')
  // Keep GPU memory bounded on laptops. The other two seats use the
  // actual room protocol without allocating two more copies of the city.
  await b.evaluate((code) => {
    window.guests = ['Hana', 'Fenn'].map((name, index) => {
      const ws = new WebSocket('/api/rooms/' + code)
      const guest = { name, ws }
      ws.onmessage = ({ data }) => {
        const event = JSON.parse(data)
        if (event.type === 'state') guest.state = event
      }
      guest.choose = () =>
        ws.send(JSON.stringify({ type: 'ready', roam: true, name, car: index + 2, ready: true }))
      return guest
    })
  }, code)
  await b.waitForFunction(() => window.guests.every((g) => g.state?.room.start))
  await live(a, 2)
  await b.evaluate(() => window.guests[0].choose())
  await Promise.all([live(a, 3), live(b, 3)])
  assert.ok(await a.evaluate(() => game.player.z < 2 && game.timer > 0 && game.lap.passed === 0))
  await a.evaluate(collectBottles, [2])
  await a.keyboard.press('3')
  await b.waitForFunction(() => game.opponents[0].car.smoke > 0)
  await b.evaluate(() => window.guests[1].choose())
  await Promise.all([live(a, 4), live(b, 4)])
  assert.equal(
    await b.evaluate(() => window.guests.every((g) => g.state.room.start === game.online.room.start)),
    true,
  )
  // Losing a socket hides only that car. Its original tab can reclaim
  // the seat without carrying a private ticket in the invite.
  await b.evaluate(() => window.guests[1].ws.close(3001, 'Interrupted'))
  await live(a, 3)
  await b.evaluate((code) => {
    const guest = window.guests[1]
    const ws = new WebSocket('/api/rooms/' + code, 'resume.' + guest.state.ticket)
    ws.onmessage = guest.ws.onmessage
    guest.ws = ws
  }, code)
  await Promise.all([live(a, 4), live(b, 4)])
  assert.equal(await a.evaluate(() => game.online.room.start), start)
  await a.keyboard.press('g')
  await a.click('#openAtlas')
  await a.waitForFunction(() => new Set(window.namesOnMap).size === 3)
  await shot(a, 'world-map')
  await a.click('#atlasCourses [data-course="8"]')
  await a.click('#atlasPin')
  await a.waitForFunction(() => game.tour.course === 8)
  assert.equal(await b.evaluate(() => game.course), 0)
  assert.equal(await a.evaluate(() => game.online.room.start), start)
  await b.evaluate(() => window.guests[1].ws.close(1000))
  await live(b, 3)
  console.log('Late joins, four seats, live map, independent routes and shared power-ups passed')
  await leave(a)
  await live(b, 2)
  await b.evaluate(() => window.guests[0].ws.close(1000))
  await live(b, 1)
  assert.equal(await b.evaluate(() => game.online.room.start), start)
  assert.equal(await b.evaluate(() => game.online.room.winner), -1)
  await a.click('#recentGames')
  await a.locator('.rejoinRoom').filter({ hasText: 'Free roam' }).click()
  await a.locator('#ready').filter({ hasText: 'Join drive' }).waitFor()
  assert.equal(await a.isVisible('#waitFor'), false)
  assert.equal(await a.evaluate(() => game.mode), 'garage')
  await live(b, 1)
  await shot(a, 'join')
  await a.click('#ready')
  await Promise.all([live(a, 2), live(b, 2)])
  assert.equal(await b.evaluate(() => game.opponents[0].car.spec.name), 'Ramune RS')
  await leave(a)
  await leave(b)
  await a.click('#recentGames')
  await a.locator('.rejoinRoom').filter({ hasText: 'Free roam' }).click()
  await a.locator('#ready').filter({ hasText: 'Ready' }).waitFor()
  assert.equal(await a.textContent('#roomKey'), displayCode(code))
  assert.equal(await a.textContent('#roomCourse'), 'Free roam')
  await a.click('#close')
  assert.deepEqual(errors, [])
  console.log('Host departure, solo continuation, seat reuse and replay via recent games passed')
} finally {
  if (errors.length) console.log(errors.slice(0, 5))
  await browser.close()
}
