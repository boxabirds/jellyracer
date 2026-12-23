import { junctions } from './map.ts'
import { angle, clamp, distance, type XZ } from './math.ts'
import { neutral, type Car, type Controls } from './physics.ts'
import { entrances } from './skyway.ts'
import { skyPilot } from './ride.ts'
import type { Rival } from './rivals.ts'
import { tagLocked, type TagState } from './tag.ts'
import type { Tour } from './tour.ts'

const bearing = (a: XZ, b: XZ) => Math.atan2(b.x - a.x, a.z - b.z)
const predicted = (car: Car, lead: number) => ({ x: car.x + car.vx * lead, z: car.z + car.vz * lead })

// Use the same street graph as Free Roam. Runners pick different escape
// junctions, doubling back towards the action once they lose the chaser.
export class TagPilot {
  readonly bot: Rival
  private it = -1
  private route: XZ[] = []
  private target?: Car
  private planIn = 0
  private direct = false
  private stuck = 0
  private reverse = 0
  private side = 1
  private choices = 0
  constructor(bot: Rival) {
    this.bot = bot
  }
  private escape(hunter: Car, player: Car, tour: Tour) {
    const { car, slot } = this.bot
    let best = Infinity,
      goal = car as XZ
    const threat = predicted(hunter, 0.78)
    // Keep moving through the intersection rather than aiming for a wall
    // directly opposite the pursuer.
    for (const node of junctions) {
      const d = distance(car, node)
      if (d < 65 || d > 276) continue
      // Do not set a street destination beyond a one-way ramp. Follow a
      // driver onto a highway deliberately, using the approach below.
      if (
        entrances.some(({ approach }) => {
          const local = approach.toLocal(node)
          return Math.abs(local.x) < 10 && local.z < -348
        })
      )
        continue
      const away = distance(node, threat)
      const turn = angle(bearing(car, node) - car.heading)
      const cost =
        Math.abs(away - 118 - slot * 25) +
        Math.abs(turn) * (slot === 2 ? 54 : 32) +
        Math.max(0, distance(node, player) - 175) * 1.35 +
        Math.sin(node.x * 0.029 + node.z * 0.047 + slot * 8 + this.choices) * 36 +
        Math.max(0, 115 - away) * 2
      if (cost < best) {
        goal = node
        best = cost
      }
    }
    this.choices++
    return tour.approach(goal)(car).slice(1)
  }
  private plan(state: TagState, cars: Car[], tour: Tour, time: number) {
    const { car, slot } = this.bot
    const chase = state.it === slot
    let target = cars[state.it]
    if (chase) {
      let best = Infinity
      for (const [i, other] of cars.entries()) {
        if (i === slot || other.ride?.air) continue
        const score =
          distance(car, other) +
          (i === state.previous && tagLocked(state, time) ? 350 : 0) +
          (this.target === other ? -32 : 0) +
          (other.ride ? 180 : 0) +
          (i === 0 ? -75 : 0) +
          Math.abs(angle(bearing(car, other) - car.heading)) * 13
        if (score < best) {
          target = other
          best = score
        }
      }
    }
    if (!chase && cars[0].ride) target = cars[0]
    this.target = target
    this.planIn = 0.35 + slot * 0.037
    this.direct = false
    if (target.ride && (chase || target === cars[0])) {
      const { entry, sin, cos } = target.ride.track.approach
      const base = { x: entry.x - sin * 40, z: entry.z + cos * 40 }
      this.route = distance(car, entry) < 43 ? [] : tour.approach(base)(car).slice(1)
      this.route.push({ x: entry.x + sin * 3, z: entry.z - cos * 3 })
    } else if (chase) {
      const d = distance(car, target)
      const future = predicted(target, clamp(d / 39, 0, 1.02))
      if (d < 9 || (d < 210 && tour.clear(car, target, 1.18))) {
        this.direct = true
        this.planIn = 0.105
        this.route = [target]
      } else {
        const goal = tour.clear(target, future, 1.35) ? future : target
        this.route = tour.approach(goal)(car).slice(1)
      }
    } else if (
      !this.route.length ||
      distance(car, this.route.at(-1)!) < 47 ||
      !tour.clear(car, this.route[0], 1.1) ||
      distance(target, this.route.at(-1)!) < 59
    ) {
      this.route = this.escape(target, cars[0], tour)
    }
    if (!this.route.length)
      this.route = [junctions.reduce((a, b) => (distance(car, a) < distance(car, b) ? a : b))]
  }

