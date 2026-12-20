// A canvas resize discards its last rendered surface. Force both directions
// of the Auto scale control and check that every change precedes the draw.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] })
try {
  const page = await browser.newPage({ viewport: { width: 736, height: 414 } })
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:8787/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  const { changes, lost, draws } = await page.evaluate(async () => {
    const { stage } = window
    const { renderer } = stage
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    const changes = []
    const lost = []
    let painted = false
    let draws = 0
    const resize = stage.resize.bind(stage)
    const render = stage.render.bind(stage)
    stage.resize = (scale) => {
      resize(scale)
      changes.push(Number(stage.scale.toFixed(3)))
      if (painted) lost.push(changes.at(-1))
    }
    stage.render = (...args) => {
      render(...args)
      painted = true
      draws++
    }
    let t = performance.now() + 3200
    for (let i = 0; i < 236; i++) {
      painted = false
      t += i < 6 ? 652 : 1000 / 60
      renderer._nodes.nodeFrame.update()
      frame(t)
      if (i % 5 === 0) await renderer.backend.device.queue.onSubmittedWorkDone()
    }
    await renderer.backend.device.queue.onSubmittedWorkDone()
    return { changes, lost, draws }
  })
  console.log('Auto changes', changes, 'after drawing', lost)
  assert.equal(draws, 236)
  assert.ok(changes.includes(0.66) && changes.at(-1) > 0.66)
  assert.deepEqual(lost, [], 'A resize discarded the completed render')
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
