import { launchBrowser } from './browser.mjs'
import { cars } from '../src/game/cars.ts'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const out = process.env.OUT || 'captures/nitro'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 400))
  })
  await p.goto(process.env.URL || 'http://127.0.0.1:5173/')
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const shot = (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 94 })
  const key = p.keyboard
  await key.press('4')
  await key.down('Space')
  await p.waitForFunction(() => document.getElementById('nitro').dataset.state === 'armed')
  assert.ok(await p.evaluate(() => game.mode === 'countdown' && game.nitro.ready))
  await key.down('w')
  await shot('armed')
  await p.waitForFunction(() => game.mode === 'race' && car.driveRatio === 3)
  assert.ok(await p.evaluate(() => Math.abs(game.timer + game.nitro.remaining - 7.5) < 0.02))
  await key.up('Space')
  await key.up('w')
  await key.press('Escape')
  await p.click('#home')
  await key.press('1')
  await key.press('Space')
  await p.waitForFunction(() => game.mode === 'countdown')
  await key.down('Space')
  await p.waitForFunction(() => document.getElementById('nitro').dataset.state === 'armed')
  await key.up('Space')
  await p.waitForFunction(() => game.mode === 'race')
  assert.ok(await p.evaluate(() => game.nitro.ready))
  await key.press('Escape')
  await p.click('#home')
  for (const [i, spec] of cars.entries()) {
    await key.press(String(i + 1))
    const { multiplier, duration, recharge } = spec.nitro
    assert.equal(
      await p.locator('#garageNitro').textContent(),
      `${multiplier}× nitro · ${duration}s · ${recharge}s recharge`,
    )
    await key.press('f')
    await p.waitForFunction(() => game.mode === 'roam')
    const id = await p.evaluate(() => car.spec.id)
    assert.equal(id, spec.id)
    await key.down('w')
    await p.waitForFunction(() => car.speed > 18)
    const [base, fov] = await p.evaluate(() => [car.groundSpeed, stage.camera.fov])
    await key.down('Space')
    await p.waitForFunction((seconds) => car.nitro === 1 && game.nitro.remaining < seconds - 0.52, duration)
    const [actual, wide] = await p.evaluate(() => [car.groundSpeed, stage.camera.fov])
    assert.ok(actual > base * (multiplier - 0.1) && wide > fov + 6)
    assert.equal(await p.locator('#nitroLabel').textContent(), multiplier + '×')
    assert.equal(await p.evaluate(() => car.hand), 0)
    await shot(id)
    if (i === 0) {
      await key.press('Escape')
      await p.waitForFunction(() => game.paused)
      const left = await p.evaluate(() => game.nitro.remaining)
      await p.waitForTimeout(150)
      assert.equal(await p.evaluate(() => game.nitro.remaining), left)
      await key.press('Escape')
      await key.press('Tab')
      await p.waitForFunction(() => stage.camera.fov > 77)
      await shot('cabin')
      await key.press('Tab')
    }
    await key.up('w')
    await key.down('q')
    await p.waitForTimeout(170)
    assert.equal(await p.evaluate(() => car.hand), 0)
    await key.up('q')
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      await key.down(shift)
      await p.waitForFunction(() => car.hand > 0.7)
      await key.up(shift)
      await p.waitForFunction(() => car.hand < 0.1)
    }
    if (i === 0) {
      await key.down('ShiftLeft')
      await key.down('ShiftRight')
      await p.waitForFunction(() => car.hand > 0.7)
      await key.up('ShiftLeft')
      await p.waitForTimeout(180)
      assert.ok(await p.evaluate(() => car.hand > 0.7))
      await key.up('ShiftRight')
      await p.waitForFunction(() => car.hand < 0.1)
    }
    await p.waitForFunction(() => game.nitro.cooldown > 0)
    assert.equal(await p.locator('#nitro').getAttribute('data-state'), 'refill')
    await key.down('Space')
    assert.equal(await p.evaluate(() => game.nitro.remaining), 0)
    console.log(id, 'speed m/s', base.toFixed(1), actual.toFixed(1), 'FOV', fov.toFixed(1), wide.toFixed(1))
    if (i === 0 || id === 'boba') {
      await p.evaluate((seconds) => {
        // A full Boba boost can now reach the Spire ramp. Coasting there
        // for a recharge can leave the car rolling backwards, which blocks
        // nitro by design. Test the next key press on the level grid.
        game.circuit.place(car, -2.18)
        for (let t = 0; t < seconds * 120 + 2; t++) game.tick({ gas: 0, brake: 0, turn: 0, drift: false })
        if (car.ride || Math.abs(car.speed) > 0.1) throw Error('Car moved off the test grid')
      }, recharge)
      await p.waitForFunction(() => game.nitro.ready)
      await key.down('Space')
      assert.ok(await p.evaluate(() => game.nitro.ready))
      await key.up('Space')
      await key.press('Space')
      assert.ok(await p.evaluate((seconds) => game.nitro.remaining > seconds - 1, duration))
    } else await key.up('Space')
    await key.press('Escape')
    await p.click('#home')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Nitro keyboard, all four cars, chase and cabin lens, pause, held key, refill and both Shift keys passed.',
  )
} finally {
  await browser.close()
}
