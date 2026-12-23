import test from 'node:test'
import assert from 'node:assert/strict'
import { cars } from '../src/game/cars.ts'
import { braking, Circuit, courses } from '../src/game/circuit.ts'
import { Game } from '../src/game/game.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { PowerField } from '../src/game/powers.ts'
import { behind, collect, layout, loadout, spent, touches } from '../src/game/pickups.ts'
import { attach } from '../src/game/ride.ts'
import { alpineId, alpineTrack, railRace, towerTrack } from '../src/game/skyway.ts'
import { hairpin } from '../src/game/snow.ts'

const street = (x = 0, z = 0) => new Car(cars[0]).place(x, z, 0)
const drive = { ...neutral(), gas: 1 }

test('Every circuit offers all four powers, with steadily more refills at easier difficulties', () => {
  for (const i of courses.keys()) {
    const c = new Circuit(i)
    const maps = [0, 1, 2].map((level) => layout(c, level))
    assert.ok(maps[0].length > maps[1].length && maps[1].length > maps[2].length, c.name)
    for (const map of maps) {
      assert.equal(new Set(map.map((item) => item.kind)).size, 4)
      for (const item of map) {
        assert.ok(item.s < c.length)
        assert.equal(map[item.id], item)
        const road = item.outside ? c.track!.at(item.s, true).pos : c.sample(item.s)
        assert.ok(Math.hypot(item.x - road.x, item.z - road.z) < 2.25)
        if (item.deck) {
          const track = c.track!
          const p = track.at(item.s, item.outside)
          assert.ok(p.up.y > 0.82 && Math.abs(p.pos.y - item.y) < 1.5)
          if (track.gap) assert.ok(item.s < track.gap.start || item.s > track.gap.end)
          assert.ok(touches(item, item.x, item.z, item.s, item.u, item.outside))
          assert.ok(!touches(item, item.x, item.z, item.s + 45, item.u, item.outside))
          assert.ok(!touches(item, item.x, item.z))
        } else {
          assert.ok(touches(item, item.x, item.z))
          assert.ok(!touches(item, item.x, item.z, 1000, 0))
        }
      }
    }
  }
})

test('The long mountain route tracks more than 64 personal pickups without duplicates or overflow', () => {
  const items = layout(new Circuit(alpineId), 0)
  const mine = loadout(),
    yours = loadout()
  assert.ok(items.length > 100)
  for (const item of items) {
    assert.ok(collect(mine, item))
    assert.equal(mine.stock[item.kind], 1)
    mine.stock[item.kind]--
    assert.ok(!collect(mine, item))
    assert.ok(!spent(yours, item.id))
  }
  assert.ok(items.every((p) => spent(mine, p.id)))
  assert.ok(collect(yours, items[0]))
  assert.ok(collect(yours, items[3]))
  assert.equal(yours.stock[0], 2)
  assert.equal(collect(yours, items[6]), false)
  assert.equal(spent(yours, items[6].id), false)
})

test('Power buttons respect the countdown, pause, recovery, finish and rematches', () => {
  const game = new Game()
  assert.ok(!game.usePower(1))
  game.rounds = 2
  game.start(true)
  assert.deepEqual(game.powers.kit.stock, [0, 0, 0, 0])
  for (const id of [0, 1, 2] as const) assert.ok(!game.usePower(id))
  game.mode = 'race'
  for (const id of [0, 1, 2] as const) assert.ok(!game.usePower(id))
  for (const item of game.powers.items.slice(0, 3)) {
    game.player.place(item.x, item.z, item.heading)
    assert.equal(game.powers.pickup(game.player, false), item)
  }
  assert.deepEqual(game.powers.kit.stock, [1, 1, 1, 0])
  game.mode = 'countdown'
  assert.ok(!game.usePower(2))
  game.mode = 'race'
  game.paused = true
  assert.ok(!game.usePower(0))
  game.paused = false
  for (const id of [0, 1, 2] as const) {
    assert.ok(game.usePower(id))
    assert.ok(!game.usePower(id))
  }
  game.paused = true
  game.frame(neutral(), 20)
  assert.equal(game.player.glue, 5)
  assert.equal(game.player.smoke, 5)
  assert.equal(game.powers.slicks[0].left, 12)
  game.paused = false
  game.recover()
  assert.deepEqual(game.powers.kit.stock, [0, 0, 0, 0])
  assert.ok(collect(game.powers.kit, game.powers.items[4]))
  game.finish()
  assert.ok(!game.usePower(1))
  game.start(true)
  assert.equal(game.mode, 'countdown')
  assert.deepEqual(game.powers.kit.stock, [0, 0, 0, 0])
  assert.equal(game.powers.clouds.length + game.powers.slicks.length, 0)
  assert.equal(game.player.glue + game.player.oil + game.player.smoke, 0)
})

