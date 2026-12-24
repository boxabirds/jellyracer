import test from 'node:test'
import assert from 'node:assert/strict'
import { cars } from '../src/game/cars.ts'
import { Game } from '../src/game/game.ts'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { attach } from '../src/game/ride.ts'
import { skyway, skylineId, candyTrack, towerTrack } from '../src/game/skyway.ts'
import { bankHeight } from '../src/game/terrain.ts'
import { factory, offshore } from '../src/game/candy.ts'
import { floatTime, openWater, waterDensity, WaterEntry } from '../src/game/harbour.ts'
import { Seawater, parcelLimit, spacing, wakeDuration } from '../src/game/seawater.ts'
import { Duel } from '../src/net/duel.ts'
import type { Pose, Room } from '../src/net/protocol.ts'

function race(course = skylineId, level = 1) {
  const game = new Game()
  game.route(course)
  game.difficulty = level
  game.start(true)
  game.mode = 'race'
  return game
}

test('the sea stops at the city, the Mall pier, both islands, the banks and Sugar Pier foundations', () => {
  for (const [x, z] of [
    [0, 0],
    [360, 431],
    [-240, -477],
    [0, -548],
    [0, 542],
    [430, 821],
    [-628, 210],
    [850, 650],
    [1109, 1653],
  ])
    assert.ok(!openWater(x, z), [x, z].join(','))
  for (const [x, z] of [
    [0, 534.9],
    [14, -450],
    [507, 325],
    [-448, 56],
    [608, 657],
    [1120, 1628],
  ])
    assert.ok(openWater(x, z), [x, z].join(','))
})

test('missing the harbour jump makes one water entry, floats, and recovers without advancing the lap', () => {
  const game = race()
  const p = game.player
  const r = attach(p, skyway.gap!.start - 0.01, 0, 12)
  const events: string[] = []
  game.onEvent = (name, _, car) => {
    if (car === p) events.push(name)
  }
  let deepest = 0
  const gate = game.lap.next
  for (let i = 0; i < 1250 && p.ride === r; i++) {
    game.tick(neutral())
    deepest = Math.min(deepest, r.height)
  }
  const w = r.air?.water
  assert.ok(w)
  assert.equal(r.air?.cause, 'short')
  assert.deepEqual(
    events.filter((e) => e === 'impact' || e === 'splash'),
    ['splash'],
  )
  assert.equal(r.air?.bounces, 0)
  assert.ok(w.speed > 25 && w.speed < 29 && w.z > 534 && w.z < 536)
  // The nose digs in deeper than one metre but the tail stays above water.
  assert.ok(deepest < -1 && deepest > -p.spec.half)
  assert.ok(Math.abs(r.height + w.mass / (waterDensity * w.area)) < 0.02)
  assert.ok(w.elapsed >= floatTime && w.elapsed < floatTime + STEP)
  assert.ok(Math.hypot(p.x - w.x, p.z - w.z) > 15)
  assert.equal(p.ride?.air, undefined)
  assert.equal(game.lap.next, gate)
  assert.equal(game.mode, 'race')
})

test('a faster departure at Sugar Pier can clear the water and land on the grassy bank', () => {
  for (const speed of [70, 93]) {
    const car = new Car(cars[0])
    const r = attach(car, 292, 0, speed, candyTrack)
    r.u = 8.208
    r.du = 7
    r.pose(car)
    r.leave(car, 'edge')
    for (let i = 0; i < 1000 && !r.air!.water && !r.air!.bounces; i++) r.drive(car, neutral(), 0, 1, STEP)
    const ground = bankHeight(car.x, car.z)
    if (speed === 70) {
      assert.ok(ground < 0 && r.air!.water)
    } else {
      assert.ok(ground > 4 && !r.air!.water)
      assert.equal(r.air!.bounces, 1)
      assert.ok(Math.abs(r.height - ground) < 0.01)
    }
  }
})

test('a floating car reflects off the bank and retains some speed parallel to shore', () => {
  const e = new WaterEntry(new Car(cars[0]), 0, 539, { x: 6, y: -26, z: 23 })
  const p = { x: e.x, y: 0, z: e.z },
    v = { x: e.vx, y: -e.speed, z: e.vz }
  for (let i = 0; i < 200; i++) {
    e.advance(p, v, STEP)
    assert.ok(openWater(p.x, p.z))
  }
  assert.ok(v.z < 0 && v.x > 0 && p.x > 1)
})

test('a Pro edge departure still retires the driver after the splash', () => {
  const g = race(skylineId, 2)
  const p = g.player
  const r = attach(p, 408, 0, 58, skyway)
  g.lap.next = 1
  g.lap.s = 408
  r.u = -8.208
  r.du = -7
  let splashed = false
  g.onEvent = (notice, _, source) => {
    if (notice === 'splash' && source === p) {
      assert.equal(g.mode, 'race')
      splashed = true
    }
  }
  for (let i = 0; i < 1050 && g.mode === 'race'; i++) g.tick(neutral())
  assert.ok(splashed)
  assert.ok(g.out)
  assert.equal(g.mode, 'results')
  assert.equal(g.lap.finish, 0)
})

test('all four drivers can enter the sea together, with one splash each', () => {
  const g = race()
  const grid = [...g.drivers]
  assert.equal(grid.length, 4)
  const seen: Car[] = []
  g.onEvent = (name, _, car) => {
    if (name === 'splash' && car) seen.push(car)
  }
  for (const [i, car] of grid.entries()) {
    const r = attach(car, 408, (i - 1.5) * 4, 48)
    r.leave(car, 'edge')
  }
  for (let i = 0; i < 440; i++) g.tick(neutral())
  assert.equal(seen.length, 4)
  assert.equal(new Set(seen).size, 4)
  for (const car of grid) assert.ok(seen.includes(car))
})

