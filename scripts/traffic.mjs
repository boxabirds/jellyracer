// Reproduce close passes faster than real time, with the collision field
// produced by all of the game's actual rendered districts.
import { chromium } from 'playwright-core'
import { cars } from '../src/game/cars.ts'
import { writeFileSync, mkdirSync } from 'node:fs'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const p = await b.newPage()
await p.goto(process.env.URL || 'http://127.0.0.1:5183')
await p.waitForFunction(() => window.game)
await p.evaluate(async () => {
  await window.stage.renderer.setAnimationLoop(null)
})
const folder = process.env.OUT || 'captures/traffic'
mkdirSync(folder, { recursive: true })
const testAll = !!process.env.FLEET
let failures = 0
for (const course of testAll ? [0, 1, 2] : [+process.env.COURSE || 0])
  for (const car of testAll ? cars.keys() : [(+process.env.CAR || 1) - 1])
    for (const seed of (process.env.DELAYS || '.3,.6,1,2,4,9').split(',').map(Number)) {
      const result = await p.evaluate(
        ({ course, car, pace, seed, interval, difficulty }) => {
          const g = new game.constructor()
          g.obstacles = game.obstacles
          g.time = g.crowd.time = seed
          g.select(car)
          g.route(course)
          g.difficulty = difficulty
          g.start(true)
          const pilot = new g.pilot.constructor(g.circuit)
          const state = (c) => [c.x, c.z, c.speed, c.heading, c.steer].map((v) => +v.toFixed(2))
          const path = []
          const hits = []
          let steps = 0,
            gate = 0
          g.onEvent = (name, size) => {
            if (name === 'impact') hits.push([+g.timer.toFixed(3), +size.toFixed(2), ...state(g.player)])
          }
          const timeout = 120 * Math.max(157, g.circuit.length / 25)
          while (g.mode !== 'results' && steps++ < timeout) {
            const input =
              g.mode === 'race'
                ? pilot.drive(g.player, g.rival, g.weather.water, pace)
                : { gas: 0, brake: 0, turn: 0, drift: false }
            g.tick(input)
            if (steps % interval === 0 || gate !== g.lap.next) {
              const controls = [
                input.gas,
                input.brake,
                input.turn,
                pilot.lane,
                g.player.lateral,
                g.player.ax,
                g.player.yaw,
                g.player.slip,
              ]
              path.push([
                +g.timer.toFixed(2),
                g.lap.next,
                ...state(g.player),
                g.aiLap.next,
                ...state(g.rival),
                +g.lap.off.toFixed(1),
                ...controls.map((v) => +v.toFixed(3)),
              ])
              gate = g.lap.next
            }
          }
          return {
            time: g.lap.finish,
            ai: g.aiLap.finish,
            gate,
            aiGate: g.aiLap.next,
            bumps: g.playerBumps,
            hits,
            path,
          }
        },
        {
          course,
          car,
          pace: +process.env.PACE || 0.965,
          seed,
          interval: +process.env.INTERVAL || 60,
          difficulty: Number(process.env.DIFFICULTY ?? 1),
        },
      )
      if (!result.time) failures++
      console.log(
        course,
        car,
        'start',
        seed,
        's',
        result.time.toFixed(2),
        'rival',
        result.ai.toFixed(2),
        'gates',
        result.gate,
        result.aiGate,
        'hits',
        result.hits.length,
        'pops',
        result.bumps,
      )
      writeFileSync(folder + '/' + course + '-' + car + '-' + seed + '.json', JSON.stringify(result))
    }
await b.close()
if (failures) throw new Error(failures + ' races timed out')
