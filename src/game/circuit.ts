import { angle, clamp, damp, distance, mix, mod, type XZ } from './math.ts'
import type { Car, Controls } from './physics.ts'
import {
  trackFor,
  type Skyway,
  skyName,
  skyCorners,
  candyTrack,
  trackCorners,
  towerTrack,
  countryName,
  countryTrack,
  alpineName,
  alpineTrack,
  railRace,
} from './skyway.ts'
import { extraLength, candyName, roadMetres } from './candy.ts'
import { roadYaw, skyPilot } from './ride.ts'
import { railroadName } from './railroad.ts'
import { mall, mallId } from './mall.ts'
import { lapIndex, validRounds } from './rounds.ts'

type Point = XZ & { heading: number; s: number; bend: number }
export type Gate = Point & { turn: number }
const heading = (a: XZ, b: XZ) => Math.atan2(b.x - a.x, a.z - b.z)
const direction = (a: XZ, b: XZ) => {
  const d = distance(a, b)
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }
}
export const cornerRadius = 29
export const grid = { x: 0, z: 12 }
export const streets = [
  {
    name: 'Neon Loop',
    key: 'neon',
    feature: 'City sprint',
    corners: [
      [0, -180],
      [240, -180],
      [240, 180],
      [120, 180],
      [120, 300],
      [-240, 300],
      [-240, 60],
      [0, 60],
    ],
  },
  {
    name: 'Harbour Run',
    key: 'harbour',
    feature: 'Waterfront straights',
    corners: [
      [0, -300],
      [-360, -300],
      [-360, 420],
      [360, 420],
      [360, 60],
      [240, 60],
      [240, 180],
      [0, 180],
    ],
  },
]

export const courses = [
  ...streets,
  {
    name: candyName,
    key: 'sugar',
    feature: 'Candyworks · Vats & twin belts',
    corners: trackCorners(candyTrack),
  },
  { name: skyName, key: 'skyline', feature: 'Loops · Rolls · Tunnels', corners: skyCorners },
  mall,
  {
    name: 'Spire Dive',
    key: 'tower',
    feature: 'Spiral climb · Precision jump',
    corners: trackCorners(towerTrack),
  },
  {
    name: countryName,
    key: 'country',
    feature: 'River bridges · Winding hills',
    corners: trackCorners(countryTrack),
  },
  {
    name: alpineName,
    key: 'alpine',
    feature: '10 hairpins · Snow drifts',
    corners: trackCorners(alpineTrack),
  },
  {
    name: railroadName,
    key: 'railroad',
    feature: 'Rails · Save 2 km',
    corners: trackCorners(railRace),
  },
]
function rangeKm(metres: number, choices: number, extra = extraLength) {
  const km = (length: number) => (length / 1000).toFixed(2)
  return km(metres) + (choices ? '–' + km(metres + extra * choices) : '') + ' km'
}
export function courseKm(metres: number, laps: number, fork: boolean | number = false) {
  return rangeKm(metres * laps, fork ? laps : 0, typeof fork === 'number' ? fork : extraLength)
}

