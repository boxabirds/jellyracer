import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game/game.ts'
import { Pilot } from '../src/game/circuit.ts'
import { touch } from '../src/game/crowd.ts'
import { mallId, mallRoof } from '../src/game/mall.ts'
import { neutral, STEP } from '../src/game/physics.ts'
import { randomLighting, raceLight, Weather } from '../src/game/weather.ts'

test('Random is sampled on the grid, stays stable, and all drivers use the same sunrise, noon, evening or night', () => {
  const w = new Weather()
  assert.equal(w.lighting, randomLighting)
  const times = new Set<number>()
  for (let i = 0; i < 200; i++) {
    const ms = 1797801562422 + i * 60000
    w.begin(ms)
    const peer = new Weather()
    peer.begin(ms)
    const choice = raceLight(ms)
    w.tick(1)
    assert.equal(w.period, choice)
    assert.equal(w.period, peer.period)
    times.add(choice)
  }
  assert.deepEqual([...times].sort(), [0, 1, 3, 4])
  for (const lighting of [0, 1, 2, 3, 4]) {
    w.lighting = lighting
    w.begin(100)
    assert.equal(w.period, lighting)
  }
})

test('Mall dries the road and stays populated across courses and in the garage', () => {
  const g = new Game()
  g.route(mallId)
  g.start(false)
  assert.equal(g.circuit.gates.length, 11)
  assert.equal(g.crowd.all.filter((p) => p.tower).length, 35)
  assert.equal(mallRoof(0, -66), 0)
  assert.equal(mallRoof(0, -84), 0.5)
  assert.equal(mallRoof(0, -127), 1)
  assert.equal(mallRoof(240, -300), 1)
  assert.equal(mallRoof(120, -40), 0)
  g.weather.preset = 2
  g.weather.rain = 1
  g.player.place(0, -134, 0)
  for (let j = 0; j < 120; j++) g.tick(neutral())
  assert.equal(g.roof(g.player), 1)
  assert.equal(g.wipers.active, false)
  assert.ok(g.player.film.every((v) => v < 0.0001))
  g.park()
  assert.equal(g.crowd.all.filter((p) => p.tower).length, 35)
  g.route(0)
  g.start(false)
  assert.equal(g.crowd.all.filter((p) => p.tower).length, 35)
  assert.equal(g.roof(g.player), 0)
})

test('An offset impact breaks the whole tower into separate bouncy neighbours, who gather again', () => {
  const g = new Game()
  g.route(mallId)
  g.start(false)
  const c = g.player
  c.place(0, -129, 0)
  const crowd = g.crowd
  const tick = () => crowd.tick(STEP, c, g.rival, false, () => {})
  for (let j = 0; j < 60; j++) tick()
  const first = crowd.all.find((p) => p.tower?.length === 4)!
  const tower = first.tower!
  for (let i = 1; i < tower.length; i++) assert.ok(tower[i].y > tower[i - 1].y + 1)
  c.place(first.x - 0.48, first.z + c.spec.half, 0)
  c.vz = -32
  assert.equal(touch(first, c), true)
  assert.ok(c.vz > -27 && Math.abs(c.vx) > 1 && Math.abs(c.yaw) > 0.1)
  assert.ok(tower.every((p) => p.bouncing > 0))
  assert.equal(new Set(tower.map((p) => p.spin)).size, 4)
  c.place(80, -180, 0)
  for (let j = 0; j < 80; j++) tick()
  assert.ok(Math.abs(tower[1].x - tower[2].x) > 2)
  for (let j = 0; j < 790; j++) tick()
  for (let i = 1; i < tower.length; i++) {
    assert.ok(tower[i].y > tower[i - 1].y + 1)
    assert.ok(Math.abs(tower[i].x - first.x) < 0.8)
  }
})

test('Mall Chase runs the full circuit through the stack waves and back in the rain', () => {
  const g = new Game()
  g.route(mallId)
  g.select(3)
  g.weather.preset = 2
  g.start(true)
  const pilot = new Pilot(g.circuit)
  let stacks = 0
  for (let t = 0; t < 120 * 150 && g.mode !== 'results'; t++) {
    g.tick(g.mode === 'race' ? pilot.drive(g.player, g.rival, g.weather.water, 0.962) : neutral())
    if (t % 30 === 0) stacks = Math.max(stacks, g.crowd.active.filter((p) => p.tower && p.bouncing).length)
  }
  assert.ok(stacks > 0)
  assert.equal(g.lap.next, 11)
  assert.ok(g.aiLap.next >= 8)
  assert.ok(g.lap.finish > 50)
})
