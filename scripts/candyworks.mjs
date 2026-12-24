// Drive the real city joints and both conveyors with WebGPU validation on.
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { candyId } from '../src/game/candy.ts'
import { candyTrack as track } from '../src/game/skyway.ts'
const out = process.env.OUT || 'captures/candyworks'
const touch = process.env.TOUCH === '1'
const cockpit = process.env.COCKPIT === '1'
const difficulty = process.env.DIFFICULTY || 'Cruise'
const software = process.env.SWIFTSHADER === '1'
const sweep = process.env.SWEEP === '1'
// A digital turn from the middle of the 28 m straight lasts about
// 0.7 seconds at lift speed. Holding it from the bend reaches the lip.
const steerAt = track.fork.start - 14
const only =
  process.env.ONLY || (software ? 'works,doors,entry,choice,vat,belt,wrapLine,outfeed,dispatch,taffy' : '')
mkdirSync(out, { recursive: true })
const browser = await launchBrowser(
  software ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] : [],
)
try {
  for (const outside of process.env.LINE ? [process.env.LINE === 'mint'] : [false, true]) {
    const name = outside ? 'mint' : 'pink'
    const [w, h] = touch ? (outside ? [390, 844] : [844, 390]) : software ? [640, 384] : [1360, 800]
    const page = await browser.newPage({
      viewport: { width: Number(process.env.W || w), height: Number(process.env.H || h) },
      hasTouch: touch,
      isMobile: touch,
    })
    if (software) page.setDefaultTimeout(180000)
    const errors = []
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 321))
    })
    page.on('pageerror', (e) => errors.push(e.message))
    const url = new URL('/?map=candyworks&view=city&rounds=1', process.env.URL || 'http://127.0.0.1:5173/')
    await page.goto(url.href)
    await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
    if (software)
      assert.equal(
        await page.evaluate(() => stage.renderer.backend.device.adapterInfo.architecture),
        'swiftshader',
      )
    await page.selectOption('#atlasPace', difficulty)
    await page.evaluate(
      ({ light, rain }) => {
        game.weather.lighting = light
        game.weather.preset = rain
        game.weather.night = +(light === 1)
        game.select(0)
        game.frame = (input) => {
          window.buttons = input
        }
      },
      { light: Number(process.env.LIGHT || (outside ? 1 : 3)), rain: Number(process.env.RAIN || 1) },
    )
    await page.click('#atlasRace')
    await page.waitForFunction(() => game.mode === 'countdown')
    assert.equal(await page.evaluate(() => game.course), candyId)
    assert.equal(await page.evaluate(() => game.difficulty), ['Cruise', 'Sport', 'Pro'].indexOf(difficulty))
    await page.waitForFunction(() => document.getElementById('district').textContent === 'Sugar Pier')
    const grid = await page.evaluate(() => game.drivers.map((c) => [c.x, c.z, c.heading]))
    assert.equal(grid.length, 4)
    for (const [x, z, heading] of grid) {
      assert.ok(Math.abs(x - 300) < 1 && Math.abs(z - 420) < 8 && Math.abs(heading - Math.PI / 2) < 0.01)
    }
    if (cockpit) {
      if (touch) await page.tap('#changeView')
      else await page.keyboard.press('Tab')
      await page.waitForSelector('#hud.cockpit')
    }
    await page.evaluate(
      async ({ software, sweep, steerAt }) => {
        const renderer = stage.renderer
        const frame = renderer.getAnimationLoop()
        await renderer.setAnimationLoop(null)
        stage.motionBlur = sweep
        // Inspect the resolved scene before bloom. A single out-of-range
        // pixel can spread across the frame without any GPU validation error.
        window.checkRadiance = async () => {
          const sceneTarget = stage.sceneTarget
          const { width, height } = sceneTarget
          const pixels = await renderer.readRenderTargetPixelsAsync(sceneTarget, 0, 0, width, height)
          if (pixels.BYTES_PER_ELEMENT !== 2) throw Error('Expected RGBA16F scene colour')
          // Magnitudes above 32 include infinity and NaN in half precision.
          // The brightest sunlight and brake lights in this scene stay below 26.
          const values = new Uint16Array(pixels.buffer, pixels.byteOffset, pixels.length)
          const stride = Math.ceil(width / 32) * 128
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width * 4; x++) {
              const bits = values[y * stride + x]
              if ((bits & 0x7fff) > 0x5000) {
                const pixel = `${Math.floor(x / 4)}, ${y}`
                const where = `${Math.round(game.lap.s)} m`
                throw Error(
                  `Invalid HDR channel ${x % 4} at (${pixel}) near ${where} (0x${bits.toString(16)})`,
                )
              }
            }
        }
        const pilot = new game.pilot.constructor(game.circuit)
        const coast = { gas: 0, brake: 0, turn: 0, drift: false }
        const events = game.onEvent
        const resets = [],
          paths = {}
        game.onEvent = (name, ...args) => {
          if (name === 'reset') resets.push(Math.round(game.lap.s))
          events(name, ...args)
        }
        const fork = game.circuit.track.fork
        const [[door, exit]] = game.circuit.track.covers
        let steps = 0,
          frames = 0
        window.sample = () => {
          frame(game.time * 1000 + 4499)
          return window.buttons
        }
        window.runCandy = async (s) => {
          let ticks = 0
          while (game.mode !== 'results' && (game.mode === 'countdown' || game.lap.s < s)) {
            if (++ticks > 22000) throw Error('Stuck at ' + game.lap.s)
            let controls =
              game.mode === 'race' ? pilot.drive(car, game.rival, game.weather.water, 0.97) : coast
            if (car.ride && car.ride.s > fork.start - 82 && car.ride.s < fork.start + 5) {
              // Approach the centre, then steer using the actual held inputs.
              if (car.ride.s >= steerAt) controls = window.buttons
              else controls.turn = Math.max(-1, Math.min(1, -car.ride.u * 0.21 - 0.14 * car.ride.du))
            }
            game.tick(controls)
            // A distant ribbon can flicker through the doorway well before
            // choosing a lane. Scan the moving chase camera at 60 Hz.
            if (sweep && game.lap.s >= door - 230 && game.lap.s <= exit + 90 && ++steps % 2 === 0) {
              if (!frames) events('reset', 1)
              frame(game.time * 1000 + 4500)
              await window.checkRadiance()
              frames++
            }
            for (const [i, c] of game.drivers.entries())
              if (c.ride && c.ride.s > fork.belt + 20 && c.ride.s < fork.coast - 20) paths[i] = c.ride.belt
          }
          if (!sweep || !frames || game.lap.s > exit + 90) {
            if (game.mode !== 'results') events('reset', 1)
            for (let i = 0; i < (software ? 2 : 4); i++) {
              frame(game.time * 1000 + 4400 + i * 16.67)
              await renderer.backend.device.queue.onSubmittedWorkDone()
            }
          }
          return {
            frames,
            s: Math.round(game.lap.s),
            speed: Math.round(car.speed * 3.6),
            x: Math.round(car.x),
            z: Math.round(car.z),
            outside: car.ride?.outside,
            belt: car.ride?.belt,
            shelter: game.roof(car),
            rain: stage.light.weather.value.y,
            reverb: sound.tunnel,
            wiping: game.wipers.active,
            wet: game.wipers.film,
            planar: stage.planar,
            edges: stage.scene
              .getObjectByName('Candyworks')
              .children.filter((m) => m.visible && ['Sugar ribbon lights', 'Sugar kerb'].includes(m.name))
              .map((m) => m.name),
            paths,
            resets,
            mode: game.mode,
            gates: game.lap.next,
            finish: game.lap.finish,
          }
        }
      },
      { software, sweep, steerAt },
    )
    const steer = outside ? 'KeyA' : 'KeyD'
    const client = touch ? await page.context().newCDPSession(page) : null
    async function hold(active) {
      if (client) {
        const touchPoints = active
          ? await page.evaluate(
              (keys) =>
                keys.map((key, id) => {
                  const e = document.querySelector('[data-hold=' + key + ']')
                  const r = e.getBoundingClientRect()
                  const x = r.x + r.width / 2,
                    y = r.y + r.height / 2
                  if (!e.contains(document.elementFromPoint(x, y))) throw Error('Obstructed ' + key)
                  return { id, x, y }
                }),
              ['KeyW', steer],
            )
          : []
        await client.send('Input.dispatchTouchEvent', {
          type: active ? 'touchStart' : 'touchEnd',
          touchPoints,
        })
      } else {
        for (const key of ['KeyW', steer]) await page.keyboard[active ? 'down' : 'up'](key)
      }
      const { gas, turn } = await page.evaluate(() => window.sample())
      assert.equal(gas, Number(active))
      assert.equal(turn, active ? (outside ? -1 : 1) : 0)
    }
    let result
    const stations = {
      pier: 23,
      ramp: 89,
      climb: 166,
      bank: 284,
      straight: 424,
      under: 657,
      inlet: 761,
      channel: 838,
      works: 1260,
      doors: 1336,
      approach: 1350,
      entry: 1398,
      packing: 1444,
      sorting: 1525,
      storage: 1651,
      syrup: 1828,
      crossing: 1861,
      arm: 1877,
      lift: track.production.lift + 32,
      choice: track.fork.start - 52,
      split: steerAt,
      commit: track.fork.start + 5,
      lead: track.fork.belt - 60,
      mixer: track.fork.belt - 43,
      vat: track.fork.belt + 15,
      belt: track.fork.belt + 114,
      pour: track.fork.belt + 148,
      outer: track.fork.belt + 186,
      end: track.fork.coast - 16,
      wrapLine: track.fork.end - 92,
      outfeed: track.fork.end - 60,
      merge: track.fork.end - 33,
      dispatch: track.fork.end - 5,
      taffy: track.fork.end + 80,
      south: track.fork.end + 266,
      whip: track.fork.end + 475,
      esses: track.fork.end + 689,
      wrap: track.fork.end + 899,
      vista: track.fork.end + 1097,
      high: track.fork.end + 1278,
      overlook: track.fork.end + 1484,
      bay: track.fork.end + 1718,
      drop: track.fork.end + 2033,
      bend: track.fork.end + 2268,
      return: track.fork.end + 2446,
      street: track.fork.end + 2558,
      home: track.fork.end + 2718,
      finish: Math.ceil(track.length),
    }
    for (const [id, s] of Object.entries(stations)) {
      if (only && !only.split(',').includes(id) && !['split', 'commit', 'finish'].includes(id)) continue
      result = await page.evaluate((d) => window.runCandy(d), s)
      if ((s >= stations.works && s <= stations.taffy) || id === 'finish')
        await page.evaluate(() => window.checkRadiance())
      if (['bank', 'split', 'belt', 'taffy', 'vista'].includes(id)) {
        const expected = { Cruise: ['Sugar ribbon lights'], Sport: ['Sugar kerb'], Pro: [] }
        assert.deepEqual([...new Set(result.edges)], expected[difficulty])
      }
      if (s > track.covers[0][0] + 9 && s < track.covers[0][1] - 9) {
        assert.equal(result.shelter, 1)
        assert.equal(result.rain, 0)
        assert.ok(result.reverb > 0.5)
        assert.equal(result.planar, false)
        assert.equal(result.wiping, false)
      }
      if (['approach', 'taffy', 'wrap'].includes(id)) {
        assert.equal(result.shelter, 0)
        assert.equal(result.reverb, 0)
        assert.equal(result.planar, true)
        if (process.env.RAIN === '2') {
          assert.equal(result.wiping, difficulty !== 'Pro')
          assert.ok(result.rain > 0.5)
          if (id !== 'taffy') assert.ok(result.wet > 0.5)
        }
      }
      if (id === 'lift') assert.match(await page.textContent('#navigation'), /SUGAR LIFT/i)
      if (id === 'split') {
        assert.equal(await page.getAttribute('#navigation', 'data-belt'), 'fork')
        await hold(true)
      }
      console.log(
        name,
        id,
        result.s,
        result.speed,
        result.belt || 0,
        result.paths,
        sweep ? result.frames : '',
      )
      await page.screenshot({ path: out + '/' + name + '-' + id + '.jpg', quality: 92 })
      assert.deepEqual(errors, [])
      if (id !== 'finish') {
        assert.equal(result.mode, 'race', id)
        assert.ok(Math.abs(s - result.s) < 2, id)
      }
      if (id === 'commit') {
        assert.equal(await page.getAttribute('#navigation', 'data-belt'), name)
        assert.equal(result.outside, outside)
        await hold(false)
      }
      if (id === 'belt') assert.equal(result.outside, outside)
    }
    assert.equal(result.mode, 'results')
    if (sweep) assert.ok(result.frames > 600)
    assert.equal(result.gates, track.gates.length)
    assert.deepEqual(result.resets, [])
    assert.equal(result.paths[0], outside ? 9 : -6)
    const rivals = Object.values(result.paths).slice(1)
    assert.equal(rivals.length, 3)
    assert.ok(rivals.includes(9) && rivals.includes(-6))
    assert.ok(result.finish > 45)
    console.log(name, 'finished in', result.finish.toFixed(2), 's')
    if (!outside && !cockpit && !software) {
      // The simulated worker kept moving even when the render batches
      // dropped the character. Check the actual instances across a hit.
      await page.evaluate(async () => {
        game.startTag(false, true)
        game.mode = 'race'
        game.timer = 9
        const i = 54,
          worker = game.plant.worker(i, game.timer)
        const driver = game.player
        driver.place(worker.x - 2, worker.z, Math.PI / 2)
        driver.vx = driver.speed = 28
        game.plant.drive(driver, 0, game.timer, 1 / 120)
        game.onEvent('reset', 1)
        const batches = []
        stage.scene.traverse((m) => {
          if (m.geometry?.attributes.expression) batches.push(m)
        })
        for (let frame = 0; frame <= 30; frame++) {
          game.time += 1 / 60
          game.timer = 9 + frame / 60
          driver.x = worker.x - 2 + (frame * 28) / 60
          window.sample()
          const q = game.plant.worker(i, game.timer)
          const visible = new Set()
          for (const mesh of batches) {
            if (!mesh.visible) continue
            const m = mesh.instanceMatrix.array
            for (let k = 0; k < mesh.active; k++) {
              if (Math.hypot(m[k * 16 + 12] - q.x, m[k * 16 + 14] - q.z) > 0.002) continue
              if (mesh.geometry.attributes.syrup.getW(k) > 0.98)
                visible.add(mesh.name === 'Crew helmets' ? 'helmet' : 'body')
            }
          }
          if (visible.size !== 2) throw Error('Missing crew member or helmet at impact frame ' + frame)
          await stage.renderer.backend.device.queue.onSubmittedWorkDone()
        }
      })
      console.log('Worker and helmet stayed visible through impact')
      assert.deepEqual(errors, [])
    }
    await page.close()
  }
} finally {
  await browser.close()
}
