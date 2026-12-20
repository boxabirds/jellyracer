import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
mkdirSync('captures/garage', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 780 } })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 310))
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game)
  await page.waitForTimeout(550)
  const shot = (name) => page.screenshot({ path: 'captures/garage/' + name + '.jpg', quality: 95 })
  await page.mouse.move(666, 485)
  await page.mouse.down()
  await page.waitForTimeout(85)
  const strain = await page.evaluate(() => Math.max(...car.gel.points.map(Math.abs)))
  await shot('squish')
  await page.waitForTimeout(710)
  const rpm = await page.evaluate(() => car.rpm)
  console.log('Tapped strain and held RPM', strain, rpm)
  assert.ok(strain > 0.092 && rpm > 5500)
  await page.mouse.move(969, 483, { steps: 22 })
  await page.mouse.up()
  await page.waitForTimeout(560)
  const heading = await page.evaluate(() => car.heading)
  console.log('Rotation', heading)
  assert.ok(heading < -2.37)
  await shot('turned')
  await page.keyboard.press('3')
  await page.keyboard.down('e')
  await page.waitForTimeout(810)
  assert.ok(await page.evaluate(() => car.rpm > 5000))
  await page.keyboard.up('e')
  await page.keyboard.press('Space')
  assert.ok(await page.evaluate(() => game.racing && car.heading === 0))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
