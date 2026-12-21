import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game/game.ts'
import { Circuit, courses, Pilot } from '../src/game/circuit.ts'
import { touch } from '../src/game/crowd.ts'
import { arcade, mallId, mallRoof } from '../src/game/mall.ts'
import { HALF_ROAD, northPier } from '../src/game/map.ts'
import { foundations, ObstacleField, wallDistance } from '../src/game/collision.ts'
import { Records } from '../src/game/records.ts'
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

test('Only Mall Chase uses the mall, in one continuous run from the quay to the middle doors', () => {
  for (const index of courses.keys()) {
    const route = new Circuit(index)
    const doors = []
    let inside = false
    for (let d = 0; d < route.length; d += 0.5) {
      const p = route.sample(d)
      if (index !== mallId) {
        // Test the entire road width, including the inside of each bend.
        const dx = Math.max(arcade.left - p.x, 0, p.x - arcade.right)
        const dz = Math.max(arcade.back - p.z, 0, p.z - arcade.front)
        assert.ok(Math.hypot(dx, dz) > HALF_ROAD, route.name + ' at ' + d)
      }
      const sheltered = mallRoof(p.x, p.z) > 0
      if (inside !== sheltered) {
        inside = sheltered
        doors.push({ x: p.x, z: p.z, d })
      }
    }
    if (index !== mallId) {
      assert.deepEqual(doors, [], route.name)
      continue
    }
    assert.equal(doors.length, 2)
    const [entry, exit] = doors
    assert.equal(entry.x, arcade.west)
    assert.equal(exit.x, arcade.middle)
    for (const door of doors) assert.ok(Math.abs(door.z - arcade.front) <= 0.5)
    assert.ok(Math.abs(entry.d - 93) <= 0.5)
    assert.ok(Math.abs(exit.d - entry.d - 748) <= 0.5)
  }
})

test('Every pier street crosses the old seawall and the new shore confines cars on both sides', () => {
  const field = new ObstacleField(foundations)
  for (const x of northPier.lanes) {
    for (let z = arcade.front; z >= arcade.north; z -= 1) assert.ok(field.clear(x, z, HALF_ROAD))
  }
  for (const z of [arcade.north, arcade.cross]) {
    for (let x = arcade.west; x <= arcade.east; x++) assert.ok(field.clear(x, z, HALF_ROAD))
  }
  assert.equal(field.clear(arcade.west + 60, arcade.north + 60, 0.1), false)
  assert.equal(field.clear(0, arcade.north, 0.1), false)
  assert.ok(Math.abs(wallDistance(arcade.east, arcade.north, 1, 0, 30) - 13.17) < 0.001)
  assert.ok(Math.abs(wallDistance(0, arcade.cross, 0, -1, 30) - 13.17) < 0.001)
})

test('Only the medal carries over from the shorter Mall Chase layout', () => {
  const old = { time: 55, splits: Array.from({ length: 11 }, (_, i) => 5 * (i + 1)), medal: 2 }
  const legacy = 'jellyracer.v1.record.' + mallId
  const data = new Map([
    [legacy, JSON.stringify(old)],
    ['jellyracer.v1.best.' + mallId, '54'],
  ])
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  }
  const records = new Records(storage)
  assert.deepEqual(records.list[mallId], { time: Infinity, splits: [], medal: 2 })
  const splits = old.splits.map((s) => 2 * s)
  assert.ok(records.finish(mallId, splits, 1))
  assert.deepEqual(new Records(storage).list[mallId], { time: 110, splits, medal: 2 })
  assert.equal(data.get(legacy), JSON.stringify(old))
})

test('Clearing a Free Roam stop lets Mochi rejoin the northwest grid from Mint Station', () => {
  const g = new Game()
  g.route(mallId)
  g.start(false)
  g.obstacles = new ObstacleField(foundations)
  g.tour.bind(g.obstacles)
  g.tour.pick(2)
  const coast = neutral()
  for (let i = 0; i < 30 / STEP && !g.companion.arrived; i++) g.tick(coast)
  assert.ok(g.companion.arrived)
  g.tour.pick(-1)
  for (let i = 0; i < 45 / STEP && g.companion.active; i++) {
    const { x, z } = g.rival
    g.tick(coast)
    assert.ok(Math.hypot(g.rival.x - x, g.rival.z - z) < 1)
  }
  assert.equal(g.companion.active, false)
  assert.ok(Math.abs(g.rival.x - arcade.west) < HALF_ROAD)
  assert.ok(g.rival.z > arcade.front && g.rival.z < -120)
})

test('Mall dries the road and stays populated across courses and in the garage', () => {
  const g = new Game()
  g.route(mallId)
  g.start(false)
  assert.equal(g.circuit.gates.length, 11)
  const towers = g.crowd.all.filter((p) => p.tower)
  assert.equal(towers.length, 35)
  for (const p of towers) {
    assert.equal(mallRoof(p.originX, p.originZ), 1)
    assert.equal(mallRoof(p.originX + p.dirX * p.distance, p.originZ + p.dirZ * p.distance), 1)
  }
  assert.equal(mallRoof(arcade.west, arcade.front + 15), 0)
  assert.equal(mallRoof(arcade.west, arcade.front - 3), 0.5)
  assert.equal(mallRoof(arcade.west, arcade.front - 46), 1)
  assert.equal(mallRoof(arcade.east, arcade.north), 1)
  assert.equal(mallRoof(0, -127), 0)
  g.weather.preset = 2
  g.weather.rain = 1
  g.player.place(arcade.west, arcade.front - 53, 0)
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
  c.place(arcade.west, arcade.front - 48, 0)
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
  c.place(arcade.west + 80, arcade.cross, 0)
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
