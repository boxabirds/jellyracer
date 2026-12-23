import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three/webgpu'
import { Chase } from '../src/render/camera.ts'
import { Game } from '../src/game/game.ts'
import { angle } from '../src/game/math.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Circuit, courseKm, Pilot } from '../src/game/circuit.ts'
import { Duel } from '../src/net/duel.ts'
import type { Pose, Room } from '../src/net/protocol.ts'
import { Records } from '../src/game/records.ts'
import { PowerField } from '../src/game/powers.ts'
import { touches } from '../src/game/pickups.ts'
import { attach, recoverSky, skyContact } from '../src/game/ride.ts'
import {
  junctionZ,
  stopOffset,
  turnLength,
  railEdge,
  railroadId,
  services,
  nextTrain,
  trainAt,
  yard,
  yardSound,
} from '../src/game/railroad.ts'
import { bladeContact, crossingMills, sailAngle } from '../src/game/windmills.ts'
import {
  deckHalfWidth,
  onTrack,
  railRace,
  railroadTrack as track,
  stationEntry,
  stationExit,
} from '../src/game/skyway.ts'
import { advanceStation, roadMetres } from '../src/game/candy.ts'
const f = track.fork!
const outside = (metres: number) => advanceStation(f, f.start, metres, true)

test('The station loop is 4 km by road or 2 km on the tracks, with the same mandatory gates', () => {
  const c = new Circuit(railroadId)
  assert.equal(c.track, railRace)
  assert.ok(Math.abs(track.length - 2000) < 0.01)
  assert.equal(courseKm(c.length, 1, f.rail!.extra), '4.98–6.98 km')
  assert.equal(courseKm(c.length, 5, f.rail!.extra), '24.88–34.88 km')
  assert.ok(c.gates.every((p) => p.s < railRace.fork!.start || p.s > railRace.fork!.end))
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
    assert.ok(Math.abs(length - roadMetres(f, track.length, wide)) < 0.1)
  }
})
test('Both city spurs share a level seam until there is space for two kerbs', () => {
  const home = track.exit - (yard.grid - junctionZ)
  for (const [r, corner, sign, straight, join] of [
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
        const at = advanceStation(f, joint, sign * (yard.turnRadius + dz), true)
        const ride = attach(car, at, side * 7.2, 50, track, true)
        assert.equal(ride.height, yard.y)
      }
      for (let along = 0.25; along < turnLength; along += 0.25) {
        const curve = joint + sign * along
        const ride = attach(car, curve, side * 2.38, 8, track)
        assert.equal(ride.height, yard.y)
        const frame = track.at(curve)
        assert.ok(Math.abs(frame.pos.x - (sign > 0 ? yard.east : yard.west)) <= yard.turnRadius)
        assert.ok(Math.abs(frame.pos.z - yard.z) <= yard.turnRadius)
      }
    }
  }
})

test('A fast slide across either crossing stays on the road without a kerb strike', () => {
  const car = new Car(cars[1])
  for (const [joint, sign] of [
    [f.start, 1],
    [f.end, -1],
  ]) {
    const crossing = attach(car, advanceStation(f, joint, sign * yard.turnRadius, true), 7, 43, track, true)
    crossing.u = 8.2
    crossing.du = 6
    crossing.drive(car, neutral(), 0, 1, STEP)
    assert.equal(crossing.impact, 0)
    assert.ok(crossing.v > 42)
  }
})

test('The road stays open for through traffic, including reversing and contact pushes', () => {
  for (const speed of [1.5, 38, 81, 160]) {
    for (const lane of [-7.2, 0, 7.2]) {
      const car = new Car(cars[0])
      const r = attach(car, f.start - 1, lane, speed, track)
      for (let i = 0; i < 5 / STEP && car.z < yard.z + 12; i++)
        r.drive(car, { ...neutral(), gas: 1 }, 0, 2, STEP)
      assert.ok(r.outside && !r.onRails && car.z >= yard.z + 12)
      assert.ok(Math.abs(r.u - lane) < 0.01)
    }
  }
  const car = new Car(cars[0])
  const back = attach(car, f.end + 0.01, 3, -3, track)
  back.drive(car, { ...neutral(), turn: -1 }, 0, 1, STEP)
  assert.ok(back.outside && back.s < f.end)
  const other = new Car(cars[1])
  const pushed = attach(car, f.start - 0.1, 3, 0, track)
  attach(other, f.start - 3.1, 3, 42, track)
  assert.ok(skyContact(car, other) > 0)
  assert.ok(pushed.outside && pushed.s > f.start)
})

