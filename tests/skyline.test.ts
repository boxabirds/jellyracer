import assert from 'node:assert/strict'
import test from 'node:test'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Game } from '../src/game/game.ts'
import { Circuit, Pilot } from '../src/game/circuit.ts'
import { attach, chamfer, gLoad, skyContact } from '../src/game/ride.ts'
import { skyway, skylineId, dot3, deckHalfWidth } from '../src/game/skyway.ts'
import { Duel } from '../src/net/duel.ts'
import type { Pose, Room } from '../src/net/protocol.ts'
import { crosses } from '../worker/src/room.ts'

const loop = skyway.sections.find((p) => p.kind === 'loop')!
const apex = (loop.start + loop.end) * 0.5
const way = (difficulty = 1, car = 0) => {
  const g = new Game()
  g.route(skylineId)
  g.select(car)
  g.difficulty = difficulty
  g.start(true)
  while (g.mode === 'countdown') g.tick(neutral())
  return g
}
test('Skyline Rush has continuous track frames through both inversions and returns to the grid', () => {
  assert.equal(skyway.gates.length, 14)
  assert.equal(skyway.gates.at(-1), skyway.length)
  assert.ok(skyway.length > 4850)
  for (const kind of ['loop', 'roll']) {
    const sections = skyway.sections.filter((p) => p.kind === kind)
    assert.equal(sections.length, 2)
    for (const part of sections) {
      assert.ok(skyway.at((part.start + part.end) / 2).up.y < -0.96)
    }
  }
  const heights = skyway.points.map((p) => p.pos.y)
  assert.ok(Math.max(...heights) > 137)
  assert.ok(Math.min(...heights) < -24)
  for (let s = 0; s < skyway.length; s += 0.45) {
    const { right, forward, up } = skyway.at(s)
    for (const v of [right, forward, up]) assert.ok(Math.abs(dot3(v, v) - 1) < 1e-6)
    assert.ok(Math.abs(dot3(right, forward)) < 1e-6)
    assert.ok(Math.abs(dot3(up, forward)) < 1e-6)
    assert.ok(Math.abs(dot3(right, up)) < 1e-6)
    assert.ok(dot3(up, skyway.at(s + 0.2).up) > 0.99)
  }
  for (const [a, b] of skyway.covers) {
    assert.equal(skyway.enclosure(a - 10), 0)
    assert.equal(skyway.enclosure((a + b) * 0.5), 1)
    assert.equal(skyway.enclosure(b + 10), 0)
  }
  assert.ok(Math.abs(skyway.at(skyway.length).pos.z - 12) < 0.001)
  assert.ok(Math.abs(skyway.at(skyway.length).pos.x) < 0.001)
})

test('losing contact at the top of the loop causes a fall, two jelly bounces, then an upright retry', () => {
  const g = way(2)
  const r = attach(g.player, apex, 0, 9)
  g.lap.next = 1
  assert.ok(gLoad(r.point, r.v) < 0)
  assert.ok(gLoad(r.point, 34) > 0)
  g.tick(neutral())
  assert.equal(r.air?.cause, 'slow')
  for (let i = 0; i < 1200 && g.player.ride === r; i++) g.tick(neutral())
  assert.ok(r.air!.bounces >= 2)
  assert.ok(Math.abs(r.pitch) < 0.04 && Math.abs(r.roll) < 0.04)
  assert.ok(g.player.ride!.s < loop.start - 80)
  assert.ok(g.player.ride!.up.y > 0.9)
  assert.equal(g.lap.next, 1)
  assert.equal(g.out, false)
  assert.equal(g.mode, 'race')
})

test('a short harbour jump never awards the next gate and puts the driver before the ramp', () => {
  const g = way()
  g.lap.next = 1
  const gap = skyway.sections.find((p) => p.kind === 'jump')!
  const r = attach(g.player, gap.start - 0.01, -1, 12)
  g.tick(neutral())
  assert.equal(r.jump, true)
  for (let i = 0; i < 1200 && g.player.ride === r; i++) g.tick(neutral())
  assert.equal(r.air?.cause, 'short')
  assert.ok(g.player.ride!.s < gap.start - 100)
  assert.equal(g.lap.next, 1)
  assert.ok(g.player.ride!.v > 30)
})

test('chamfer guides a gentle hit back, high speed can launch a car and leaving the deck on Pro costs the race', () => {
  assert.equal(chamfer(2), 0)
  assert.ok(chamfer(deckHalfWidth) > 0.46)
  for (const level of [0, 1, 2]) {
    const g = way(level)
    g.lap.next = 1
    const r = attach(g.player, 718, 0, 59)
    r.u = deckHalfWidth - 0.492
    r.du = 5.8
    g.tick(neutral())
    if (level === 0) {
      assert.ok(r.du < 0)
      assert.equal(r.air, undefined)
    } else {
      assert.equal(r.air?.cause, 'edge')
      for (let i = 0; i < 1200 && g.player.ride === r; i++) g.tick(neutral())
      assert.equal(g.out, level === 2)
      assert.equal(g.mode, level === 2 ? 'results' : 'race')
    }
  }
})

