import type { Car, Controls } from './physics.ts'
import type { Progress, RacingLine } from './circuit.ts'
import {
  advance,
  deckHalfWidth,
  cloudLanding,
  deckSpeedLimit,
  dot3,
  onTrack,
  skyway,
  type Skyway,
  spire,
  targetZ,
  unit,
  type Axis,
  type TrackPoint,
} from './skyway.ts'
import { angle, clamp, damp, smooth } from './math.ts'
import { advanceStation, beltVelocity, factoryLanding, onFork, roadMetres, type Fork } from './candy.ts'
import { driftSpeed, hairpin, snowAt, snowLine } from './snow.ts'
import {
  aboveStation,
  crossingSpeed,
  atRailTurn,
  nextTrain,
  railEdge,
  trainContact,
  turnLength,
  yard,
} from './railroad.ts'
import { bladeContact } from './windmills.ts'
import { bankHeight } from './terrain.ts'
import { floatTime, gravity, openWater, WaterEntry } from './harbour.ts'

export const inMouth = (x: number, z: number) =>
  (x / (spire.width - 1)) ** 2 + ((z - targetZ) / (spire.reach - 2.4)) ** 2 < 1
export const pitchRate = 1.91
export const rollRate = (offset: number) => (offset < 0 ? -2.94 : 2.94)

type Cause = 'slow' | 'edge' | 'short' | 'train'
const inner = deckHalfWidth - 1.9
export const chamfer = (u: number) => 0.51 * clamp((Math.abs(u) - inner) / 1.81) ** 2
export const roadYaw = (f: TrackPoint) => Math.atan2(f.forward.x, -f.forward.z)
export const gLoad = (p: TrackPoint, v: number) => gravity * p.up.y + p.normalBend * v * v
// High-speed aero load scales with dynamic pressure. Use the same
// wing acceleration on take-off and in flight, including during boost.
export const flightGravity = (x: number, z: number, mass: number) => gravity + ((x * x + z * z) * 1.18) / mass
export const valleySpeed = (radius: number) => Math.sqrt(12.9 * radius)
export const gripLimit = (p: TrackPoint, v: number, wet: number, grip: number) => {
  const load = clamp(gLoad(p, v) / gravity, 0.4, 1.82)
  return gravity * grip * (1 - 0.125 * wet) * Math.sqrt(load)
}
export function speedPlan(
  s: number,
  pace: number,
  track: Skyway = skyway,
  plan?: RacingLine,
  outside = false,
) {
  let desired = plan ? Math.max(44, plan.straight) : clamp(66 * pace, 44, 66)
  const braking = plan ? plan.braking / 9 : 1
  if (plan && track.gap && !track.dive && s < track.gap.end) desired = Math.min(desired, 66)
  // Match the street driver's target before the downhill deck ends.
  // Waiting for the handover meant full braking across uneven puddles,
  // leaving very little lateral grip for steering on the return straight.
  const toStreet = Math.max(0, track.exit - s - 24)
  desired = Math.min(desired, Math.sqrt((plan ? 79 : 44 * pace) ** 2 + 2 * braking * 6.7 * toStreet))
  const split = track.fork
  const loop = outside && split?.rail
  if (loop) {
    // Braking distances are physical metres, even where the common
    // lap station is compressed along the longer waterfront route.
    for (const part of loop.parts) {
      if (!part.radius || part.end < s) continue
      const ahead = Math.max(0, (part.start - s) / loop.ratio - 23)
      const target = Math.sqrt(part.radius * 13.7) * pace
      desired = Math.min(desired, Math.sqrt(target ** 2 + braking * 15.2 * ahead))
    }
  }
  for (const sec of track.sections) {
    if (track.variant === 'skyline' && sec.kind === 'ramp') {
      // Slow before the road drops away. Once airborne the brakes
      // cannot set the entry speed for the next bend.
      const dive = sec.name === 'Subway dive'
      const home = sec.name === 'Home straight'
      if (sec.name === 'Daybreak' && s < sec.end) {
        const run = Math.max(0, sec.end - 92 - s)
        desired = Math.min(desired, Math.sqrt(44 ** 2 + braking * 13.5 * run))
      }
      if ((dive || home) && s < sec.start + (dive ? 55 : 118)) {
        const target = dive ? 34 : 46
        desired = Math.min(desired, Math.sqrt(target ** 2 + 15 * braking * Math.max(0, sec.start - s - 8)))
      }
    }
    if (loop && sec.start >= split!.start && sec.end <= split!.end) continue
    if (!sec.radius || sec.end < s || (!plan && sec.start > s + (track.alpine ? 400 : 260))) continue
    if (plan && (sec.kind === 'roll' || sec.kind === 'loop')) {
      // Both inversions twist sideways as the banking flattens.
      desired = Math.min(desired, Math.sqrt(64 ** 2 + 2 * braking * 8 * Math.max(0, sec.start - s - 23)))
    }
    if (track.railroad) {
      // Through traffic has a straight level crossing ahead.
      if (split?.rail && sec.start >= split.start && sec.end <= split.end) continue
      const target = Math.sqrt(sec.radius * 12.55) * pace
      const left = roadMetres(split, sec.start, outside) - roadMetres(split, s, outside)
      desired = Math.min(desired, Math.sqrt(target ** 2 + braking * 15.2 * Math.max(0, left - 26)))
      continue
    }
    if (track.candy) {
      // The lift is a 48 m hairpin. Its flat apron and the crest before
      // the fork have much less grip than the steeply banked belts.
      const lift = track.production!.lift
      if (sec.start >= lift && sec.end <= track.fork!.start) {
        const limit = Math.min(25, 25.4 * pace)
        desired = Math.min(desired, Math.sqrt(limit ** 2 + braking * 15 * Math.max(0, sec.start - s - 22)))
        continue
      }
      // The bends on the street after the downhill have no banking.
      const target =
        Math.sqrt((sec.start >= track.exit ? 9.1 : sec.start === track.fork?.belt ? 27 : 20.7) * sec.radius) *
        pace
      // The short reverse bends either side of the conveyors lose the
      // banking before the car changes direction. Brake before the seam.
      const split = sec.start === track.fork?.start || sec.start === track.fork?.coast
      const limit = split ? Math.min(target, 43) : target
      desired = Math.min(desired, Math.sqrt(limit ** 2 + braking * 16 * Math.max(0, sec.start - s - 21)))
      continue
    }
    if (track.alpine) {
      const limit = (hairpin(sec) ? driftSpeed(sec.radius) * 0.967 : Math.sqrt(9.3 * sec.radius)) * pace
      desired = Math.min(desired, Math.sqrt(limit ** 2 + braking * 13 * Math.max(0, sec.start - s - 23)))
      continue
    }
    if (track.country) {
      const limit = valleySpeed(sec.radius) * pace
      desired = Math.min(desired, Math.sqrt(limit ** 2 + braking * 15.5 * Math.max(0, sec.start - s - 22)))
      continue
    }
    if (sec.kind === 'spiral') {
      const limit = clamp(36 * pace, 29, plan ? 39 : 37)
      desired = Math.min(desired, Math.sqrt(limit ** 2 + braking * 15 * Math.max(0, sec.start - s - 21)))
    }
    if (sec.kind === 'turn' || sec.kind === 'tunnel') {
      const limit = clamp(44 * pace, 31, plan ? 47 : 45) * (sec.radius > 140 ? 1.077 : 1)
      desired = Math.min(desired, Math.sqrt(limit ** 2 + 2 * braking * 8.9 * Math.max(0, sec.start - s - 28)))
    }
  }
  if (track.dive && s > track.gap!.start - 126 && s <= track.gap!.start) desired = 52
  return desired
}
const vertical = { x: 0, y: 1, z: 0 }
const rotate = (v: Axis, w: Axis, a: number) =>
  advance(advance({ x: 0, y: 0, z: 0 }, v, Math.cos(a)), w, Math.sin(a))
