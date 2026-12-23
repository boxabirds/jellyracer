// Run genuine laps across both level crossings and down the express line.
// The fixed-step race owns the clock even on a slow WebGPU adapter.
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { railroadId, turnLength, yard } from '../src/game/railroad.ts'
const out = process.env.OUT || '.work/peril/shots'
const touch = !!process.env.TOUCH
const times = []
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
try {
  for (const outside of process.env.LINE ? [process.env.LINE === 'road'] : [true, false]) {
    const name = outside ? 'road' : 'rail'
    const [width, height] = touch ? (outside ? [390, 844] : [844, 390]) : [1280, 720]
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    const issues = []
    page.setDefaultTimeout(60000)
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) issues.push(m.text().slice(0, 600))
    })
    page.on('pageerror', (e) => issues.push(e.message))
    const url = new URL('/?map=railroad&view=city&rounds=1', process.env.URL || 'http://127.0.0.1:5173/')
    await page.goto(url.href)
    await page.waitForFunction(() => window.game && document.querySelector('#boot').hidden)
    const shot = async (label) => {
      await page.screenshot({ path: out + '/' + name + '-' + label + '.jpg', quality: 92 })
      assert.deepEqual(issues, [])
    }
    await shot('atlas')
    await page.selectOption('#atlasPace', 'Cruise')
    await page.evaluate((outside) => {
      game.weather.preset = outside ? 1 : 2
      game.weather.night = +!outside
      game.select(0)
      game.frame = (input) => {
        window.buttons = input
      }
    }, outside)
    await page.click('#atlasRace')
    await page.waitForFunction(() => game.mode === 'countdown')
    assert.equal(await page.evaluate(() => game.course), railroadId)
    // The station sits far above the quay. Check the actual support faces
    // spanning each ramp against the road the player drives on.
    const footings = await page.evaluate(() => {
      const track = game.circuit.track
      const { approach } = track
      const {
        attributes: { position: p },
        index,
      } = stage.scene.getObjectByName('railroad').getObjectByName('Ramp islands').geometry
      return ['entry', 'exit'].map((side) => {
        const { x, z } = approach.toLocal(approach[side])
        let highest = -Infinity
        for (let i = 0; i < (index?.count ?? p.count); i += 3) {
          const face = [i, i + 1, i + 2].map((j) => index?.getX(j) ?? j)
          const across = face.map((v) => p.getX(v) - x)
          // Leave the illuminated edge rails and no-entry signs outside the usable 15 m.
          if (Math.min(...across) > 7.5 || Math.max(...across) < -7.5) continue
          for (const v of face) {
            const d = z - p.getZ(v)
            const road = track.at(side === 'entry' ? track.entry + d : track.exit - d)
            highest = Math.max(highest, p.getY(v) - road.pos.y)
          }
        }
        return { side, highest }
      })
    })
    for (const { side, highest } of footings) {
      assert.ok(
        Number.isFinite(highest) && highest < 0,
        `Railroad ${side} support relative to deck: ${highest} m`,
      )
    }
    // Check the actual rendered triangles, including the distant mesh.
    // An upright lip can clip a coach even if the centreline is flat.
    if (outside) {
      const clearance = await page.evaluate(({ east, west, z, y }) => {
        const district = stage.scene.getObjectByName('railroad')
        district.updateMatrixWorld(true)
        let inside = 0,
          asphalt = 0,
          highest = -Infinity
        district.traverse((mesh) => {
          if (mesh.name !== 'Ribbon roadway' && !mesh.userData.far) return
          const {
            attributes: { position: p },
            index,
          } = mesh.geometry
          const m = mesh.matrixWorld.elements
          const south = (i) => p.getX(i) * m[2] + p.getY(i) * m[6] + p.getZ(i) * m[10] + m[14] - z
          // Clip each triangle edge to the union of the two loading
          // gauges. A high vertex of an underside triangle may be metres
          // outside the corridor even when the triangle intersects it.
          const half = 4.6
          const edge = (a, b, u, v) => {
            const h = p.getY(a) - y
            if (Math.abs(u) <= half) highest = Math.max(highest, h)
            for (const cut of [-half, half]) {
              if ((u - cut) * (v - cut) >= 0) continue
              highest = Math.max(highest, h + ((p.getY(b) - p.getY(a)) * (cut - u)) / (v - u))
            }
          }
          for (let i = 0; i < index.count; i += 3) {
            const a = index.getX(i),
              b = index.getX(i + 1),
              c = index.getX(i + 2)
            const u = south(a),
              v = south(b),
              w = south(c)
            if (Math.min(u, v, w) > half || Math.max(u, v, w) < -half) continue
            inside++
            const x = p.getX(a) * m[0] + p.getY(a) * m[4] + p.getZ(a) * m[8] + m[12]
            if (x > west + 11 && x < east - 11) asphalt++
            edge(a, b, u, v)
            edge(b, c, v, w)
            edge(c, a, w, u)
          }
        })
        return { inside, highest, asphalt }
      }, yard)
      console.log('Train clearance', clearance)
      assert.ok(clearance.inside > 0 && clearance.highest <= 0.039)
      assert.equal(clearance.asphalt, 0)
      // Both city bridges must clear even the simplified, distant mesh.
      // Test triangle spans so that a roof wider than the road cannot hide
      // between two widely spaced samples.
      const blocked = await page.evaluate(() => {
        const { entry, exit } = game.circuit.track.approach
        const result = []
        for (const name of ['West waterfront', 'City panorama']) {
          const {
            attributes: { position: p },
            index,
          } = stage.scene.getObjectByName(name).geometry
          for (let i = 0; i < (index?.count ?? p.count); i += 3) {
            const a = index?.getX(i) ?? i,
              b = index?.getX(i + 1) ?? i + 1,
              c = index?.getX(i + 2) ?? i + 2
            const x = Math.min(p.getX(a), p.getX(b), p.getX(c))
            if (x > entry.x || x < -655) continue
            // The quay below the elevated span stays underwater or at dock level.
            const top = Math.max(p.getY(a), p.getY(b), p.getY(c))
            if (top < (x < -458 ? 3 : 0.05)) continue
            for (const { z } of [entry, exit]) {
              if (
                Math.min(p.getZ(a), p.getZ(b), p.getZ(c)) > z + 9.4 ||
                Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) < z - 9.4
              )
                continue
              result.push({ name, x, z, top })
              break
            }
            if (result.length >= 3) return result
          }
        }
        return result
      })
      assert.deepEqual(blocked, [])
    }
    const { start, end, gateCount, bridge, descent, home, finish } = await page.evaluate(async (outside) => {
      const renderer = stage.renderer,
        frame = renderer.getAnimationLoop()
      await renderer.setAnimationLoop(null)
      stage.motionBlur = false
      const pilot = new game.pilot.constructor(game.circuit)
      const plan = { outside, straight: 61, braking: 8, line: 0, evading: false }
      const events = game.onEvent
      const hits = []
      const rewards = new Set()
      let minCrossingSpeed = Infinity
      let took,
        respawns = 0
      game.onEvent = (event, strength, source, other) => {
        if (event === 'pickup' && source === car && car.ride?.outside) rewards.add(strength)
        if (event === 'train' && source === car) hits.push(Math.round(game.lap.s))
        if (event === 'reset') respawns++
        events(event, strength, source, other)
      }
      const fork = game.circuit.track.fork
      const east = game.circuit.track.at(fork.start).pos.x
      window.advance = async (s) => {
        let n = 0
        while (
          game.mode !== 'results' &&
          (s === 'turn' ? car.x > east - 4 : (s > 0 && game.mode === 'countdown') || game.lap.s < s)
        ) {
          if (++n > 33000) throw Error('Stalled at ' + game.lap.s)
          plan.railTime = game.railTime
          const input =
            game.mode === 'race'
              ? pilot.drive(car, game.rival, game.weather.water, 0.93, 1 / 120, plan)
              : { gas: 0, brake: 0, turn: 0, drift: false }
          if (car.ride?.air) input.turn = 0
          game.tick(input)
          if (car.ride && car.ride.s >= fork.start - 40 && car.ride.s <= fork.start + 28) {
            minCrossingSpeed = Math.min(minCrossingSpeed, car.groundSpeed)
          }
          if (car.ride && !car.ride.air && car.ride.s > fork.start + 115 && car.ride.s < fork.end - 100)
            took = car.ride.outside
        }
        if (game.mode !== 'results') events('reset', 1)
        for (let i = 0; i < 4; i++) {
          renderer.info.reset()
          renderer._nodes.nodeFrame.update()
          frame(5000 + game.time * 1000 + i * 16.667)
          await renderer.backend.device.queue.onSubmittedWorkDone()
          await new Promise(requestAnimationFrame)
        }
        return {
          s: Math.round(game.lap.s),
          time: +game.timer.toFixed(2),
          x: Math.round(car.x),
          z: Math.round(car.z),
          took,
          minCrossingSpeed,
          rewards: [...rewards].sort(),
          hits,
          respawns,
          mode: game.mode,
          section: car.ride?.point.section.name,
          instruction: document.querySelector('#nextTurn').innerText.replaceAll('\n', ' '),
          heading: car.heading,
          speed: car.speed,
          roster: game.drivers.map((c) => [Math.round(c.x), Math.round(c.z)]),
          passed: game.lap.passed,
          won: game.lap.finish > 0,
        }
      }
      return {
        start: fork.start,
        end: fork.end,
        bridge: game.circuit.track.entry,
        descent: game.circuit.track.exit,
        home: game.circuit.track.cityExit,
        finish: game.circuit.length,
        gateCount: game.circuit.gates.length,
      }
    }, outside)
    const drive = async (s, label) => {
      const sample = await page.evaluate((s) => window.advance(s), s)
      await shot(label)
      console.log(label, sample.s, sample.x, sample.z, sample.time, sample.instruction, sample.hits)
      return sample
    }
    const line = await drive(0, 'start')
    assert.ok(line.z > 415 && line.z < 425 && Math.abs(line.x + 190) < 1)
    await drive(87, 'grid')
    await drive(bridge - 40, 'bridge-entry')
    await drive(bridge + 14, 'bridge-climb')
    await drive(bridge + 201, 'hill')
    const fork = await drive(start - 129, 'choice')
    assert.match(fork.instruction, /Power-ups.*Rails/i)
    assert.doesNotMatch(fork.instruction, /stop/i)
    if (outside) {
      const crossing = await drive(start + 1.65, 'east')
      assert.ok(crossing.speed > 30 && Math.abs(crossing.z - yard.z) < 2)
      await drive(start + 8, 'first-bottle')
    } else {
      const approach = await drive(start - 29, 'approach')
      await drive(start - 1, 'crossing')
      const turn = await drive('turn', 'turn')
      assert.ok(Math.abs(turn.z - yard.z) <= yard.crossingHalf)
      const tracks = await drive(start + turnLength + 8, 'east')
      assert.ok(tracks.minCrossingSpeed > 1)
      assert.ok(Math.abs(Math.cos(tracks.heading - approach.heading)) < 0.15)
      assert.ok(Math.abs(tracks.z - yard.z) < 4)
    }
    const chosen = await drive(start + 125, 'entry')
    assert.equal(chosen.took, outside)
    await drive(start + 177, 'train')
    await drive(start + 352, 'middle')
    await drive(end - (outside ? 2 : 45), 'west')
    if (!outside) await drive(end - turnLength / 2, 'exit')
    const merge = await drive(home - 142, 'merge')
    assert.match(merge.instruction, /CITY FINISH/i)
    await drive(home + 280, 'summit')
    await drive(descent - 40, 'bridge-return')
    await drive(finish - 460, 'return')
    const results = await drive(finish + 1, 'finish')
    assert.ok(Math.abs(results.x - line.x) < 2 && Math.abs(results.z - line.z) < 10)
    console.log(results)
    assert.deepEqual(results.rewards, outside ? [0, 1, 2, 3] : [])
    assert.equal(results.mode, 'results')
    assert.ok(results.won)
    assert.equal(results.passed, gateCount)
    times.push(results.time)
    await page.close()
  }
  if (times.length === 2) assert.ok(times[1] < times[0])
} finally {
  await browser.close()
}
