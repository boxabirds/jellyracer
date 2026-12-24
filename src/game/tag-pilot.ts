import { docked, floorNodes, gapRadius, vats } from './works.ts'
import { insideMall } from './mall.ts'
import { junctions } from './map.ts'
import { angle, clamp, distance, type XZ } from './math.ts'
import { neutral, type Car, type Controls } from './physics.ts'
import { entrances } from './skyway.ts'
import { cone, icePoint, inBlast } from './ice.ts'
import type { PowerField } from './powers.ts'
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
  private nodes: XZ[]
  constructor(bot: Rival, mallOnly = false, factoryOnly = false) {
    this.bot = bot
    this.nodes = factoryOnly
      ? floorNodes
      : mallOnly
        ? junctions.filter((p) => insideMall(p.x, p.z))
        : junctions
  }
  private escape(hunter: Car, player: Car, tour: Tour) {
    const { car, slot } = this.bot
    let best = Infinity,
      goal = car as XZ
    const threat = predicted(hunter, 0.78)
    // Keep moving through the intersection rather than aiming for a wall
    // directly opposite the pursuer.
    for (const node of this.nodes) {
      const d = distance(car, node)
      if (d < 65 || d > 276) continue
      // Don't try to reach the far side of a closed flyover by driving straight up it.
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
        if (i === slot) continue
        const score =
          distance(car, other) +
          (i === state.previous && tagLocked(state, time) ? 350 : 0) +
          (this.target === other ? -32 : 0) +
          (i === 0 ? -75 : 0) +
          Math.abs(angle(bearing(car, other) - car.heading)) * 13
        if (score < best) {
          target = other
          best = score
        }
      }
    }
    this.target = target
    this.planIn = 0.35 + slot * 0.037
    this.direct = false
    if (chase) {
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
      this.route = [this.nodes.reduce((a, b) => (distance(car, a) < distance(car, b) ? a : b))]
  }

  drive(
    state: TagState,
    cars: Car[],
    tour: Tour,
    time: number,
    pace: number,
    dt: number,
    field: PowerField,
  ): Controls {
    const { car, slot, profile, nitro } = this.bot
    const chase = state.it === slot
    nitro.tick(car, dt)
    if (time < profile.launch[pace]) return neutral()
    const bag = field.rival(car)
    if (chase) field.pickup(car, true, bag.kit)
    else field.defend(car, cars[state.it], pace, true)
    this.planIn -= dt
    if (this.it !== state.it) {
      this.it = state.it
      this.route = []
      this.planIn = 0
    }
    if (this.planIn <= 0 || !this.route.length) this.plan(state, cars, tour, time)
    const speed = Math.max(0, car.speed)
    if (
      pace &&
      chase &&
      this.target &&
      this.direct &&
      bag.kit.stock[3] &&
      !this.target.thaw &&
      !this.target.frozen &&
      time >= bag.counterAt &&
      inBlast(cone(icePoint(car), car.spec.half), icePoint(this.target)) &&
      field.use(car, 3, bag.kit, cars)
    )
      bag.counterAt = time + 10
    if (speed > 13 && bag.kit.stock[0] && (car.slip > 0.12 || Math.abs(car.steer) > 0.25))
      field.use(car, 0, bag.kit)
    const look = clamp(speed * 0.58 + 5.5, 7, 23)
    while (this.route.length > 1 && distance(car, this.route[0]) < look * 0.6) this.route.shift()
    const [first, second] = this.route
    const gap = distance(car, first)
    let aim = first
    let goal = (chase ? 42 + pace * 8 : 22 + pace * 5 + slot) * field.visibility(car)
    let waiting = false
    if (this.direct && this.target) {
      // A leap would clear a driver hiding on the pivot. Slow down to
      // make contact on the next aligned arm instead of jumping over them.
      if (car.onFloor && this.target.groundSpeed < 6) {
        const runner = this.target
        const vat = vats.find((v) => distance(v, runner) <= gapRadius)
        if (vat) {
          const approach = Math.abs(vat.axis ? car.z - vat.z : car.x - vat.x) - gapRadius
          const green = docked(vat, time) && docked(vat, time + 1.1)
          waiting = approach > 1 && !green
          const stop = Math.max(0, approach - 4.1)
          const speedAtLip = waiting ? 0 : 14.8
          goal = Math.min(goal, Math.sqrt(speedAtLip ** 2 + 19 * stop))
        }
      }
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
    this.stuck = !waiting && car.groundSpeed < 1.4 && !this.reverse ? this.stuck + dt : 0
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