// Decompose the frame at release relative to the landing direction. The
// chase camera can level smoothly even for a fall from an inverted apex.
function releaseFrame(r: Ride) {
  const f = r.forward
  const level =
    r.point.section.kind === 'loop'
      ? r.track.at(r.point.section.start).forward
      : unit({ x: f.x, y: 0, z: f.z })
  const right = { x: -level.z, y: 0, z: level.x }
  const pitch = Math.atan2(f.y, dot3(f, level))
  const side = Math.asin(clamp(dot3(f, right), -1, 1))
  const normal = rotate(vertical, level, -pitch)
  const roll = Math.atan2(dot3(r.right, normal), dot3(r.up, normal))
  return { level, right, pitch, side, roll }
}
export type Departure = {
  cause: Cause
  eliminated?: boolean
  age: number
  velocity: Axis
  floor: number
  bounces: number
  settled: number
  water?: WaterEntry
  initial: ReturnType<typeof releaseFrame>
}
export class Ride {
  s: number
  u: number
  du = 0
  outside = false
  get onRails() {
    const f = this.track.fork
    return !!f?.rail && !this.outside && this.s > f.start && this.s < f.end
  }
  get metres() {
    return roadMetres(this.track.fork, this.s, this.outside)
  }
  get belt() {
    return beltVelocity(this.track.fork, this.s, this.outside)
  }
  v: number
  yaw = 0
  pitch = 0
  roll = 0
  point: TrackPoint
  pos: Axis
  forward: Axis
  up: Axis
  right: Axis
  air?: Departure
  jump = false
  crest?: Axis
  lift = 0
  vertical = 0
  normal = gravity
  impact = 0
  snow = 0
  grass = 0
  driftAngle = 0
  // Steering needed to balance the bank without lane assist. The pilot
  // uses the same tyre load and available grip as the driver.
  bankSteer = 0
  // Individual contacts are also used by the renderer, including remote
  // cars whose poses arrive over the wire rather than through drive().
  loose(car: Car, corner: number) {
    const half = car.spec.track[corner >> 1] * (corner % 2 ? 1 : -1)
    const length = car.spec.axle * (corner < 2 ? 1 : -1)
    const u = this.u + half * Math.cos(this.yaw) + length * Math.sin(this.yaw)
    if (this.track.alpine)
      return snowAt(this.track, this.s + length * Math.cos(this.yaw) - half * Math.sin(this.yaw), u)
    return this.track.country
      ? smooth((-this.track.approach.toLocal(this.pos).z - 618) / 52) * smooth((Math.abs(u) - 6.46) / 0.52)
      : 0
  }
  private steering = 0
  private freeYaw = 0
  private lastHeading = 0
  track: Skyway
  // Displacement along the north axis from the nominal flight path.
  shiftZ = 0
  constructor(s: number, u: number, v: number, track: Skyway = skyway, outside = false) {
    this.track = track
    this.s = s
    this.u = u
    this.v = v
    this.outside = outside && onFork(track.fork, s)
    this.point = track.at(s, this.outside)
    this.pos = onTrack(this.point, this.u)
    this.forward = this.point.forward
    this.up = this.point.up
    this.right = this.point.right
    this.lastHeading = roadYaw(this.point)
  }
  get height() {
    return this.pos.y
  }
  get vy() {
    if (this.air) return this.air.velocity.y
    if (this.jump) return this.vertical
    return this.forward.y * this.v + this.right.y * this.du
  }
  get tube() {
    return this.track.enclosure(this.s)
  }
  private get lip() {
    return this.track.railroad && Math.abs(this.u) > inner
      ? railEdge(this.track, this.s, this.outside, this.u).rise
      : 1
  }
  pose(car: Car) {
    const frame = this.point
    if (this.crest) {
      const v = this.crest
      const theta = Math.atan2(v.y, Math.hypot(v.x, v.z))
      const h = roadYaw(frame)
      const c = Math.cos(theta),
        s = Math.sin(theta)
      this.forward = { x: Math.sin(h) * c, y: s, z: -Math.cos(h) * c }
      this.right = { x: Math.cos(h), y: 0, z: Math.sin(h) }
      this.up = { x: -Math.sin(h) * s, y: c, z: Math.cos(h) * s }
    } else if (!this.air) {
      this.pos = onTrack(frame, this.u, chamfer(this.u) * this.lip + this.lift)
      if (this.track.dive) {
        if (this.jump) this.pos = { x: this.u, y: frame.pos.y + this.lift, z: frame.pos.z }
        this.pos.z += this.shiftZ
      }
      this.forward = frame.forward
      this.right = frame.right
      this.up = frame.up
      if (this.jump) {
        const theta = Math.atan2(this.vertical, this.v)
        this.forward = this.track.approach.axis({ x: 0, y: Math.sin(theta), z: -Math.cos(theta) })
        this.up = this.track.approach.axis({ x: 0, y: Math.cos(theta), z: Math.sin(theta) })
      }
    }
    const f = this.forward
    if (Math.hypot(f.x, f.z) > 0.035) this.lastHeading = Math.atan2(f.x, -f.z)
    car.x = this.pos.x
    car.z = this.pos.z
    car.heading = this.lastHeading + this.yaw
    car.vx = this.air?.velocity.x ?? this.crest?.x ?? f.x * this.v + this.right.x * this.du
    car.vz =
      this.air?.velocity.z ??
      this.crest?.z ??
      (this.jump && this.track.dive ? -this.v : f.z * this.v + this.right.z * this.du)
    car.speed = this.v
    car.lateral = this.du
  }
  transfer(car: Car, track: Skyway, s: number) {
    this.track = track
    this.s = s
    this.outside = false
    this.point = track.at(s)
    this.pose(car)
  }
  leave(car: Car, cause: Cause) {
    const p = this.point
    const velocity = this.crest ?? advance(advance({ x: 0, y: 0, z: 0 }, p.forward, this.v), p.right, this.du)
    if (this.jump) velocity.y = this.vertical
    this.crest = undefined
    this.jump = false
    const platform = p.section.kind === 'loop' || p.section.kind === 'roll'
    let floor = platform ? this.track.at(p.section.start).pos.y - 5.3 : Math.min(-0.3, p.pos.y - 3)
    if (cause === 'train') floor = yard.y
    if (this.track.candy) floor = factoryLanding(this.pos, this.pos, velocity)
    this.air = { cause, velocity, age: 0, floor, bounces: 0, settled: 0, initial: releaseFrame(this) }
    this.freeYaw = this.yaw
    this.impact = 0
    car.gel.hit(0.45, 0, 0.3, -0.5, 7)
  }
  private againstBlade = false
  windmill(car: Car, seconds: number) {
    const hit = bladeContact(car, seconds)
    const first = !this.againstBlade
    this.againstBlade = !!hit
    if (!hit) return
    const side = Math.sign(hit.speed)
    const approach = hit.along <= 0 ? 1 : -1
    const closing = Math.max(0, this.v * approach)
    if (first) {
      this.impact = clamp(closing * 0.73 + Math.abs(hit.speed) * 0.58, 6, 39)
      car.gel.hit(-side, -approach, side, approach, this.impact)
      car.bounce = 1
      car.heaveV = -1.6
    }
    // A moving tip bats the car towards the clear lane. Bounce once on
    // impact, then yield to the blade until the opening comes round.
    const vx = hit.speed * (car.glued ? 0.19 : 0.62)
    this.du = side * Math.max(side * this.du, side * vx)
    if (this.crest) {
      if (!first) return
      this.crest = advance(this.crest, this.right, vx)
      this.crest = advance(this.crest, this.forward, -approach * closing * 0.75)
    } else if (closing) this.v = first ? -approach * Math.min(8, closing * 0.17) : 0
    this.pose(car)
  }
  // A moving coach sends the car away from the track and upwards.
  // Let the existing ballistic and gelatin solvers handle every bounce.
  train(car: Car, seconds: number) {
    if (!this.track.railroad || this.air) return false
    const t = trainContact(car, seconds)
    if (!t) return false
    const closing = Math.hypot(t.speed - car.vx, car.vz)
    const side = Math.sign(car.z - t.z) || 1
    this.leave(car, 'train')
    const v = this.air!.velocity
    v.x = clamp(t.speed * 0.39 + v.x * 0.08, -24, 24)
    v.z = side * (10 + Math.min(7, closing * 0.08))
    v.y = 9.1 + Math.min(5.7, closing * 0.058)
    car.bounce = 1
    this.impact = clamp(closing * 0.54, 9, 37)
    car.gel.hit(0, -side, Math.sign(t.speed), side, this.impact)
    this.pose(car)
    return true
  }
  fall(car: Car, dt: number) {
    const a = this.air!
    a.age += dt
    const v = a.velocity
    if (a.water) a.water.advance(this.pos, v, dt)
    else {
      v.y -= gravity * dt
      const drag = Math.exp(-dt * (a.bounces ? 2.37 : 0.48))
      v.x *= drag
      v.z *= drag
      const before = this.pos
      this.pos = advance(before, v, dt)
      if (this.point.section.name === 'Cloud roll' && !a.bounces) {
        const height = cloudLanding(this.pos) ?? this.track.at(this.point.section.start).pos.y - 5.3
        if (before.y >= height - 0.12 || height < a.floor) a.floor = height
      }
      if (this.track.railroad && a.cause === 'edge' && !a.bounces) {
        const { x, z } = this.pos
        const ground = aboveStation(x, z) ? yard.y - 4 : Math.max(-0.3, bankHeight(x, z))
        if (before.y >= ground - 0.12 || ground < a.floor) a.floor = ground
      }
      if (this.track.candy) {
        a.floor = factoryLanding(before, this.pos, v)
        if (a.floor < 0) {
          const bank = bankHeight(this.pos.x, this.pos.z)
          if (bank >= 0) a.floor = bank
        }
      }
      if (!a.bounces && a.floor < 0 && this.point.pos.y > 0 && this.pos.y <= 0 && v.y < 0) {
        const remaining = clamp(this.pos.y / v.y, 0, dt)
        const x = this.pos.x - v.x * remaining,
          z = this.pos.z - v.z * remaining
        if (openWater(x, z)) {
          const entry = new WaterEntry(car, x, z, v, pitchRate, rollRate(this.u))
          a.water = entry
          this.du = 0
          this.pos = { x, y: 0, z }
          const hit = clamp(entry.speed * 0.62, 2, 23)
          car.gel.hit(0.13, 0.5, -0.44, 0.93, hit)
          car.heaveV = -Math.min(2.5, hit * 0.16)
          car.bounce = 1
          entry.advance(this.pos, v, remaining)
        }
      }
    }
    if (a.water) a.settled = a.water.elapsed
    else if (this.pos.y <= a.floor) {
      this.pos.y = a.floor
      if (v.y < -1.24) {
        this.impact = clamp(-v.y * 0.79, 3, 29)
        car.gel.hit(0.13, 0.5, -0.44, 0.93, this.impact)
        car.heaveV = -Math.min(2.8, this.impact * 0.28)
        car.bounce = 1
        a.bounces++
      }
      v.y = Math.min(11, -v.y * (a.bounces < 2 ? 0.395 : 0.285))
    }
    if (a.bounces > 0) a.settled += dt
    const settle = smooth((a.settled - 0.21) / 1.46)
    const { level, right, pitch, side, roll } = a.initial
    const remaining = 1 - smooth(a.age / 1.18)
    const incline = rotate(level, vertical, pitch * remaining)
    const normal = rotate(vertical, level, -pitch * remaining)
    const across = rotate(right, incline, -side * remaining)
    this.forward = rotate(incline, right, side * remaining)
    this.right = rotate(across, normal, roll * remaining)
    this.up = rotate(normal, across, -roll * remaining)
    this.yaw = this.freeYaw + Math.sin(a.age * 2.17) * 0.67 * (1 - settle)
    const spin = a.age - a.settled + 0.24 * (1 - Math.exp(-a.settled * 3))
    this.pitch = a.water?.pitch ?? angle(pitch * (1 - remaining) + spin * pitchRate) * (1 - settle)
    this.roll = a.water?.roll ?? angle(roll * (1 - remaining) + spin * rollRate(this.u)) * (1 - settle)
    car.heaveV += (-172 * car.height - 14 * car.heaveV) * dt
    car.height += car.heaveV * dt
    car.bounce = damp(car.bounce, 0, 3, dt)
    car.gel.step(dt, 0, 0, car.heaveV)
    car.engine.step(car.spec, 0, 0.016, false, 0, dt, true)
    this.v = Math.hypot(v.x, v.y, v.z)
    this.pose(car)
    if (a.water) {
      a.water.record(this.pos, car.heading)
      return a.settled >= floatTime
    }
    return (
      (a.bounces >= 2 && a.settled > 1.86 && this.pos.y <= a.floor + 0.16 && Math.abs(v.y) < 1.4) ||
      a.settled > 3.52 ||
      a.age > 9
    )
  }
  // In flight the wheels have no traction. The spoiler and small side
  // vanes trim the trajectory. Predict the intercept using the same drag.
  private airAccel(speed: number, brake: number) {
    return -speed * (0.025 + 0.114 * brake) - Math.max(0, speed - 54) * 0.86
  }
  intercept() {
    const time =
      (this.vertical + Math.sqrt(this.vertical ** 2 + 2 * gravity * Math.max(0, this.height))) / gravity
    const dt = time / 24
    let v = this.v,
      z = this.pos.z
    for (let i = 0; i < 24; i++) {
      v += this.airAccel(v, 0) * dt
      z -= v * dt
    }
    const x = this.u + (this.du * (1 - Math.exp(-time * 1.37))) / 1.37
    return { x, z, inside: inMouth(x, z) }
  }
  private plunge(car: Car, input: Controls, dt: number) {
    const gap = this.track.gap!
    const y = this.pos.y + (this.vertical - 0.5 * gravity * dt) * dt
    this.vertical -= gravity * dt
    this.v += this.airAccel(this.v, input.brake) * dt
    this.du += (11.5 * input.turn - 1.37 * this.du) * dt
    this.u = clamp(this.u + this.du * dt, -30, 30)
    this.roll = damp(this.roll, -input.turn * 0.24, 5, dt)
    this.yaw = damp(this.yaw, Math.atan2(this.du, Math.max(this.v, 4)), 5, dt)
    this.s = this.track.nearestFlight(Math.sqrt(clamp(1 - y / spire.height)))
    this.point = this.track.at(this.s)
    this.lift = y - this.point.pos.y
    this.shiftZ = this.pos.z - this.v * dt - this.point.pos.z
    this.pose(car)
    car.engine.step(car.spec, this.v, input.gas, false, 0, dt, true)
    car.gel.step(dt, 0, 0, car.heaveV)
    for (let j = 0; j < 4; j++) car.spin[j] -= (this.v * dt) / 0.368
    if (y > 0) return
    if (!inMouth(this.u, this.pos.z)) {
      this.leave(car, 'short')
      this.air!.floor = 0
      this.air!.velocity.z = -this.v
      return
    }
    this.s = gap.end
    this.point = this.track.at(this.s)
    this.jump = false
    this.lift = 0
    this.v = Math.hypot(this.v, this.vertical)
    this.vertical = 0
    this.du = clamp(this.du - this.u * 0.45, -6, 6)
    this.impact = 3 + Math.min(6, Math.abs(this.shiftZ) * 0.112)
    car.gel.hit(0, -0.48, 0.17, 0.93, this.impact)
    this.pose(car)
  }
  // A normal force can push a tyre up, never pull it down. Once the
  // tyres unload, integrate the velocity in world space. Projection onto
  // the surveyed deck only locates the surface for gates and landing.
  private coast(car: Car, input: Controls, level: number, dt: number) {
    const velocity = this.crest!
    const previous = this.point
    const heading = roadYaw(previous) + this.yaw
    const next = advance(this.pos, velocity, dt)
    const acceleration = flightGravity(velocity.x, velocity.z, car.spec.mass)
    next.y -= 0.5 * acceleration * dt * dt
    velocity.y -= acceleration * dt
    this.vertical = velocity.y
    this.normal = 0
    const step = (frame: TrackPoint, x: number, z: number) =>
      (x * frame.right.z - z * frame.right.x) / Math.max(0.35, frame.up.y)
    this.advance(
      (step(previous, velocity.x, velocity.z) * dt) / Math.max(0.65, 1 - this.u * previous.sideBend),
    )
    let p = this.track.at(this.s, this.outside)
    // Correct arc length on a curved grade. This changes only the road
    // coordinate, leaving the car's horizontal velocity untouched.
    this.advance(step(p, next.x - p.pos.x, next.z - p.pos.z))
    p = this.point = this.track.at(this.s, this.outside)
    const lateral = (x: number, z: number) => (p.forward.x * z - p.forward.z * x) / Math.max(0.35, p.up.y)
    this.u = lateral(next.x - p.pos.x, next.z - p.pos.z)
    this.v = step(p, velocity.x, velocity.z)
    this.du = lateral(velocity.x, velocity.z)
    this.yaw = angle(heading - roadYaw(p))
    this.pos = next
    const edge = deckHalfWidth - 0.49
    const side = Math.sign(this.u)
    if (Math.abs(this.u) > edge) {
      if (this.overEdge(car, level, side, this.v, true)) {
        this.leave(car, 'edge')
        this.pose(car)
        return
      }
      // Guard rail impact. Reflect the outward component, retaining
      // vertical momentum until the suspension actually meets the road.
      const hit = Math.max(0, side * this.du)
      const at = onTrack(p, side * edge)
      this.u = side * edge
      this.pos.x = at.x
      this.pos.z = at.z
      velocity.x -= 1.32 * side * hit * p.right.x
      velocity.z -= 1.32 * side * hit * p.right.z
      this.du -= 1.32 * side * hit
      this.impact = hit
      if (hit > 1) car.gel.hit(-side, 0, -side, 0, hit)
    }
    const ground = onTrack(p, this.u, chamfer(this.u) * this.lip)
    this.lift = this.pos.y - ground.y
    if (this.tube > 0.2 && !this.track.candy) {
      // The arched viaduct has less headroom near the sides. Resolve
      // the normal component in the local frame of the tunnel roof.
      const ceiling = 7.8 - 3.3 * (this.u / deckHalfWidth) ** 2
      const upward = dot3(velocity, p.up)
      if (this.lift * p.up.y > ceiling && upward > 0) {
        this.crest = advance(velocity, p.up, -1.18 * upward)
        this.vertical = this.crest.y
        this.lift = ceiling / p.up.y
        this.pos.y = ground.y + this.lift
        this.impact = Math.max(this.impact, upward)
        car.gel.hit(0, 0.75, 0, -1, Math.min(19, upward))
      }
    }
    car.freeFlight(input, dt)
    if (this.lift <= 0 && dot3(velocity, p.up) <= 0) {
      const closing = Math.max(0, -dot3(velocity, p.up))
      this.v = dot3(velocity, p.forward)
      this.du = dot3(velocity, p.right)
      this.crest = undefined
      this.jump = false
      this.lift = this.vertical = 0
      this.normal = Math.max(0, gLoad(p, this.v))
      this.impact = Math.max(this.impact, closing)
      // Absorb the normal component, without converting the height of
      // the drop into free forward speed.
      car.heaveV -= Math.min(2.75, closing * 0.42)
      car.wheelY.fill(0)
      car.bounce = Math.max(car.bounce, clamp(closing / 14))
      if (closing > 0.3) car.gel.hit(0, -0.35, 0, 0.82, Math.min(20, closing * 1.6))
    }
    this.pose(car)
  }
  private fly(car: Car, input: Controls, dt: number) {
    if (this.track.dive) return this.plunge(car, input, dt)
    const landing = this.track.gap!
    this.vertical -= gravity * dt
    const y = this.pos.y + this.vertical * dt
    this.s += (this.v * dt) / Math.max(0.7, Math.hypot(this.point.forward.x, this.point.forward.z))
    this.u += this.du * dt
    this.point = this.track.at(this.s)
    this.lift = y - this.point.pos.y
    car.engine.step(car.spec, this.v, input.gas, false, 0, dt, true)
    car.gel.step(dt, 0, 0, car.heaveV)
    for (let j = 0; j < 4; j++) car.spin[j] -= (this.v * dt) / 0.368
    this.pose(car)
    if ((this.s < landing.end && this.lift < -1.65) || Math.abs(this.u) > deckHalfWidth || this.v < 2) {
      this.leave(car, 'short')
    } else if (this.s >= landing.end && this.lift <= 0) {
      if (this.lift < -0.6) {
        this.leave(car, 'short')
        return
      }
      const touchdown = this.v * this.point.forward.y - this.vertical
      this.v = Math.hypot(this.v, this.vertical)
      car.heaveV = clamp(-touchdown * 0.337, -2.21, 0)
      car.gel.hit(0, -0.7, 0.17, 0.73, clamp(touchdown * 1.6, 4, 15))
      this.impact = clamp(touchdown * 0.59, 1.9, 8)
      this.jump = false
      this.lift = this.vertical = 0
      this.pose(car)
    }
  }