  drive(state: TagState, cars: Car[], tour: Tour, time: number, pace: number, dt: number): Controls {
    const { car, slot, profile, nitro } = this.bot
    const chase = state.it === slot
    nitro.tick(car, dt)
    if (time < profile.launch[pace]) return neutral()
    if (car.ride) {
      this.route = []
      this.planIn = 0
      const input = skyPilot(car, null, chase ? 1.02 : profile.deck[pace])
      const other = cars.find(
        (c) =>
          c !== car && c.ride?.track === car.ride!.track && !c.ride?.air && c.ride!.metres > car.ride!.metres,
      )
      if (chase && other?.ride && other.ride.metres - car.ride.metres < 70) {
        input.turn = clamp(input.turn + other.ride.u * 0.16, -1, 1)
        if (car.ride.v > 25 && input.gas > 0.8) nitro.fire(car)
      }
      return input
    }
    this.planIn -= dt
    if (this.it !== state.it) {
      this.it = state.it
      this.route = []
      this.planIn = 0
    }
    if (this.planIn <= 0 || !this.route.length) this.plan(state, cars, tour, time)
    const speed = Math.max(0, car.speed)
    const look = clamp(speed * 0.58 + 5.5, 7, 23)
    while (this.route.length > 1 && distance(car, this.route[0]) < look * 0.6) this.route.shift()
    const [first, second] = this.route
    const gap = distance(car, first)
    let aim = first
    let goal = chase ? 42 + pace * 8 : 22 + pace * 5 + slot
    if (this.direct && this.target) {
      aim = predicted(this.target, clamp(gap / (speed + 6), 0, 0.58))
      if (
        gap > 55 &&
        Math.abs(angle(bearing(car, aim) - car.heading)) < 0.1 &&
        speed > 17 &&
        this.target.speed > 13
      )
        nitro.fire(car)
    } else if (second) {
      if (gap < look) {
        const f = clamp((look - gap) / Math.max(1, distance(first, second)))
        aim = { x: first.x + (second.x - first.x) * f, z: first.z + (second.z - first.z) * f }
      }
      let span = gap,
        prev = bearing(car, first)
      for (let j = 1; j < this.route.length; j++) {
        const a = this.route[j - 1],
          b = this.route[j]
        const next = bearing(a, b)
        const curve = Math.abs(angle(next - prev))
        if (curve > 0.38) goal = Math.min(goal, Math.sqrt(110 / curve + 16 * Math.max(0, span - 13)))
        span += distance(a, b)
        prev = next
      }
    } else if (!chase) goal = Math.min(goal, Math.sqrt(146 + 16 * Math.max(0, gap - 15)))
    const error = angle(bearing(car, aim) - car.heading),
      off = Math.abs(error)
    const max = (0.584 / (1 + (speed / 11) ** 1.88) + 0.043) * car.spec.steer
    const rack = Math.atan((4 * car.spec.axle * Math.sin(error)) / clamp(distance(car, aim), 4, look * 1.6))
    let turn = clamp((rack * 1.16 - car.yaw * 0.036) / max, -1, 1)
    if (off > 0.55) goal = Math.min(goal, clamp(7.9 / off, 5, 13))
    if (off > 1.36) turn = speed > 10 ? 0 : Math.sign(error)
    this.stuck = car.groundSpeed < 1.4 && !this.reverse ? this.stuck + dt : 0
    if (this.stuck > 0.79) {
      this.reverse = 1.18
      this.side = turn > 0 ? -1 : 1
      this.stuck = 0
    }
    if (this.reverse > 0) {
      this.reverse = Math.max(0, this.reverse - dt)
      if (!this.reverse) this.route = []
      return { gas: 0, brake: 0.96, turn: this.side, drift: false }
    }
    return {
      gas: clamp((goal - speed) * 0.38, 0, chase ? 1 : profile.pedal[pace]),
      brake: clamp((speed - goal) * 0.42),
      turn,
      drift: off > 1.62 && speed > 3 && speed < 7,
    }
  }
}