test('contact transfers motion between the cars, without collisions across different levels', () => {
  const a = new Car(cars[0]),
    b = new Car(cars[1])
  const first = attach(a, apex - 3, 1, 35)
  const second = attach(b, apex, 1, 27)
  assert.equal(skyContact(a, b), 8)
  assert.ok(first.v < second.v)
  second.s += 155
  assert.equal(skyContact(a, b), 0)
})

for (const [index, spec] of cars.entries())
  test(spec.name + ' can take both loops in a rainstorm, return to the city and finish a timed lap', () => {
    const g = way(Math.min(index, 2), index)
    g.weather.preset = 2
    const pilot = new Pilot(g.circuit)
    let falls = 0,
      jump = false,
      below = false,
      inverted = false,
      wetDeck = false,
      dryTunnel = false,
      dryInversion = false,
      height = 0
    g.onEvent = (e) => {
      if (e === 'fall') falls++
    }
    for (let f = 0; f < 20500 && g.mode !== 'results'; f++) {
      g.tick(pilot.drive(g.player, g.rival, g.weather.water, 0.963))
      const r = g.player.ride
      if (!r) continue
      jump ||= r.jump
      below ||= r.height < -22 && r.tube === 1
      inverted ||= r.up.y < -0.95
      wetDeck ||= !r.jump && r.height > 40 && r.tube < 0.1 && g.player.film.some((w) => w > 0.6)
      dryTunnel ||= r.height < -22 && r.tube === 1 && g.player.film.every((w) => w < 0.01)
      dryInversion ||= r.up.y < -0.95 && g.player.film.every((w) => w < 0.01)
      height = Math.max(height, Math.abs(g.player.height))
    }
    assert.equal(falls, 0)
    assert.ok(jump && below && inverted)
    assert.ok(wetDeck && dryTunnel && dryInversion)
    assert.ok(height < 0.2)
    assert.equal(g.mode, 'results')
    assert.equal(g.player.ride, undefined)
    assert.equal(g.lap.next, 14)
    assert.ok(g.lap.finish > 70)
  })

test('the pilot slows on the last descent and keeps steering grip when the tyres reach the wet street', () => {
  const route = new Circuit(skylineId)
  const home = skyway.sections.find((part) => part.end === skyway.exit)!
  for (const spec of cars) {
    for (const pace of [0.663, 0.839, 0.972, 1.016]) {
      for (const wet of [0.024, 0.7, 0.994]) {
        const car = new Car(spec)
        const pilot = new Pilot(route)
        const r = attach(car, home.start, -2, 66 * pace)
        for (let n = 0; n < 1300 && r.s < skyway.exit; n++) {
          r.drive(car, pilot.drive(car, null, wet, pace), wet, 1, STEP)
        }
        assert.ok(r.s >= skyway.exit && !r.air)
        assert.ok(Math.abs(car.speed - 44 * pace) < 2)
        car.ride = undefined
        const x = skyway.at(skyway.exit).pos.x
        for (let n = 0; n < 1400 && car.z < -80; n++) {
          const input = pilot.drive(car, null, wet, pace)
          assert.ok(input.brake < 0.5)
          car.step(input, wet)
          assert.ok(Math.abs(car.x - x) < 0.6)
        }
        assert.ok(car.z >= -80)
      }
    }
  }
})

test('delayed multiplayer motion follows the inverted track and the room validates elevations', () => {
  const g = way(2)
  const room: Room = {
    players: [null, null],
    course: 3,
    weather: 0,
    lighting: 1,
    pace: 2,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const packets: Pose[] = []
  const duel = new Duel(
    0,
    room,
    () => 30048,
    (p) => packets.push(p),
    () => {},
  )
  const r = attach(g.player, apex, -2, 53)
  g.lap.next = 1
  g.lap.s = r.s
  duel.publish(g.player, g.lap, neutral(), true)
  const first = packets[0]
  duel.receive(first, 30000)
  duel.predict(g.rival, g.aiLap, 0.7, STEP, false)
  assert.ok(g.rival.ride!.up.y < -0.95)
  assert.ok(Math.abs(g.rival.ride!.s - (apex + 53 * 0.048)) < 0.01)
  assert.ok(Math.abs(g.rival.elevation - r.height) < 0.2)
  for (let n = 1; n <= 9; n++) {
    const s = g.circuit.gates[n].s
    attach(g.player, s + 0.2, 2, 44)
    g.lap.next = n + 1
    g.lap.s = s
    duel.publish(g.player, g.lap, neutral(), true)
    const p = packets.at(-1)!
    assert.equal(crosses(g.circuit, n, p, 95), true)
    assert.equal(crosses(g.circuit, n, p, 1), false)
    assert.equal(crosses(g.circuit, n, p.slice(0, 14) as Pose, 95), false)
    if (p.length === 24) {
      p[18] += 45
      assert.equal(crosses(g.circuit, n, p, 95), false)
    }
  }
})