  // Crossing the approach line continues straight. The road still
  // opens onto the railway for the entire width of the crossing.
  advance(metres: number, turn = 0) {
    const f = this.track.fork
    const prev = this.s
    this.s = advanceStation(f, prev, metres, this.outside)
    if (!f) return
    if (!onFork(f, this.s)) this.outside = false
    else if (f.rail) {
      const forward = prev <= f.start && this.s > f.start
      const backward = prev >= f.end && this.s < f.end
      if (forward || backward) {
        this.outside = true
        this.s = advanceStation(f, prev, metres, true)
      }
    } else if (!onFork(f, prev)) {
      this.outside = Math.abs(turn) > 0.28 ? turn < 0 : this.u + this.du * 0.23 < 0
    }
  }

  // The two road meshes overlap at the Y joints. Sliding across their
  // common seam is safe while the other road is actually under the car.
  private crossSeam(f: Fork, edge: number) {
    const inward = this.outside ? this.u > 0 : this.u < 0
    if (!inward || !onFork(f, this.s)) return
    const joint = this.s < (f.start + f.end) / 2 ? f.start : f.end
    const along = roadMetres(f, this.s, this.outside) - roadMetres(f, joint, this.outside)
    if (Math.abs(along) > 58) return
    const p = this.point
    const pos = onTrack(p, this.u)
    const wide = !this.outside
    const at = advanceStation(f, joint, along, wide)
    const other = this.track.at(at, wide)
    const project = (origin: Axis, axis: Axis) => (pos.x - origin.x) * axis.x + (pos.z - origin.z) * axis.z
    const s = clamp(advanceStation(f, at, project(other.pos, other.forward), wide), f.start, f.end)
    const next = this.track.at(s, wide)
    const u = project(next.pos, next.right)
    // Change frames before climbing a lip that is flush in the mesh.
    if (Math.abs(u) >= Math.min(edge, Math.abs(this.u))) return
    // Preserve the heading and momentum in world space as the local axes
    // diverge. There is no belt speed or banking this close to a joint.
    const velocity = advance(advance({ x: 0, y: 0, z: 0 }, p.forward, this.v), p.right, this.du)
    this.v = dot3(velocity, next.forward)
    this.du = dot3(velocity, next.right)
    this.yaw = angle(this.yaw + roadYaw(p) - roadYaw(next))
    this.point = next
    this.u = u
    this.s = s
    this.outside = wide
  }

