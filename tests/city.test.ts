import test from 'node:test'
import assert from 'node:assert/strict'
import { foundations, ObstacleField, wallDistance } from '../src/game/collision.ts'
import { plazas } from '../src/game/places.ts'
import { routeTo, stops, Tour } from '../src/game/tour.ts'
import { Weather } from '../src/game/weather.ts'
import { surface } from '../src/game/map.ts'
import { distance } from '../src/game/math.ts'
import { STEP, neutral } from '../src/game/physics.ts'
import { Game } from '../src/game/game.ts'

test('Open plazas have flat approaches, solid islands and usable drift circles', () => {
  const field = new ObstacleField(foundations)
  for (const { x, z, radius } of plazas) {
    assert.equal(field.clear(x, z, 1.05), false)
    assert.ok(Math.abs(wallDistance(x + 25, z, -1, 0, 42) - (25 - radius)) < 0.001)
    for (let j = 0; j < 36; j++) {
      const theta = (j * Math.PI) / 18
      const q = x + Math.sin(theta) * 26.6,
        p = z + Math.cos(theta) * 26.6
      assert.ok(field.clear(q, p, 1.05))
      assert.ok(Math.abs(surface(q, p)) < 0.013)
    }
  }
})

test('Every landmark connects to every other along drivable segments', () => {
  for (let j = 0; j < stops.length; j++)
    for (let i = 0; i < stops.length; i++) {
      if (j === i) continue
      const route = routeTo(stops[j], i)
      assert.ok(route.length >= 2)
      assert.equal(route.at(-1), stops[i])
      for (let k = 1; k < route.length; k++) {
        const a = route[k - 1],
          b = route[k],
          d = distance(a, b)
        if (d > 0.001) assert.equal(wallDistance(a.x, a.z, (b.x - a.x) / d, (b.z - a.z) / d, d, 1), d)
      }
    }
})

test('The companion sees fixtures across the edge of a spatial bucket when planning a wide turn', () => {
  const post = { x: 27.6, z: 0, r: 0.2, hw: 0.2, hd: 0.2 }
  const field = new ObstacleField([post])
  for (const x of [23.9, 24.1]) {
    assert.ok(!field.clear(x, 0, 4.6))
    assert.ok(field.clear(x, 0, 1.6))
  }
})

test('A late selection in heavy rain lets Mochi reverse and park beside Mint Station', () => {
  const scene = new Game()
  const pedal = neutral()
  scene.select(1)
  scene.route(1)
  scene.weather.preset = 2
  scene.start(false)
  for (let i = 0; i < 21.25 / STEP; i++) scene.tick(pedal)
  scene.tour.pick(2)
  let reversed = false
  for (let i = 0; i < 9 / STEP; i++) {
    scene.tick(pedal)
    if (scene.rival.gear < 0 && scene.rival.speed < -0.7) reversed = true
  }
  const gap = distance(scene.rival, stops[2])
  assert.ok(reversed && scene.companion.arrived)
  assert.ok(gap > 5 && gap < 9.5)
  assert.ok(Math.abs(scene.rival.speed) < 0.55)
  assert.equal(scene.tour.found.size, 0)
})

test('Mochi turns around without bumping a driver parked at the pickup', () => {
  const scene = new Game()
  const pedal = neutral()
  scene.start(false)
  scene.tour.pick(2)
  for (let i = 0; i < 36 / STEP && !scene.companion.arrived; i++) scene.tick(pedal)
  assert.ok(scene.companion.arrived)
  for (let i = 0; i < 2 / STEP; i++) scene.tick(pedal)
  const station = stops[2]
  scene.player.place(station.x, station.z, 0)
  let closest = Infinity
  for (let i = 0; i < 11 / STEP; i++) {
    scene.tick(pedal)
    closest = Math.min(closest, distance(scene.rival, scene.player))
  }
  assert.ok(closest > 3.35)
  assert.ok(distance(station, scene.player) < 0.1)
  assert.ok(distance(station, scene.rival) > 30)
})

