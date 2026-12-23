import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three/webgpu'
import { Chase } from '../src/render/camera.ts'
import { cars } from '../src/game/cars.ts'
import { Game } from '../src/game/game.ts'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { attach, flightGravity } from '../src/game/ride.ts'
import { railRace, skyway, countryTrack, alpineTrack, trackId } from '../src/game/skyway.ts'
import { Duel } from '../src/net/duel.ts'
import type { Pose, Room } from '../src/net/protocol.ts'

const signal = railRace.sections.find((s) => s.name === 'Signal Bridge')!
const launch = signal.end - 115
const close = (x: number, y: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(x - y) < tolerance, x + ' ≠ ' + y)

test('The same rise holds a slow car and launches a fast one in every chassis', () => {
  for (const spec of cars) {
    for (const speed of [39, 112]) {
      const car = new Car(spec)
      const r = attach(car, launch, 0, speed, railRace)
      if (speed > 90) car.nitro = 1
      let peak = 0,
        flight = 0,
        landed = false
      for (let i = 0; i < 7 / STEP; ++i) {
        const airborne = !!r.crest
        r.drive(car, neutral(), 0, 0, STEP)
        if (r.crest) {
          flight += STEP
          peak = Math.max(peak, r.lift)
          assert.equal(r.normal, 0)
          assert.ok(car.loads.every((load) => load === 0))
        }
        if (airborne && !r.crest) {
          assert.ok(r.impact > 0.25 && car.heaveV < 0 && r.lift === 0)
          landed = true
          break
        }
        if (r.s > signal.end + 5 && !r.crest) break
      }
      if (speed === 39) assert.equal(peak, 0)
      else assert.ok(landed && peak > 0.3 && flight > 0.4, spec.name + ' lift ' + peak)
    }
  }
})

test('Glue holds a boosted car onto a crest and a slow car onto an inverted loop until it expires or is overridden', () => {
  const loop = skyway.sections.find((p) => p.kind === 'loop')!
  for (const spec of cars) {
    const car = new Car(spec)
    const r = attach(car, launch, 0, 125, railRace)
    car.nitro = 1
    car.glue = 5
    for (let i = 0; i < 2 / STEP && r.s < signal.end; ++i) {
      r.drive(car, neutral(), 1, 2, STEP)
      assert.ok(!r.jump && !r.air && r.normal > 0)
    }
    assert.ok(r.s >= signal.end)
    for (const effect of [{ glue: 0 }, { oil: 1 }, { frozen: 1 }]) {
      const car = new Car(spec)
      const r = attach(car, (loop.start + loop.end) / 2, 0, 4, skyway)
      car.glue = 5
      r.drive(car, neutral(), 1, 2, STEP)
      assert.ok(!r.air && !r.jump && r.normal > 0 && r.point.up.y < 0)
      Object.assign(car, effect)
      r.drive(car, neutral(), 1, 2, STEP)
      assert.equal(car.ride?.air?.cause, 'slow')
    }
  }
})

test('Crest jumps follow world momentum and gravity without midair braking or steering', () => {
  const car = new Car(cars[0])
  const r = attach(car, launch, 0, 116, railRace)
  car.nitro = 1
  for (let i = 0; i < 120 && !r.crest; i++) r.drive(car, neutral(), 0, 0, STEP)
  assert.ok(r.crest)
  const { x, y, z } = r.pos,
    { x: vx, y: vy, z: vz } = r.crest
  const t = STEP * 48,
    a = flightGravity(vx, vz, car.spec.mass)
  assert.ok(a >= 9.81)
  for (let i = 0; i < 48; i++) r.drive(car, { turn: 1, brake: 1, gas: 0, drift: true }, 1, 0, STEP)
  assert.ok(r.crest)
  close(car.x, x + vx * t)
  close(car.z, z + vz * t)
  close(r.height, y + vy * t - 0.5 * a * t * t)
  close(r.vertical, vy - a * t)
  assert.ok(car.wheelY.every((h) => h < -0.04))
})