  // On the shared crossing the road and railway use perpendicular
  // coordinates. A peer can reach the seam a packet early or late, so
  // convert either way without changing world position or momentum.
  switchRailFrame() {
    const f = this.track.fork!
    const offset = this.u
    const forward = this.v
    if (this.outside) {
      this.u = yard.z - this.point.pos.z
      this.s = f.start + turnLength + offset - yard.turnRadius
      this.v = this.du
      this.du = -forward
      this.yaw -= Math.PI / 2
    } else {
      this.u = yard.east - this.point.pos.x
      this.s = advanceStation(f, f.start, yard.turnRadius - offset, true)
      this.v = -this.du
      this.du = forward
      this.yaw += Math.PI / 2
    }
    this.outside = !this.outside
    this.point = this.track.at(this.s, this.outside)
  }

  // On the level crossing the car can point anywhere between the road
  // and the sleepers. Integrate the turn on the flat, then express the
  // same position and momentum along the rails when the car leaves the road.
  private crossTracks(car: Car, input: Controls, wet: number, grip: number, dt: number) {
    const f = this.track.fork!
    const speed = Math.hypot(this.v, this.du)
    const heading = speed > 0.1 ? Math.atan2(this.du, this.v) : this.yaw
    const lock = this.steering
    car.heading = car.yaw = car.vx = 0
    car.vz = -speed
    car.step({ ...input, gas: input.gas * (1 - 0.62 * Math.abs(lock) * smooth((speed - 4) / 6)) }, wet, dt)
    // Wheelbase limits the tightest possible turn. At speed it takes
    // more tyre force to make the same radius, especially on wet rails.
    const radius = (2 * car.spec.axle) / Math.tan(0.71 + 0.35 * (car.spec.steer - 1))
    const demand = (speed * speed * lock) / radius
    const limit = car.glued ? speed * 4.5 : grip * (input.drift ? 2 : 3.22)
    const lateral = clamp(demand, -limit, limit)
    const turn = clamp(heading + (lateral * dt) / Math.max(0.1, speed), -0.61, Math.PI / 2)
    const v = Math.max(0, -car.vz)
    this.v = v * Math.cos(turn)
    this.du = v * Math.sin(turn)
    const yawStep = Math.min(4.5, v / 2.4) * dt
    this.yaw += clamp(turn - this.yaw, -yawStep, yawStep)
    this.u += this.du * dt
    this.s = advanceStation(f, this.s, this.v * dt, true)
    this.point = this.track.at(this.s, true)
    const offset = yard.z - this.point.pos.z
    if (this.u >= yard.turnRadius && this.du > this.v && Math.abs(offset) <= yard.crossingHalf) {
      this.switchRailFrame()
    } else if (this.u > deckHalfWidth - 0.49) {
      this.u = deckHalfWidth - 0.49
      if (offset > yard.crossingHalf) this.du = 0
    }
    car.ay = clamp(lateral, -25, 25)
    this.roll = this.pitch = 0
    this.pose(car)
    car.speed = v
    car.lateral = 0
    return false
  }

