import { hitCars } from '../src/game/collision.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Circuit, Pilot, Progress, braking, streets, grid } from '../src/game/circuit.ts'
import { cars } from '../src/game/cars.ts'
import { Game } from '../src/game/game.ts'
import { distance } from '../src/game/math.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'

test('A handbrake turn scores the slide, catches the exit and banks the longest drift', () => {
  const game = new Game()
  game.start(false)
  game.time = game.crowd.time = 20
  const drive = (ticks: number, controls: Partial<ReturnType<typeof neutral>>) => {
    const input = { ...neutral(), ...controls }
    for (let i = 0; i < ticks; i++) game.tick(input)
  }
  // Free roam, first right, keyboard steering. The same driving sequence
  // runs through the actual input manager in the drift recording.
  drive(324, { gas: 1 })
  assert.equal(game.driftBest, 0)
  drive(20, { brake: 1 })
  drive(56, { drift: true, turn: 1 })
  // Unwind at frame 310 after the crosswalk bump, as in the recorded run.
  drive(220, { turn: 1 })
  assert.ok(game.driftTimer > 0 && game.drift > 18)
  const best = game.driftBest
  drive(340, { gas: 1 })
  assert.equal(game.driftTimer, 0)
  assert.equal(game.driftBest, best)
  assert.equal(game.combo, 0)
  assert.ok(game.player.x > 65 && Math.abs(game.player.z + 60) < 5)
  assert.ok(game.player.speed * 3.6 > 100 && game.player.slip < 0.1)
  game.start(true)
  assert.equal(game.driftBest, 0)
})

test('The results camera sees both cars settle over their wheels after a finish mid-corner', () => {
  for (const i of cars.keys()) {
    const game = new Game()
    game.select(i)
    game.start(true)
    for (const car of game.drivers) {
      car.place(0, -156, 0)
      car.vz = -25
      for (let t = 0; t < 72; t++) car.step({ ...neutral(), gas: 1, turn: 1 }, 0)
      assert.ok(car.roll > 0.015)
    }
    const parked = game.drivers.map((c) => [c.x, c.z, c.heading, ...c.spin])
    game.finish()
    for (let t = 0; t < 120; t++) game.tick({ ...neutral(), gas: 1, turn: -1 })
    assert.deepEqual(
      game.drivers.map((c) => [c.x, c.z, c.heading, ...c.spin]),
      parked,
    )
    for (const c of game.drivers) {
      const road = c.wheelY.reduce((a, b) => a + b, 0) / 4
      assert.ok(Math.abs(c.height - road) < 0.002)
      assert.ok(Math.abs(c.roll) < 0.012 && Math.abs(c.pitch) < 0.012)
      assert.ok(Math.hypot(c.rollV, c.pitchV, c.heaveV) < 0.002)
    }
  }
})
test('A race freezes on pause, counts down, allows revs and rematches', () => {
  const game = new Game(),
    events: string[] = []
  game.onEvent = (name, param) => events.push(name + '-' + param)
  game.select(2)
  game.route(2)
  game.start(true)
  assert.deepEqual(
    game.drivers.map((c) => c.spec.id),
    ['yuzu', 'ramune', 'sakura', 'boba'],
  )
  game.paused = true
  game.tick(neutral())
  assert.equal(game.time, 0)
  game.paused = false
  const gas = { ...neutral(), gas: 1 }
  for (let i = 0; i < 3 / STEP; i++) game.tick(gas)
  assert.equal(game.mode, 'countdown')
  assert.ok(game.player.rpm > 6800)
  assert.equal(game.player.x, 300)
  assert.equal(game.player.z, 420 - 2.18)
  assert.equal(game.timer, 0)
  for (let i = 0; i < 1 / STEP; i++) game.tick(gas)
  assert.equal(game.mode, 'race')
  assert.ok(game.player.x > 301)
  assert.deepEqual(events.slice(0, 5), ['start-1', 'count-3', 'count-2', 'count-1', 'count-0'])
  game.start(true)
  assert.equal(game.course, 2)
  assert.equal(game.timer, 0)
  assert.equal(game.player.x, 300)
  assert.equal(game.player.z, 420 - 2.18)
  assert.equal(game.player.spec.id, 'yuzu')
})

test('The finish and later gates do not score before the intended gate', () => {
  const route = new Circuit(0)
  const lap = new Progress(route)
  const car = new Car(cars[0])
  for (const gate of [route.gates[2], route.gates.at(-1)!]) {
    car.place(gate.x, gate.z, gate.heading)
    car.vx = 20 * Math.sin(gate.heading)
    car.vz = -20 * Math.cos(gate.heading)
    assert.ok(!lap.update(car, 56))
    assert.equal(lap.next, 0)
  }
  const first = route.gates[0]
  car.place(first.x, first.z, first.heading)
  car.vx = -5
  assert.ok(!lap.update(car, 61))
  car.vx = 5
  assert.ok(lap.update(car, 62))
  assert.deepEqual(lap.splits, [62])
  assert.ok(!lap.update(car, 63))
  assert.equal(lap.finish, 0)
})

test('Recovery rewinds on the current straight without granting the next checkpoint', () => {
  const track = new Circuit(1)
  const car = new Car(cars[0])
  const lap = new Progress(track)
  for (let s = 0; s < 216; s += 1.25) {
    const p = track.sample(s)
    car.x = p.x
    car.z = p.z
    car.heading = p.heading
    lap.update(car, s / 32)
  }
  car.place(120, -240, 0)
  lap.update(car, 8)
  lap.restore(car)
  assert.ok(lap.s > 190 && lap.s < 202)
  assert.equal(lap.next, 0)
  assert.equal(lap.splits.length, 0)
  assert.ok(distance(car, track.sample(lap.s)) < 0.01)
})