test('a fall off the north bridge or the factory road ends in water, with stands deflecting the car', () => {
  for (const [track, s] of [
    [towerTrack, 412],
    [candyTrack, candyTrack.fork!.end + 18],
    [candyTrack, candyTrack.fork!.end + 1728],
  ] as const) {
    const car = new Car(cars[0])
    const r = attach(car, s, 0, 58, track)
    r.u = -8.208
    r.du = -7
    for (let i = 0; i < 1320; i++) {
      if (r.drive(car, neutral(), 0, 1, STEP)) break
      if (track.candy && r.air)
        for (const b of offshore)
          if (r.height < b.h) assert.ok(Math.hypot(r.pos.x - b.x, r.pos.z - b.z) >= b.r)
    }
    assert.ok(r.air?.water, s.toString())
    assert.equal(r.air.bounces, 0)
    assert.ok(r.air.water.elapsed >= floatTime)
  }
})

test('a fall inside the factory, onto its roof, or over island paving keeps the solid landing', () => {
  for (const [track, s, floor] of [
    [candyTrack, candyTrack.fork!.belt + 92, factory.floor],
    [candyTrack, candyTrack.fork!.end + 811, factory.roof + factory.roofThickness],
    [skyway, 718, -0.3],
  ] as const) {
    const p = new Car(cars[0])
    const r = attach(p, s, 0, 58, track)
    r.u = -8.208
    r.du = -7
    for (let i = 0; i < 1500; i++) if (r.drive(p, neutral(), 0, 1, STEP)) break
    assert.ok(r.air)
    assert.equal(r.air.floor, floor)
    assert.equal(r.air.water, undefined)
    assert.ok(r.air.bounces >= 2)
  }
})

function water(speed: number, carIndex = 0) {
  const entry = new WaterEntry(new Car(cars[carIndex]), -50, 480, { x: 0, y: -speed, z: 0 })
  const p = { x: entry.x, y: 0, z: entry.z },
    v = { x: 0, y: -speed, z: 0 }
  for (let i = 0; i < Math.round(floatTime / STEP); i++) {
    entry.advance(p, v, STEP)
    entry.record(p, entry.heading)
  }
  return entry
}

test('the displaced water and airborne parcels support each car and the wake dissipates', () => {
  for (const i of cars.keys()) {
    const e = water(26, i)
    const sea = new Seawater()
    sea.start(e)
    let crest = 0
    for (let step = 1; step <= 19; step++) {
      sea.advance(step / 60)
      crest = Math.max(crest, ...sea.height)
    }
    const peak = sea.drops.length
    assert.ok(peak > 450 && peak <= parcelLimit)
    assert.ok(crest > 0.5 && crest < 0.9)
    sea.advance(floatTime)
    const displaced =
      sea.height.reduce((a, b) => a + b, 0) * spacing ** 2 + sea.drops.reduce((q, d) => q + d.volume, 0)
    assert.ok(Math.abs(displaced * waterDensity - e.mass) < e.mass * 0.075)
    assert.ok(sea.drops.length < peak * 0.13)
    sea.advance(wakeDuration)
    assert.equal(sea.drops.length, 0)
    assert.ok(Math.max(...sea.height.map(Math.abs)) < crest * 0.2)
  }
})

test('higher falls give taller spray, independent of the rendering cadence, and the patch can be reused', () => {
  const drop = water(42)
  const sea = new Seawater(),
    slow = new Seawater()
  sea.start(drop)
  slow.start(drop)
  for (let i = 0; i < 16; i++) sea.advance((i + 1) / 32)
  slow.advance(0.5)
  assert.deepEqual(slow.height, sea.height)
  assert.deepEqual(slow.drops, sea.drops)
  const high = Math.max(...slow.drops.map((d) => d.y))
  slow.start(water(5))
  assert.equal(slow.drops.length, 0)
  assert.equal(Math.max(...slow.foam), 0)
  slow.advance(0.5)
  assert.ok(high > 1.65 * Math.max(...slow.drops.map((d) => d.y)))
})

test('late 20 Hz airborne poses cannot drive a multiplayer rival below the surface a second time', () => {
  const game = race()
  const room: Room = {
    players: [null, null],
    course: skylineId,
    weather: 0,
    lighting: 1,
    pace: 1,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const sent: { pose: Pose; stamp: number }[] = []
  let now = 5000
  const duel = new Duel(
    0,
    room,
    () => now,
    (pose) => sent.push({ pose, stamp: now }),
    () => {},
  )
  const r = attach(game.player, skyway.gap!.start - 0.01, 0, 12)
  const entries = new Set<WaterEntry>()
  let error = 0
  for (let i = 0; i < 1180; i++) {
    now += STEP * 1000
    const done = r.drive(game.player, neutral(), 0, 1, STEP)
    if (i % 6 === 0) duel.publish(game.player, game.lap, neutral(), true)
    if (i >= 12 && i % 6 === 0) {
      const { pose, stamp } = sent.shift()!
      duel.receive(pose, stamp)
    }
    duel.predict(game.rival, game.aiLap, 0, STEP, false)
    const water = game.rival.ride?.air?.water
    if (water) {
      entries.add(water)
      error = Math.max(error, Math.abs(r.height - game.rival.elevation))
    }
    if (done) break
  }
  assert.equal(entries.size, 1)
  assert.ok(error < 0.05)
  assert.ok(Math.abs([...entries][0].speed - r.air!.water!.speed) < 0.5)
})