test('A rolling right turn is possible before and directly over the rails, from either lane', () => {
  for (const route of [track, railRace]) {
    const joint = route.fork!
    for (const spec of cars)
      for (const wet of [0, 1])
        for (const lane of [-4, 0, 4])
          for (const [gap, speed] of [
            [13, 14],
            [6, 14],
            [3, 10],
            [0, 10],
          ]) {
            const car = new Car(spec)
            const along = yard.turnRadius - gap
            const r = attach(
              car,
              advanceStation(joint, joint.start, along, true),
              lane,
              speed,
              route,
              along > 0,
            )
            const before = car.heading
            let turning = true
            for (let i = 0; i < 4 / STEP && car.x > yard.east - 25; i++) {
              if (Math.sin(car.heading - before) > 0.99) turning = false
              const { x, z, groundSpeed } = car
              r.drive(car, { ...neutral(), turn: +turning, gas: 1 }, wet, 1, STEP)
              assert.ok(car.groundSpeed > 1)
              assert.equal(r.height, yard.y)
              assert.ok(Math.hypot(car.x - x, car.z - z) < groundSpeed * STEP + 0.03)
              assert.ok(car.x <= x + 0.001)
            }
            assert.ok(r.onRails && car.x < yard.east - 24, spec.name + ' gap ' + gap)
            assert.ok(Math.abs(car.z - yard.z) <= yard.crossingHalf)
            assert.ok(Math.sin(car.heading - before) > 0.97)
          }
  }
})

test('Chase, wide and cockpit cameras stay continuous as the car moves from road to railway', () => {
  for (const view of [0, 1, 2])
    for (const [gap, speed, lane] of [
      [9, 14, 0],
      [0, 10, 0],
      [13, 14, 3],
    ]) {
      const car = new Car(cars[0])
      const along = yard.turnRadius - gap
      const ride = attach(car, outside(along), lane, speed, track, along > 0)
      const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1400)
      const chase = new Chase(camera)
      chase.view = view
      chase.step(car, STEP, true)
      const pos = camera.position.clone()
      const q = camera.quaternion.clone()
      let fov = camera.fov
      for (let i = 0; i < 3 / STEP && car.x > yard.east - 28; i++) {
        ride.drive(car, { ...neutral(), gas: 1, turn: +!ride.onRails }, 0, 0, STEP)
        chase.step(car, STEP)
        assert.ok(camera.position.distanceTo(pos) < 0.6)
        assert.ok(camera.quaternion.angleTo(q) < 0.065)
        assert.ok(Math.abs(camera.fov - fov) < 0.25)
        pos.copy(camera.position)
        q.copy(camera.quaternion)
        fov = camera.fov
      }
      assert.ok(ride.onRails)
    }
})

test('A motorway-speed flick cannot redirect the car ninety degrees across the tracks', () => {
  const car = new Car(cars[1])
  const r = attach(car, f.start - 1, 0, 75, track)
  for (let i = 0; i < 100 && car.z < yard.z + 8; i++)
    r.drive(car, { ...neutral(), gas: 1, turn: 1 }, 0, 1, STEP)
  assert.ok(r.outside && !r.onRails && car.z > yard.z + 7)
  assert.ok(car.groundSpeed > 70)
})

test('A car parked off-centre neither slides nor rotates, even at full lock', () => {
  for (const level of [0, 1, 2]) {
    for (const u of [-6, -1.75, 2.5, 5.9]) {
      const car = new Car(cars[level])
      const r = attach(car, f.start - stopOffset, u, 0, track)
      const { x, z, heading } = car
      for (let i = 0; i < 3 / STEP; i++) {
        r.drive(car, { ...neutral(), brake: +(i < 90), turn: i < 180 ? 1 : -1 }, 1, level, STEP)
        assert.deepEqual([car.x, car.z, car.heading, car.groundSpeed], [x, z, heading, 0])
      }
      // Releasing the wheel before accelerating must still go straight.
      for (let i = 0; i < 90; i++) r.drive(car, neutral(), 0, level, STEP)
      for (let i = 0; i < 5 / STEP && car.z < yard.z + 12; i++)
        r.drive(car, { ...neutral(), gas: 1 }, 0, level, STEP)
      assert.ok(r.outside && car.z >= yard.z + 12)
      assert.ok(Math.abs(car.x - x) < 0.002)
    }
  }
})

