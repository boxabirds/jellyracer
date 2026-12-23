import test from 'node:test'
import assert from 'node:assert/strict'
import { cars } from '../src/game/cars.ts'
import { grid } from '../src/game/circuit.ts'
import { Game, difficulties } from '../src/game/game.ts'
import { neutral, STEP } from '../src/game/physics.ts'
import { rivals } from '../src/game/rivals.ts'
import { attach } from '../src/game/ride.ts'
import { alpineId, deckHalfWidth, skylineId, towerId } from '../src/game/skyway.ts'
import { gridLanes } from '../src/net/protocol.ts'

const idle = neutral()

test('Solo fills the four lanes once, preserves the selected car and keeps each driver independent', () => {
  const g = new Game()
  g.rounds = 4
  for (const [i, model] of cars.entries()) {
    g.select(i)
    g.start(true)
    assert.equal(g.player.spec, model)
    assert.deepEqual(
      g.drivers.map((c) => c.x),
      gridLanes,
    )
    assert.deepEqual(g.drivers.map((c) => c.spec.id).sort(), cars.map((c) => c.id).sort())
    assert.deepEqual(
      g.opponents.map((o) => g.driverName(o.slot)),
      ['Mochi', 'Tora', 'Sumi'],
    )
    assert.equal(new Set(g.opponents.map((o) => g.driverColor(o.slot))).size, 3)
    assert.equal(new Set(g.soloRivals.map((o) => o.pilot)).size, 3)
    assert.equal(new Set(g.soloRivals.map((o) => o.nitro)).size, 3)
    assert.ok(g.opponents.every((d) => d.lap.rounds === 4 && d.car.z === grid.z))
    assert.equal(g.rival, g.opponents[0].car)
  }
  g.start(false)
  assert.equal(g.soloRivals.length, 0)
  assert.equal(g.opponents.length, 1)
  assert.equal(g.driverName(g.opponents[0].slot), 'Mochi')
  assert.equal(g.drivers.length, 2)
})

test('Tora launches first, then Mochi, then Sumi. Reactions shorten at each difficulty', () => {
  const reactions: number[][] = []
  for (const level of difficulties.keys()) {
    const g = new Game()
    g.difficulty = level
    g.start(true)
    while (g.mode === 'countdown') {
      g.tick(idle)
      assert.ok(g.drivers.every((car) => car.z === grid.z))
    }
    const times = [0, 0, 0]
    for (let i = 0; i < 2 / STEP; i++) {
      g.tick(idle)
      for (const [j, r] of g.soloRivals.entries()) if (!times[j] && r.car.z < grid.z) times[j] = g.timer
    }
    assert.ok(times[1] > 0 && times[1] < times[0] && times[0] < times[2])
    assert.equal(g.place, 4)
    reactions.push(times)
  }
  for (const i of rivals.keys())
    assert.ok(reactions[0][i] > reactions[1][i] && reactions[1][i] > reactions[2][i])
})

test('Mochi, Tora and Sumi all need bottles and spend only their own charges', () => {
  const g = new Game()
  g.difficulty = 2
  g.start(true)
  const { powers, soloRivals } = g
  const all = [powers.kit, ...soloRivals.map((b) => powers.rival(b.car).kit)]
  assert.equal(new Set(all).size, 4)
  for (const kit of all) assert.deepEqual(kit, { stock: [0, 0, 0, 0], collected: [] })
  const [mochi, tora, sumi] = soloRivals
  const oil = powers.items.find((b) => b.kind === 1)!
  for (const rival of soloRivals) {
    const { car } = rival
    car.place(oil.x, oil.z, oil.heading)
    car.speed = 18
    assert.equal(powers.use(car, 1, powers.rival(car).kit), false)
    const input = rival.controls([car], powers, 2, 0, 10, STEP)
    assert.ok(Number.isFinite(input.turn))
    assert.deepEqual(powers.rival(car).kit.stock, [0, 1, 0, 0])
  }
  powers.nextLap(tora.car)
  assert.ok(powers.rival(mochi.car).kit.collected.length)
  assert.equal(powers.rival(tora.car).kit.collected.length, 0)
  const chase = g.player
  powers.tick(g.drivers, 9, g.player)
  for (const r of soloRivals) {
    r.car.place(0, -50, 0)
    r.car.speed = 18
    chase.place(0, -10, 0)
    chase.speed = 23
    r.controls([r.car, chase], powers, 2, 0, 10, STEP)
  }
  assert.deepEqual(
    all.map((k) => k.stock[1]),
    [0, 1, 1, 0],
  )
  assert.equal(powers.slicks.length, 1)
  assert.equal(powers.slicks[0].owner, sumi.car)
  g.restart()
  for (const bot of g.soloRivals) assert.deepEqual(g.powers.rival(bot.car).kit.stock, [0, 0, 0, 0])
  assert.equal(g.powers.slicks.length, 0)
})