  // Use the same edge rules on the tyres and in flight. On a shared
  // surface the edge of one road is still pavement on the other.
  private overEdge(car: Car, level: number, side: number, speed: number, flying = false) {
    if (!level || car.glued || this.track.rural || this.point.section.kind === 'tower') return false
    if (this.track.railroad) {
      if (this.onRails) {
        const fork = this.track.fork!
        if (Math.min(this.s - fork.start, fork.end - this.s) <= turnLength + 16) return false
      } else if (railEdge(this.track, this.s, this.outside, side).rise < 1) return false
    } else if (!this.track.candy && this.tube > 0.12) return false
    if (level === 1) return speed > 52 && side * this.du > 4.3
    return flying || this.track.railroad || this.track.candy || (speed > 36 && side * this.du > 2.05)
  }

  // Run the car's clutch, tyres, differential, roll and dampers on the
  // tangent plane. Resolve weight and the acceleration of that plane in
  // its local basis. A positive normal load is required for contact.
  drive(car: Car, input: Controls, wet: number, level: number, dt: number) {
    this.impact = 0
    if (this.air) return this.fall(car, dt)
    if (this.jump) {
      if (this.crest) this.coast(car, input, level, dt)
      else this.fly(car, input, dt)
      return false
    }
    const fork = this.track.fork
    const rail = this.onRails
    // The brake pedal doubles as reverse. Keep a driver waiting for
    // a train stationary while the pedal remains down.
    const waiting = fork?.rail && this.s <= fork.start && yard.z - car.z <= yard.markings
    const holding = waiting && input.brake > 0 && Math.abs(this.v) <= 0.45
    const parked = waiting && (this.v === 0 || holding) && Math.abs(this.du) < 0.6
    if (parked) this.v = this.du = 0
    const toExit = rail ? fork!.end - this.s - turnLength : Infinity
    const turning = rail && (this.s < fork!.start + turnLength || toExit <= 0)
    if (holding) input = { ...input, gas: 0, brake: 0, drift: false }
    const p = this.point
    const kind = p.section.kind
    const stunt = kind === 'loop' || kind === 'roll'
    // Adhesion supplies the missing normal load on a crest or inverted
    // loop. Only a real break in the deck still requires a launch.
    const glued = car.glued
    const load = gLoad(p, this.v)
    this.normal = glued ? Math.max(gravity, load) : load
    if (!glued && stunt && ((this.normal < 0 && p.up.y < 0.02) || (p.forward.y > 0.48 && this.v < 0.52))) {
      this.leave(car, 'slow')
      return false
    }
    const gap = this.track.gap
    if (
      !stunt &&
      !glued &&
      this.normal + (flightGravity(car.vx, car.vz, car.spec.mass) - gravity) * p.up.y < -0.05 &&
      this.v > 0 &&
      p.up.y > 0.75 &&
      (!gap || this.s < gap.start - 2 || this.s > gap.end + 2)
    ) {
      this.jump = true
      this.crest = advance(advance({ x: 0, y: 0, z: 0 }, p.forward, this.v), p.right, this.du)
      this.coast(car, input, level, dt)
      return false
    }
    const frost = this.track.alpine ? snowLine(this.height) : 0
    const water = wet * (1 - this.tube * 0.94) * smooth((p.up.y - 0.68) / 0.31) * (1 - frost * 0.86)
    if (this.track.rural) {
      const loose = (this.loose(car, 0) + this.loose(car, 1) + this.loose(car, 2) + this.loose(car, 3)) * 0.25
      this.grass = this.track.country ? loose : 0
      this.snow = this.track.alpine ? loose : 0
    }
    if (car.frozen) input = { gas: 0, brake: 0, turn: 0, drift: false }
    if (glued && input.drift) input = { ...input, drift: false }
    const contact = glued ? 1 : 1 - 0.65 * this.snow - 0.31 * this.grass
    const speed = this.v
    const forward = speed * speed
    const curveDemand = forward * p.sideBend + gravity * p.right.y
    const film = (car.film[0] + car.film[1] + car.film[2] + car.film[3]) * 0.25
    const grip =
      gripLimit(p, speed, water, car.spec.grip) *
      (1 - 0.16 * film * smooth((Math.abs(speed) - 9) / 39)) *
      contact *
      car.gripScale
    const crossing = fork && this.outside && atRailTurn(fork, this.s)
    this.steering = car.frozen ? 0 : damp(this.steering, input.turn, crossing ? 18 : 11.2, dt)
    if (
      crossing &&
      yard.z - car.z <= yard.crossingHalf + car.spec.axle &&
      this.v >= 0 &&
      (input.turn > 0 || this.yaw > 0.01 || this.du > 0.1)
    ) {
      return this.crossTracks(car, input, water, grip, dt)
    }
    // Flick the rear into a hairpin, then keep driving the front wheels
    // along the tangent. Countersteering opens the arc. Releasing the
    // handbrake straightens the car before the next acceleration zone.
    const bend =
      this.track.alpine && !car.oil && input.drift && speed > 10
        ? this.track.sections.find((a) => hairpin(a) && a.start < this.s + 28 && a.end > this.s)
        : undefined
    const slide = bend ? bend.turn * smooth((this.steering * bend.turn + 0.18) / 0.55) : 0
    this.driftAngle = damp(this.driftAngle, slide * smooth((speed - 8) / 14) * 0.51, slide ? 7.9 : 6.9, dt)
    if (glued || car.oil || car.frozen) this.driftAngle = 0
    const driftLock = Math.abs(this.driftAngle) / 0.51
    car.x = this.u
    car.z = -this.s
    car.heading = glued ? 0 : this.yaw - this.driftAngle
    car.vx = glued ? 0 : this.du
    // The engine and tyres see belt-relative velocity. The normal load,
    // cornering force, collisions and HUD all see speed over the ground.
    const belt = this.belt
    car.vz = belt - speed
    car.yaw = 0
    car.step(
      {
        ...input,
        drift: input.drift && !slide,
        turn: glued ? 0 : input.turn * (turning ? 1 : 0.59) * (1 - driftLock),
      },
      water,
      dt,
      contact,
    )
    const steerGain = smooth(Math.abs(speed) / 9)
    const drift = input.drift && !slide ? 0.48 : 1 + 0.92 * driftLock
    const traction = grip * drift
    // The deck supplies grip and camber, never a target lane. At rest
    // static friction balances the bank without steering the chassis.
    const demand = curveDemand * (1 - steerGain * (1 - driftLock))
    this.bankSteer = glued ? 0 : clamp((curveDemand - demand) / (grip * 1.42), -0.85, 0.85)
    // At the crossing, a full steering lock describes an 8 m radius.
    // Letting go opens the turn. Nothing here selects a track or lane.
    const force = turning
      ? clamp((this.steering * forward) / yard.turnRadius - this.du * 2.8, -traction, traction)
      : glued
        ? curveDemand + this.steering * 23 * steerGain - this.du * 7.8
        : clamp(
            demand -
              this.du * (input.drift && !slide ? 0.54 : 1.76) +
              this.steering * grip * 1.42 * steerGain * (1 - 0.91 * driftLock),
            -traction,
            traction,
          )
    this.du += (force - curveDemand) * dt
    const grade = gravity * p.forward.y
    // Grass ploughing resistance increases with the square of speed.
    // Clipping it with two wheels is cheaper than riding the outside rail.
    const turf = this.grass * Math.min(46, 0.16 * Math.abs(speed) + forward * 0.0094)
    const roadDrag =
      Math.min(2.14, Math.abs(this.du) * 0.115) +
      turf +
      this.snow * Math.abs(speed) * 0.058 +
      driftLock * 0.89
    this.v =
      belt +
      clamp(-car.vz - (grade + roadDrag * Math.sign(speed - belt)) * dt, -11, deckSpeedLimit * car.driveRatio)
    if (holding) {
      this.v = 0
      this.du = parked ? 0 : damp(this.du, 0, 10, dt)
      car.brake = 1
    }
    if (!parked)
      this.yaw = damp(
        this.yaw,
        clamp(
          Math.atan2(this.du, Math.max(9, Math.abs(this.v))) +
            this.steering * steerGain * (input.drift && !slide ? 0.29 : 0.059) +
            this.driftAngle,
          -0.61,
          0.61,
        ),
        9.7,
        dt,
      )
    car.ay = glued ? clamp(force, -21, 21) : force
    car.slip = glued
      ? 0
      : Math.max(car.slip, clamp((Math.abs(this.du) - 3) * 0.063 + (input.drift ? 0.45 : 0)))
    this.u += this.du * dt
    this.advance(
      (this.v * dt) / clamp(1 - this.u * p.sideBend, turning ? 0.49 : 0.87, turning ? 1.5 : 1.13),
      input.turn,
    )
    this.v += this.belt - belt
    this.point = this.track.at(this.s, this.outside)
    if (this.shiftZ) {
      const left = this.track.gap!.end + 110 - this.s
      this.shiftZ *= left <= 0 ? 0 : smooth(left / 110) / smooth((left + Math.max(0, this.v) * dt) / 110)
    }
    // Near the crossing apron the usable space narrows from the full
    // road to the rail bed. Do not clip a wide turn by metres in one tick.
    const roadEdge = deckHalfWidth - 0.49
    const edge = this.onRails
      ? yard.crossingHalf -
        (yard.crossingHalf - yard.railHalf) * smooth((this.s - fork!.start - turnLength) / 16)
      : roadEdge
    if (fork && !fork.rail && level && Math.abs(this.u) > inner) this.crossSeam(fork, edge)
    const side = Math.sign(this.u)
    const lip = this.lip
    const shop = this.track.candy && this.point.pos.y < 18.32 && this.tube > 0.9
    if (!shop && Math.abs(this.u) > edge && this.overEdge(car, level, side, speed)) {
      this.pose(car)
      this.leave(car, 'edge')
      return false
    }
    if (this.onRails && Math.abs(this.u) > edge) {
      // A sleeper edge scrubs the outward slip. There is no raised
      // guardrail here to throw the car back into the opposite track.
      this.u = side * edge
      if (side * this.du > 0) this.du = 0
    } else if (Math.abs(this.u) > edge) {
      if (this.du * side > 0) {
        // A flush crossing still guides cars onto the road beyond it,
        // but has no raised edge to rebound against.
        this.impact = Math.abs(this.du) * 1.24 * lip
        if (this.impact) car.gel.hit(-side, 0, -side, 0, this.impact)
        this.v *= this.track.alpine ? 1 - clamp(0.086 + this.impact * 0.019, 0.1, 0.48) : 1 - 0.09 * lip
        this.du = -side * Math.max(1.22 * lip, this.impact * 0.45)
      }
      this.u = side * (edge - 0.04)
    } else if (Math.abs(this.u) > inner && !parked) {
      // A rounded lip redirects an oblique strike. A fast car can climb it.
      this.du -= side * lip * gravity * 0.47 * smooth((Math.abs(this.u) - inner) / 1.36) * dt
    }
    this.roll = damp(this.roll, side * lip * chamfer(this.u) * 0.83, 14, dt)
    this.pitch = 0
    this.pose(car)
    const landing = this.track.gap
    if (landing && this.s >= landing.start && this.s < landing.end) {
      this.jump = true
      this.vertical = this.v * p.forward.y
      this.v *= Math.hypot(p.forward.x, p.forward.z)
    }
    return false
  }
}
export function attach(
  car: Car,
  s: number,
  offset: number,
  speed: number,
  track: Skyway = skyway,
  outside = false,
) {
  const ride = new Ride(s, clamp(offset, -7.2, 7.2), speed, track, outside)
  car.ride = ride
  ride.pose(car)
  return ride
}

