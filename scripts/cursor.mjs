import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'

const browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const check = async (mode, hidden) => {
    await page.waitForFunction(
      ([mode, hidden]) =>
        window.game.mode === mode &&
        ['world', 'settings'].every(
          (id) => (getComputedStyle(document.getElementById(id)).cursor === 'none') === hidden,
        ),
      [mode, hidden],
      { timeout: 6500 },
    )
  }
  await page.mouse.move(900, 465)
  await check('garage', false)
  await page.keyboard.press('f')
  await check('roam', true)
  await page.mouse.move(912, 461)
  await check('roam', false)
  await check('roam', true)
  await page.keyboard.press('Escape')
  await check('roam', false)
  await page.keyboard.press('Escape')
  await check('roam', true)
  await page.keyboard.press('h')
  await check('roam', false)
  await page.keyboard.press('h')
  await check('roam', true)
  // Move after the key listener has changed mode but before the next
  // render. The first countdown draw must preserve the user's movement.
  await page.evaluate(() => {
    window.addEventListener(
      'keydown',
      () => {
        document.getElementById('world').dispatchEvent(
          new PointerEvent('pointermove', {
            pointerType: 'mouse',
            movementX: 9,
            bubbles: true,
          }),
        )
      },
      { once: true },
    )
  })
  await page.keyboard.press('Enter')
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await check('countdown', false)
  await page.mouse.move(921, 463)
  await check('countdown', false)
  await check('race', true)
  await page.locator('#settings').hover()
  await check('race', false)
  await check('race', true)
  await page.keyboard.press('g')
  await check('race', false)
  await page.keyboard.press('Escape')
  await check('race', true)
  await page.evaluate(() => window.game.finish())
  await check('results', false)
  await page.locator('#again').click()
  await check('countdown', true)
  assert.deepEqual(errors, [])
  console.log(
    'Cursor passed garage, free roam, movement, idle, pause, photo, grid, race, HUD, route guide and results',
  )
} finally {
  await browser.close()
}
