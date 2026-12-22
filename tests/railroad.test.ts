import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game/game.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Circuit, courseKm } from '../src/game/circuit.ts'
import { PowerField } from '../src/game/powers.ts'
import { touches } from '../src/game/pickups.ts'
import { attach, recoverSky } from '../src/game/ride.ts'
import {
  junctionZ,
  railEdge,
  railroadId,
  services,
  nextTrain,
  trainAt,
  yard,
  yardSound,
} from '../src/game/railroad.ts'
import { onTrack, railroadTrack as track, stationEntry, stationExit } from '../src/game/skyway.ts'
import { advanceStation, roadMetres } from '../src/game/candy.ts'
const f = track.fork!
const outside = (metres: number) => advanceStation(f, f.start, metres, true)

test('The station loop is 4 km by road or 2 km on the tracks, with the same mandatory gates', () => {
  const c = new Circuit(railroadId)
  assert.ok(Math.abs(c.length - 2000) < 0.01)
  assert.equal(courseKm(c.length, 5, f.rail!.extra), '10.00–20.00 km')
  assert.ok(c.gates.every((p) => p.s < f.start || p.s > f.end))
  for (const [wide, total] of [
    [false, 2000],
    [true, 4000],
  ] as const) {
    let length = 0
    let last = track.at(0)
    for (let s = 0.25; s < track.length + 0.25; s += 0.25) {
      const p = track.at(s, wide)
      const ds = Math.hypot(p.pos.x - last.pos.x, p.pos.z - last.pos.z)
      assert.ok(ds < 1.1)
      length += ds
      last = p
    }
    assert.ok(Math.abs(length - total) < 0.1)
    assert.ok(Math.abs(length - roadMetres(f, c.length, wide)) < 0.1)
  }
})
test('All four Y junctions share a level seam until there is space for two kerbs', () => {
  const home = track.exit - (yard.grid - junctionZ)
  for (const [r, corner, sign, straight, join] of [
    [yard.turnout, f.start, 1, track, f.start],
    [yard.turnout, f.end, -1, track, f.end],
    [yard.north, track.cityExit, 1, stationExit, 0],
    [yard.north, home, -1, stationEntry, stationEntry.exit],
  ] as const) {
    for (let d = 0; d < 2 * Math.sqrt(r * 8.87); d += 0.25) {
      const a = corner + sign * 2 * r * Math.atan(d / (2 * r))
      const b = advanceStation(straight.fork, join, sign * d, true)
      const left = railEdge(track, a, false, -1)
      const right = railEdge(straight, b, true, 1)
      assert.equal(left.rise + right.rise, 0)
      const p = onTrack(track.at(a), -left.width)
      const q = onTrack(straight.at(b, true), right.width)
      assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.001)
      assert.ok(Math.abs(p.y - yard.y) + Math.abs(q.y - yard.y) < 0.00001)
    }
  }
})

test('The wheels stay level on both edges crossing the tracks and joining the express line', () => {
  const car = new Car(cars[0])
  for (const side of [-1, 1]) {
    for (const [joint, sign] of [
      [f.start, 1],
      [f.end, -1],
    ]) {
      for (let dz = -5; dz <= 5; dz += 0.25) {
        const at = advanceStation(f, joint, sign * (yard.turnout + dz), true)
        const ride = attach(car, at, side * 7.2, 50, track, true)
        assert.equal(ride.height, yard.y)
      }
      const curve = joint + sign * ((yard.turnout * Math.PI) / 2 - 40)
      const ride = attach(car, curve, side * 7.2, 50, track)
      if (side < 0) assert.equal(ride.height, yard.y)
      else assert.ok(ride.height > yard.y)
    }
  }
})

test('A slide across either split preserves travel and clears the flush crossing without a kerb strike', () => {
  const car = new Car(cars[1])
  for (const [joint, sign] of [
    [f.start, 1],
    [f.end, -1],
  ]) {
    const ride = attach(car, advanceStation(f, joint, sign * 57, true), 7.15, 40, track, true)
    const { x, z } = car
    ride.drive(car, neutral(), 0, 1, STEP)
    assert.ok(!ride.outside)
    assert.ok(Math.abs(Math.hypot(car.x - x, car.z - z) - 40 * STEP) < 0.005)
    const crossing = attach(car, advanceStation(f, joint, sign * yard.turnout, true), 7, 43, track, true)
    crossing.u = 8.2
    crossing.du = 6
    crossing.drive(car, neutral(), 0, 1, STEP)
    assert.equal(crossing.impact, 0)
    assert.ok(crossing.v > 42)
  }
})

