import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game/game.ts'
import { Circuit, Progress, courses } from '../src/game/circuit.ts'
import { collect } from '../src/game/pickups.ts'
import { neutral } from '../src/game/physics.ts'
import { MAX_ROUNDS, validRounds } from '../src/game/rounds.ts'

function atLine(game: Game, ai = false) {
  const car = ai ? game.rival : game.player
  const lap = ai ? game.aiLap : game.lap
  for (let i = 0; i < game.circuit.gates.length - 1; i++) lap.cross(game.timer - 36 + i * 4)
  const gate = lap.goal
  car.place(ai ? 2.2 : -2.2, gate.z + 0.04, 0)
  car.vz = -24
  car.speed = 24
}

test('The selector supports one to ten laps and never changes free roam', () => {
  for (const n of [null, undefined, '3', NaN, Infinity, 0, 1.5, MAX_ROUNDS + 1]) assert.ok(!validRounds(n))
  assert.ok(validRounds(1) && validRounds(MAX_ROUNDS))
  const game = new Game()
  game.rounds = MAX_ROUNDS
  game.start(false)
  assert.equal(game.lap.rounds, 1)
  game.start(true)
  assert.equal(game.lap.rounds, MAX_ROUNDS)
  assert.equal(game.aiLap.rounds, MAX_ROUNDS)
  game.park()
  game.rounds = 1
  game.start(true)
  assert.equal(game.lap.finalLap, true)
})

test('The line advances the driver without pausing, changing speed, spending stock or declaring a winner', () => {
  const g = new Game()
  const events: string[] = []
  g.onEvent = (e) => events.push(e)
  g.rounds = 3
  g.start(true)
  g.mode = 'race'
  g.timer = 62
  g.countdown = -5
  atLine(g)
  for (const bottle of g.powers.items.slice(0, 4)) assert.ok(collect(g.powers.kit, bottle))
  assert.ok(g.boost() && g.usePower(0) && g.usePower(1) && g.usePower(2))
  g.tick(neutral())
  assert.equal(g.lap.round, 2)
  assert.equal(g.lap.passed, g.circuit.gates.length)
  assert.equal(g.aiLap.round, 1)
  assert.equal(g.lap.next, 0)
  assert.equal(g.lap.s, 0)
  assert.equal(g.lap.safe, 0)
  assert.equal(g.lap.finish, 0)
  assert.equal(g.lap.previousLapTime, g.timer)
  assert.equal(g.mode, 'race')
  assert.equal(g.wonGame, false)
  assert.equal(g.leading, true)
  assert.equal(g.countdown, -5)
  assert.ok(g.timer > 62 && g.player.speed > 23 && g.player.vz < -23)
  assert.equal(g.powers.available(0), true)
  assert.deepEqual(g.powers.kit.stock, [1, 0, 0, 0])
  assert.ok(g.nitro.remaining > 4 && g.player.glued && g.player.smoke > 4 && g.powers.slicks.length === 1)
  assert.deepEqual(
    events.filter((e) => ['start', 'lap', 'finish'].includes(e)),
    ['start', 'lap'],
  )
  // Backing over the stripe or recovering cannot earn a second lap.
  g.player.place(-2, 12.02, 0)
  g.player.vz = -18
  g.tick(neutral())
  assert.equal(g.lap.passed, g.circuit.gates.length)
  g.recover()
  assert.equal(g.lap.round, 2)
  assert.equal(g.lap.passed, g.circuit.gates.length)
  g.timer = 129
  atLine(g)
  g.tick(neutral())
  assert.ok(g.lap.finalLap)
  assert.equal(g.wonGame, false)
  g.timer = 200
  atLine(g)
  g.tick(neutral())
  assert.equal(g.lap.passed, 27)
  assert.equal(g.lap.finish, g.timer)
  assert.equal(g.wonGame, true)
  assert.equal(g.mode, 'results')
  assert.deepEqual(
    events.filter((e) => ['start', 'lap', 'finish'].includes(e)),
    ['start', 'lap', 'lap', 'finish'],
  )
  g.start(true)
  assert.equal(g.lap.passed, 0)
  assert.equal(g.timer, 0)
  assert.equal(g.wonGame, false)
  assert.equal(g.lap.rounds, 3)
  assert.ok(g.nitro.ready)
})

test('A better first lap is no win when Mochi overtakes and crosses the final line first', () => {
  const g = new Game()
  g.rounds = 2
  g.start(true)
  g.mode = 'race'
  g.timer = 70
  atLine(g)
  g.tick(neutral())
  assert.ok(g.leading && !g.wonGame)
  g.timer = 74
  atLine(g, true)
  g.tick(neutral())
  assert.equal(g.mode, 'race')
  assert.equal(g.aiLap.round, 2)
  assert.equal(g.aiLap.finish, 0)
  g.timer = 150
  atLine(g, true)
  g.tick(neutral())
  assert.equal(g.mode, 'results')
  assert.equal(g.lap.finish, 0)
  assert.equal(g.aiLap.finish, g.timer)
  assert.ok(!g.wonGame)
  assert.equal(g.lap.bestSplits().length, 9)
})

test('Solo restart retries the complete distance, with no earlier points or elapsed time', () => {
  const g = new Game()
  g.rounds = 3
  g.start(true)
  g.mode = 'race'
  g.timer = 70
  atLine(g)
  g.tick(neutral())
  g.restart()
  assert.equal(g.mode, 'countdown')
  assert.equal(g.timer, 0)
  assert.equal(g.lap.round, 1)
  assert.equal(g.lap.rounds, 3)
  assert.deepEqual(g.lap.splits, [])
})

test('All tracks wrap nine times and preserve the fastest complete lap with relative gate splits', () => {
  for (const id of courses.keys()) {
    const c = new Circuit(id)
    const progress = new Progress(c, 10)
    const remote = new Progress(c, 10)
    let time = 0
    assert.deepEqual(progress.bestSplits(), [])
    for (let lap = 1; lap <= 10; lap++) {
      const start = time
      for (let i = 0; i < c.gates.length; i++) {
        assert.equal(progress.goal, c.gates[i])
        assert.equal(progress.round, lap)
        assert.equal(progress.lapStart, start)
        assert.ok(!progress.finish)
        time += lap === 4 ? 2 : 4
        progress.cross(time)
        remote.follow(progress.passed, progress.s)
        assert.equal(remote.round, progress.round)
        assert.equal(remote.next, progress.next)
        assert.equal(remote.distance, progress.distance)
      }
      assert.equal(progress.passed, lap * c.gates.length)
    }
    assert.equal(progress.finish, time)
    assert.ok(Math.abs(progress.distance - 10 * c.length) < 1e-7)
    assert.deepEqual(
      progress.bestSplits(),
      c.gates.map((_, i) => (i + 1) * 2),
    )
  }
})
