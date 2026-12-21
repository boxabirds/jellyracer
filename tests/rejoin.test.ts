import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game/game.ts'
import { lanesX, lanesZ } from '../src/game/map.ts'
import { distance } from '../src/game/math.ts'
import { skyway } from '../src/game/skyway.ts'
import { courses } from '../src/game/circuit.ts'

function trial() {
  const game = new Game()
  game.start(true)
  const place = (x: number, z: number, heading: number, time: number) => {
    game.player.place(x, z, heading)
    game.lap.update(game.player, time)
    game.rejoin.update(game.lap, game.player, game.tour, time)
  }
  return { game, place }
}

test('A brief slide does not call a detour. Rejoin only clears after alignment', () => {
  const { game: g, place } = trial()
  place(0, -58, Math.PI, 1)
  assert.equal(g.rejoin.cause, '')
  place(0, -58, 0, 1.19)
  assert.equal(g.lap.detour, '')
  place(-65, -60, Math.PI / 2, 3)
  place(-62, -60, Math.PI / 2, 5)
  assert.equal(g.rejoin.cause, 'off')
  assert.ok(g.rejoin.path.length > 1)
  place(-9, -60, Math.PI / 2, 6)
  assert.equal(g.rejoin.cause, 'off')
  place(-3, -65, 0, 7)
  assert.deepEqual(g.rejoin.path, [])
  assert.equal(g.lap.offerRecovery, false)
})

test('Wrong way and missed gate indications stop only after the car turns or resets', () => {
  const { game: g, place } = trial()
  place(0, -85, Math.PI, 1)
  place(0, -80, Math.PI, 2)
  assert.equal(g.rejoin.cause, 'wrong')
  assert.equal(g.rejoin.directions(g.player).sign, 'uturn')
  place(0, -82, 0, 3)
  assert.equal(g.rejoin.cause, '')
  place(66, -180, Math.PI / 2, 5)
  place(71, -180, Math.PI / 2, 7)
  assert.equal(g.rejoin.cause, 'missed')
  const p = g.rejoin.path
  assert.ok(p.at(-2)!.x < g.lap.goal.x)
  assert.equal(p.at(-1), g.lap.goal)
  g.recover()
  assert.equal(g.rejoin.cause, '')
  assert.deepEqual(g.lap.splits, [])
  assert.equal(g.lap.next, 0)
})

test('An off-ramp car is routed to the entrance, never restored beneath the ramp', () => {
  const { game: g, place } = trial()
  g.route(3)
  g.lap.next = 1
  g.lap.safe = skyway.entry - 3
  g.lap.splits = [6.28]
  place(-2, 357, Math.PI, 10)
  place(-2, 366, Math.PI, 12)
  assert.equal(g.rejoin.cause, 'ramp')
  assert.equal(g.rejoin.path.at(-1)?.z, 348)
  assert.ok(g.lap.safe < skyway.entry)
  g.recover()
  assert.ok(g.player.z <= 289)
  assert.deepEqual(g.lap.splits, [6.28])
  assert.equal(g.lap.next, 1)
})

test('Connections from every junction to every street gate clear the city blocks', () => {
  const g = new Game()
  let n = 0
  for (const i of courses.keys()) {
    g.route(i)
    for (let id = 0; id < g.circuit.gates.length; id++) {
      g.lap.next = id
      const track = g.circuit.track
      if (track && id > 1 && g.lap.goal.s <= track.exit) continue
      const goal = track && id === 1 ? track.approach.entry : g.lap.goal
      for (const x of lanesX)
        for (const z of lanesZ) {
          g.player.place(x, z, 0)
          g.lap.detour = 'off'
          g.lap.offerRecovery = true
          g.rejoin.update(g.lap, g.player, g.tour, ++n)
          const path = g.rejoin.path
          assert.ok(path.length >= 2)
          assert.ok(distance(path.at(-1)!, goal) < 0.5)
          for (let j = 1; j < path.length; j++) assert.ok(g.tour.clear(path[j - 1], path[j], 1.35))
        }
    }
  }
  // 62 street destinations including each mountain approach and return.
  assert.equal(n, 62 * lanesX.length * lanesZ.length)
})
