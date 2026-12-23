import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game/game.ts'
import { neutral } from '../src/game/physics.ts'
import { iceDuration } from '../src/game/ice.ts'
import { layout, powers, spent } from '../src/game/pickups.ts'
import { inCity, HALF_ROAD } from '../src/game/map.ts'
import { arcade, insideMall } from '../src/game/mall.ts'
import { entrances } from '../src/game/skyway.ts'
import {
  bumper,
  changeIt,
  Contacts,
  newTag,
  mallBarriers,
  TagContacts,
  tagDuration,
  tagGrace,
  tagLocked,
  touching,
} from '../src/game/tag.ts'

test('Bumper contact passes IT once, with no instant tag-back or parked ping-pong', () => {
  const tag = newTag(0),
    hits = new Contacts()
  assert.equal(hits.meet(tag, 1, 2, true, 0.5), false)
  assert.ok(hits.meet(tag, 0, 1, true, 1))
  assert.equal(tag.it, 1)
  assert.equal(tagLocked(tag, 1), tagGrace)
  assert.equal(hits.meet(tag, 1, 0, true, 4), false)
  assert.equal(hits.meet(tag, 0, 1, false, 4.1), false)
  assert.ok(hits.meet(tag, 1, 0, true, 4.2))
  hits.meet(tag, 1, 0, false, 4.3)
  assert.equal(hits.meet(tag, 1, 0, true, 4.9), false)
  assert.ok(hits.meet(tag, 0, 3, true, 5))
  assert.deepEqual(tag.tags, [2, 1, 0, 0])
  assert.equal(changeIt(tag, 0, tagDuration), false)
  assert.equal(changeIt(tag, 0, tagDuration + 1), false)
  assert.equal(tag.it, 3)
})

test('The last chaser has exactly three seconds of protection. Other drivers stay eligible', () => {
  const tag = newTag(0)
  assert.ok(changeIt(tag, 1, 2))
  assert.deepEqual(
    [2, 3, 4, 4.999, 5].map((t) => Math.ceil(tagLocked(tag, t))),
    [3, 2, 1, 1, 0],
  )
  assert.equal(changeIt(tag, 0, 4.999), false)
  assert.ok(changeIt(tag, 0, 5))
  assert.ok(changeIt(tag, 2, 5.5))
  assert.equal(changeIt(tag, 0, 8.499), false)
  assert.deepEqual(tag.tags, [2, 1, 0, 0])
})

test('Frozen solo chasers keep IT on impact, including AI. A frozen runner can still be caught', () => {
  for (const hunter of [0, 1]) {
    const g = new Game()
    g.startTag()
    g.countdown = 0
    g.tick(neutral())
    g.tag = newTag(hunter)
    const chaser = g.drivers[hunter],
      runner = g.drivers[1 - hunter]
    chaser.place(0, 0, 0)
    runner.place(0, 3.7, 0)
    g.powers.blast(runner, [chaser])
    assert.equal(chaser.frozen, iceDuration)
    g.tick(neutral())
    assert.ok(touching(bumper(chaser), bumper(runner)))
    assert.deepEqual(g.tag, newTag(hunter))
    g.powers.tick(g.drivers, iceDuration, g.player)
    assert.equal(chaser.frozen, 0)
    g.tick(neutral())
    assert.deepEqual(g.tag, newTag(hunter), 'thawing does not replay a bump')
    runner.place(0, -12, 0)
    g.tick(neutral())
    runner.place(0, -3.7, 0)
    g.powers.blast(chaser, [runner])
    assert.equal(runner.frozen, iceDuration)
    g.tick(neutral())
    assert.equal(g.tag.it, 1 - hunter)
    assert.equal(g.tag.tags[hunter], 1)
  }
})