test('The whole field hunts for glue, with Sumi steering for the centre of the bottle', () => {
  const g = new Game()
  g.start(true)
  const { powers, soloRivals } = g
  const target = powers.items[0]
  const lines = soloRivals.map((bot) => {
    const { car, lap } = bot
    lap.s = target.s - 21
    car.place(0, grid.z - lap.s, 0)
    car.speed = 17
    bot.controls([car], powers, 1, 0, 4, STEP)
    return bot.line
  })
  assert.equal(lines[2], target.u)
  assert.ok(lines.slice(0, 2).every((v) => v * target.u > 0 && Math.abs(v) < Math.abs(target.u)))
  assert.ok(target.u !== 0)
  const sumi = soloRivals[2]
  sumi.car.place(target.x, target.z, target.heading)
  sumi.controls([sumi.car], powers, 1, 0, 5, STEP)
  assert.ok(powers.rival(sumi.car).kit.stock[0] || sumi.car.glue)
  // Driving back towards a spent bottle does not trigger another swerve.
  sumi.car.place(0, grid.z - sumi.lap.s, 0)
  sumi.controls([sumi.car], powers, 1, 0, 6, STEP)
  assert.equal(sumi.line, 0)
})

test('Tora waits for clear road and spends a single real nitro tank', () => {
  const g = new Game()
  g.route(1)
  g.start(true)
  const tora = g.soloRivals[1]
  tora.car.place(0, -12, 0)
  tora.lap.s = 24
  tora.car.speed = 16
  g.player.place(0, -27, 0)
  const drive = () => tora.controls([tora.car, g.player], g.powers, 2, 0, 10, STEP)
  drive()
  assert.ok(tora.nitro.ready)
  g.player.place(0, 30, 0)
  drive()
  assert.ok(tora.car.nitro > 0)
  assert.equal(tora.nitro.remaining, tora.car.spec.nitro.duration - STEP)
  for (let t = 0; t < tora.car.spec.nitro.duration / STEP; t++) drive()
  assert.equal(tora.car.nitro, 0)
  assert.ok(tora.nitro.cooldown > 19)
})

test('Sumi saves the Boba tank for an overtaking opportunity on the longer straight', () => {
  const g = new Game()
  g.route(1)
  g.start(true)
  const sumi = g.soloRivals[2]
  const { car, lap, nitro } = sumi
  const approach = (next: number, gap: number, offset = 30) => {
    lap.next = next
    lap.s = (g.circuit.gates[next - 1]?.s ?? 0) + offset
    const a = g.circuit.sample(lap.s)
    const b = g.circuit.sample(lap.s + gap)
    car.place(a.x, a.z, a.heading)
    car.speed = 18
    g.player.place(b.x, b.z, b.heading)
    sumi.controls([car, g.player], g.powers, 2, 0, 44, STEP)
  }
  approach(0, 49, 120)
  assert.ok(nitro.ready)
  approach(2, 12)
  assert.ok(nitro.ready)
  approach(2, 49)
  assert.equal(nitro.remaining, 7.5 - STEP)
})

test('Pro drivers spot an oil slick earlier and give it room even with traffic ahead', () => {
  const g = new Game()
  g.start(true)
  const { player, powers } = g
  const [mochi, tora] = g.soloRivals
  const bottle = powers.items.find((item) => item.kind === 1)!
  player.place(bottle.x, bottle.z, bottle.heading)
  assert.equal(powers.pickup(player, false), bottle)
  player.place(0, -103, 0)
  assert.equal(g.usePower(1), false) // Still on the grid.
  assert.equal(powers.use(player, 1), true)
  mochi.lap.s = 60
  mochi.car.place(0, grid.z - 60, 0)
  mochi.car.speed = 24
  tora.car.place(0, -65, 0)
  const drive = (level: number) => mochi.controls([mochi.car, tora.car], powers, level, 0, 8, STEP)
  drive(1)
  assert.equal(mochi.evading, false)
  drive(2)
  assert.ok(mochi.evading)
  // Check the chosen line against the same tyre footprint as a player.
  mochi.car.place(mochi.line, powers.slicks[0].z, 0)
  powers.tick([mochi.car], STEP, mochi.car)
  assert.equal(mochi.car.oil, 0)
  powers.tick(g.drivers, 12, player)
  drive(2)
  assert.equal(mochi.evading, false)
})

test('A rival can take the lead on a later lap and win from any starting lane', () => {
  for (const id of rivals.keys()) {
    const g = new Game()
    g.rounds = 2
    g.start(true)
    g.mode = 'race'
    const winner = g.soloRivals[id]
    const gates = g.circuit.gates.length
    g.lap.follow(gates + 2, 300)
    winner.lap.follow(gates, 10)
    assert.ok(g.leading)
    assert.equal(g.place, 1)
    winner.lap.follow(gates * 2 - 1, g.circuit.length - 0.02)
    assert.equal(g.place, 2)
    assert.equal(g.leading, false)
    const car = winner.car
    car.place(gridLanes[winner.slot], grid.z + 0.01, 0)
    car.vz = -20
    car.speed = 20
    g.timer = 189
    g.tick(idle)
    assert.equal(g.mode, 'results')
    assert.equal(winner.lap.finish, g.timer)
    assert.equal(g.bestRival?.slot, winner.slot)
    assert.equal(g.wonGame, false)
    assert.equal(g.place, 2)
  }
})

