import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game/game.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Circuit, courseKm } from '../src/game/circuit.ts'
import { attach, recoverSky } from '../src/game/ride.ts'
import { railroadId, services, nextTrain, trainAt, yard, yardSound } from '../src/game/railroad.ts'
import { railroadTrack as track, stationEntry, stationExit } from '../src/game/skyway.ts'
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
