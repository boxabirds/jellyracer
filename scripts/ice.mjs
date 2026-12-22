// Drive over the first snowflake using the real race and tyre loop.
// Hold time between frames for visual checks of blast, hit and thaw.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import { collectBottles } from './bottles.mjs'

const out = process.env.OUT || '.work/ice/shots'
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const touch = !!process.env.TOUCH
const issues = []
try {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: touch,
    isMobile: touch,
  })
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) {
      issues.push(m.text().slice(0, 600))
      console.log(issues.at(-1))
    }
  })
  const key = (k) => page.keyboard.press(k)
  const fire = () => (touch ? page.tap('#power3') : key('4'))
  const shot = async (name) => {
    await page.evaluate(() => window.drawTest())
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 93 })
    assert.deepEqual(issues, [])
  }
  const url = new URL(
    '/?map=harbour&view=city&time=morning&rounds=1',
    process.env.URL || 'http://127.0.0.1:5173/',
  )
  await page.goto(url.href)
  await page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
  await page.selectOption('#atlasPace', 'Cruise')
  await page.click('#atlasRace')
  await page.waitForFunction(() => game.mode === 'countdown')
  await page.evaluate(async () => {
    const renderer = stage.renderer
    const draw = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    game.frame = () => {}
    stage.motionBlur = false
    window.drawTest = async () => {
      for (let i = 0; i < 3; i++) {
        renderer.info.reset()
        renderer._nodes.nodeFrame.update()
        draw(performance.now())
        await renderer.backend.device.queue.onSubmittedWorkDone()
        await new Promise(requestAnimationFrame)
      }
    }
    game.weather.preset = 1
    window.runSteps = (n, gas = 1) => {
      for (let i = 0; i < n; i++) game.tick({ gas, brake: 0, turn: 0, drift: false })
    }
    while (game.mode === 'countdown') window.runSteps(1, 0)
    window.runSteps(195, 0)
  })
  await shot('grid')
  assert.equal(await page.locator('#power3').getAttribute('aria-disabled'), 'true')
  if (touch) await page.evaluate(() => game.usePower(3))
  else await key('4')
  const collect = await page.evaluate(() => {
    for (let i = 0; i < 1500 && !game.powers.kit.stock[3]; i++) {
      window.runSteps(1)
    }
    return {
      s: game.lap.s,
      stock: game.powers.kit.stock,
      gaps: game.opponents.map((d) => d.lap.s - game.lap.s),
    }
  })
  console.log(collect)
  assert.equal(collect.stock[3], 1)
  await shot('ready')
  await fire()
  console.log(await page.evaluate(() => game.powers.blasts.map((b) => b.hits)))
  assert.ok(await page.evaluate(() => game.powers.blasts[0]?.hits > 0 && !car.frozen))
  await page.evaluate(() => window.runSteps(16))
  await shot('wave')
  await page.evaluate(() => window.runSteps(94))
  await shot('chase')
  await page.evaluate(() => {
    const g = game
    g.circuit.place(car, -2, 75)
    g.circuit.place(g.rival, -2, 88)
    g.powers.apply(g.rival, 1)
    g.onEvent('reset', 0)
  })
  await page.evaluate(collectBottles, [3])
  await page.evaluate(() => window.drawTest())
  await fire()
  assert.ok(await page.evaluate(() => game.rival.frozen && game.powers.slicks[0].frozen))
  await page.evaluate(() => {
    for (let i = 0; i < 50; i++) game.powers.tick(game.drivers, 1 / 120, car)
  })
  await shot('oil')
  await page.evaluate(() => {
    game.circuit.place(game.rival, -2, 63)
    game.powers.blast(game.rival, game.drivers)
    for (let i = 0; i < 30; i++) game.powers.tick(game.drivers, 1 / 120, car)
  })
  await shot('frozen')
  assert.ok(await page.evaluate(() => car.frozen && car.gel.rigid && !game.boost()))
  if (touch) await page.tap('#changeView')
  else await key('Tab')
  await shot('cockpit')
  await page.evaluate(() => window.runSteps(225))
  await shot('thaw')
  assert.ok(await page.evaluate(() => !car.frozen && !car.gel.rigid && car.thaw && !car.oil))
  console.log('Ice Blast, vehicle shell, slick and thaw passed')
} finally {
  await browser.close()
}
