// Hold the camera, speed and simulation steps constant between two passes.
// Check both the rendered spray and the depth at each contact patch.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const out = process.env.OUT || 'captures/puddles'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] })
const errors = []
try {
  const w = Number(process.env.WIDTH || 1280)
  const page = await browser.newPage({ viewport: { width: w, height: Math.round((w * 9) / 16) } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 450))
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:5183/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.evaluate(async () => {
    const { stage, game: g, car: c } = window
    document.getElementById('ui').style.display = 'none'
    stage.motionBlur = false
    const { renderer, camera } = stage
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    const tick = g.tick.bind(g)
    g.tick = () => {}
    const draw = stage.render.bind(stage)
    let side = false
    stage.render = () => {
      camera.up.set(0, 1, 0)
      if (side) {
        camera.position.set(c.x - 6.15, 1.27, c.z + 5.03)
        camera.lookAt(c.x, 0.86, c.z + 0.56)
        camera.fov = 44
      } else {
        camera.position.set(c.x, 2.85, c.z + 6.92)
        camera.lookAt(c.x, 0.49, c.z - 5.8)
        camera.fov = 55
      }
      camera.updateProjectionMatrix()
      draw(true)
    }
    let t = performance.now()
    const step = async () => {
      t += 1000 / 60
      renderer.info.reset()
      renderer._nodes.nodeFrame.update()
      frame(t)
      await renderer.backend.device.queue.onSubmittedWorkDone()
    }
    window.startPass = async (throughWater) => {
      g.route(0)
      g.start(false)
      g.tour.found = new Set([0, 1, 2, 3, 4, 5, 6, 7])
      c.place(-2.18, 3, 0)
      c.speed = 23
      c.vz = -23
      g.rival.place(190, 160, 0)
      Object.assign(g.weather, {
        preset: throughWater ? 1 : 3,
        water: throughWater ? 0.883 : 0.024,
        cover: 0.07,
        beads: throughWater ? 0.52 : 0,
        rain: 0,
      })
      side = false
      await step()
    }
    window.driveUntil = async ({ z, oblique }) => {
      side = oblique
      for (let i = 0; i < 200 && c.z > z; i++) {
        for (let n = 0; n < 2; n++) tick({ gas: 0.18, turn: 0, brake: 0, drift: false })
        await step()
      }
      await step()
      await new Promise(requestAnimationFrame)
      const particles = stage.scene.children.find((m) => m.material?.name === 'Wheel mist')
      const fan = stage.scene.children.find((m) => m.material?.name === 'Tyre splash')
      return {
        z: c.z,
        film: c.film,
        particles: particles.active,
        fan: fan?.geometry.drawRange.count || 0,
        speed: c.speed,
        wake: stage.wake.data.some((v, i) => i % 4 === 3 && v > 0),
      }
    }
  })
  const results = []
  for (const wet of [false, true]) {
    await page.evaluate((wet) => window.startPass(wet), wet)
    for (const [z, oblique, label] of [
      [0, false, 'surface'],
      [-13, false, 'entry'],
      [-15, false, 'splash'],
      [-15, true, 'side'],
      [-22, false, 'exit'],
      [-31, false, 'cross'],
      [-32, true, 'angle'],
    ]) {
      if (!wet && oblique) continue
      const name = (wet ? 'wet' : 'dry') + '-' + label
      const r = await page.evaluate((args) => window.driveUntil(args), { z, oblique })
      console.log(
        name,
        r.z.toFixed(2),
        r.speed.toFixed(1),
        r.film.map((x) => x.toFixed(2)).join(' '),
        r.particles,
        r.fan,
        r.wake,
      )
      results.push({ ...r, wet, label })
      await page.screenshot({ path: out + '/' + name + '.jpg', quality: 95 })
    }
  }
  const check = (wet, name) => results.find((s) => s.wet === wet && s.label === name)
  const deep = check(true, 'splash'),
    dry = check(false, 'splash')
  assert.ok(deep.wake && !dry.wake)
  assert.ok(Math.max(...deep.film) > 0.38 && Math.max(...dry.film) < 0.01)
  assert.ok(deep.particles > dry.particles + 45)
  assert.ok(deep.fan > 100 && dry.fan === 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