test('Airborne cars reach their landing before switching to the street solver', () => {
  const g = new Game()
  g.route(trackId(railRace))
  g.start(true)
  g.mode = 'race'
  g.lap.next = railRace.gates.indexOf(railRace.exit)
  const s = railRace.sections.find((p) => p.name === 'Sakura return')!.start + 2
  const r = attach(g.player, s, 0, 135, railRace)
  let over = false
  for (let i = 0; i < 5 / STEP && g.player.ride; ++i) {
    const before = g.player.elevation
    g.player.nitro = 1
    g.tick(neutral())
    assert.ok(Math.abs(g.player.elevation - before) < 1)
    if (r.s >= railRace.exit && r.crest) over = true
  }
  assert.ok(over && !r.crest && !g.player.ride && g.lap.next === 5)
})

test('Sakura Return eases the camera through touchdown and back onto the street', () => {
  const s = railRace.sections.find((p) => p.name === 'Sakura return')!.start + 2
  for (const speed of [71, 135]) {
    const g = new Game()
    g.route(trackId(railRace))
    g.start(true)
    g.mode = 'race'
    g.lap.next = railRace.gates.indexOf(railRace.exit)
    const r = attach(g.player, s, 0, speed, railRace)
    g.player.nitro = +(speed > 91)
    const views = [0, 1, 2].map((view) => {
      const chase = new Chase(new PerspectiveCamera(60, 16 / 9, 0.1, 1400))
      chase.view = view
      chase.step(g.player, STEP, true)
      return { chase, q: chase.cam.quaternion.clone() }
    })
    let peak = 0
    for (let i = 0; i < 5 / STEP && g.player.ride; i++) {
      g.tick(neutral())
      peak = Math.max(peak, r.lift)
      for (const { chase, q } of views) {
        const fov = chase.cam.fov
        chase.step(g.player, STEP)
        assert.ok(q.angleTo(chase.cam.quaternion) < 0.035)
        assert.ok(Math.abs(fov - chase.cam.fov) < 0.45)
        q.copy(chase.cam.quaternion)
      }
    }
    assert.ok(peak > 4 && !r.crest && !g.player.ride)
  }
})

test('Fast cars on rural bridges jump and touch down, and a tunnel roof contains a dive', () => {
  for (const track of [countryTrack, alpineTrack, skyway]) {
    const car = new Car(cars[0])
    const s =
      track === skyway ? track.sections.find((p) => p.name === 'Subway dive')!.start + 2 : track.entry + 94
    const r = attach(car, s, 0, 119, track)
    car.nitro = 1
    let peak = 0
    for (let i = 0; i < 6 / STEP; i++) {
      r.drive(car, neutral(), 0, 0, STEP)
      peak = Math.max(peak, r.lift)
      if (peak && !r.crest) break
    }
    assert.ok(!r.jump && !r.air && peak > 0.3, track.variant + ' peak ' + peak)
    if (track === skyway) assert.ok(peak < 10.8)
  }
})

test('A delayed peer sees the same airborne car and the suspension landing', () => {
  const g = new Game()
  g.route(trackId(railRace))
  const room: Room = {
    players: [null, null],
    course: trackId(railRace),
    weather: 0,
    lighting: 1,
    pace: 0,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const poses: Pose[] = []
  const link = new Duel(
    0,
    room,
    () => 30050,
    (p) => poses.push(p),
    () => {},
  )
  const car = g.player
  const r = attach(car, launch, 0, 116, railRace)
  car.nitro = 1
  for (let i = 0; i < 180 && r.lift < 0.35; i++) r.drive(car, neutral(), 0, 0, STEP)
  assert.ok(r.crest)
  link.publish(car, g.lap, neutral(), true)
  assert.equal(poses[0][23], 4)
  link.receive(poses[0], 30000)
  g.rival.spec = car.spec
  link.predict(g.rival, g.aiLap, 0, STEP, false)
  for (let i = 0; i < 6; i++) r.drive(car, neutral(), 0, 0, STEP)
  close(g.rival.elevation, car.elevation, 0.004)
  close(g.rival.x, car.x, 0.004)
  close(g.rival.z, car.z, 0.004)
  for (let i = 0; i < 300 && r.crest; i++) r.drive(car, neutral(), 0, 0, STEP)
  link.publish(car, g.lap, neutral(), true)
  link.receive(poses[1], 30050)
  link.predict(g.rival, g.aiLap, 0, STEP, false)
  assert.ok(!g.rival.ride?.jump && !g.rival.ride?.crest)
})
