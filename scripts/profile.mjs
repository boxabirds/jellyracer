// Measure submitted frame time separately from refresh pacing.
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-features=WebGPU'],
})
const page = await browser.newPage({
  viewport: { width: +process.env.W || 1280, height: +process.env.H || 832 },
  deviceScaleFactor: +process.env.DPR || 2,
})
page.on('pageerror', (e) => console.error(e.message))
page.on('console', (l) => {
  if (l.type() === 'error') console.error(l.text().slice(0, 240))
})
try {
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 20000 })
  if (process.env.JS) await page.evaluate(process.env.JS)
  else await page.keyboard.press('Space')
  await page.waitForTimeout(1100)
  const output = await page.evaluate(async (count) => {
    const { stage: s } = window,
      r = s.renderer
    const queue = r.backend.device.queue
    const stats = (a) => {
      a.sort((x, y) => x - y)
      return [
        a[0],
        a[Math.floor(0.5 * a.length)],
        a[Math.floor(0.95 * a.length)],
        a.at(-1),
        a.reduce((a, b) => a + b) / a.length,
      ].map((d) => +d.toFixed(2))
    }
    const timers = []
    for (let k = 0; k < 50; k++) timers.push(await new Promise((resolve) => requestAnimationFrame(resolve)))
    const real = stats(timers.slice(1).map((t, i) => t - timers[i]))
    await r.setAnimationLoop(null)
    const frames = [],
      cpu = []
    r.info.autoReset = false
    let calls, triangles
    await queue.onSubmittedWorkDone()
    for (let i = 0; i < count + 10; i++) {
      r.info.reset()
      r._nodes.nodeFrame.update()
      const now = performance.now()
      s.light.weather.value.x += 1 / 60
      s.render()
      const elapsed = performance.now() - now
      await queue.onSubmittedWorkDone()
      if (i >= 10) {
        cpu.push(elapsed)
        frames.push(performance.now() - now)
        calls = r.info.render.drawCalls
        triangles = r.info.render.triangles
      }
    }
    return {
      dimensions: [r.domElement.width, r.domElement.height],
      real,
      cpu: stats(cpu),
      frame: stats(frames),
      calls,
      triangles,
      adapter: r.backend.device.adapterInfo.vendor,
    }
  }, +process.env.COUNT || 100)
  console.log(output)
} finally {
  await browser.close()
}