test('Falling over a Skyline edge eliminates the affected rival on Pro, but still recovers on Sport', () => {
  for (const level of [1, 2]) {
    const g = new Game()
    g.route(skylineId)
    g.difficulty = level
    g.start(true)
    g.mode = 'race'
    g.timer = 10
    const [mochi, tora, sumi] = g.soloRivals
    const launch = (bot: typeof mochi) => {
      bot.lap.next = 1
      const ride = attach(bot.car, 718, 0, 59)
      ride.u = deckHalfWidth - 0.492
      ride.du = 5.8
      g.tick(idle)
      assert.equal(ride.air?.cause, 'edge')
      for (let n = 0; n < 1200 && !bot.retired && bot.car.ride === ride; n++) g.tick(idle)
      assert.equal(g.mode, 'race')
      assert.equal(g.out, false)
    }
    launch(mochi)
    if (level === 1) {
      assert.equal(mochi.retired, 0)
      assert.equal(g.drivers.length, 4)
      assert.ok(mochi.car.ride && !mochi.car.ride.air)
      continue
    }
    assert.ok(mochi.retired > 0)
    assert.equal(g.drivers.length, 3)
    assert.deepEqual(
      g.opponents.map((o) => g.driverName(o.slot)),
      ['Tora', 'Sumi'],
    )
    assert.equal(g.soloOrder.at(-1)?.slot, 1)
    launch(sumi)
    launch(tora)
    assert.deepEqual(g.drivers, [g.player])
    assert.equal(g.bestRival, undefined)
    assert.equal(g.place, 1)
    assert.equal(g.wonGame, false)
    assert.deepEqual(
      g.soloOrder.map((d) => d.slot),
      [0, 2, 3, 1],
    )
    g.restart()
    assert.equal(g.opponents.length, 3)
    assert.ok(g.soloRivals.every((bot) => !bot.retired))
  }
})

test('Tora spends nitro off the grid on Pro, saving it for a clear run on Sugar Rush', () => {
  for (const level of difficulties.keys()) {
    for (const route of [0, 2]) {
      const g = new Game()
      g.route(route)
      g.difficulty = level
      g.start(true)
      const tora = g.soloRivals[1]
      while (g.mode === 'countdown') g.tick(idle)
      assert.ok(tora.nitro.ready)
      for (let i = 0; i < 1 / STEP; i++) g.tick(idle)
      assert.equal(tora.nitro.remaining > 0, level === 2 && route === 0)
    }
  }
})

test('Rivals can boost on mountain straights but save the tank before a hairpin or the Spire jump', () => {
  for (const route of [alpineId, towerId]) {
    const g = new Game()
    g.route(route)
    g.start(true)
    const track = g.circuit.track!
    for (const bot of g.soloRivals) {
      const drive = (s: number) => {
        attach(bot.car, s, 0, 31, track)
        bot.lap.s = s
        bot.controls([bot.car], g.powers, 2, 0, 40, STEP)
      }
      if (route === alpineId) {
        drive(3450)
        assert.ok(bot.nitro.ready)
        drive(3070)
        assert.ok(bot.nitro.remaining > 0)
      } else {
        drive(track.gap!.start - 130)
        assert.ok(bot.nitro.ready)
      }
    }
  }
})

test('Each driver keeps race pace and gets quicker on the next setting in a full wet Neon Loop race', () => {
  const times = difficulties.map((_, level) => {
    const g = new Game()
    g.difficulty = level
    g.weather.preset = 2
    g.start(true)
    g.player.place(-2.18, 36, 0)
    const powered = new Set<number>()
    const boosted = new Set<number>()
    for (const bot of g.soloRivals) bot.lap.restore = () => assert.fail('Clean race required')
    for (let step = 0; step < 158 / STEP && g.soloRivals.some((bot) => !bot.lap.finish); step++) {
      g.tick(idle)
      for (const { car, slot } of g.soloRivals) {
        if (car.glue || car.smoke || g.powers.slicks.some((s) => s.owner === car)) powered.add(slot)
        if (car.nitro) boosted.add(slot)
      }
    }
    assert.ok(g.soloRivals.every((r) => r.lap.finish > 0 && r.lap.splits.length === g.circuit.gates.length))
    for (const { car } of g.soloRivals) assert.ok(g.powers.rival(car).kit.collected.length > 0)
    assert.equal(powered.size, 3)
    for (const { profile, topSpeed } of g.soloRivals)
      assert.ok(topSpeed * 3.6 >= 200, profile.name + ' did not reach 200 km/h')
    assert.deepEqual([...boosted].sort(), [1, 2, 3])
    const laps = g.soloRivals.map((r) => r.lap.finish)
    assert.ok(Math.min(...laps) < [95, 73, 51][level], 'Leader ' + laps)
    assert.ok(Math.max(...laps) < [104, 82, 57][level], 'Field ' + laps)
    return laps
  })
  for (const i of rivals.keys()) {
    assert.ok(times[1][i] < times[0][i] * 0.95)
    assert.ok(times[2][i] < times[1][i] * 0.95)
  }
})
