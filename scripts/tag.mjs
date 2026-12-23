// Desktop and phone against one actual room. FULL=1 also waits for the
// three-minute buzzer and reuses the same lobby for the next game.
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
const url = new URL(process.env.URL || 'http://127.0.0.1:8787').origin + '/'
const mall = process.env.MODE === 'mall'
const out = process.env.OUT
if (out) mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const errors = []
try {
  const open = async (url, phone = false) => {
    const p = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1024, height: 640 },
      hasTouch: phone,
    })
    p.on('pageerror', (e) => {
      console.log(e.stack?.slice(0, 400))
      errors.push(e.message)
    })
    p.on('console', (s) => {
      if (s.type() === 'error') console.log(s.text().slice(0, 290))
    })
    p.setDefaultTimeout(50000)
    await p.addInitScript(() =>
      localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ quality: 1, muted: true })),
    )
    await p.goto(url)
    await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
    return p
  }
  const shot = async (p, id) => {
    if (out) await p.screenshot({ path: out + '/' + id + '.jpg', quality: 88 })
  }
  const [host, friend] = await Promise.all([open(url + '?mode=tag&rounds=5'), open(url, true)])
  if (mall) await host.click('#tagMall')
  await host.click('#tagFriends')
  await host.waitForSelector('#ready:enabled')
  const code = await host.textContent('#roomKey')
  assert.match(code, /^\d{3}-\d{3}$/)
  await friend.tap('#friends')
  await friend.fill('#inviteCode', code)
  await friend.tap('#joinCode')
  const clients = [host, friend]
  const each = (f) => Promise.all(clients.map(f))
  await each(async (p, i) => {
    await p.waitForSelector('#ready:enabled')
    await p.fill('#driverName', i ? 'Peach' : 'Cherry')
    await p.click('#roomCar' + i)
    assert.equal(await p.isVisible('#roomRounds'), false)
    assert.match(await p.textContent('#roomCourse'), /Tag/)
    assert.equal(await p.inputValue('#roomArea'), mall ? 'mall' : 'city')
    assert.equal(await p.isDisabled('#roomArea'), !!i)
    await shot(p, 'lobby' + i)
  })
  await each((p) => p.click('#ready'))
  await each((p) => p.waitForFunction(() => game.tag && game.racing))
  const ids = await each((p) => p.evaluate(() => [game.slot, game.tag.it, game.drivers.length]))
  assert.deepEqual(
    ids.map((row) => row[0]),
    [0, 1],
  )
  assert.ok(ids.every((row) => row[2] === 2))
  assert.equal(ids[0][1], ids[1][1])
  const it = ids[0][1]
  assert.ok(it === 0 || it === 1)
  const chaser = clients[it],
    runner = clients[1 - it]
  await each((p) => p.waitForFunction(() => game.mode === 'race'))
  await each(async (p) => {
    assert.equal(await p.evaluate(() => game.mallOnly), mall)
    assert.ok(await p.isVisible('#powers'))
    assert.deepEqual(await p.evaluate(() => game.powers.kit.stock), [0, 0, 0, 0])
    assert.equal(await p.evaluate(() => game.powers.items.some((item) => item.deck)), false)
  })
  const collectIce = async (p) => {
    await p.evaluate(() => {
      const bottle = game.powers.items.find(
        (item) => item.kind === 3 && item.x < -80 && game.powers.available(item.id),
      )
      game.player.place(bottle.x, bottle.z, bottle.heading)
    })
    await p.waitForSelector('#power3[data-stock="1"]')
  }
  // A runner can bump the frozen chaser safely. Start before any
  // handoff, so the ordinary tag-back protection cannot mask a bug.
  await collectIce(runner)
  await each((p) =>
    p.evaluate(() => {
      const gap = game.slot === game.tag.it ? 0 : 10
      if (game.mallOnly) game.player.place(-240, gap - 471, 0)
      else game.player.place(240, gap, 0)
    }),
  )
  await each((p) =>
    p.waitForFunction(
      () =>
        Math.abs(game.rival.x - game.player.x) < 0.2 &&
        Math.abs(Math.abs(game.rival.z - game.player.z) - 10) < 0.3,
    ),
  )
  for (const p of clients) assert.equal(await p.evaluate(() => game.tag.it), it)
  // Start coasting in the same frame as the shot. Record physical
  // contact on the fixed clock so a slow screenshot cannot hide it.
  await runner.evaluate(() => {
    window.frozenBump = false
    const step = game.tick
    game.tick = function (...args) {
      step.apply(this, args)
      if (
        this.rival.frozen &&
        Math.hypot(this.rival.x - this.player.x, this.rival.z - this.player.z) < 4.58
      ) {
        window.frozenBump = true
        this.tick = step
      }
    }
    game.player.vz = -10
    if (!game.usePower(3)) throw Error('Could not fire Ice Blast')
  })
  await Promise.all([
    chaser.waitForFunction(
      () => game.player.frozen > 0 && document.getElementById('tagHint').textContent.startsWith('Can’t tag'),
      null,
      { timeout: 5000 },
    ),
    runner.waitForFunction(
      () => game.rival.frozen > 0 && document.getElementById('tagHint').textContent.startsWith('IT frozen'),
      null,
      { timeout: 5000 },
    ),
  ])
  await Promise.all([
    shot(chaser, 'frozen'),
    shot(runner, 'safe'),
    runner.waitForFunction(() => window.frozenBump, null, { timeout: 4000 }),
  ])
  await each((p) => p.waitForFunction(() => !game.tagCar.frozen))
  for (const p of clients) {
    assert.equal(await p.evaluate(() => game.tag.it), it)
    assert.deepEqual(await p.evaluate(() => game.tag.tags), [0, 0, 0, 0])
  }
  console.log('Frozen bumper contact blocked on both screens')
  // Move both cars to a different street for the fresh contact. Swapping
  // their order in place would sweep them through each other before gas.
  await each(async (p, i) => {
    await p.evaluate(() => {
      const gap = game.slot === game.tag.it ? 12 : 0
      if (game.mallOnly) game.player.place(-360, gap - 471, 0)
      else game.player.place(-120, gap, 0)
    })
    await shot(p, 'init' + i)
  })
  await each((p) =>
    p.waitForFunction(
      () => Math.abs(game.rival.x - game.player.x) < 0.2 && Math.abs(game.player.z - game.rival.z) > 11,
    ),
  )
  await each((p) =>
    p.evaluate(() => {
      const badge = document.getElementById('tagBack'),
        count = document.getElementById('tagBackCount')
      window.protection = []
      const watch = new MutationObserver(() => {
        if (badge.hidden) return
        const text = count.textContent
        if (window.protection.at(-1) !== text) window.protection.push(text)
      })
      watch.observe(count, { childList: true })
    }),
  )
  for (const p of clients) assert.equal(await p.evaluate(() => game.tag.it), it)
  await chaser.keyboard.down('ArrowUp')
  await each((p) => p.waitForFunction((i) => game.tag.it !== i, it, { timeout: 9500 })).catch(async (e) => {
    console.log(
      'client poses',
      JSON.stringify(
        await each((p) =>
          p.evaluate(() => [game.timer, game.tag, game.drivers.map((c) => [c.x, c.z, c.speed])]),
        ),
      ),
    )
    throw e
  })
  await chaser.keyboard.up('ArrowUp')
  const states = await each((p) => p.evaluate(() => game.tag))
  assert.deepEqual(states[0], states[1])
  assert.equal(states[0].it, 1 - it)
  assert.equal(states[0].tags[it], 1)
  await runner.waitForFunction(() => document.getElementById('tagStatus').textContent === 'You’re IT')
  assert.ok(await runner.isVisible('#ownTag.isIt'))
  assert.equal(await chaser.textContent('#tagBackLabel'), 'You’re safe')
  assert.equal(await runner.textContent('#tagBackLabel'), 'No tag-back')
  await each((p, i) => shot(p, 'passed' + i))
  await each((p) => p.waitForSelector('#tagBack', { state: 'hidden', timeout: 5500 }))
  for (const p of clients) assert.deepEqual(await p.evaluate(() => window.protection), ['3s', '2s', '1s'])
  console.log('Both drivers saw a three-second countdown')
  await runner.click('#mapWrap')
  await runner.waitForSelector('#tagMapRoster')
  await shot(runner, 'map')
  await runner.click('#places button')
  await chaser.click('#settings')
  assert.equal(await chaser.isVisible('#restart'), false)
  assert.equal(await chaser.isVisible('#reset'), false)
  assert.equal(await chaser.evaluate(() => game.paused), false)
  await chaser.click('#close')
  // Drop into a bottle on the phone, then hit the other driver over
  // a clear section of street. Both screens must see the room's freeze.
  await collectIce(friend)
  await each((p, i) =>
    p.evaluate(
      (gap) => {
        if (game.mallOnly) game.player.place(-120, gap - 475, 0)
        else game.player.place(120, gap, 0)
      },
      i ? 0 : -33,
    ),
  )
  await each((p) =>
    p.waitForFunction(
      () =>
        Math.abs(game.rival.x - (game.mallOnly ? -120 : 120)) < 0.2 &&
        Math.abs(game.rival.z - game.player.z) > 30,
    ),
  )
  await host.waitForFunction(() => !game.player.thaw)
  await friend.tap('#power3')
  await Promise.all([
    host.waitForFunction(() => game.player.frozen > 0),
    friend.waitForFunction(() => game.rival.frozen > 0),
  ])
  assert.equal(await friend.evaluate(() => game.powers.kit.stock[3]), 0)
  await shot(friend, 'power')
  if (process.env.FULL) {
    console.log('Waiting for the Tag buzzer')
    await each((p) => p.waitForSelector('#resultsPane', { timeout: 195000 }))
    await each((p, i) => shot(p, 'end' + i))
    const finish = await each((p) => p.evaluate(() => [game.timer, game.tag.it]))
    assert.deepEqual(finish, [
      [180, 1 - it],
      [180, 1 - it],
    ])
    assert.deepEqual((await each((p) => p.evaluate(() => game.wonGame))).sort(), [false, true])
    await each((p) => p.click('#again'))
    await each((p) => p.waitForFunction(() => game.mode === 'countdown' || game.mode === 'race'))
    const rematch = await each((p) => p.evaluate(() => [game.tag.it, game.tag.tags]))
    for (const start of rematch) assert.deepEqual(start, [1 - it, [0, 0, 0, 0]])
    for (const p of clients) assert.equal(await p.evaluate(() => game.mallOnly), mall)
  }
  assert.deepEqual(errors, [])
  console.log('Tag passed in both browser sessions')
} finally {
  await browser.close()
}