test('Hands off the steering leaves the lane alone, including between the two tracks', () => {
  for (const level of [0, 1, 2])
    for (const glued of [0, 3])
      for (const s of [12, f.start + 32]) {
        const car = new Car(cars[0])
        const r = attach(car, s, -0.88, 29, track)
        car.glue = glued
        for (let i = 0; i < 2 / STEP; i++) r.drive(car, neutral(), 1, level, STEP)
        assert.ok(Math.abs(r.u + 0.88) < 1e-6)
        assert.ok(Math.abs(r.du) < 1e-6)
      }
})

test('Steering at rest does not commit a driver to either route', () => {
  const car = new Car(cars[1])
  for (const [gap, turn] of [
    [stopOffset, 0],
    [stopOffset, 1],
    [stopOffset, -1],
    [32, 1],
  ]) {
    const r = attach(car, f.start - gap, 1.8, 0, track)
    r.drive(car, { ...neutral(), brake: 1, turn: turn === -1 ? 1 : turn }, 0, 0, STEP)
    if (turn === -1) r.drive(car, { ...neutral(), turn }, 0, 0, STEP)
    for (let i = 0; i < 6 / STEP && r.s <= f.start; i++) r.drive(car, { ...neutral(), gas: 1 }, 0, 0, STEP)
    assert.ok(r.outside && !r.onRails)
  }
})