/** Arcs tangent to the streets. s is arc length from the grid, in metres. */
export class Circuit {
  mall: boolean
  track?: Skyway
  get skyline() {
    return !!this.track
  }
  name: string
  length = 0
  points: Point[] = []
  gates: Gate[] = []
  corners: Gate[] = []
  // Grid positions use the surveyed course tangent, including online seats.
  place(car: Car, lane: number, ahead = 0) {
    const p = this.sample(ahead)
    car.place(p.x + Math.cos(p.heading) * lane, p.z + Math.sin(p.heading) * lane, p.heading)
    return car
  }
  constructor(index = 0) {
    const course = courses[index]
    this.mall = index === mallId
    this.name = course.name
    const skyway = (this.track = trackFor(index))
    if (skyway) {
      this.length = skyway.length
      this.points = skyway.points.map((p) => ({
        x: p.pos.x,
        z: p.pos.z,
        s: p.s,
        heading: roadYaw(p),
        bend: p.sideBend,
      }))
      this.gates = skyway.gates.map((s) => {
        const p = skyway.at(s)
        return { s, x: p.pos.x, z: p.pos.z, heading: roadYaw(p), turn: 0, bend: p.sideBend }
      })
      this.corners.length = this.gates.length - 1
      for (const part of skyway.sections.filter((a) => a.kind === 'turn' && a.start > skyway.exit)) {
        const i = skyway.gates.indexOf(part.end)
        const p = skyway.at((part.start + part.end) / 2)
        // The two ends of a quarter turn give the intersecting grid lines.
        const start = skyway.at(part.start),
          end = skyway.at(part.end)
        const eastWest = Math.abs(start.forward.x) > Math.abs(start.forward.z)
        this.corners[i] = {
          x: Math.round(eastWest ? end.pos.x : start.pos.x),
          z: Math.round(eastWest ? start.pos.z : end.pos.z),
          s: p.s,
          heading: roadYaw(p),
          bend: part.turn / part.radius,
          turn: part.turn,
        }
      }
      return
    }
    const startLine = this.mall ? mall.grid : grid
    const corners = [startLine, ...course.corners.map(([x, z]) => ({ x, z })), startLine]
    const add = (x: number, z: number, h: number, bend = 0) => {
      if (this.points.length) this.length += distance({ x, z }, this.points.at(-1)!)
      const p = { x, z, heading: h, s: this.length, bend }
      this.points.push(p)
      return p
    }
    const line = (p: XZ, q: XZ) => {
      const h = heading(p, q)
      const n = Math.ceil(distance(p, q) / 1.5)
      for (let j = 1; j <= n; j++) add(mix(p.x, q.x, j / n), mix(p.z, q.z, j / n), h)
    }
    let prev = add(startLine.x, startLine.z, heading(startLine, corners[1]))
    for (let i = 1; i < corners.length - 1; i++) {
      const a = corners[i - 1],
        b = corners[i],
        c = corners[i + 1]
      const start = heading(a, b),
        end = heading(b, c)
      const turn = Math.sign(angle(end - start))
      const u = direction(a, b),
        v = direction(b, c)
      const radius = cornerRadius
      const entry = { x: b.x - u.x * radius, z: b.z - u.z * radius }
      line(prev, entry)
      const cx = entry.x + v.x * radius,
        cz = entry.z + v.z * radius
      for (let j = 1; j <= 32; j++) {
        const theta = (j * Math.PI) / 64
        const p = add(
          cx + radius * (u.x * Math.sin(theta) - v.x * Math.cos(theta)),
          cz + radius * (u.z * Math.sin(theta) - v.z * Math.cos(theta)),
          start + theta * turn,
          turn / radius,
        )
        if (j === 16) this.corners.push({ ...p, x: b.x, z: b.z, turn })
      }
      // Each exit gate spans the whole carriageway. It can be cleared after
      // taking the corner through any lane, including a very tight inside line.
      prev = this.points.at(-1)!
      this.gates.push({ ...prev, turn })
    }
    line(prev, startLine)
    this.gates.push({ ...this.points.at(-1)!, turn: 0 })
  }
  sample(s: number) {
    const pts = this.points
    let lo = 0,
      hi = pts.length - 1
    const target = mod(s, this.length)
    while (lo + 1 < hi) {
      const m = (lo + hi) >> 1
      if (pts[m].s < target) lo = m
      else hi = m
    }
    const a = pts[lo],
      b = pts[hi],
      f = (target - a.s) / (b.s - a.s)
    return {
      x: mix(a.x, b.x, f),
      z: mix(a.z, b.z, f),
      heading: a.heading + angle(b.heading - a.heading) * f,
      bend: a.bend,
    }
  }
  nearest(x: number, z: number, ground = false) {
    let best = Infinity,
      p = this.points[0]
    for (const q of this.points) {
      if (ground && this.track?.production && !this.track.onFloor(q.s)) continue
      const d = (q.x - x) ** 2 + (q.z - z) ** 2
      if (d < best) {
        best = d
        p = q
      }
    }
    const dx = x - p.x,
      dz = z - p.z
    const s = p.s + dx * Math.sin(p.heading) - dz * Math.cos(p.heading)
    return { point: p, distance: Math.sqrt(best), s: mod(s, this.length) }
  }
}

// Distance before the start of the arc at which a human driver should
// lift and brake. The yellow turn marker remains visible after slowing down.
export function braking(lap: Progress, car: Car, wet: number) {
  const corner = lap.circuit.corners[lap.next]
  const speed = Math.max(0, car.speed)
  const friction = 9.81 * car.spec.grip * (1 - 0.131 * wet)
  const target = Math.sqrt(friction * cornerRadius) * 1.265
  const toBend = corner ? corner.s - lap.s - cornerRadius * Math.PI * 0.25 : Infinity
  if (car.glued && car.glue * speed > toBend + cornerRadius * Math.PI * 0.5)
    return { target, margin: Infinity, brake: false }
  const slow = Math.max(0, speed * speed - target * target) / (2 * Math.min(11.4, friction * 0.926))
  const margin = toBend - slow - speed * 0.387
  return { target, margin, brake: margin < 0 && speed > target + 1.45 && toBend > -22.8 }
}