export function skyPilot(car: Car, other: Car | null, pace: number, plan?: RacingLine): Controls {
  const r = car.ride!
  let target = speedPlan(r.s, pace, r.track, plan, r.outside)
  const bend = r.point.sideBend
  let aim = r.track.alpine ? clamp(bend * 103, -1.1, 1.1) : -clamp(bend * 224, -2.6, 2.6)
  if (plan && Math.abs(bend) < 0.0001 && !r.jump && r.up.y > 0.92) aim = plan.line
  if (other?.ride?.track === r.track && other.ride.outside === r.outside) {
    // At 500 km/h a closing car may need to start changing lanes over
    // 100 metres out. Leave space before drawing alongside a slower car.
    const ahead = Math.abs(other.ride.metres - r.metres)
    const closing = r.v - other.ride.v
    if (ahead < (plan ? clamp(15 + closing * 1.7, 42, 170) : 42)) {
      const clear = plan && closing > 20 ? 3.65 : 2.44
      aim = other.ride.u > r.u ? -clear : clear
    }
  }
  if (r.track.dive && r.jump && !r.crest) {
    const projection = r.intercept()
    return {
      turn: clamp(-projection.x * 0.2, -1, 1),
      brake: clamp((targetZ - projection.z - 12) / 21),
      gas: 0.73,
      drift: false,
    }
  }
  const fork = r.track.fork
  if (fork?.rail) {
    const gap = fork.start - r.s
    if (plan?.outside === false && gap >= 0 && gap < 280) {
      aim = plan.line
      target = Math.min(target, Math.sqrt(11 ** 2 + 2 * 9.3 * Math.max(0, gap - 4)))
      if (gap < 1.5) return { turn: 1, gas: 0.48, brake: 0, drift: false }
    } else if (r.outside && atRailTurn(fork, r.s) && (plan?.outside === false || r.yaw > 0.46)) {
      return { turn: 1, gas: 0.48, brake: 0, drift: false }
    } else if (r.onRails) {
      if (r.s < fork.start + turnLength || r.s > fork.end - turnLength - 1)
        return { turn: 1, gas: 1, brake: 0, drift: false }
      // Only the AI plans its braking point for the right-angle exit.
      const approach = Math.max(0, fork.end - turnLength - r.s - 5)
      target = Math.min(target, Math.sqrt(crossingSpeed ** 2 + 2 * 9.3 * approach))
      aim = 2.38
    } else if (r.s <= fork.start || r.outside) {
      const east = car.x > (yard.east + yard.west) * 0.5
      const distance = east ? yard.z - car.z : car.z - yard.z
      if (east && distance > 0 && distance < 245) aim = plan?.railTime !== undefined ? plan.line : -3.45
      if (distance > 8 && distance < 195 && plan?.railTime !== undefined) {
        const eta = nextTrain(east ? yard.east : yard.west, plan.railTime)
        const approach = distance / Math.max(10, r.v)
        if (eta < approach + 0.58 && eta > approach - 3.8) {
          target = Math.min(target, Math.sqrt(Math.max(0, distance - yard.stopDistance) * 16))
        }
      }
    }
  } else if (fork && r.s < fork.start && r.s > fork.start - 98) {
    aim = (plan?.outside ?? r.v < 51) ? -3.35 : 3.35
  }
  const turn = clamp((aim - r.u) * 0.176 - r.du * 0.112 + bend * 6 + r.bankSteer, -1, 1)
  const diff = target - r.v
  if (r.track.alpine) {
    const pin = r.track.sections.find((a) => hairpin(a) && a.start < r.s + 13 && a.end > r.s)
    if (pin && r.v > 14)
      return {
        gas: clamp(0.36 + diff * 0.41),
        brake: clamp(-diff * 0.21),
        turn: pin.turn * 0.69,
        drift: true,
      }
  }
  return { gas: clamp(0.356 + diff * 0.44), brake: clamp(-diff * 0.19), turn, drift: false }
}

