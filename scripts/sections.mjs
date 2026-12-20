// Compare draw submissions and GPU wall time at representative positions.
// Not a simulated frame rate. Drain all queued commands at both ends.
import { launchBrowser } from './browser.mjs'
import assert from 'node:assert/strict'
const browser = await launchBrowser(['--disable-frame-rate-limit', '--disable-gpu-vsync'])
const id = Number(process.env.COURSE || 6)
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 832 } })
  const issues = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 200))
  })
  await p.addInitScript(() =>
    localStorage.setItem('jellyracer.v1.preferences', JSON.stringify({ quality: 1, muted: true })),
  )
  await p.goto(process.env.URL || 'http://127.0.0.1:5173')
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await p.evaluate(
    async ({ id, scale }) => {
      const renderer = stage.renderer
      const frame = renderer.getAnimationLoop()
      await renderer.setAnimationLoop(null)
      game.route(id)
      game.weather.preset = 1
      game.weather.lighting = 4
      game.select(1)
      game.start(true)
      stage.resize(scale)
      const pilot = new game.pilot.constructor(game.circuit)
      const step = () =>
        game.tick(
          game.mode === 'race'
            ? pilot.drive(car, game.rival, game.weather.water, 0.976)
            : { turn: 0, gas: 0, brake: 0, drift: false },
        )
      const queue = renderer.backend.device.queue
      renderer.info.autoReset = false
      window.measure = async (s, n) => {
        let guard = 0
        while ((game.mode === 'countdown' || game.lap.s < s) && game.mode !== 'results' && guard++ < 24000)
          step()
        if (game.mode !== 'race') throw Error('Could not reach ' + s)
        const t = performance.now()
        for (let k = 0; k < 8; k++) {
          frame(t)
          await queue.onSubmittedWorkDone()
        }
        const probes = async (count) => {
          const timings = []
          let tris = 0,
            calls = 0
          const start = performance.now()
          for (let i = 0; i < count; i++) {
            renderer.info.reset()
            renderer._nodes.nodeFrame.update()
            const a = performance.now()
            stage.light.weather.value.x += 1 / 60
            stage.render()
            timings.push(performance.now() - a)
            tris += renderer.info.render.triangles
            calls += renderer.info.render.drawCalls
            if (i % 4 === 3) await queue.onSubmittedWorkDone()
          }
          await queue.onSubmittedWorkDone()
          const ms = (performance.now() - start) / count
          return {
            ms: +ms.toFixed(2),
            cpu: +timings.sort((a, b) => a - b)[count >> 1].toFixed(2),
            calls: Math.round(calls / count),
            ktris: Math.round(tris / (1000 * count)),
          }
        }
        const prev = stage.planar
        const current = await probes(n)
        let noMirror
        if (prev) {
          stage.planar = false
          noMirror = await probes(n)
          stage.planar = prev
        }
        return {
          s,
          where: car.ride?.point.section.name || 'Sakura',
          width: renderer.domElement.width,
          ...current,
          noMirror: noMirror?.ms,
          noMirrorCalls: noMirror?.calls,
        }
      }
    },
    { id, scale: Number(process.env.SCALE || 1) },
  )
  const scenes =
    process.env.SHOTS?.split(',').map(Number) ??
    (id === 6
      ? [14, 480, 820, 1210, 1460, 1820, 2300, 2780, 3170, 3620]
      : [14, 480, 902, 1190, 1750, 2000, 2630, 3710, 4180])
  const results = []
  for (const s of scenes) {
    const row = await p.evaluate(({ s, count }) => window.measure(s, count), {
      s,
      count: Number(process.env.COUNT || 32),
    })
    console.log(JSON.stringify(row))
    results.push(row)
  }
  assert.deepEqual(issues, [])
  console.table(results)
} finally {
  await browser.close()
}