export class Progress {
  circuit: Circuit
  readonly rounds: number
  round = 1
  next = 0
  s = 0
  finish = 0
  off = 0
  safe = 0
  missed = false
  detour: '' | 'missed' | 'wrong' | 'off' | 'ramp' = ''
  offerRecovery = false
  private lostAt = -1
  splits: number[] = []
  constructor(route: Circuit, rounds = 1) {
    this.circuit = route
    this.rounds = validRounds(rounds) ? rounds : 1
  }
  get finalLap() {
    return this.round === this.rounds
  }
  get passed() {
    return (this.round - 1) * this.circuit.gates.length + this.next
  }
  get distance() {
    return (this.round - 1) * this.circuit.length + this.s
  }
  // Scoring compares stations. The map counts physical distance on this
  // lap, plus a range for each belt choice still ahead of the driver.
  remainingKm(outside = false) {
    const f = this.circuit.track?.fork
    const remaining = this.circuit.length * this.rounds - this.distance
    if (!f) return rangeKm(remaining, 0)
    const choices = this.rounds - this.round + Number(this.s < f.start)
    const extra =
      outside && this.s >= f.start && this.s < f.coast
        ? roadMetres(f, f.coast, true) - roadMetres(f, this.s, true) - (f.coast - this.s)
        : 0
    return rangeKm(remaining + extra, choices, f.rail?.extra)
  }
  get lapStart() {
    return this.splits[(this.round - 1) * this.circuit.gates.length - 1] ?? 0
  }
  get previousLapTime() {
    return this.lapStart - (this.splits[(this.round - 2) * this.circuit.gates.length - 1] ?? 0)
  }
  // Compare the quickest complete lap with existing one-lap records.
  bestSplits() {
    const size = this.circuit.gates.length
    if (this.splits.length < size) return []
    let fastest = Infinity,
      at = 0
    for (let end = size; end <= this.splits.length; end += size) {
      const duration = this.splits[end - 1] - (this.splits[end - size - 1] ?? 0)
      if (duration < fastest) {
        fastest = duration
        at = end - size
      }
    }
    const start = this.splits[at - 1] ?? 0
    return this.splits.slice(at, at + size).map((time) => time - start)
  }
  follow(passed: number, s: number) {
    const count = this.circuit.gates.length
    const index = lapIndex(passed, count, this.rounds)
    this.round = index + 1
    this.next = passed - index * count
    this.s = s
  }
  cross(time: number) {
    this.clearDetour()
    this.splits.push(time)
    this.next++
    if (this.next < this.circuit.gates.length) return
    if (this.finalLap) {
      this.finish = time
      this.s = this.circuit.length
      return
    }
    // Only wrap the route. The clock, velocity, controls and everyone
    // else's progress are independent of this car crossing the line.
    this.round++
    this.next = this.safe = this.s = 0
  }
  get goal() {
    return this.circuit.gates[Math.min(this.next, this.circuit.gates.length - 1)]
  }
  clearDetour() {
    this.detour = ''
    this.offerRecovery = this.missed = false
    this.lostAt = -1
  }
  update(car: Car, time: number) {
    if (this.finish) return false
    const route = this.circuit,
      gate = this.goal
    const near = route.nearest(car.x, car.z, car.onFloor)
    this.off = near.distance
    const prev = this.next === 0 ? 0 : route.gates[this.next - 1].s
    let s = near.s
    if (!this.next && s > route.length - 70) s -= route.length
    else if (this.next > 0 && s < prev - 70) s += route.length
    this.s = clamp(s, prev - 16, gate.s)
    // Do not penalise a wide apex or a momentary slide. After a sustained
    // excursion, offer a return to the last verified part of this leg.
    this.missed = s > gate.s + 6
    const backwards = car.vx * Math.sin(near.point.heading) - car.vz * Math.cos(near.point.heading) < -2
    const alignment = Math.cos(car.heading - near.point.heading)
    const reversed = alignment < -0.62
    const missedRamp = route.track && this.next === 1 && route.track.approach.toLocal(car).z < -352
    const returning = this.detour && (this.off > 10.5 || alignment < 0.42)
    this.detour = missedRamp
      ? 'ramp'
      : this.off > 14
        ? 'off'
        : this.missed
          ? 'missed'
          : s < prev - 22
            ? 'off'
            : backwards || reversed
              ? 'wrong'
              : returning
                ? 'off'
                : ''
    if (this.detour) {
      if (this.lostAt < 0) this.lostAt = time
    } else this.lostAt = -1
    this.offerRecovery = this.lostAt >= 0 && time - this.lostAt > 1.31
    // Remember real forward progress on the current leg. An off-route
    // shortcut or driving backwards past the start cannot move this point.
    if (
      near.distance < 7.8 &&
      (!route.skyline || this.next !== 1 || s < route.track!.entry) &&
      s > this.safe &&
      s <= gate.s &&
      s - this.safe < 38 &&
      Math.abs(angle(car.heading - near.point.heading)) < 0.94
    )
      this.safe = s
    const x = car.x - gate.x,
      z = car.z - gate.z
    const ahead = x * Math.sin(gate.heading) - z * Math.cos(gate.heading)
    const across = x * Math.cos(gate.heading) + z * Math.sin(gate.heading)
    // A street pose beneath a bridge cannot pass a gate on its deck.
    if (
      route.track &&
      gate.s > route.track.entry &&
      gate.s < route.track.exit &&
      !route.track.onFloor(gate.s)
    )
      return false
    if (
      ahead >= 0 &&
      ahead <= 4 &&
      Math.abs(across) < 15 &&
      car.vx * Math.sin(gate.heading) - car.vz * Math.cos(gate.heading) > 0
    ) {
      this.safe = gate.s
      this.cross(time)
      return true
    }
    return false
  }
  restore(car: Car) {
    this.clearDetour()
    this.off = 0
    const gate = this.circuit.gates[this.next - 1]
    const bend = this.circuit.corners[this.next]
    const cutoff = bend ? bend.s - 35 : this.goal.s - 19
    // A car can drive under the ramp or back out of its entrance.
    // Keep a street reset on the approach, with room to line up.
    const ramp = this.circuit.skyline && this.next === 1
    const recovery = Math.min(this.safe - 16, cutoff, ramp ? this.circuit.track!.entry - 60 : Infinity)
    if (recovery > (gate?.s || 0) + 18) {
      const { x, z, heading } = this.circuit.sample(recovery)
      car.place(x, z, heading)
      this.s = this.safe = recovery
      return
    }
    this.safe = this.s = gate?.s || 0
    if (!gate) this.circuit.place(car, -2.2)
    else car.place(gate.x, gate.z, gate.heading)
  }
}

