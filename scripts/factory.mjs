// Two independent devices with a shared production floor. Exercise the
// room, camera and physical barrier together, including a dropped socket.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const browser = await launchBrowser()
const out = process.env.OUT
if (out) mkdirSync(out, { recursive: true })
const errors = []
async function open(phone) {
  const p = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 720 },
    hasTouch: phone,
  })
  p.setDefaultTimeout(25000)
  p.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  p.on('console', (e) => {
    if (e.type() === 'error') {
      console.error(e.text().slice(0, 250))
      if (/GPU|shader|validation|pipeline/i.test(e.text())) errors.push(e.text().slice(0, 250))
    }
  })
  await p.addInitScript(() =>
    localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ quality: 1, muted: true })),
  )
  await p.goto(origin + '/?mode=tag&area=factory')
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  return p
}
async function shot(p, name) {
  if (out) await p.screenshot({ path: out + '/' + name + '.jpg', quality: 89 })
}
async function clearSyrup(p, phone) {
  const start = await p.evaluate(() => [game.wipers.syrupAge, game.player.syrup, game.wipers.active])
  assert.ok(!start[2] && start[1] > 0)
  if (phone) await p.tap('#wipe')
  else await p.keyboard.press('e')
  await p.waitForFunction(
    () => game.wipers.active && stage.light.spill.value.y > 0.14 && game.player.syrup > 0,
  )
  const shed = await p.evaluate(() => game.wipers.syrupAge + game.player.syrup)
  assert.ok(shed < start[0] + start[1] - 0.13)
  await shot(p, phone ? 'touch-wipe' : 'key-wipe')
}
let players = []
try {
  players = await Promise.all([open(false), open(true)])
  const [a, b] = players
  const both = (fn) => Promise.all(players.map(fn))
  await shot(b, 'menu')
  await a.click('#tagFriends')
  await a.waitForSelector('#ready:enabled')
  await b.tap('#close')
  await b.tap('#friends')
  const code = await a.textContent('#roomKey')
  await b.fill('#inviteCode', code)
  await b.tap('#joinCode')
  await both(async (p, i) => {
    await p.waitForSelector('#ready:enabled')
    await p.fill('#driverName', i ? 'Peach' : 'Cherry')
    assert.equal(await p.inputValue('#roomArea'), 'factory')
    assert.equal(await p.isDisabled('#roomArea'), !!i)
    await shot(p, 'lobby' + i)
  })
  await a.selectOption('#roomArea', 'mall')
  await b.waitForFunction(() => document.getElementById('roomArea').value === 'mall')
  await a.selectOption('#roomArea', 'factory')
  await b.waitForFunction(() => document.getElementById('roomArea').value === 'factory')
  await both((p) => p.click('#ready'))
  await both((p) =>
    p.waitForFunction(() => game.mode === 'race' && game.factoryOnly && game.drivers.length === 2),
  )
  const start = await a.evaluate(() => game.online.room.start)
  console.log('Desktop and phone entered the same factory')
  await shot(b, 'phone')
  await b.tap('#mapWrap')
  await b.waitForSelector('#tagMapRoster')
  await shot(b, 'map')
  await b.tap('#places button')
  await b.evaluate(() => game.player.place(813, 1470, Math.PI / 2))
  await a.evaluate(() => {
    game.player.place(824, 1475, Math.PI / 2)
    game.player.vx = 31
  })
  await both((p) =>
    p.waitForFunction(
      () =>
        game.online.room.topples?.some((e) => e.id === 0 && e.by === 0) &&
        game.plant.topples.some((e) => e.id === 0),
      null,
      { timeout: 4000 },
    ),
  )
  const events = await both((p) => p.evaluate(() => game.online.room.topples))
  assert.deepEqual(events[0], events[1])
  await a.waitForFunction(
    () => game.player.syrup > 0 && stage.light.syrup.value.w > 0 && stage.light.wipe.value.x >= 0,
  )
  await b.waitForFunction(() => game.rival.syrup > 0)
  await a.waitForSelector('#hud.cockpit #changeView:disabled', { state: 'attached' })
  await a.keyboard.press('Tab')
  await both((p, i) => shot(p, i ? 'blockade' : 'coating'))
  await clearSyrup(a, false)
  console.log('Shared fallen stack and keyboard wipers cleared syrup')
  await b.context().setOffline(true)
  await b.waitForSelector('#connection:visible')
  await b.context().setOffline(false)
  await b.waitForSelector('#connection', { state: 'hidden' })
  assert.equal(await b.evaluate(() => game.online.room.start), start)
  assert.deepEqual(await b.evaluate(() => game.online.room.topples), events[0])
  await b.waitForFunction(() => game.timer - game.plant.topples[0].at > 0.92)
  await b.evaluate(() => {
    game.player.place(828, 1470, Math.PI / 2)
    game.player.vx = 28
  })
  await b.waitForTimeout(450)
  assert.ok(await b.evaluate(() => game.player.x < 833 && game.player.vx < 4))
  await a.waitForFunction(
    () => !game.player.syrup && stage.light.syrup.value.w === 0 && stage.light.wipe.value.x === -1,
  )
  await a.waitForSelector('#hud:not(.cockpit) #changeView:enabled', { state: 'attached' })
  console.log('Chaser blocked after reconnect, previous camera restored')
  await b.evaluate(() => game.player.place(920, 1326, -Math.PI / 2))
  await a.evaluate(() => game.player.place(911, 1326, -Math.PI / 2))
  await a.waitForFunction(() => {
    if (Math.abs((((game.timer * 0.53) / Math.PI) % 1) - 0.66) > 0.06) return false
    game.player.place(902, 1326, -Math.PI / 2)
    game.player.vx = -28
    return true
  })
  await both((p, i) =>
    p.waitForFunction((i) => (i ? game.rival : game.player).lift > 1, i, { timeout: 3000 }),
  )
  await shot(a, 'jump')
  await a.waitForFunction(() => !game.player.lift)
  assert.ok(await a.evaluate(() => game.player.x < 871))
  console.log('Jump over an open bridge visible to both drivers')
  const old = await a.evaluate(() => game.tag.it)
  await both((p, i) => p.evaluate((i) => game.player.place(867, 1470 + i * 1.7, Math.PI / 2), i))
  await both((p) => p.waitForFunction((id) => game.tag.it !== id, old, { timeout: 3500 }))
  // Move apart before collecting. Swapping positions within one
  // network tick collides with the last pose of the other driver.
  await both((p, i) => p.evaluate((i) => game.player.place(i ? 751 : 790, 1470, Math.PI / 2), i))
  await b.waitForFunction(() => Math.abs(game.rival.x - 790) < 1)
  await b.evaluate(() => {
    const item = game.powers.items.find((x) => x.kind === 3 && game.powers.available(x.id))
    game.player.place(item.x, item.z, item.heading)
  })
  await b.waitForFunction(() => game.powers.kit.stock[3] > 0)
  await both((p, i) => p.evaluate((i) => game.player.place(i ? 751 : 790, 1470, Math.PI / 2), i))
  await a.waitForFunction(() => Math.abs(game.rival.x - 751) < 1)
  await b.tap('#power3')
  await a.waitForFunction(() => game.player.frozen > 0)
  console.log('Tag transfer and collected Ice Blast passed')
  // Clear a second spill from the phone, in another aisle.
  await b.evaluate(() => {
    game.player.place(1002, 1395, Math.PI)
    game.player.vz = 28
  })
  await b.waitForSelector('#hud.cockpit #wipe:visible')
  await shot(b, 'touch-syrup')
  await clearSyrup(b, true)
  await b.waitForSelector('#hud:not(.cockpit) #changeView:enabled')
  assert.deepEqual(errors, [])
  console.log('Touch wipers cleared syrup and restored the chase camera')
} catch (e) {
  console.log('Failure', e.message)
  for (const [i, p] of players.entries()) {
    console.log(
      await p.evaluate(() => [
        game.mode,
        game.timer,
        game.tag,
        game.online?.room?.topples,
        game.player.x,
        game.player.z,
        game.player.vx,
        game.player.lift,
        game.player.syrup,
        game.rival.x,
        game.rival.z,
        game.rival.lift,
      ]),
    )
    await shot(p, 'failure' + i)
  }
  throw e
} finally {
  await browser.close()
}
