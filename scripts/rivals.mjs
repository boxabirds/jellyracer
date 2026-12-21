// Race the three opponents against each other on every course. Park the
// test driver clear of the grid so all three can finish their lap.
import assert from 'node:assert/strict'
import { Game, difficulties } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { courses } from '../src/game/circuit.ts'
import { neutral, STEP } from '../src/game/physics.ts'
import { rivals } from '../src/game/rivals.ts'
const selected = Number(process.env.CAR ?? 1) - 1
const preset = Number(process.env.WEATHER ?? 2)
assert.ok(cars[selected], 'Choose a car with CAR=1 through CAR=4')
assert.ok([0, 1, 2, 3].includes(preset), 'Choose a weather preset with WEATHER=0 through WEATHER=3')
console.log(cars[selected].name, 'reserved · times in seconds for', rivals.map((r) => r.name).join(' / '))
console.log(
  'Columns show recoveries, airborne seconds, unboosted/peak km/h, seconds at 200+, pickups, nitro tanks and items used (G/O/S)',
)
const times = []
for (const [course, { name }] of courses.entries()) {
  if (process.env.COURSE && course !== Number(process.env.COURSE)) continue
  const laps = []
  for (const level of difficulties.keys()) {
    const g = new Game()
    g.select(selected)
    g.route(course)
    g.difficulty = level
    g.weather.preset = preset
    g.start(true)
    const start = g.circuit.sample(0)
    g.player.place(
      start.x - 24 * Math.sin(start.heading) - 2.18 * Math.cos(start.heading),
      start.z + 24 * Math.cos(start.heading) - 2.18 * Math.sin(start.heading),
      start.heading,
    )
    const stats = g.soloRivals.map((bot) => {
      const stat = {
        save: 0,
        air: 0,
        base: 0,
        peak: 0,
        fast: 0,
        boost: 0,
        active: false,
        pickups: 0,
        glue: false,
        oil: false,
        smoke: false,
      }
      const restore = bot.lap.restore.bind(bot.lap)
      bot.lap.restore = (c) => {
        if (process.env.TRACE)
          console.log(
            'Restore',
            bot.profile.name,
            g.timer.toFixed(1),
            bot.lap.next,
            bot.lap.s.toFixed(),
            c.x.toFixed(),
            c.z.toFixed(),
          )
        stat.save++
        restore(c)
      }
      return stat
    })
    const pickup = g.powers.pickup.bind(g.powers)
    g.powers.pickup = (car, ...args) => {
      const item = pickup(car, ...args)
      if (item && car !== g.player) stats[g.soloRivals.findIndex((r) => r.car === car)].pickups++
      return item
    }
    const idle = neutral()
    const max = g.circuit.length / 8 + 30
    for (
      let i = 0;
      g.timer < max && i < (max + 5) / STEP && g.soloRivals.some((b) => !b.lap.finish && !b.retired);
      i++
    ) {
      g.tick(idle)
      g.soloRivals.forEach(({ car }, j) => {
        const s = stats[j]
        if (car.ride?.air) s.air++
        const kmh = 3.6 * car.groundSpeed
        if (!car.nitro) s.base = Math.max(s.base, kmh)
        if (kmh >= 200) s.fast += STEP
        s.peak = Math.max(s.peak, kmh)
        if (car.nitro && !s.active) s.boost++
        s.active = car.nitro > 0
        s.glue ||= car.glue > 0
        s.oil ||= g.powers.slicks.some((o) => o.owner === car)
        s.smoke ||= car.smoke > 0
      })
    }
    const t = g.soloRivals.map((b) => +b.lap.finish.toFixed(2))
    laps.push(t)
    console.log(
      course,
      name,
      difficulties[level],
      t.join('/'),
      stats
        .map((s) =>
          [
            s.save,
            Math.ceil(s.air * STEP),
            s.base.toFixed() + '/' + s.peak.toFixed(),
            s.fast.toFixed(1),
            s.pickups,
            'N' + s.boost,
            (s.glue ? 'G' : '') + (s.oil ? 'O' : '') + (s.smoke ? 'S' : ''),
          ].join(':'),
        )
        .join(' '),
    )
    for (const b of g.soloRivals)
      if (!b.lap.finish)
        console.log(
          'Unfinished',
          b.profile.name,
          b.lap.passed,
          b.lap.s,
          b.car.x,
          b.car.z,
          b.car.ride?.s,
          b.car.speed,
        )
  }
  times.push({ name, laps })
}
assert.ok(times.length, 'Choose a circuit with COURSE=0 through COURSE=' + (courses.length - 1))
for (const { name, laps } of times) {
  for (const [j, profile] of rivals.entries()) {
    const [easy, medium, hard] = laps.map((t) => t[j])
    assert.ok(
      easy > medium && medium > hard && hard > 0,
      name + ' ' + profile.name + ' ' + [easy, medium, hard],
    )
  }
}
console.log('Every rival finished and got faster at each difficulty on', times.length, 'circuits')
