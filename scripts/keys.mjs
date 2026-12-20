// Use the same steering and braking decisions as Mochi, but on binary
// controls with slower corrections to approximate tapping a keyboard.
import { Game } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { Pilot } from '../src/game/circuit.ts'
import { STEP, neutral } from '../src/game/physics.ts'
const period = +process.env.PERIOD || 15
const pace = +process.env.PACE || 0.901
for (let index = 0; index < 3; index++)
  for (const id of cars.keys()) {
    const g = new Game()
    g.select(id)
    g.route(index)
    g.start(true)
    let n = 0,
      hits = 0,
      turn = 0,
      gas = 0,
      brake = 0
    const pilot = new Pilot(g.circuit)
    let controls = neutral()
    g.onEvent = (event) => {
      if (event === 'impact') hits++
    }
    while (g.mode !== 'results' && n++ < 185 / STEP) {
      if (n % period === 0 && g.mode === 'race') {
        const demand = pilot.drive(g.player, g.rival, g.weather.water, pace, period * STEP)
        turn += demand.turn
        gas += demand.gas
        brake += demand.brake
        controls = { gas: Math.round(gas), brake: Math.round(brake), turn: Math.round(turn), drift: false }
        turn -= controls.turn
        gas -= controls.gas
        brake -= controls.brake
      }
      g.tick(controls)
    }
    console.log(
      g.circuit.name,
      g.player.spec.id,
      'gates',
      g.lap.next,
      'of',
      g.circuit.gates.length,
      'time',
      g.lap.finish.toFixed(2),
      'rival',
      g.aiLap.finish.toFixed(2),
      'hits',
      hits,
      'result',
      g.mode,
    )
    if (!g.lap.finish) process.exitCode = 1
  }