test('Refills work in free roam and reappear after thirty seconds. Staying at a pickup cannot stockpile charges', () => {
  const g = new Game()
  g.start(false)
  const car = g.player,
    field = g.powers
  assert.deepEqual(field.kit.stock, [0, 0, 0, 0])
  const p = field.items[0]
  car.place(p.x, p.z, p.heading)
  assert.equal(field.pickup(car, true), p)
  assert.equal(field.kit.stock[0], 1)
  assert.ok(g.usePower(0))
  assert.ok(!g.usePower(0))
  for (let i = 0; i < 3599; i++) field.tick([car], STEP, car)
  assert.equal(field.pickup(car, true), undefined)
  field.tick([car], STEP, car)
  assert.equal(field.pickup(car, true), p)
  assert.equal(field.kit.stock[0], 1)
})

test('A boosted driver still gets the refill at the fastest supported street speed', () => {
  const game = new Game()
  game.select(3)
  game.start(true)
  game.mode = 'race'
  const item = game.powers.items[0]
  game.player.place(item.x, item.z + 6, 0)
  game.player.vz = -166
  game.player.speed = 166
  game.frame(neutral(), 0.065)
  assert.deepEqual(game.powers.kit.stock, [1, 0, 0, 0])
  assert.ok(!game.powers.available(item.id))
})

test('Brake cues account for whether glue will last through the corner', () => {
  const { player, lap } = new Game()
  lap.s = 131
  player.speed = 51
  assert.ok(braking(lap, player, 1).brake)
  player.glue = 5
  assert.ok(!braking(lap, player, 1).brake)
  player.oil = 1
  assert.ok(braking(lap, player, 1).brake)
  player.oil = 0
  player.glue = 0.28
  assert.ok(braking(lap, player, 1).brake)
})

test('Glue holds a 29 metre street corner at 216 km/h even in standing water', () => {
  for (const spec of cars) {
    const c = new Car(spec).place(0, 0, 0)
    c.vz = -60
    c.film.fill(1)
    c.glue = 5
    let steps = 0
    while (c.heading < Math.PI / 2 && steps++ < 114) c.step({ ...drive, turn: 1, drift: true }, 1)
    assert.ok(steps < 114)
    assert.ok(Math.abs(c.x - 29) < 2 && Math.abs(c.z + 29) < 3)
    assert.ok(c.groundSpeed > 50)
    assert.equal(c.lateral, 0)
    assert.equal(c.slip, 0)
    assert.equal(c.hand, 0)
  }
})

test('Glue can carry a nitro jet around every alpine hairpin on snow', () => {
  let snow = false
  for (const p of alpineTrack.sections.filter(hairpin)) {
    const c = new Car(cars[3])
    const r = attach(c, p.start, 0, 129, alpineTrack)
    c.nitro = 1
    c.glue = 5
    let steps = 0
    while (r.s < p.end && steps++ < 240) {
      r.drive(c, { ...drive, turn: p.turn, drift: true }, 1, 2, STEP)
      snow ||= r.snow > 0.55
      assert.equal(c.slip, 0)
      assert.equal(r.impact, 0)
      assert.ok(Math.abs(r.u) < 5.5)
    }
    assert.ok(r.s >= p.end && r.v > 110)
  }
  assert.ok(snow)
})

test('Oil is dropped behind the car, coats rivals for 2.25 s, overrides glue and leaves its owner alone', () => {
  const field = new PowerField()
  const a = street(3, -75),
    b = street(3, -68.8)
  a.heading = Math.PI / 2
  const west = behind(a)
  assert.equal(west.x, -3.2)
  assert.equal(west.z, -75)
  a.heading = 0
  b.speed = 30
  b.vz = -30
  b.glue = 5
  field.apply(a, 1)
  const slick = field.slicks[0]
  assert.ok(Math.abs(slick.z - b.z) < 0.001)
  a.z = b.z
  assert.equal(field.tick([a, b], STEP, b), true)
  assert.ok(!b.glued && b.oil && b.glue > 0)
  assert.equal(a.oil, 0)
  assert.equal(b.gripScale, 0.45)
  assert.equal(Math.abs(b.vx), 4)
  const kick = b.vx
  assert.equal(field.tick([a, b], STEP, b), false)
  assert.equal(b.vx, kick)
  for (let i = 0; i < 80; i++) b.step(drive, 0.9)
  assert.ok(b.slip > 0.22 && Math.abs(b.lateral) > 3)
  b.z = 0
  for (let i = 0; i < 269; i++) field.tick([a, b], STEP, b)
  assert.equal(b.gripScale, 0.45)
  field.tick([a, b], STEP, b)
  assert.ok(b.glued && !b.oil)
  assert.equal(b.gripScale, 1)
  for (let i = 272; i < 1440; i++) field.tick([a, b], STEP, b)
  assert.equal(field.slicks.length, 0)
  assert.equal(b.glue, 0)
})

