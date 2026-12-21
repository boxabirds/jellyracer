// Compare the actual rear-view glass before and after each effect. Keep
// the player stationary so a scene change can't masquerade as a pickup.
import assert from 'node:assert/strict'
import { collectBottles } from './bottles.mjs'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'

const out = process.env.OUT || 'captures/mirror'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  const setups = [
    ['', 1280, 800],
    ['touch-', 844, 390],
    ['portrait-', 390, 844],
    ['small-', 320, 568],
    ['compact-', 568, 320],
  ]
  for (const [label, width, height] of setups.slice(process.env.COMPACT ? 2 : 0)) {
    const touch = label !== ''
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    const problems = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) problems.push(m.text().slice(0, 240))
    })
    await page.goto(
      new URL('/?map=neon&car=ramune&time=morning', process.env.URL || 'http://127.0.0.1:5173/').href,
    )
    await page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
    await page.keyboard.press('Space')
    await page.waitForFunction(() => game.mode === 'countdown')
    if (touch) await page.tap('#changeView')
    else await page.keyboard.press('Tab')
    await page.waitForFunction(() => document.querySelector('#hud').classList.contains('cockpit'))
    const mount = await page.locator('#mirrorMount').boundingBox()
    assert.equal(!!mount, width <= 760)
    const area = mount || {
      x: width * 0.718 - height * 0.17,
      y: height * 0.122,
      width: height * 0.34,
      height: height * 0.104,
    }
    for (const id of ['rank', 'navigation', 'buttons', 'drivingTools']) {
      const b = await page.locator('#' + id).boundingBox()
      if (!b) continue
      const dx = Math.min(area.x + area.width, b.x + b.width) - Math.max(area.x, b.x)
      const dy = Math.min(area.y + area.height, b.y + b.height) - Math.max(area.y, b.y)
      assert.ok(dx <= 0 || dy <= 0, label + ' mirror overlaps ' + id + ' ' + dx + 'x' + dy)
    }
    await page.evaluate(async () => {
      const renderer = stage.renderer,
        frame = renderer.getAnimationLoop()
      await renderer.setAnimationLoop(null)
      game.frame = () => {}
      game.mode = 'race'
      game.countdown = -5
      game.time = 28
      stage.motionBlur = false
      Object.assign(game.weather, {
        rain: 0,
        water: 0.1,
        night: 0,
        cover: 0.1,
        elevation: 0.52,
        azimuth: 0.44,
      })
      car.place(2.15, -99, 0)
      game.lap.s = 111
      game.rival.place(0, -49, 0)
      game.powers.kit.collected[0] = 1
      game.onEvent('reset', 0)
      window.drawGlass = async () => {
        game.time += 0.06
        for (let i = 0; i < 8; i++) {
          renderer.info.reset()
          renderer._nodes.nodeFrame.update()
          frame(performance.now())
          await renderer.backend.device.queue.onSubmittedWorkDone()
          await new Promise(requestAnimationFrame)
        }
      }
    })
    const shot = async (name) => {
      await page.evaluate(() => window.drawGlass())
      const prefix = out + '/' + label
      await page.screenshot({ path: prefix + name + '.jpg', quality: 95 })
      return (
        await page.screenshot({
          clip: {
            x: Math.round(area.x + area.width * 0.07),
            y: Math.round(area.y + area.height * 0.13),
            width: Math.round(area.width * 0.86),
            height: Math.round(area.height * 0.73),
          },
        })
      ).toString('base64')
    }
    const diff = async (a, b) =>
      page.evaluate(
        async ([a, b]) => {
          const read = async (src) => {
            const img = new Image()
            img.src = 'data:image/png;base64,' + src
            await img.decode()
            const canvas = document.createElement('canvas')
            canvas.width = img.width
            canvas.height = img.height
            const ctx = canvas.getContext('2d')
            ctx.drawImage(img, 0, 0)
            return ctx.getImageData(0, 0, img.width, img.height).data
          }
          const [from, to] = await Promise.all([read(a), read(b)])
          let changed = 0
          for (let i = 0; i < from.length; i += 4)
            if (
              Math.abs(from[i] - to[i]) +
                Math.abs(from[i + 1] - to[i + 1]) +
                Math.abs(from[i + 2] - to[i + 2]) >
              72
            )
              changed++
          return changed
        },
        [a, b],
      )
    const road = await shot('before')
    await page.evaluate(() => {
      game.powers.kit.collected.length = 0
    })
    const bottle = await shot('bottle')
    await page.evaluate(() => {
      game.powers.kit.collected[0] = 1
    })
    await page.evaluate(collectBottles, [1, 2])
    await page.keyboard.press('2')
    assert.equal(await page.evaluate(() => game.powers.slicks.length), 1)
    const oil = await shot('oil')
    await page.evaluate(() => {
      game.powers.slicks.length = 0
      game.rival.place(2.15, -87, 0)
    })
    const following = await shot('following')
    await page.evaluate(() => game.powers.apply(game.rival, 0))
    const glow = await shot('glue')
    await page.keyboard.press('3')
    assert.equal(await page.evaluate(() => car.smoke), 5)
    await page.evaluate(() => {
      for (let i = 0; i < 105; i++) {
        car.z = -80 - (19 * i) / 104
        game.powers.tick(game.drivers, 1 / 120, car)
      }
    })
    const smoke = await shot('smoke')
    const changed = {
      bottle: await diff(road, bottle),
      oil: await diff(road, oil),
      glue: await diff(following, glow),
      smoke: await diff(glow, smoke),
    }
    console.log(label || 'Desktop', changed, problems)
    assert.deepEqual(problems, [])
    for (const [effect, pixels] of Object.entries(changed))
      assert.ok(pixels > (mount ? 2 : touch ? 6 : 24), effect + ' missing from mirror')
    await page.close()
  }
} finally {
  await browser.close()
}
