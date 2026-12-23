import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game/game.ts'
import { neutral } from '../src/game/physics.ts'
import { attach } from '../src/game/ride.ts'
import { entrances, skyway } from '../src/game/skyway.ts'
import {
  bumper,
  changeIt,
  Contacts,
  newTag,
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

test('A direct bumper tap on a vertical loop counts, with no tags between overlapping tiers', () => {
  const g = new Game()
  const loop = skyway.points.find((p) => p.forward.y > 0.97)!
  assert.ok(loop)
  attach(g.player, loop.s, 0, 48, skyway)
  attach(g.rival, loop.s + 4, 0, 48, skyway)
  assert.ok(Math.abs(g.player.elevation - g.rival.elevation) > 3)
  const a = bumper(g.player),
    b = bumper(g.rival)
  assert.ok(touching(a, b))
  assert.ok(!touching(a, { ...b, deck: { ...b.deck!, along: b.deck!.along + 160 } }))
})

test('Room samples compare swept bumpers at matching times, never through an overpass or a reset', () => {
  const testPass = (y: number, delay: number, from = -6, to = 6) => {
    const tag = newTag(0),
      contacts = new TagContacts()
    const point = (x: number, at: number, y = 0) => ({ x, y, z: 0, heading: 0, half: 2, at })
    contacts.sample(tag, 0, point(from, 1000), 1)
    contacts.sample(tag, 1, point(0, 1000 + delay, y), 1)
    contacts.sample(tag, 1, point(0, 1050 + delay, y), 1.05)
    return contacts.sample(tag, 0, point(to, 1050), 1.05)
  }
  assert.ok(testPass(0, 0))
  assert.ok(!testPass(8, 0))
  assert.ok(!testPass(0, 50))
  assert.ok(!testPass(0, 0, -80, 80))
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

test('Solo Tag can enter every district and return to the street without passing a race gate', () => {
  const game = new Game()
  game.startTag()
  game.countdown = 0
  game.tick(neutral())
  for (const road of entrances) {
    const { entry, sin, cos } = road.approach
    game.player.place(entry.x, entry.z, entry.heading)
    game.player.vx = 12 * sin
    game.player.vz = -12 * cos
    game.tick(neutral())
    assert.equal(game.player.ride?.track.variant, road.variant)
  }
  attach(game.player, skyway.exit - 0.03, 0, 18, skyway)
  game.tick(neutral())
  assert.equal(game.player.ride, undefined)
  assert.equal(game.lap.passed, 0)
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