test('Every car can dodge a centred railway slick on either side and the full length still coats the tyres', () => {
  const field = new PowerField()
  const owner = street()
  const fork = railRace.fork!
  const s = (fork.start + fork.end) / 2
  attach(owner, s + 6.2, 0, 50, railRace)
  field.apply(owner, 1)
  for (const spec of cars) {
    const contact = (u: number, along: number) => {
      const car = new Car(spec)
      const ride = attach(car, s + along, u, 200 / 3.6, railRace)
      field.tick([car], STEP, car)
      assert.equal(Math.abs(ride.du), car.oil ? 4 : 0)
      return car.oil > 0
    }
    for (const side of [-1, 1]) {
      // A 3.45 m wide patch plus 0.95 m to the outer tyre on each side.
      assert.ok(contact(side * 2.67, 0))
      assert.ok(!contact(side * 2.68, 0))
      assert.ok(!contact(side * 3.2, 0))
      assert.ok(contact(0, side * (4.59 + spec.axle)))
      assert.ok(!contact(0, side * (4.61 + spec.axle)))
    }
  }
})

test('Oil on the spiral follows the correct deck, even with another car at the same world position', () => {
  const field = new PowerField()
  const a = street(),
    b = street(),
    under = street()
  const spiral = towerTrack.sections.find((s) => s.kind === 'spiral')!
  const s = spiral.start + 156
  attach(a, s, 1, 46, towerTrack)
  const r = attach(b, s - 6.2, 1, 46, towerTrack)
  under.place(b.x, b.z, b.heading)
  field.apply(a, 1)
  field.tick([a, b, under], STEP, b)
  assert.equal(b.gripScale, 0.45)
  assert.equal(r.du, 4)
  assert.ok(!under.oil)
  b.oil = 0
  r.s += 55
  field.tick([a, b, under], STEP, b)
  assert.ok(!b.oil)
})

test('A short landing keeps the oil charge until the road can support the entire slick', () => {
  const field = new PowerField(new Circuit(0))
  assert.ok(collect(field.kit, field.items[1]))
  const car = street()
  const end = towerTrack.gap!.end
  attach(car, end + 2, 0, 46, towerTrack)
  assert.equal(field.use(car, 1), false)
  assert.equal(field.kit.stock[1], 1)
  assert.equal(field.slicks.length, 0)
  attach(car, end + 125, 0, 46, towerTrack)
  assert.ok(field.use(car, 1))
  assert.ok(field.slicks[0].s! > end + 110)
})

test('Smoke emits for exactly five seconds, blocks labels and slows an AI caught in the cloud', () => {
  const a = street(),
    b = street(0, 4),
    field = new PowerField()
  field.apply(a, 2)
  for (let i = 0; i < 599; i++) field.tick([a, b], STEP, b)
  assert.ok(a.smoke > 0)
  assert.ok(field.obscured(b, a))
  assert.ok(!field.obscured(a, b))
  assert.ok(field.visibility(b) < 0.7)
  assert.equal(field.visibility(street(12, 4)), 1)
  field.tick([a, b], STEP, b)
  assert.equal(a.smoke, 0)
  for (let i = 0; i < 240; i++) field.tick([a, b], STEP, b)
  assert.equal(field.clouds.length, 0)
  assert.equal(field.visibility(b), 1)
  assert.ok(!field.obscured(b, a))
})

function collectForRival(field: PowerField, car: Car, kind: number) {
  const bottle = field.items[kind]
  const { x, z } = car
  car.x = bottle.x
  car.z = bottle.z
  field.defend(car, car, 2)
  car.x = x
  car.z = z
  assert.ok(field.available(bottle.id))
  assert.deepEqual(field.kit.stock, [0, 0, 0, 0])
}

test('A rival only deploys defensive powers under pursuit on Sport and Pro', () => {
  for (const level of [0, 1, 2]) {
    const a = street(),
      b = street(0, level === 2 ? 44 : 19),
      field = new PowerField(new Circuit(), level)
    a.speed = 24
    b.speed = 26
    for (let i = 0; i < 1000; i++) field.tick([a, b], STEP, b)
    field.defend(a, b, level)
    assert.equal(field.slicks.length + a.smoke, 0)
    collectForRival(field, a, 1)
    collectForRival(field, a, 2)
    field.defend(b, a, level)
    assert.equal(field.slicks.length + b.smoke, 0)
    field.defend(a, b, level)
    assert.equal(!!a.smoke, level === 1)
    assert.equal(field.slicks.length, level === 2 ? 1 : 0)
  }
})

test('A Pro rival gives a pursuing driver a full second to dodge oil', () => {
  const a = street(),
    b = street(0, 24),
    field = new PowerField(new Circuit(), 2)
  collectForRival(field, a, 1)
  collectForRival(field, a, 2)
  field.nextLap(a)
  a.speed = 29
  b.speed = 31
  for (let i = 0; i < 1000; i++) field.tick([a, b], STEP, b)
  field.defend(a, b, 2)
  assert.equal(field.slicks.length, 0)
  assert.equal(a.smoke, 5)
  b.z = 48
  for (let i = 0; i < 2100; i++) field.tick([a, b], STEP, b)
  field.defend(a, b, 2)
  assert.equal(field.slicks.length, 1)
})
