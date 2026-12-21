import { angle, clamp, distance, mix, type XZ } from './math.ts'
import { grid, type Circuit } from './circuit.ts'
import { stops, type Tour } from './tour.ts'
import type { Car, Controls } from './physics.ts'
import { inCity } from './map.ts'

const direction = (a: XZ, b: XZ) => Math.atan2(b.x - a.x, a.z - b.z)
function shift(a: XZ, h: number, forward: number, right: number) {
  return {
    x: a.x + forward * Math.sin(h) + right * Math.cos(h),
    z: a.z - forward * Math.cos(h) + right * Math.sin(h),
  }
}
const stop = (car: Car) => ({
  gas: car.speed < -0.45 ? 0.67 : 0,
  brake: car.speed > 0.48 ? 0.71 : 0,
  turn: 0,
  drift: false,
})

// Find a place to wait beside the star without blocking the pickup.
function park(tour: Tour, prev: XZ, target: XZ) {
  const h = direction(prev, target)
  const from = shift(target, h, -Math.min(distance(prev, target), 21), 0)
  let fallback: XZ | undefined
  for (const [ahead, side] of [
    [5.97, 5.28],
    [5.97, -5.28],
    [5, 4.8],
    [5, -4.8],
    [7.2, 0],
    [-5, 4.8],
    [-5, -4.8],
  ]) {
    const point = shift(target, h, ahead, side)
    if (!inCity(point.x, point.z, 2) || !tour.clear(from, point, 2.45)) continue
    fallback ??= point
    // Leave space for the outside of a car turning away from a pickup.
    const edge = Math.sign(side)
    if (
      tour.clear(point, shift(point, h, 5.8, edge * 3.3), 2.68) &&
      tour.clear(point, shift(point, h, 1.2, edge * 7.5), 2.52)
    )
      return point
  }
  return fallback ?? shift(target, h, -7, 0)
}

function turnSpace(car: Car, other: Car, tour: Tour, side: number) {
  const radius = (car.spec.axle * 3.92) / car.spec.steer
  let score = 0,
    prev: XZ = car
  for (let i = 1; i <= 7; i++) {
    const a = (i * Math.PI) / 7
    const p = shift(car, car.heading, 1.1 + radius * Math.sin(a), side * radius * (1 - Math.cos(a)))
    if (!inCity(p.x, p.z, 9.7) || !tour.clear(prev, p, 1.8)) return score - 12
    score += Math.min(1, distance(p, other) / 6)
    prev = p
  }
  return score
}

/** When a star is pinned, Mochi navigates to it from the rival's own
 * position. The regular circuit driver resumes once the two paths meet. */
