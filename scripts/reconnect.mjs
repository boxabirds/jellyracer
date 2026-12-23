// Disconnect every participant past the old retry limit, then reload both
// clients. This runs against the actual Worker with independent tab storage.
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const browser = await launchBrowser()
const errors = []
const mode = process.env.MODE || 'race'
const tag = mode === 'tag' || mode === 'mall'
const roam = mode === 'roam'
const out = process.env.OUT
if (out) mkdirSync(out, { recursive: true })
const ready = async (p) => {
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
}
const open = async (url, touch = false) => {
  const p = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1024, height: 640 },
    hasTouch: touch,
  })
  p.setDefaultTimeout(60000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ muted: true, quality: 1 }))
    window.handshakes = []
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args)
        if (this.url.includes('/api/rooms/')) {
          window.wire = this
          window.handshakes.push(!!args[1])
        }
      }
    }
  })
  await p.goto(url, { waitUntil: 'domcontentloaded' })
  await ready(p)
  return p
}
try {
  const a = await open(origin + (tag ? '/?mode=tag' : '/?map=neon&rounds=2'))
  if (tag) {
    if (mode === 'mall') await a.click('#tagMall')
    await a.click('#tagFriends')
  } else {
    await a.click('#friends')
    await a.click(roam ? '#createRoam' : '#createRoom')
  }
  await a.waitForSelector('#ready:enabled')
  const url = a.url()
  const b = await open(url, true)
  const pages = [a, b]
  const both = (fn) => Promise.all(pages.map(fn))
  const shot = (p, id) => (out ? p.screenshot({ path: out + '/' + id + '.jpg', quality: 86 }) : undefined)
  const live = () =>
    both((p) =>
      p.waitForFunction(
        (r) => game.online && game.mode === (r ? 'roam' : 'race') && game.drivers.length === 2,
        roam,
      ),
    )
  await both(async (p, i) => {
    await p.waitForSelector('#ready:enabled')
    await p.fill('#driverName', i ? 'Aki' : 'Mika')
    await p.click('#roomCar' + i)
    await p.click('#ready')
  })
  await live()
  const start = await a.evaluate(() => game.online.room.start)
  const code = new URL(url).pathname.slice(1)
  assert.match(code, /^\d{6}$/)
  await both(async (p, i) =>
    p.evaluate((i) => {
      window.original = game.online
      const item = game.powers.items.find((x) => x.kind === i && !x.deck)
      game.player.place(item.x, item.z, item.heading)
    }, i),
  )
  await both((p, i) => p.waitForFunction((i) => game.powers.kit.stock[i] === 1, i))
  await a.waitForTimeout(630)
  const read = (p) =>
    p.evaluate(() => ({
      id: game.slot,
      name: game.online.self.name,
      car: game.selected,
      mode: game.mode,
      start: game.online.room.start,
      elapsed: game.timer,
      x: car.x,
      z: car.z,
      stock: game.powers.kit.stock,
      tag: game.tag,
      readyIn: game.nitro.readyIn,
      gates: game.lap.passed,
      server: game.online.room.gates[game.slot],
    }))
  const initial = await both(read)
  await both((p) => p.context().setOffline(true))
  await both((p) => p.waitForSelector('#connection:visible'))
  await both((p, i) => shot(p, 'offline' + i))
  // Unconfirmed pickups and a crossing have to be delivered before fresh poses.
  if (!tag && !roam) {
    await a.waitForFunction(() => game.timer >= game.lap.goal.s / 105 + 0.25)
    await a.evaluate(() => {
      const g = game.lap.goal
      game.player.place(g.x - 0.15 * Math.sin(g.heading), g.z + 0.15 * Math.cos(g.heading), g.heading)
      game.player.vx = 8 * Math.sin(g.heading)
      game.player.vz = -8 * Math.cos(g.heading)
    })
    await a.waitForFunction(() => game.lap.passed === 1)
  }
  await a.waitForTimeout(5500)
  await both((p) => p.context().setOffline(false))
  await both((p) => p.waitForSelector('#connection', { state: 'hidden' }))
  if (!tag && !roam) await b.waitForFunction(() => game.online.room.gates[0] === 1)
  await live()
  const resumed = await both(read)
  for (const [i, p] of pages.entries()) {
    assert.equal(p.url(), url)
    assert.equal(resumed[i].start, start)
    assert.equal(resumed[i].elapsed > initial[i].elapsed + 4, true)
    assert.equal(resumed[i].id, i)
    assert.equal(resumed[i].stock[i], 1)
    assert.equal(resumed[i].tag?.it, initial[i].tag?.it)
    assert.ok(
      await p.evaluate(
        () => game.online === window.original && handshakes.length > 1 && handshakes.slice(1).every(Boolean),
      ),
    )
  }
  console.log(mode, 'Full group outage passed with the original cars, game clock and pickups')
  await b.keyboard.press('2')
  await a.waitForFunction(() => game.powers.slicks.length === 1)
  await b.waitForFunction(() => game.powers.kit.stock[1] === 0)
  await both((p) => p.keyboard.press('Space'))
  await both((p) => p.waitForFunction(() => game.nitro.remaining > 0))
  // Park away from capsules and give the last pose time to reach the room.
  await both((p, i) =>
    p.evaluate(({ i, mall }) => game.player.place(mall ? -240 : i * 12 - 6, mall ? -452 - i * 30 : -42, 0), {
      i,
      mall: mode === 'mall',
    }),
  )
  await a.waitForTimeout(670)
  const before = await both(read)
  await both(async (p) => {
    await p.reload({ waitUntil: 'domcontentloaded' })
    await ready(p)
  })
  await live()
  const after = await both(read)
  for (const [i, p] of pages.entries()) {
    assert.ok(await p.evaluate(() => handshakes[0]))
    assert.equal(after[i].start, start)
    assert.equal(after[i].id, i)
    assert.equal(after[i].car, before[i].car)
    assert.equal(after[i].name, before[i].name)
    const remaining = Math.max(0, before[i].elapsed + before[i].readyIn - after[i].elapsed)
    assert.ok(
      before[i].readyIn > 0 && Math.abs(after[i].readyIn - remaining) < 0.8,
      JSON.stringify({ before, after }),
    )
    assert.equal(after[i].gates, before[i].server)
    assert.equal(after[i].tag?.it, before[i].tag?.it)
    assert.ok(
      Math.hypot(after[i].x - before[i].x, after[i].z - before[i].z) < 3,
      JSON.stringify({ before, after }),
    )
    assert.deepEqual(after[i].stock, before[i].stock)
    await shot(p, 'rejoined' + i)
  }
  await a.keyboard.press('1')
  await b.waitForFunction(() => game.rival.glue > 0)
  console.log(
    mode,
    'Simultaneous refresh, seat ownership, positions, nitro deadlines, pickups and continued play passed',
  )
  await b.click('#settings')
  await b.click('#home')
  await b.waitForFunction(() => game.mode === 'garage')
  assert.equal(await b.evaluate((k) => sessionStorage.getItem(k), 'jellyracer.seat.' + code), null)
  if (roam) await a.waitForFunction(() => game.drivers.length === 1)
  else
    await a.waitForFunction(
      () => game.mode === 'garage' && document.getElementById('roomMessage').textContent.includes('left'),
    )
  assert.deepEqual(errors, [])
  console.log('Explicit Leave still releases the seat')
} finally {
  if (errors.length) console.log(errors)
  await browser.close()
}