test('Mochi waits clear of a star, cannot collect it and drives back after the pickup', () => {
  const scene = new Game()
  scene.start(false)
  scene.tour.pick(0)
  const pedal = neutral()
  for (let i = 0; i < 12 / STEP; i++) {
    const { x, z } = scene.rival
    scene.tick(pedal)
    assert.ok(distance({ x, z }, scene.rival) < 0.44)
  }
  const gap = distance(scene.rival, stops[0])
  assert.ok(scene.companion.arrived && gap > 5 && gap < 9)
  assert.equal(scene.tour.found.size, 0)
  scene.player.place(stops[0].x, stops[0].z, 0)
  for (let i = 0; i < 24; i++) scene.tick(pedal)
  assert.equal(scene.tour.found.size, 1)
  assert.ok(!scene.companion.active)
})

test('A new waypoint or a faster player releases the previous destination immediately', () => {
  const scene = new Game()
  const pedal = neutral()
  scene.start(false)
  scene.tour.pick(2)
  for (let i = 0; i < 1 / STEP; i++) scene.tick(pedal)
  assert.equal(scene.companion.destination, 2)
  scene.tour.pick(7)
  scene.tick(pedal)
  assert.equal(scene.companion.destination, 7)
  scene.player.place(stops[7].x, stops[7].z, 0)
  scene.tick(pedal)
  scene.tick(pedal)
  assert.notEqual(scene.companion.destination, 7)
  scene.tour.pick(3)
  scene.tick(pedal)
  assert.equal(scene.companion.destination, 3)
  scene.start(true)
  assert.equal(scene.companion.active, false)
})

test('A tour only credits a pickup once, clears navigation, and can be restarted', () => {
  const tour = new Tour()
  tour.bind(new ObstacleField(foundations))
  for (let i = 0; i < stops.length; i++) {
    tour.pick(i)
    assert.equal(tour.tick({ x: 0, z: 12 }, i * 3), -1)
    assert.equal(tour.path.at(-1), stops[i])
    assert.equal(tour.tick(stops[i], i * 3 + 1), i)
    assert.equal(tour.target, -1)
    assert.equal(tour.tick(stops[i], i * 3 + 2), -1)
  }
  assert.ok(tour.complete)
  tour.reset()
  assert.equal(tour.found.size, 0)
})

test('Shower, saturated road, clearing sky and delayed evaporation', () => {
  const w = new Weather()
  const run = (sec: number, parked = false) => {
    for (let i = 0; i < sec / STEP; i++) w.tick(STEP, parked)
  }
  run(11, true)
  assert.equal(w.clock, 0)
  run(10)
  assert.equal(w.rain, 0)
  run(32)
  assert.ok(w.rain > 0.52 && w.cover > 0.83 && w.water > 0.76)
  run(37)
  assert.ok(w.rain < 0.03 && w.water > 0.7)
  w.preset = 3
  run(7)
  assert.ok(w.water < 0.05)
  w.preset = 2
  run(6, true)
  assert.ok(w.water > 0.95 && w.rain > 0.9)
})

test('Moonlight can coincide with any weather and the cycle returns to sunset', () => {
  const w = new Weather()
  w.lighting = 1
  w.preset = 2
  for (let n = 0; n < 1200; n++) w.tick(STEP)
  assert.ok(w.night > 0.99 && w.rain > 0.9)
  w.preset = 3
  for (let n = 0; n < 1200; n++) w.tick(STEP)
  assert.ok(w.night > 0.99 && w.rain < 0.01 && w.water < 0.04)
  w.lighting = 2
  for (let n = 0; n < 186 * 120; n++) {
    const before = w.night
    w.tick(STEP)
    assert.ok(Math.abs(w.night - before) < 0.014)
    if (n === 111 * 120) assert.ok(w.night > 0.99)
  }
  assert.ok(w.night < 0.01)
})