for (const [index, course] of streets.entries())
  test(course.name + ' has a connected racing line and a complete clean AI lap for every chassis', () => {
    const track = new Circuit(index)
    assert.equal(track.gates.length, course.corners.length + 1)
    assert.ok(distance(track.points[0], track.points.at(-1)!) < 0.001)
    for (let i = 1; i < track.points.length; i++)
      assert.ok(distance(track.points[i - 1], track.points[i]) <= 1.501)
    for (const spec of cars) {
      const pilot = new Pilot(track)
      const car = new Car(spec).place(2.18, grid.z, 0)
      const lap = new Progress(track)
      for (let i = 1; i < 160 / STEP && !lap.finish; i++) {
        const input = pilot.drive(car, null, 0.77, 0.946)
        car.step(input, 0.77)
        lap.update(car, i * STEP)
        assert.ok(lap.off < 15)
      }
      assert.ok(lap.finish > 45 && lap.finish < 160, spec.name)
      assert.equal(lap.splits.length, track.gates.length)
      assert.deepEqual(
        lap.splits,
        [...lap.splits].sort((a, b) => a - b),
      )
    }
  })

test('Following the cues on a digital controller reaches the exit lane in the dry and in rain', () => {
  for (const wet of [0.04, 0.98])
    for (const spec of cars) {
      const car = new Car(spec).place(-2.18, grid.z, 0)
      const lap = new Progress(new Circuit())
      let cue = 0
      for (let i = 1; i < 1600 && !lap.next; i++) {
        const plan = braking(lap, car, wet)
        if (plan.brake && !cue) cue = i
        // Allow a third of a second to react, release both pedals for turn-in.
        const reacting = cue !== 0 && i - cue >= 40
        const brake = reacting && car.speed > plan.target
        const gas = !brake && !(reacting && car.heading < 1.183)
        const turn = car.z < -159 && car.heading < 1.44
        car.step({ gas: +gas, brake: +brake, turn: +turn, drift: false }, wet)
        lap.update(car, i * STEP)
      }
      assert.equal(lap.next, 1, spec.name)
      assert.ok(Math.abs(car.z + 180) < 8)
    }
})

test('Mochi leaves room when overtaking a stopped driver in three different lanes', () => {
  for (const spec of cars)
    for (const x of [-3, 0, 2.5]) {
      const rival = new Car(spec).place(2.14, grid.z, 0)
      const player = new Car(cars[0]).place(x, -99, 0)
      const pilot = new Pilot(new Circuit())
      for (let i = 0; i < 1000 && rival.z > -117; i++) {
        rival.step(pilot.drive(rival, player, 0.8, 0.94), 0.8)
        assert.equal(hitCars(rival, player), 0)
      }
      assert.ok(rival.z <= -117)
      assert.equal(player.x, x)
    }
})

test('Personal best and the highest trophy persist independently', async () => {
  const { Records } = await import('../src/game/records.ts')
  const saved = new Map<string, string>()
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, data: string) => {
      saved.set(key, data)
    },
  }
  const records = new Records(storage)
  const lap = Array.from({ length: 9 }, (_, i) => (i + 1) * 10)
  assert.equal(records.finish(0, lap, 1), true)
  assert.equal(
    records.finish(
      0,
      lap.map((t) => t * 1.1),
      2,
    ),
    false,
  )
  assert.equal(records.finish(0, [13, 25], 2), false)
  const updated = lap.map((t) => t * 0.96)
  assert.equal(records.finish(0, updated, -1), true)
  const next = new Records(storage)
  assert.deepEqual(next.list[0], { time: updated.at(-1), medal: 2, splits: updated })
  assert.equal(next.list[1].medal, -1)
  assert.equal(next.list[2].time, Infinity)
})

test('Damaged gate times cannot corrupt a trophy or create a false personal best', async () => {
  const { Records } = await import('../src/game/records.ts')
  const lap = Array.from({ length: 9 }, (_, i) => (i + 1) * 10)
  const records = new Records({
    getItem: (key) =>
      key.endsWith('.0') ? JSON.stringify({ time: 90, medal: 1, splits: lap.with(3, 25) }) : null,
    setItem: () => {},
  })
  for (const corrupt of [0, -1, NaN, Infinity, 30, 50]) {
    assert.equal(records.finish(0, lap.with(3, corrupt).with(8, 85), 2), false)
  }
  assert.equal(records.finish(0, lap.with(8, 87), 4), false)
  assert.deepEqual(records.list[0], { time: 90, medal: 1, splits: [] })
})

test('Missing the exit gate offers recovery after a grace period and never awards the skipped gate', () => {
  const track = new Circuit(0)
  const lap = new Progress(track)
  const car = new Car(cars[0])
  const after = track.sample(track.gates[0].s + 31)
  car.place(after.x, after.z, after.heading)
  car.vx = 12
  lap.update(car, 11)
  assert.equal(lap.missed, true)
  assert.equal(lap.offerRecovery, false)
  lap.update(car, 12.4)
  assert.equal(lap.offerRecovery, true)
  assert.equal(lap.next, 0)
  lap.restore(car)
  assert.equal(lap.offerRecovery, false)
  assert.equal(lap.next, 0)
  assert.equal(car.z, grid.z)
  assert.deepEqual(lap.splits, [])
})
