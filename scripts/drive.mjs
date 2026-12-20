import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const name = process.argv[2] || 'test'
mkdirSync('captures', { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-features=WebGPU'],
})
const page = await browser.newPage({
  viewport: { width: +process.env.W || 1440, height: +process.env.H || 900 },
  deviceScaleFactor: +process.env.DPR || 1,
})
page.on('console', (line) => {
  if (line.type() !== 'debug') console.log(line.type(), line.text().slice(0, 2000))
})
page.on('pageerror', (e) => console.error(e.message, e.stack))
try {
  await page.goto(process.env.URL || 'http://127.0.0.1:5173')
  await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 10000 })
  await page.waitForTimeout(600)
  if (process.env.JS) await page.evaluate(process.env.JS)
  await page.waitForTimeout(+process.env.WAIT || 200)
  console.log(
    await page.evaluate(() => ({
      fps: window.game?.fps,
      ready: document.querySelector('#boot').hidden,
      adapter: window.stage?.renderer?.backend?.device?.adapterInfo?.vendor,
    })),
  )
} finally {
  await page.screenshot({ path: 'captures/' + name + '.png' })
  await browser.close()
}