test('The harbour stocks all four powers every lap, exclusively on the long road', () => {
  const c = new Circuit(railroadId)
  const car = new Car(cars[0])
  for (const [pace, count] of [32, 24, 16].entries()) {
    const field = new PowerField(c, pace)
    const items = field.items.filter((p) => p.outside)
    assert.equal(items.length, count)
    assert.ok(field.items.every((p) => p.outside || p.s < f.start || p.s > f.end))
    assert.deepEqual(field.kit.stock, [0, 0, 0, 0])
    let prev = f.start
    const byKind = [0, 0, 0, 0]
    for (const item of items) {
      byKind[item.kind]++
      const at = roadMetres(f, item.s, true)
      assert.ok(at - prev > 70 && at - prev < 175)
      prev = at
      assert.ok(Math.abs(item.z - yard.z) > 32)
      attach(car, item.s, item.u, 60, track)
      assert.equal(field.pickup(car, false), undefined)
      assert.ok(!touches(item, car.x, car.z, item.s, item.u, true))
      attach(car, advanceStation(f, item.s, -4, true), item.u, 60, track, true)
      assert.equal(field.pickup(car, false), undefined)
      attach(car, item.s, 0, 60, track, true)
      assert.equal(field.pickup(car, false), item)
      assert.equal(field.kit.stock[item.kind], 1)
      field.kit.stock[item.kind]--
      assert.equal(field.pickup(car, false), undefined)
    }
    assert.ok(roadMetres(f, f.end, true) - prev < 80)
    assert.deepEqual(byKind, [count / 4, count / 4, count / 4, count / 4])
    field.nextLap()
    assert.equal(field.pickup(car, false), items.at(-1))
    const rival = field.rival(car).kit
    assert.equal(field.pickup(car, false, rival), items.at(-1))
  }
})

test('Entering the long road spends one tick of distance, even across the station scale change', () => {
  for (const speed of [28, 69, 118]) {
    const car = new Car(cars[1])
    const ride = attach(car, f.start - 0.05, 0, speed, track)
    const z = car.z
    ride.drive(car, neutral(), 0, 1, STEP)
    assert.ok(ride.outside)
    assert.ok(Math.abs(car.z - z - ride.v * STEP) < 0.003)
  }
})

test('Both crossings and the shortcut react to the actual carriages and recover on a valid road', () => {
  for (const [s, wide] of [
    [outside(120), true],
    [f.end - (outside(120) - f.start), true],
    [(f.start + f.end) / 2, false],
  ] as const) {
    const car = new Car(cars[1])
    const r = attach(car, s, 0, 59, track, wide)
    const t = (car.x - trainAt(0, 0).x) / services[0].speed
    assert.ok(nextTrain(car.x, t) < 0)
    assert.ok(yardSound(car.x, car.z, yard.y, car.heading, t)!.volume > 0)
    assert.equal(r.train(car, t), true)
    assert.ok(r.air && r.air.cause === 'train' && r.air.velocity.y > 8)
    let done = false
    for (let i = 0; i < 1200 && !done; i++) done = r.fall(car, STEP)
    assert.ok(done && r.air.bounces > 0)
    recoverSky(car)
    assert.ok(car.ride && !car.ride.air && car.ride.outside === wide)
    assert.ok(car.ride.s < s && car.ride.v > 0)
  }
})
test('Crossing the station line preserves speed and defers the win until the fifth lap', () => {
  const g = new Game()
  g.route(railroadId)
  g.rounds = 5
  g.start(true)
  g.mode = 'race'
  const c = g.player
  for (let i = 1; i <= 5; i++) {
    for (const gate of g.circuit.gates) {
      attach(c, gate.s - 0.05, 0, 38, track)
      g.tick(neutral())
    }
    assert.equal(g.lap.passed, 5 * i)
    if (i < 5) {
      assert.ok(c.ride && c.ride.s < 1 && c.ride.v > 36)
      assert.ok(!g.lap.finish && g.racing)
    }
  }
  assert.ok(g.lap.finish > 0 && g.wonGame)
})
test('Free roam keeps both city spurs and the station in one connected drive', () => {
  const g = new Game()
  g.start(false)
  const car = g.player
  for (const [road, s, to] of [
    [stationEntry, stationEntry.exit, track],
    [track, track.cityExit, stationExit],
    [stationExit, stationExit.exit, undefined],
  ] as const) {
    attach(car, s - 0.01, 0, 40, road)
    const { x, z } = car
    g.tick(neutral())
    assert.ok(car.ride?.track === to)
    assert.ok(Math.abs(car.speed - 40) < 1 && Math.hypot(car.x - x, car.z - z) < 0.5)
  }
})