test('The harbour stocks all four powers every lap, exclusively on the long road', () => {
  const c = new Circuit(railroadId)
  const car = new Car(cars[0])
  const track = railRace,
    f = track.fork!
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

test('The rails have the same coast and acceleration as flat asphalt, without forced exit braking', () => {
  for (const gas of [0, 1]) {
    const drive = (s: number) => {
      const car = new Car(cars[0])
      const r = attach(car, s, 0, 64, track)
      for (let i = 0; i < 96; i++) {
        r.drive(car, { ...neutral(), gas }, 0, 0, STEP)
        assert.equal(car.brake, 0)
      }
      return r.v
    }
    assert.ok(Math.abs(drive(f.start - 90) - drive(f.end - 80)) < 0.025)
  }
  for (const spec of cars)
    for (const nitro of [0, 1]) {
      const car = new Car(spec)
      const r = attach(car, f.start + 24, 0, 13, track)
      for (let i = 0; i < 20 / STEP && r.s < f.end - turnLength - 1; ++i) {
        if (r.s > f.end - 271) car.nitro = nitro
        r.drive(car, { ...neutral(), gas: 1 }, 0, 0, STEP)
        assert.equal(car.brake, 0)
      }
      assert.ok(r.s >= f.end - turnLength - 1)
      assert.ok(r.v * 3.6 > (nitro ? 300 : 185), spec.name + ' exit speed ' + r.v * 3.6)
    }
})

test('Cruise contains, Sport catches glancing impacts and Pro leaves both edges exposed on every station road', () => {
  for (const [section, s, wide] of [
    [stationEntry, 556, false],
    [stationExit, 700, false],
    [track, track.cityExit + 110, false],
    [track, outside(724), true],
    [track, f.start + 250, false],
  ] as const) {
    for (const side of [-1, 1])
      for (const level of [0, 1, 2])
        for (const fast of [false, true]) {
          const car = new Car(cars[0])
          const r = attach(car, s, 0, fast ? 65 : 28, section, wide)
          const edge = r.onRails ? yard.railHalf : deckHalfWidth - 0.49
          r.u = side * (edge - 0.002)
          r.du = side * (fast ? 7 : 2)
          r.drive(car, neutral(), 0, level, STEP)
          assert.equal(
            r.air?.cause,
            level === 2 || (level === 1 && fast) ? 'edge' : undefined,
            r.point.section.name,
          )
          if (!r.air) assert.ok(Math.abs(r.u) <= edge)
          else if (level === 1) {
            let done = false
            for (let i = 0; i < 15 / STEP && !done; i++) done = r.fall(car, STEP)
            assert.ok(done, r.point.section.name)
            recoverSky(car)
            assert.equal(car.ride!.outside, wide)
            assert.ok(Math.abs(car.ride!.u) < edge && car.ride!.s < s)
          }
        }
  }
})

test('Both windmills bat the car once on the low side, leaving the other lane and the opening between blades clear', () => {
  for (const [i, mill] of crossingMills.entries())
    for (const spec of cars) {
      const road = i ? stationExit : stationEntry
      const low = -Math.sign(mill.frame.right.y)
      const car = new Car(spec)
      const time = (Math.PI - sailAngle(mill, 0)) / mill.rate
      const r = attach(car, mill.frame.s, low * 5.1, 49, road)
      assert.ok(!bladeContact(car, time + Math.PI / (4 * mill.rate)))
      assert.ok(bladeContact(car, time), spec.name)
      r.windmill(car, time)
      assert.ok(r.impact > 0 && r.v < 0 && r.du * low < 0 && car.bounce > 0)
      r.impact = 0
      r.windmill(car, time + STEP)
      assert.equal(r.impact, 0)
      const clear = attach(car, mill.frame.s, -low * 5.1, 49, road)
      for (let j = 0; j < 360; j++) clear.windmill(car, j * STEP)
      assert.equal(clear.v, 49)
      assert.equal(clear.impact, 0)
    }
})

test('Both crossings and the shortcut react to the actual carriages and recover on a valid road', () => {
  for (const [s, wide] of [
    [outside(yard.turnRadius), true],
    [f.end - (outside(yard.turnRadius) - f.start), true],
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
    assert.ok(car.ride && !car.ride.air)
    assert.equal(car.ride.outside, wide && s > f.end - 10)
    assert.ok(!car.ride.onRails)
    assert.ok(car.ride.s < s && car.ride.v > 0)
  }
})
test('Players and rivals can take a rolling shortcut and a clear run saves time', () => {
  const times = []
  for (const outside of [true, false]) {
    const g = new Game()
    g.route(railroadId)
    g.difficulty = 0
    g.weather.preset = 2
    g.start(true)
    const pilot = new Pilot(g.circuit)
    const plan = { outside, straight: 61, braking: 8, line: 0, evading: false }
    const moving = new Set<Car>()
    const took = new Set<Car>()
    for (let i = 0; i < 240 / STEP && !g.lap.finish; i++) {
      g.tick(pilot.drive(g.player, g.rival, g.weather.water, 0.93, STEP, plan))
      for (const car of g.drivers) {
        const r = car.ride
        if (!r || r.air) continue
        if (r.onRails && !took.has(car)) {
          if (car.groundSpeed > 1) moving.add(car)
          took.add(car)
        }
      }
    }
    assert.equal(took.has(g.player), !outside)
    assert.equal(moving.has(g.player), !outside)
    assert.ok(g.soloRivals.some((bot) => moving.has(bot.car)))
    assert.equal(g.lap.passed, g.circuit.gates.length)
    assert.ok(g.lap.finish)
    times.push(g.lap.finish)
  }
  assert.ok(times[1] + 15 < times[0])
})

test('A delayed approach pose stays on the road until a peer confirms the turn', () => {
  const g = new Game()
  g.route(railroadId)
  g.start(true)
  const room: Room = {
    players: [null, null],
    course: railroadId,
    weather: 0,
    lighting: 1,
    pace: 1,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const poses: Pose[] = []
  const duel = new Duel(
    0,
    room,
    () => 30100,
    (p) => poses.push(p),
    () => {},
  )
  const track = railRace,
    f = track.fork!
  for (const onTracks of [false, true]) {
    const r = attach(
      g.player,
      onTracks ? f.start + turnLength + 5 : f.start - 0.5,
      1.9,
      onTracks ? 12 : 64,
      track,
    )
    g.lap.s = r.s
    duel.publish(g.player, g.lap, { ...neutral(), turn: 1, gas: 1 }, true)
    duel.receive(poses.at(-1)!, 30000)
    duel.predict(g.rival, g.aiLap, 0, STEP, false)
    const other = g.rival.ride!
    assert.equal(other.outside, !onTracks)
    assert.equal(other.onRails, onTracks)
    if (!onTracks) assert.ok(Math.abs(g.rival.z - g.player.z - 6.4) < 0.01)
    else assert.ok(Math.abs(g.rival.z - g.player.z) < 0.01)
  }
})

test('Peers distinguish a drop from either railway route from a train strike', () => {
  const g = new Game()
  g.route(railroadId)
  g.start(true)
  const poses: Pose[] = []
  const room: Room = {
    players: [null, null],
    course: railroadId,
    weather: 0,
    lighting: 1,
    pace: 1,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const duel = new Duel(
    0,
    room,
    () => 30000,
    (p) => poses.push(p),
    () => {},
  )
  for (const wide of [false, true])
    for (const cause of ['edge', 'train'] as const) {
      const f = railRace.fork!
      const r = attach(g.player, advanceStation(f, f.start, 340, wide), 0, 62, railRace, wide)
      r.leave(g.player, cause)
      g.rival.ride = undefined
      g.lap.s = r.s
      duel.publish(g.player, g.lap, neutral(), true)
      duel.receive(poses.at(-1)!, 30000)
      duel.predict(g.rival, g.aiLap, 0, STEP, false)
      const other = g.rival.ride as Car['ride']
      assert.equal(other?.air?.cause, cause)
      if (cause === 'edge') assert.equal(other?.outside, wide)
      assert.ok(Math.hypot(g.player.x - g.rival.x, g.player.z - g.rival.z) < 0.01)
    }
})

test('Delayed 20 Hz updates keep a peer continuous through the right turn', () => {
  const g = new Game()
  g.route(railroadId)
  g.start(true)
  const room: Room = {
    players: [null, null],
    course: railroadId,
    weather: 0,
    lighting: 1,
    pace: 1,
    start: 0,
    time: 0,
    winner: -1,
    gates: [1, 1],
  }
  const delay = 18 // 150 ms at 120 Hz
  let tick = 0
  const clock = () => 30000 + tick * STEP * 1000
  const pending: Pose[] = []
  const duel = new Duel(
    0,
    room,
    clock,
    (p) => pending.push(p),
    () => {},
  )
  const r = attach(g.player, railRace.fork!.start - 5, 3, 14, railRace)
  const peer = g.rival
  for (; tick < 240; tick++) {
    const input = { ...neutral(), gas: 1, turn: +!r.onRails }
    r.drive(g.player, input, 0, 1, STEP)
    g.lap.s = r.s
    if (tick % 6 === 0) duel.publish(g.player, g.lap, input, true)
    if (tick < delay) continue
    if (tick % 6 === 0) duel.receive(pending.shift()!, clock() - 150)
    const { x, z, heading } = peer
    duel.predict(peer, g.aiLap, 0, STEP, false)
    if (tick > delay) {
      assert.ok(Math.hypot(peer.x - x, peer.z - z) < 0.45)
      assert.ok(Math.abs(angle(peer.heading - heading)) < 0.07)
    }
  }
  assert.ok(r.onRails && peer.ride?.onRails)
})

test('Every lap returns to the city with speed and the fifth finish wins', () => {
  const g = new Game()
  g.route(railroadId)
  g.rounds = 5
  g.start(true)
  g.mode = 'race'
  const c = g.player
  const { lap, circuit } = g
  assert.equal(circuit.gates.length, 10)
  assert.equal(lap.remainingKm(), '24.88–34.88 km')
  for (let i = 0; i < 50; i++) {
    const station = lap.goal.s
    if (station > railRace.entry && station <= railRace.exit) {
      attach(c, station - 0.05, 0, 38, railRace)
    } else {
      const p = circuit.sample(station - 0.05)
      c.place(p.x, p.z, p.heading)
      c.vx = 38 * Math.sin(p.heading)
      c.vz = -38 * Math.cos(p.heading)
    }
    g.tick(neutral())
    assert.equal(lap.passed, i + 1)
    assert.equal(lap.round, Math.min(1 + Math.floor((i + 1) / 10), 5))
    if (!lap.next) {
      assert.ok(!c.ride && Math.abs(c.x + 190) < 1 && Math.abs(c.z - 420) < 1)
      assert.ok(c.groundSpeed > 36)
      assert.ok(!lap.finish && g.racing)
    }
    if (i < 49) assert.equal(lap.finish, 0)
  }
  assert.ok(!c.ride && Math.abs(c.x + 190) < 1 && Math.abs(c.z - 420) < 1)
  assert.equal(lap.bestSplits().length, 10)
  assert.ok(g.lap.finish > 0 && g.wonGame)
})
test('Keep medals and store new times separately from the old ramp layout', () => {
  const key = 'jellyracer.v1.record.' + railroadId
  const data = new Map([[key, JSON.stringify({ medal: 2, time: 45, splits: [5, 16, 28, 37, 45] })]])
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  }
  const records = new Records(storage)
  assert.deepEqual(records.list[railroadId], { medal: 2, time: Infinity, splits: [] })
  assert.ok(records.finish(railroadId, [5, 15, 25, 35, 45, 50, 52, 55, 58, 60], 1))
  assert.equal(new Records(storage).list[railroadId].time, 60)
  assert.equal(JSON.parse(data.get(key)!).time, 45)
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