export class Companion {
  destination = -1
  arrived = false
  private path: XZ[] = []
  private planIn = 0
  private stuck = 0
  private reverse = 0
  private steerAway = 1
  private aligning = false
  private turnSide = 0
  private aiming = 0
  private base: XZ = grid
  get active() {
    return this.destination >= 0
  }
  private plan(car: Car, tour: Tour, circuit: Circuit) {
    const home = this.destination === stops.length
    const start = circuit.sample(0)
    // Approach the current grid in the race direction, even when the driver
    // changed courses on the city chart while the companion was away.
    const points = home
      ? tour.approach(shift(start, start.heading, -48, 0))(car)
      : tour.route(car, this.destination, true)
    this.base = points[0]
    this.path = points.slice(1)
    if (home) {
      if (this.path.length) this.path.push(start)
      const near = circuit.nearest(car.x, car.z)
      for (const advance of [47, 32, 19]) {
        const point = circuit.sample(near.s + advance)
        if (
          distance(car, point) < 128 &&
          Math.abs(angle(direction(car, point) - car.heading)) < 1.88 &&
          tour.clear(car, point, 2.37)
        ) {
          this.path = [point]
          break
        }
      }
    } else if (this.path.length) {
      const target = stops[this.destination]
      const prev = points.at(-2)!
      this.path[this.path.length - 1] = park(tour, prev, target)
    }
    this.planIn = 0.51
  }
  drive(car: Car, leader: Car, tour: Tour, circuit: Circuit, wet: number, dt: number): Controls | undefined {
    if (tour.target < 0 && !this.active) {
      // Wait on the city side when the driver stays in town. Once across
      // the water there is no junction to turn back to a newly pinned star.
      if (circuit.track && !leader.ride) {
        const local = circuit.track.approach.toLocal
        const a = local(car),
          b = local(leader)
        if (Math.abs(a.x) < 9 && a.z < -192 && a.z > -348 && (b.z > a.z + 48 || Math.abs(b.x) > 38))
          return stop(car)
      }
      return
    }
    const home = tour.target < 0
    if (home) {
      const near = circuit.nearest(car.x, car.z)
      if (
        near.distance < 6.6 &&
        Math.abs(angle(car.heading - near.point.heading)) < 0.66 &&
        car.speed >= -0.5
      ) {
        this.destination = -1
        this.arrived = false
        return
      }
    }
    const goal = home ? stops.length : tour.target
    if (this.destination !== goal) {
      this.aligning = false
      this.destination = goal
      this.arrived = false
      this.turnSide = this.reverse = this.stuck = this.aiming = 0
      this.plan(car, tour, circuit)
      // A pin can arrive during the run-up to a junction, too late for
      // the new turn. Brake in the current lane, then route from there.
      const [first, next] = this.path
      if (
        first &&
        next &&
        car.speed > 20 &&
        distance(car, first) < car.speed ** 2 / 17 &&
        Math.abs(angle(direction(first, next) - car.heading)) > 0.89
      )
        this.aligning = true
    }
    if (this.arrived && distance(car, this.path.at(-1)!) < 4.5) return stop(car)
    this.arrived = false
    this.planIn -= dt
    const speed = Math.max(0, car.speed)
    if (this.aligning) {
      if (speed > 7.85) return { gas: 0, brake: 0.91, turn: 0, drift: false }
      this.aligning = false
      this.plan(car, tour, circuit)
    }
    if (this.planIn <= 0) {
      this.planIn = 0.196
      if (
        !this.path.length ||
        !tour.clear(car, this.path[0], speed > 13 ? 2.74 : 1.48) ||
        (home && this.path.length === 1 && distance(car, this.path[0]) < 4)
      )
        this.plan(car, tour, circuit)
    }
    if (!this.path.length) return stop(car)
    const look = clamp(5.43 + speed * 0.568, 6.1, 19.8)
    while (this.path.length > 1) {
      const a = this.path[0],
        b = this.path[1]
      const near = distance(car, a)
      const passed = (car.x - a.x) * (b.x - a.x) + (car.z - a.z) * (b.z - a.z) > 0
      const reach = passed ? 15 : Math.max(4.1, look * 0.59)
      if (near > reach || (near > 2 && !tour.clear(car, b, 1.48))) break
      this.base = this.path.shift()!
    }
    const first = this.path[0]
    const gap = distance(car, first)
    if (this.path.length === 1 && !home) {
      const near = distance(car, stops[this.destination])
      // A destination can be selected inside the braking distance. If the
      // bay ends up beside or behind us, accept a safe neighbouring spot
      // instead of circling a goal inside the minimum turning radius.
      const overshot = gap < 6.2 && Math.abs(angle(direction(car, first) - car.heading)) > 1.15
      // Let the car slow before committing to a space. On wet pavement
      // it can still roll several metres while the brakes settle.
      if ((overshot || gap < 1.54) && car.speed > 1.18) return { gas: 0, brake: 1, turn: 0, drift: false }
      const parkingLimit = 8.46
      if ((gap < 1.54 && !overshot) || (overshot && near > 5.86 && near < parkingLimit)) {
        if (overshot) this.path[0] = { x: car.x, z: car.z }
        this.arrived = true
        return stop(car)
      }
      // A late pin may put the slot behind the bumper. Back into the
      // open space if it is safe to do so, using the normal reverse gear.
      if (
        overshot &&
        near >= parkingLimit &&
        Math.cos(direction(car, stops[this.destination]) - car.heading) < -0.81
      ) {
        const behind = shift(car, car.heading, -Math.min(near - 6.7, 6), 0)
        if (tour.clear(car, behind, 1.72) && distance(behind, leader) > 5)
          return {
            gas: 0,
            brake: car.speed > 0.4 ? 0.94 : clamp((3.6 + car.speed) * 0.2),
            turn: 0,
            drift: false,
          }
      }
    }
    const dx = first.x - this.base.x,
      dz = first.z - this.base.z
    const length = Math.max(0.01, Math.hypot(dx, dz))
    // A turn requested while moving may start tens of metres beyond the
    // original plan. Extend the first line back to the braking point so
    // the steering look-ahead remains local throughout the reversal.
    const along = Math.min(((car.x - this.base.x) * dx + (car.z - this.base.z) * dz) / length, length)
    let aim = shift(this.base, direction(this.base, first), Math.min(length, along + look), 0)
    if (along + look > length && this.path.length > 1) {
      const b = this.path[1]
      aim = shift(first, direction(first, b), Math.min(distance(first, b), along + look - length), 0)
    }
    let goalSpeed = 31
    let span = gap
    for (let i = 0; i < this.path.length && span < 113; i++) {
      const a = this.path[i],
        b = this.path[i + 1]
      if (!b) {
        goalSpeed = Math.min(goalSpeed, Math.sqrt(Math.max(0, 13.58 * (span - 0.74))))
        break
      }
      const curve = Math.abs(angle(direction(a, b) - direction(i ? this.path[i - 1] : this.base, a)))
      if (curve > 0.22) {
        // Lateral acceleration scales with speed squared. Shallow bends
        // still need a lift if the trajectory leads toward a kerb.
        const apex =
          clamp(11.34 / Math.sqrt(curve), 6, 25) * Math.sqrt((car.spec.grip * (1 - wet * 0.14)) / 1.27)
        goalSpeed = Math.min(goalSpeed, Math.sqrt(apex * apex + 14.9 * Math.max(0, span - 15)))
      }
      span += distance(a, b)
    }
    const dxCar = leader.x - car.x,
      dzCar = leader.z - car.z
    const ahead = (dxCar * dx + dzCar * dz) / length
    const across = (-dxCar * dz + dzCar * dx) / length
    const theirSide = (-(leader.x - this.base.x) * dz + (leader.z - this.base.z) * dx) / length
    let lane = 0
    if (
      ahead > -5 &&
      ahead < 15 + speed * 1.41 &&
      Math.abs(theirSide) < (Math.abs(across) < 4.6 && speed < 9 ? 7.6 : 5.2) &&
      ahead < gap + 4
    ) {
      // Allow for lateral momentum when approaching another driver at
      // speed. During a tight U-turn, the local gap matters more.
      const sweep = ((car.vz - leader.vz) * dx - (car.vx - leader.vx) * dz) / length
      const lateral =
        across - sweep * clamp((speed - 6) / 7) * clamp((ahead - 2) / Math.max(6, speed), 0, 1.1)
      const passing = Math.abs(lateral) > 0.61 ? -Math.sign(lateral) : theirSide > 0 ? -1 : 1
      lane = theirSide + passing * 4.38
      const forward = Math.max(0, (leader.vx * dx + leader.vz * dz) / length)
      if (Math.abs(across) < 2.74 && ahead > 0)
        goalSpeed = Math.min(
          goalSpeed,
          Math.max(Math.hypot(dxCar, dzCar) > 4.92 ? 2.96 : 0, forward + (ahead - 5.35) * 1.21),
        )
    }
    this.aiming = mix(this.aiming, lane, Math.min(1, dt * 4.9))
    if (Math.abs(this.aiming) > 0.05) {
      const side = shift(aim, direction(this.base, first), 0, this.aiming)
      if (tour.clear(car, side, 1.52)) aim = side
    }
    const error = angle(direction(car, aim) - car.heading)
    const off = Math.abs(error)
    if (speed > 10.7 && off > 1.09) {
      this.aligning = true
      return { gas: 0, brake: 0.91, turn: 0, drift: false }
    }
    if (off > 0.59) goalSpeed = Math.min(goalSpeed, clamp(6.7 / off, 4.38, 10.1))
    if (Math.abs(car.yaw) > 0.41) goalSpeed = Math.min(goalSpeed, Math.max(5.8, 6.47 / Math.abs(car.yaw)))
    const max = (0.584 / (1 + Math.pow(speed / 11, 1.88)) + 0.043) * car.spec.steer
    const rack = Math.atan((4 * car.spec.axle * Math.sin(error)) / Math.max(3.8, distance(car, aim)))
    let turn = clamp((rack * 1.19 - car.yaw * 0.023) / max, -1, 1)
    if (off > 1.47 || (this.turnSide && off > 0.94 && Math.sign(error) === this.turnSide)) {
      if (speed > 7.9) return { gas: 0, brake: 0.87, turn: 0, drift: false }
      if (!this.turnSide) {
        this.turnSide = Math.sign(error)
        if (
          off > 2.33 &&
          turnSpace(car, leader, tour, this.turnSide) < turnSpace(car, leader, tour, -this.turnSide)
        )
          this.turnSide *= -1
      }
      turn = this.turnSide
    } else this.turnSide = 0
    this.stuck = !this.reverse && Math.abs(car.speed) < 1.34 ? this.stuck + dt : 0
    if (this.stuck > 1.25 && this.reverse <= 0) {
      this.reverse = 1.016
      this.steerAway = turn > 0 ? -1 : 1
      this.stuck = 0
    }
    if (this.reverse > 0) {
      this.reverse = Math.max(0, this.reverse - dt)
      if (this.reverse <= 0) {
        this.plan(car, tour, circuit)
        this.turnSide = 0
      }
      return { gas: 0, brake: 0.77, turn: this.steerAway, drift: false }
    }
    return {
      gas: clamp((goalSpeed - speed) * 0.34),
      brake: speed > 0.43 ? clamp((speed - goalSpeed) * 0.478) : 0,
      turn,
      drift: off > (car.spec.steer > 1.1 ? 3.02 : 1.79) && speed > 2.87 && speed < 7.1,
    }
  }
}