test('All four pickups are spread over city streets and return independently to each driver', () => {
  const game = new Game()
  game.startTag()
  const field = game.powers
  const counts = [0, 1, 2].map((pace) => {
    const items = layout(game.circuit, pace, false, true)
    assert.ok(items.every((item, i) => item.id === i && !item.deck && inCity(item.x, item.z, HALF_ROAD)))
    assert.ok(
      items.some((p) => p.z < -420),
      'the mall is part of the city',
    )
    for (let k = 0; k < 4; k++) assert.ok(items.filter((p) => p.kind === k).length >= 8)
    return items.length
  })
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2])
  assert.deepEqual(field.kit.stock, [0, 0, 0, 0])
  game.countdown = 0
  game.tick(neutral())
  for (const [kind] of powers.entries()) {
    const item = field.items.find((p) => p.kind === kind)!
    assert.equal(game.usePower(item.kind), false)
    game.player.place(item.x, item.z, item.heading)
    game.tick(neutral())
    assert.equal(field.kit.stock[kind], 1)
    assert.ok(game.usePower(item.kind))
    assert.equal(field.kit.stock[kind], 0)
    assert.equal(field.available(item.id), false)
  }
  const item = field.items.find((p) => p.kind === 0)!
  const ai = field.rival(game.rival).kit
  game.rival.place(item.x, item.z, item.heading)
  field.tick(game.drivers, 2, game.player)
  assert.equal(field.pickup(game.rival, true, ai)?.id, item.id)
  field.tick(game.drivers, 28, game.player)
  assert.ok(field.available(item.id))
  assert.ok(spent(ai, item.id))
  field.tick(game.drivers, 2, game.player)
  assert.ok(!spent(ai, item.id))
})

test('Mall Tag starts inside, keeps all four bottles on the shop floor and preserves the area for rematches', () => {
  const g = new Game()
  const sizes = [0, 1, 2].map((pace) => {
    g.difficulty = pace
    g.startTag(true)
    assert.ok(g.mallOnly && g.tag)
    assert.ok(g.drivers.every((c) => insideMall(c.x, c.z)))
    assert.ok(g.powers.items.every((p) => insideMall(p.x, p.z) && !p.deck))
    assert.equal(new Set(g.powers.items.map((p) => p.kind)).size, 4)
    g.countdown = 0
    g.tick(neutral())
    assert.deepEqual(g.powers.kit.stock, [0, 0, 0, 0])
    return g.powers.items.length
  })
  assert.deepEqual(sizes, [19, 15, 10])
  g.restart()
  assert.ok(g.mallOnly && insideMall(g.player.x, g.player.z))
  g.startTag(false)
  assert.ok(!g.mallOnly && !insideMall(g.player.x, g.player.z))
})

test('The four mall exits withstand a boosted hit from both kerbs and reopen in city Tag', () => {
  const g = new Game()
  g.startTag(true)
  g.countdown = 0
  g.tick(neutral())
  g.opponents.forEach(({ car }, i) => car.place(arcade.west + i * 120, arcade.north, 0))
  assert.equal(mallBarriers.length, 4)
  for (const b of mallBarriers) {
    const x = Math.sin(b.heading),
      z = -Math.cos(b.heading)
    for (const side of [-12, -8, 0, 8, 12]) {
      const car = g.player.place(b.x - 15 * x - side * z, b.z - 15 * z + side * x, b.heading)
      car.vx = 180 * x
      car.vz = 180 * z
      for (let j = 0; j < 22; j++) {
        g.tick(neutral())
        assert.ok(insideMall(car.x, car.z))
      }
    }
  }
  g.startTag()
  g.countdown = 0
  g.tick(neutral())
  const car = g.player.place(arcade.middle, arcade.front - 7, Math.PI)
  car.vz = 40
  for (let i = 0; i < 42; i++) g.tick(neutral())
  assert.ok(car.z > arcade.front)
})

test('Room samples compare swept bumpers at matching times and never through a reset', () => {
  const testPass = (delay: number, from = -6, to = 6) => {
    const tag = newTag(0),
      contacts = new TagContacts()
    const point = (x: number, at: number) => ({ x, z: 0, heading: 0, half: 2, at })
    contacts.sample(tag, 0, point(from, 1000), 1)
    contacts.sample(tag, 1, point(0, 1000 + delay), 1)
    contacts.sample(tag, 1, point(0, 1050 + delay), 1.05)
    return contacts.sample(tag, 0, point(to, 1050), 1.05)
  }
  assert.ok(testPass(0))
  assert.ok(!testPass(50))
  assert.ok(!testPass(0, -80, 80))
})

