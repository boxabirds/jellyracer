// Render the circuit art from the game scene with fixed trackside cameras.
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { arcade, mallId } from '../src/game/mall.ts'
const { west, front } = arcade
const shots = [
  {
    name: 'neon',
    course: 0,
    car: 0,
    pose: [-2, 4, -0.1],
    other: [1.5, 0.7, 0.13],
    night: 1,
    eye: [1.72, 1.95, 10.6, -1.15, 0.43, 3.25, 44, 0.1],
  },
  {
    name: 'harbour',
    course: 1,
    car: 1,
    pose: [-347, 420, 1.69],
    sun: 1.75,
    high: 0.144,
    eye: [-353.9, 2.41, 415.4, -346.1, 0.5, 420.14, 38, 0.1],
  },
  {
    name: 'sugar',
    course: 2,
    car: 2,
    pose: [847, 1468, 1.44],
    eye: [841, 21.15, 1462, 859, 19, 1475, 53, 0.075],
    sun: -1.2,
    high: 0.419,
    night: 0.47,
    wet: 0.52,
    t: 0,
  },
  {
    name: 'skyline',
    course: 3,
    car: 0,
    sky: [889, 0],
    night: 1,
    eye: [-40, 128, -752, 14, 93, -779, 66, -0.06],
  },
  {
    name: 'mall',
    course: 4,
    car: 3,
    pose: [west + 1.48, front - 25.7, 0.47],
    other: [west + 6, front - 28.7, -0.13],
    eye: [west - 2.5, 1.53, front - 18, west - 0.09, 2.14, front - 26.6, 47, 0.057],
  },
  {
    name: 'tower',
    course: 5,
    car: 0,
    sky: [2140, 0],
    night: 1,
    sun: 0.18,
    high: 0.34,
    eye: [-5.2, 95, -1002, 0.05, 82, -1011, 69, 0.12],
  },
  {
    name: 'country',
    course: 6,
    car: 3,
    sky: [1931, 0],
    sun: 1.73,
    high: 0.334,
    wet: 0.33,
    eye: [-83.462, 63.307, -1470.92, -75.559, 64.311, -1474.61, 53, -0.046],
  },
  {
    name: 'railroad',
    course: 8,
    car: 0,
    sky: [540, -2.91],
    sun: 1.43,
    high: 0.22,
    wet: 0.58,
    t: 30.619,
    eye: [-1178, 97.65, 1377.5, -1166, 97.52, 1370.93, 43, -0.041],
  },
  {
    name: 'alpine',
    course: 7,
    car: 0,
    sky: [6980, -0.42],
    sun: -2.427,
    high: 0.116,
    wet: 0.13,
    beads: 0.12,
    eye: [15.55, 426.33, -2414.62, 15.15, 419.96, -2399.31, 59, -0.039],
  },
]
const out = process.env.OUT || 'public/circuits'
mkdirSync(out, { recursive: true })
const server = process.env.URL
  ? null
  : await preview({ preview: { port: 0, host: '127.0.0.1', open: false } })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
try {
  const w = Number(process.env.WIDTH || 1440)
  const p = await browser.newPage({ viewport: { width: w, height: Math.round(w * 0.6) } })
  const issues = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('console', (e) => {
    if (['warning', 'error'].includes(e.type())) issues.push(e.text().slice(0, 200))
  })
  await p.goto(process.env.URL || 'http://127.0.0.1:' + server.httpServer.address().port, {
    waitUntil: 'domcontentloaded',
  })
  await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await p.evaluate(async (mallId) => {
    const { game: g, stage, car: c } = window
    const { renderer, camera } = stage
    const frame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    const draw = stage.render.bind(stage)
    stage.motionBlur = false
    document.getElementById('ui').style.display = 'none'
    let cam
    // Install the shot before the city, mall and pedestrians are culled.
    // Changing only the render camera leaves actors behind its back.
    const project = camera.updateProjectionMatrix.bind(camera)
    stage.render = () => draw(true)
    camera.updateProjectionMatrix = () => {
      if (!cam) return project()
      const [x, y, z, tx, ty, tz, fov, roll = 0] = cam
      camera.up.set(0, 1, 0)
      camera.position.set(x, y, z)
      camera.lookAt(tx, ty, tz)
      camera.rotateZ(roll)
      camera.fov = fov
      project()
    }
    const go = g.tick.bind(g)
    g.tick = () => {}
    window.compose = async ({
      course,
      car,
      pose,
      other,
      eye,
      t = 1.53,
      night = 0,
      sun = -0.078,
      high = 0.231,
      wet = 0.88,
      sky,
      beads = 0.46,
    }) => {
      cam = undefined
      g.select(car)
      g.route(course)
      g.start(false)
      g.tour.found = new Set([0, 1, 2, 3, 4, 5, 6, 7])
      g.time = g.crowd.time = g.timer = t
      if (sky) {
        const { track } = g.circuit
        const frame = track.approach
        g.circuit.place(c, -2, track.closed ? 0 : track.entry - 0.03)
        c.vx = 60 * frame.sin
        c.vz = -60 * frame.cos
        if (!track.candy && !track.railroad) {
          const from = frame.point(eye[0], eye[2]),
            target = frame.point(eye[3], eye[5])
          eye = [from.x, eye[1], from.z, target.x, eye[4], target.z, eye[6], eye[7]]
          sun += frame.heading
        }
        go({ turn: 0, gas: 0, brake: 0, drift: false })
        const Ride = c.ride.constructor
        c.ride = new Ride(sky[0], sky[1], 0, g.circuit.track, sky[2])
        c.ride.pose(c)
      } else {
        c.place(...pose)
        // Give the upper tiers time to settle over the moving shoppers.
        if (course === mallId) {
          g.crowd.time -= 0.5
          for (let i = 0; i < 30; i++) g.crowd.tick(1 / 60, c, g.rival, false, () => {}, g.obstacles)
        }
        g.crowd.tick(1 / 60, c, g.rival, false, () => {}, g.obstacles)
      }
      g.rival.place(...(other || [300, 300, 0]))
      Object.assign(g.weather, {
        water: wet,
        cover: 0.09,
        beads,
        rain: 0,
        night,
        elevation: high,
        azimuth: sun,
      })
      cam = eye
      camera.updateProjectionMatrix()
      for (let i = 0; i < 3; i++) {
        renderer.info.reset()
        renderer._nodes.nodeFrame.update()
        frame(performance.now())
        await renderer.backend.device.queue.onSubmittedWorkDone()
        await new Promise(requestAnimationFrame)
      }
      return [c.x, c.elevation, c.z]
    }
  }, mallId)
  for (const s of shots) {
    if (process.env.SHOT && process.env.SHOT !== s.name) continue
    const xyz = await p.evaluate((s) => window.compose(s), s)
    const f = out + '/' + s.name + '.jpg'
    const jpg = await p.screenshot({ path: f, quality: 91 })
    console.log(
      f,
      xyz.map((x) => x.toFixed(1)),
      jpg.length,
    )
    assert.ok(jpg.length > 5500)
    assert.deepEqual(issues, [])
  }
} finally {
  await browser.close()
  await server?.close()
}