export function advanceScore(lap: Progress, r: Ride, time: number) {
  if (lap.finish) return false
  lap.clearDetour()
  lap.s = Math.min(r.s, lap.goal.s)
  lap.off = Math.abs(r.u)
  if (r.air) return false
  if (!r.jump) lap.safe = r.s
  if (r.s >= lap.goal.s) {
    lap.cross(time)
    return true
  }
  return false
}
export function recoverSky(car: Car, lap?: Progress) {
  const r = car.ride
  if (!r) return
  const part = r.point.section
  const launch = r.air?.cause === 'short' || (r.jump && !r.crest)
  const skyway = r.track
  let safe = launch ? (skyway.dive ? skyway.gap!.start - 116 : skyway.entry + 6) : r.s - 55
  if (skyway.dive && safe > skyway.gap!.start && safe < skyway.gap!.end + 141) safe = skyway.gap!.start - 116
  if (part.kind === 'loop' || part.kind === 'roll') safe = part.start - 122
  // A train on the shortcut sends you back to the choice. Crossing hits
  // on the loop restart just before that crossing, on the road.
  if (r.outside && skyway.fork?.rail) safe = advanceStation(skyway.fork, r.s, -55, true)
  if (r.air?.cause === 'train')
    safe = r.outside ? advanceStation(skyway.fork, r.s, -78, true) : skyway.fork!.start - 92
  safe = clamp(safe, skyway.entry + 6, skyway.exit - 12)
  const point = skyway.at(safe, r.outside)
  car.place(point.pos.x, point.pos.z, roadYaw(point))
  attach(car, safe, r.u < 0 ? -1.8 : 1.8, launch ? (skyway.dive ? 43 : 33) : 30, skyway, r.outside)
  if (!lap) return
  lap.s = lap.safe = safe
  lap.off = 0
  lap.clearDetour()
}

