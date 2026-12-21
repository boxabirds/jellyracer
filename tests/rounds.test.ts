import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game/game.ts'
import { hasNextRound, MAX_ROUNDS, newSeries, scoreRound, validRounds } from '../src/game/rounds.ts'

test('only whole numbers from 1 to 10 are valid and single races keep the original finish', () => {
  for (const n of [null, undefined, '3', NaN, Infinity, 0, 1.5, MAX_ROUNDS + 1]) assert.ok(!validRounds(n))
  assert.ok(validRounds(1) && validRounds(MAX_ROUNDS))
  const game = new Game()
  game.start(true)
  assert.equal(game.series, undefined)
  game.lap.finish = 51
  game.finish()
  game.nextRound()
  assert.equal(game.mode, 'results')
  assert.equal(game.wonGame, true)
})

test('a solo restart keeps earlier points and a rematch starts a fresh series', () => {
  const game = new Game()
  game.rounds = 3
  game.start(true)
  const series = game.series!
  assert.equal(series.round, 1)
  game.lap.finish = 60
  game.finish()
  game.finish()
  assert.deepEqual(series.points, [1, 0])
  assert.ok(hasNextRound(series))
  game.nextRound()
  game.nextRound()
  assert.equal(series.round, 2)
  assert.equal(game.lap.finish, 0)
  game.mode = 'race'
  assert.equal(game.boost(), true)
  game.lap.next = 3
  game.restart()
  assert.equal(game.series, series)
  assert.equal(game.nitro.ready, true)
  assert.equal(game.lap.next, 0)
  assert.deepEqual(series.points, [1, 0])
  game.lap.finish = 54
  game.finish()
  game.nextRound()
  assert.equal(series.round, 3)
  game.aiLap.finish = 46
  game.lap.finish = 50
  game.finish()
  assert.equal(game.leading, false)
  assert.equal(game.wonGame, true)
  assert.deepEqual(series.points, [2, 1])
  assert.ok(!hasNextRound(series))
  game.nextRound()
  assert.equal(game.mode, 'results')
  game.start(true)
  assert.deepEqual(game.series, newSeries(3, 2))
  game.park()
  assert.equal(game.series, undefined)
  game.start(false)
  assert.equal(game.series, undefined)
  assert.equal(game.rounds, 3)
})

test('the fastest winning lap breaks a points tie even when the last race went the other way', () => {
  const series = newSeries(2, 4)!
  scoreRound(series, [2, 0, 1, 3], 57.213)
  assert.deepEqual(series.points, [2, 1, 3, 0])
  series.round++
  const results = [0, 2, 3, 1]
  scoreRound(series, results, 57.214)
  assert.deepEqual(results, [0, 2, 3, 1])
  assert.deepEqual(series.points, [5, 1, 5, 1])
  assert.deepEqual(series.order, [2, 0, 3, 1])
})

test('retirements score zero and a win by retirement cannot set the fastest lap', () => {
  const series = newSeries(2, 4)!
  scoreRound(series, [1, 2, 3, 0], 0, [3, 0])
  assert.deepEqual(series.points, [0, 3, 2, 0])
  assert.deepEqual(series.best, [0, 0, 0, 0])
  const game = new Game()
  game.rounds = 2
  game.start(true)
  game.out = true
  game.finish()
  assert.deepEqual(game.series!.points, [0, 1])
  game.nextRound()
  assert.equal(game.out, false)
  game.lap.finish = 88
  game.finish()
  assert.equal(game.wonGame, true)
})