test('Swept contacts use the time of the bump even if both packets arrive after thaw', () => {
  for (const thaw of [1010, 1030, 1100]) {
    const tag = newTag(0),
      contacts = new TagContacts()
    const sample = (slot: number, x: number, at: number) =>
      contacts.sample(tag, slot, { x, z: 0, heading: 0, half: 2, at }, 1.2, thaw)
    sample(0, -6, 1000)
    sample(1, 0, 1000)
    sample(1, 0, 1050)
    assert.equal(sample(0, 6, 1050), thaw === 1010)
    assert.equal(tag.it, thaw === 1010 ? 1 : 0)
  }
})

test('Solo Tag has four cars, full city access and one loser at the buzzer, even after a late swap', () => {
  const g = new Game()
  g.rounds = 5
  g.startTag()
  assert.equal(g.tag?.it, 0)
  assert.equal(g.drivers.length, 4)
  assert.equal(g.tagCar, g.player)
  assert.equal(g.canRecover, false)
  const input = neutral()
  g.countdown = 0
  g.tick(input)
  const other = g.drivers[2]
  const place = () => g.drivers[2].place(g.player.x, g.player.z - 3.7, 0)
  place()
  assert.ok(touching(bumper(g.player), bumper(other)))
  g.tick(input)
  assert.equal(g.tag?.it, 2)
  assert.equal(g.tagCar, other)
  assert.equal(g.tagTarget?.car, other)
  other.place(120, -60, 0)
  g.tick(input)
  g.timer = tagDuration - 0.025
  place()
  g.tick(input)
  assert.equal(g.tag?.it, 0)
  g.tick(input)
  g.tick(input)
  g.tick(input)
  assert.equal(g.timer, tagDuration)
  assert.equal(g.mode, 'results')
  assert.equal(g.wonGame, false)
  assert.equal(g.lap.passed, 0)
  g.startTag()
  assert.deepEqual(g.tag, newTag(0))
  g.countdown = 0
  g.tick(input)
  g.timer = tagDuration - 0.01
  place()
  g.tick(input)
  g.tick(input)
  assert.equal(g.wonGame, true)
  g.startTag()
  assert.equal(g.tag?.it, 2)
  g.park()
  assert.equal(g.tag, undefined)
  g.start(true)
  assert.equal(g.lap.rounds, 5)
  assert.equal(g.tagCar, undefined)
})

test('All six roads out of the city bounce Tag drivers back at nitro speed and reopen for Free Roam', () => {
  const g = new Game()
  g.startTag()
  g.countdown = 0
  g.tick(neutral())
  assert.equal(entrances.length, 6)
  for (const road of entrances) {
    const { entry, sin, cos } = road.approach
    for (const offset of [0, 7, -7]) {
      g.player.place(entry.x - 17 * sin + offset * cos, entry.z + 17 * cos + offset * sin, entry.heading)
      g.player.vx = 143 * sin
      g.player.vz = -143 * cos
      for (let i = 0; i < 32; i++) {
        g.tick(neutral())
        assert.equal(g.player.ride, undefined)
        assert.ok((g.player.x - entry.x) * sin - (g.player.z - entry.z) * cos < 0, road.variant)
      }
    }
  }
  g.park()
  g.start(false)
  for (const road of entrances) {
    const { entry, sin, cos } = road.approach
    g.player.place(entry.x, entry.z, entry.heading)
    g.player.vx = 12 * sin
    g.player.vz = -12 * cos
    g.tick(neutral())
    assert.equal(g.player.ride?.track.variant, road.variant)
  }
})

test('Tag opponents accelerate, pursue and transfer IT by driving into each other', () => {
  const g = new Game()
  g.startTag()
  g.countdown = 0
  g.tag = newTag(1)
  g.player.place(-120, 180, 0)
  g.rival.place(0, 24, 0)
  g.drivers[2].place(0, 6, 0)
  g.drivers[3].place(120, 180, 0)
  const input = neutral()
  for (let i = 0; i < 120 * 13 && g.tag.it === 1; i++) g.tick(input)
  assert.ok(g.tag.tags[1] >= 1, 'chaser caught a runner using normal driving physics')
  assert.ok(g.drivers.slice(1).every((c) => c.groundSpeed > 0))
})
