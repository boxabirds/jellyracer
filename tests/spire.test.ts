import test from 'node:test'
import assert from 'node:assert/strict'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Game } from '../src/game/game.ts'
import { Circuit, Pilot } from '../src/game/circuit.ts'
import { attach, inMouth, skyContact } from '../src/game/ride.ts'
import { towerId, towerTrack as track, skyway, targetZ, spire, dot3 } from '../src/game/skyway.ts'
import { crosses } from '../worker/src/room.ts'
import { Duel } from '../src/net/duel.ts'
import type { Pose, Room } from '../src/net/protocol.ts'

test('Two turns climb to the roof and a real opening leads under the river to Sakura', () => {
  const circuit = new Circuit(towerId)
  assert.equal(circuit.track, track)
  assert.equal(new Circuit(3).track, skyway)
  assert.equal(circuit.gates.length, 15)
  assert.ok(track.at(track.exit).pos.z === -348)
  assert.ok(Math.abs(track.at(track.exit).pos.x - 240) < 0.001)
  assert.ok(Math.abs(track.at(track.length).pos.z - 12) < 0.001)
  assert.equal(track.sections.filter((p) => p.kind === 'spiral').length, 4)
  assert.equal(track.at(track.gap!.start).pos.y, spire.height)
  assert.equal(track.at(track.gap!.end).pos.z, targetZ)
  assert.ok(inMouth(0, targetZ))
  assert.ok(!inMouth(0, targetZ + spire.reach))
  assert.ok(!inMouth(spire.width, targetZ))
  for (let i = 0; i <= 100; i++) {
    const t = i / 100
    const q = track.at(track.nearestFlight(t))
    assert.ok(Math.abs(q.pos.y - spire.height * (1 - t * t)) < 0.003)
    assert.ok(Math.abs(q.pos.z - spire.launchZ + t * spire.distance) < 0.003)
  }
  let last = track.at(track.entry)
  for (let s = track.entry; s < track.exit; s += 0.5) {
    const p = track.at(s)
    assert.ok(Math.abs(dot3(p.up, p.forward)) < 0.00001)
    assert.ok(dot3(p.forward, last.forward) > 0.999)
    if (p.pos.y < -25) assert.ok(track.enclosure(s) > 0.99)
    last = p
  }
})

test('All four cars make the climb and land without nitro in heavy rain on each difficulty', () => {
  const circuit = new Circuit(towerId)
  for (const difficulty of [0, 1, 2])
    for (const spec of cars) {
      const car = new Car(spec)
      const r = attach(car, track.entry, -2.18, 54, track)
      const pilot = new Pilot(circuit)
      let air = 0
      let launch = 0
      let deep = false
      for (let i = 0; i < STEP ** -1 * 130 && r.s < track.exit; i++) {
        const input = pilot.drive(car, null, 0.99, [0.663, 0.839, 1.016][difficulty])
        r.drive(car, input, 0.99, difficulty, STEP)
        assert.ok(!r.air, spec.name + ' fell at ' + r.s + ' on ' + difficulty)
        if (r.jump) {
          if (!air) launch = r.v
          air += STEP
        }
        if (r.height < -80 && r.tube > 0.9) deep = true
      }
      assert.ok(air > 6 && air < 6.2 && launch > 39 && deep, spec.name + ' ' + air + ' ' + launch)
      assert.ok(r.s >= track.exit)
    }
})

test('Misses bounce and retry from the roof with the previous gates intact', () => {
  for (const steer of [0, 1, -1]) {
    const g = new Game()
    g.route(towerId)
    g.difficulty = 2
    g.start(true)
    g.mode = 'race'
    const gap = track.gap!
    g.lap.next = track.gates.filter((s) => s < gap.start).length
    g.lap.s = gap.start - 4
    const r = attach(g.player, g.lap.s, 0, steer ? 49 : 22, track)
    const next = g.lap.next
    let bounced = 0
    for (let i = 0; i < 1500 && r === g.player.ride; i++) {
      g.tick({ ...neutral(), turn: r.jump ? steer : 0 })
      bounced = Math.max(bounced, r.air?.bounces || 0)
    }
    assert.ok(bounced >= 2)
    assert.ok(g.player.ride && g.player.ride !== r)
    assert.ok(g.player.ride.s < gap.start && g.player.ride.s > gap.start - 160)
    assert.equal(g.out, false)
    assert.equal(g.lap.next, next)
  }
})

test('Air braking shortens the jump and steering trims the landing point', () => {
  function trial(brake: number, turn: number) {
    const car = new Car(cars[0])
    const r = attach(car, track.gap!.start - 0.1, 0, 49, track)
    for (let i = 0; i < 360; i++) r.drive(car, { ...neutral(), turn, brake }, 0, 1, STEP)
    return r.intercept()
  }
  const center = trial(0, 0)
  assert.ok(center.inside)
  assert.ok(trial(1, 0).z > center.z + 43)
  assert.ok(trial(0, 1).x > center.x + 12)
  assert.ok(trial(0, -1).x < center.x - 12)
})

test('The Worker checks each Spire gate at its own height. Remote cars retain their landing range', () => {
  const circuit = new Circuit(towerId)
  for (const [index, gate] of circuit.gates.entries()) {
    if (gate.s <= track.entry || gate.s >= track.exit) continue
    const p = track.at(gate.s)
    const pose: Pose = [
      p.pos.x,
      p.pos.z,
      gate.heading,
      0,
      0,
      0,
      2000,
      1,
      1,
      0,
      0,
      0,
      index + 1,
      gate.s,
      gate.s,
      0,
      30,
      0,
      p.pos.y,
      0,
      0,
      0,
      0,
      0,
    ]
    assert.ok(crosses(circuit, index, pose, 120))
    pose[18] += 52
    assert.ok(!crosses(circuit, index, pose, 120))
  }
  const room: Room = {
    players: [
      { name: 'Kit', car: 1, ready: true },
      { name: 'Pop', car: 3, ready: true },
    ],
    weather: 0,
    lighting: 5,
    pace: 1,
    start: 900,
    course: towerId,
    winner: -1,
    time: 0,
    gates: [6, 6],
  }
  let now = 1000
  const duel = new Duel(
    0,
    room,
    () => now,
    () => {},
    () => {},
  )
  const g = new Game()
  g.start(true, duel)
  const peer = new Duel(
    1,
    room,
    () => now,
    (pose) => duel.receive(pose, now, 0, 1),
    () => {},
  )
  const car = new Car(cars[3])
  const r = attach(car, track.gap!.start - 1, -1.2, 45, track)
  const inert = neutral()
  for (let i = 0; i < 1170; i++) {
    now += 1000 * STEP
    r.drive(car, inert, 0, 1, STEP)
    if (i % 6 === 0) peer.publish(car, g.aiLap, inert, true)
    duel.predict(g.rival, g.aiLap, 0, STEP, false, 1)
    assert.equal(g.rival.ride?.track, track)
    if (i > 15)
      assert.ok(Math.hypot(g.rival.x - car.x, g.rival.z - car.z, g.rival.elevation - car.elevation) < 4.5)
  }
  assert.ok(g.rival.elevation < -80)
  const other = new Car(cars[0])
  const second = attach(other, r.s, r.u, 39, track)
  second.shiftZ = 13
  second.pose(other)
  assert.equal(skyContact(other, car), 0)
})