// A pure-pursuit driver with a braking envelope integrated backwards from
// each corner. The car only receives throttle, brake and rack inputs.
// Speed in m/s, braking in m/s² and lateral offset in metres.
export type RacingLine = {
  outside?: boolean
  railTime?: number
  straight: number
  line: number
  braking: number
  evading: boolean
}
export class Pilot {
  circuit: Circuit
  stuck = 0
  backing = 0
  private lane = 0
  private passing = 0
  constructor(route: Circuit) {
    this.circuit = route
  }
  drive(car: Car, other: Car | null, wet: number, pace = 1, dt = 1 / 120, plan?: RacingLine): Controls {
    if (car.ride) return skyPilot(car, other, pace, plan)
    const route = this.circuit
    const { s, point, distance: d } = route.nearest(car.x, car.z, car.onFloor)
    const speed = Math.max(0, car.speed)
    const look = clamp(5.55 + speed * 0.461, 7, plan && !car.glued && !car.onFloor ? 78 : 22)
    let target = route.sample(s + look)
    const otherDistance = other ? distance(car, other) : Infinity
    let wanted = plan?.line ?? 0
    let speedGoal = plan?.straight ?? 44 * pace
    if (car.onFloor && route.track?.production) {
      // Leave braking room on approach to the two storage bends and
      // line up with the transfer deck before the sugar lift.
      const { exit } = route.track.production
      const curve = route.track.sections.find((p) => p.name === 'Cold storage')!
      for (const [ahead, limit] of [
        [curve.start, 27],
        [exit, 23.6],
      ]) {
        if ((ahead === curve.start && s > curve.end + 100) || s > exit) continue
        const v = limit * Math.min(pace, 1.22)
        speedGoal = Math.min(
          speedGoal,
          Math.sqrt(v * v + 2 * (plan?.braking ?? 8.6) * Math.max(0, ahead - s - 19)),
        )
      }
      if (s > exit - 96) wanted = 0
    }
    if (route.track && s < route.track.entry)
      speedGoal = plan ? clamp(speedGoal, 46, 83) : clamp(64 * pace, 43, 69)
    // Match a moving leader's braking envelope before planning a move.
    // A stationary obstruction still needs a lane change well in advance.
    let range = other ? clamp(23 + 1.63 * (speed - other.speed), 28, 78) : 0
    if (other && other.speed > 7 && car.ax < -2.5) range = Math.min(23, range)
    if (other && otherDistance < range) {
      // Use offsets in track coordinates. Measuring in the car's frame
      // changes sign at turn-in, making two opponents swap lanes mid-bend.
      const projection = route.nearest(other.x, other.z)
      const ahead = mod(projection.s - s + route.length * 0.5, route.length) - route.length * 0.5
      const theirPoint = projection.point
      const theirSide =
        (other.x - theirPoint.x) * Math.cos(theirPoint.heading) +
        (other.z - theirPoint.z) * Math.sin(theirPoint.heading)
      const mySide = (car.x - point.x) * Math.cos(point.heading) + (car.z - point.z) * Math.sin(point.heading)
      const gap = mySide - theirSide
      if (ahead > -7 && ahead < range - 2 && Math.abs(theirSide) < 7.2 && projection.distance < 9) {
        if (!this.passing || Math.abs(gap) > 2.3) {
          this.passing = Math.abs(gap) > 0.18 ? Math.sign(gap) : theirSide > 0 ? -1 : 1
        }
        const direction = this.passing
        const inside = target.bend * direction > 0
        const room = inside ? 1.42 : plan && !target.bend ? 5.35 : 3.75
        const lane = clamp(3.29 + direction * theirSide, 1.38, room)
        wanted = direction * lane * clamp((range + 1 - otherDistance) * 0.107)
        if (Math.abs(gap) < 2.235 && ahead > 1.2 && ahead < 14) {
          speedGoal = Math.min(speedGoal, Math.max(5.2, other.speed + 1.26 * (ahead - 5.4)))
        }
      }
    } else this.passing = 0
    // Queue behind a driver taking the same escape lane. Trying to pass
    // them here would send us back through the slick.
    if (plan?.evading) wanted = plan.line
    const rate = plan?.evading ? 5.8 : car.ax < -3.5 ? 1.96 : wanted ? 4.36 : 2.02
    this.lane = damp(this.lane, wanted, rate, dt)
    const offset = this.lane
    for (const corner of route.corners) {
      if (!corner) continue
      const delta = mod(corner.s - s + 23, route.length) - 23
      // A boosted car can need well over 200 metres to slow down.
      if (!plan && delta > 162) continue
      // Account for available road friction and the car's steering response.
      let limit = Math.sqrt(9.81 * car.spec.grip * (1 - wet * 0.131) * cornerRadius) * pace * 0.836
      if (plan && car.glued && car.glue * speed > delta + 26) limit *= 1.72
      const brakeDist = Math.max(0, delta - 28)
      speedGoal = Math.min(speedGoal, Math.sqrt(limit * limit + 2 * (plan?.braking ?? 8.6) * brakeDist))
    }
    target = {
      ...target,
      x: target.x + Math.cos(target.heading) * offset,
      z: target.z + Math.sin(target.heading) * offset,
    }
    const error = angle(heading(car, target) - car.heading)
    if (d > 6 || Math.abs(error) > 0.73) speedGoal = Math.min(speedGoal, 10)
    const wheelbase = 2 * car.spec.axle
    const steering = Math.atan((2 * wheelbase * Math.sin(error)) / Math.max(4, distance(car, target)))
    const max = (0.584 / (1 + Math.pow(speed / 11, 1.88)) + 0.043) * car.spec.steer
    // Glue steers the entire velocity vector with a fixed turning radius.
    const turn =
      plan && car.glued
        ? clamp(
            (2 * Math.min(cornerRadius, 5 + 1.12 * speed) * Math.sin(error)) /
              Math.max(4, distance(car, target)),
            -1,
            1,
          )
        : clamp((steering * 1.19 - car.yaw * 0.022) / max, -1, 1)
    const gas = clamp((speedGoal - speed) * 0.354)
    const brake = clamp((speed - speedGoal) * 0.438)
    this.stuck = !car.oil && this.backing <= 0 && Math.abs(car.speed) < 2 && gas > 0.5 ? this.stuck + dt : 0
    if (this.stuck > 1.18) {
      this.backing = 1.08
      this.stuck = 0
    }
    if (this.backing > 0) {
      this.backing -= dt
      return { gas: 0, brake: 0.83, turn: -Math.sign(error), drift: false }
    }
    return { gas, brake, turn, drift: false }
  }
}
