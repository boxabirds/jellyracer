// Give the same scripted player every car, street route and difficulty.
// Use the closest car for passing decisions, independent of the grid order.
import assert from 'node:assert/strict'
import { Game, difficulties } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { Pilot, streets } from '../src/game/circuit.ts'
import { distance } from '../src/game/math.ts'
import { STEP, neutral } from '../src/game/physics.ts'

const pace = Number(process.env.PACE || 0.957)
for (const [difficulty, name] of difficulties.entries()) {
  const places = [0, 0, 0, 0]
  for (const route of streets.keys()) {
    if (process.env.COURSE && route !== Number(process.env.COURSE)) continue
    for (const car of cars.keys()) {
      const game = new Game()
      game.select(car)
      game.route(route)
      game.difficulty = difficulty
      game.start(true)
      const pilot = new Pilot(game.circuit)
      let bumps = 0,
        rescues = 0,
        n = 0,
        max = 0
      for (const bot of game.soloRivals) {
        const restore = bot.lap.restore.bind(bot.lap)
        bot.lap.restore = (car) => {
          rescues++
          restore(car)
        }
      }
      game.onEvent = (e) => {
        if (e === 'impact') bumps++
      }
      while (game.mode !== 'results' && n++ < 185 / STEP) {
        const closest = game.opponents.reduce((a, b) =>
          distance(game.player, a.car) <= distance(game.player, b.car) ? a : b,
        )
        const input =
          game.mode === 'race' ? pilot.drive(game.player, closest.car, game.weather.water, pace) : neutral()
        game.tick(input)
        for (const other of game.opponents) max = Math.max(max, other.lap.off)
      }
      places[game.place - 1]++
      console.log(
        name,
        game.circuit.name,
        game.player.spec.name,
        'place',
        game.place,
        game.soloOrder
          .map(
            (d) =>
              game.driverName(d.slot) +
              ' ' +
              (d.lap.finish ? d.lap.finish.toFixed(2) + 's' : d.lap.passed + ' gates'),
          )
          .join(' / '),
        'rescues',
        rescues,
        'max',
        max.toFixed(1),
        'impacts',
        bumps,
      )
      if (!game.lap.finish || game.opponents.some((d) => !d.lap.passed)) process.exitCode = 1
      assert.equal(game.opponents.length, 3)
      assert.equal(game.soloOrder[game.place - 1].slot, 0)
      assert.equal(game.wonGame, game.place === 1)
    }
  }
  console.log('Placings', name, pace, places)
}
