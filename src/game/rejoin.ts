import { liftMouth } from './works.ts'
import type { Progress } from './circuit.ts'
import type { Car } from './physics.ts'
import type { Tour } from './tour.ts'
import { angle, distance, type XZ } from './math.ts'

const bearing = (from: XZ, to: XZ) => Math.atan2(to.x - from.x, from.z - to.z)
type Cause = Progress['detour']

// Join the current leg on the approach side of its mandatory gate.
// In particular the first Nova gate cannot be reached from street level.
// The car has to take the ramp even when it can see the track overhead.
export class Rejoin {
  path: XZ[] = []
  cause: Cause = ''
  ramp = false
  private goal?: XZ
  private route?: ReturnType<Tour['approach']>
  private updated = -1
  private since = -1

  reset() {
    if (this.cause || this.goal) this.path = []
    this.cause = ''
    this.since = -1
    this.ramp = false
    this.goal = this.route = undefined
  }
  update(lap: Progress, car: Car, streets: Tour, time: number) {
    if (!lap.detour || lap.finish || car.ride) {
      if (this.since >= 0) this.reset()
      return
    }
    if (this.since < 0) this.since = time
    // A quick kick of the back end should leave the corner call intact.
    if (time - this.since < 0.32 && !lap.offerRecovery) return
    this.cause = lap.detour
    const viaLift = car.onFloor && !lap.circuit.track?.onFloor(lap.goal.s)
    const key = viaLift ? liftMouth : lap.goal
    if (this.goal === key && time - this.updated < 0.19 && this.path[0] && distance(this.path[0], car) < 4.2)
      return
    this.updated = time
    this.ramp = lap.circuit.skyline && lap.next === 1
    const goal = viaLift ? liftMouth : this.ramp ? lap.circuit.track!.approach.entry : lap.goal
    const sin = Math.sin(goal.heading),
      cos = Math.cos(goal.heading)
    const dx = car.x - goal.x,
      dz = car.z - goal.z
    const ahead = dx * sin - dz * cos,
      lateral = dx * cos + dz * sin
    if (this.goal !== key) {
      this.goal = key
      const run = viaLift ? 11 : this.ramp ? 36 : 19
      this.route = streets.approach({ x: goal.x - run * sin, z: goal.z + run * cos })
    }
    if (ahead < -0.5 && Math.abs(lateral) < (this.ramp ? 6.8 : 10) && streets.clear(car, goal, 1.2)) {
      this.path = [{ x: car.x, z: car.z }, goal]
      return
    }
    const path = this.route!(car)
    if (path.length > 1) {
      path.push(goal)
      // Remove intermediate nodes once the next street is in reach.
      // Keep the final approach so we never point backwards through a gate.
      while (path.length > 3 && distance(car, path[1]) < 10 && streets.clear(car, path[2], 1.36))
        path.splice(1, 1)
      if (path.length === 3 && distance(path[0], path[1]) < 4 && streets.clear(car, goal, 1.2))
        path.splice(1, 1)
    }
    this.path = path
  }
  directions(car: Car) {
    const path = this.path
    if (path.length < 2) return { sign: 'straight', left: false, text: 'Check map' } as const
    const first = path[1]
    let turn = angle(bearing(car, first) - car.heading)
    let meters = distance(car, first)
    const aligned = Math.abs(turn) < 0.56
    if (aligned) {
      turn = 0
      for (let i = 2; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i]
        const change = angle(bearing(a, b) - car.heading)
        if (Math.abs(change) > 0.55) {
          turn = change
          break
        }
        meters += distance(a, b)
      }
    }
    const left = turn < 0
    const sign = Math.abs(turn) > 2.28 ? 'uturn' : Math.abs(turn) > 0.51 ? 'turn' : 'straight'
    const length = Math.max(1, Math.round(meters)) + ' m'
    const action = sign === 'uturn' ? 'U-turn' : left ? 'Left' : 'Right'
    const text =
      sign === 'straight'
        ? 'Ahead · ' + length
        : !aligned || meters < 10
          ? sign === 'uturn'
            ? 'Turn around'
            : action + ' now'
          : action + ' in ' + length
    return { sign, left, text } as const
  }
}