export function skyContact(a: Car, b: Car) {
  const first = a.ride,
    second = b.ride
  if (!first || !second || first.track !== second.track || first.air || second.air) return 0
  if ((first.shiftZ || second.shiftZ) && Math.hypot(a.x - b.x, a.z - b.z, first.height - second.height) > 4.7)
    return 0
  const crossing = first.outside !== second.outside
  const separation = crossing ? { x: a.x - b.x, y: first.height - second.height, z: a.z - b.z } : undefined
  const ds = separation ? dot3(separation, first.forward) : first.metres - second.metres,
    du = separation ? dot3(separation, first.right) : first.u - second.u
  if (separation && Math.abs(dot3(separation, first.up)) > 1.14) return 0
  if (Math.abs(ds) > 4.3 || Math.abs(du) > 2.04 || Math.abs(first.lift - second.lift) > 1.14) return 0
  const along = 4.3 - Math.abs(ds) < 2.04 - Math.abs(du)
  const axis = along ? Math.sign(ds) || 1 : Math.sign(du) || 1
  const approach = axis * (along ? second.v - first.v : second.du - first.du)
  const push = Math.max(0, (along ? 4.3 - Math.abs(ds) : 2.04 - Math.abs(du)) * 0.374) * axis
  const impulse = Math.max(0, approach) * axis * 0.803
  if (along) {
    first.v += impulse
    second.v -= impulse
    first.advance(push)
    second.advance(-push)
  } else {
    first.du += impulse
    second.du -= impulse
    first.u += push
    second.u -= push
  }
  // An airborne contact acts on the free velocity, too. Do not let
  // the next ballistic substep erase a bump from a neighbouring car.
  if (first.crest || second.crest) {
    for (const r of [first, second]) {
      if (r.crest) {
        const axis = along ? r.point.forward : r.point.right
        const sign = r === first ? 1 : -1
        r.crest = advance(r.crest, axis, sign * impulse)
        r.pos = advance(r.pos, axis, sign * push)
        r.vertical = r.crest.y
      }
    }
  }
  if (approach > 1) {
    a.gel.hit(along ? 0 : axis, along ? axis : 0, along ? 0 : axis, along ? -axis : 0, approach)
    b.gel.hit(along ? 0 : -axis, along ? -axis : 0, along ? 0 : -axis, along ? axis : 0, approach)
  }
  return Math.max(0, approach)
}
