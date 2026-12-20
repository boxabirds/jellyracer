import { Game } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { Pilot } from '../src/game/circuit.ts'
import { STEP, neutral } from '../src/game/physics.ts'

for (const difficulty of [0, 1, 2])
  for (let route = 0; route < 3; route++)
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
      const restore = game.aiLap.restore.bind(game.aiLap)
      game.aiLap.restore = (car) => {
        rescues++
        restore(car)
      }
      game.onEvent = (e) => {
        if (e === 'impact') bumps++
      }
      while (game.mode !== 'results' && n++ < 185 / STEP) {
        const input =
          game.mode === 'race'
            ? pilot.drive(game.player, game.rival, game.weather.water, +process.env.PACE || 0.957)
            : neutral()
        game.tick(input)
        max = Math.max(max, game.aiLap.off)
      }
      console.log(
        difficulty,
        route,
        game.player.spec.id,
        's',
        game.lap.finish.toFixed(1),
        game.aiLap.finish.toFixed(1),
        'gate',
        game.lap.next,
        game.aiLap.next,
        'rescues',
        rescues,
        'max',
        max.toFixed(1),
        'impacts',
        bumps,
      )
      if (!game.lap.finish || !game.aiLap.next) process.exitCode = 1
    }
