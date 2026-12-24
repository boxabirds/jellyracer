import { footprint, inScrap } from './candy.ts'
import { mallRoof } from './mall.ts'
import { floorY, rollHeight } from './works.ts'
import { Powertrain, DIRECTION_SPEED } from './powertrain.ts'
import { Gel } from './jelly.ts'
import { Traction } from './traction.ts'
import type { CarSpec } from './cars.ts'
import { clamp, damp, mix, smooth } from './math.ts'
import { surface } from './map.ts'
import { waterAt } from './puddles.ts'
import type { Ride } from './ride.ts'

export const STEP = 1 / 120
export type Controls = {
  gas: number
  brake: number
  turn: number
  drift: boolean
  rev?: boolean
  nitroHeld?: boolean
}
export const neutral = (): Controls => ({ gas: 0, brake: 0, turn: 0, drift: false })
// The same behaviour is used by a background tab and by peers predicting
// a car without fresh inputs. Release the brake at rest to avoid reversing.
export function brakeToStop(car: Car, input = neutral()) {
  input.brake = car.speed > 0.8 ? 0.58 : 0
  input.gas = car.speed < -0.8 ? 0.58 : 0
  input.turn = 0
  input.drift = false
  return input
}
const g = 9.81,
  radius = 0.368

// World +X right, -Z north. Heading and steering increase clockwise.
// Both drivers advance this same fixed-step, two-axle tyre model.
export class Car {
  ride?: Ride
  lift = 0
  liftSpeed = 0
  syrup = 0
  syrupAt = -Infinity
  dye = 0
  get onFloor() {
    return !this.ride && footprint(this)
  }
  get shelter() {
    if (this.onFloor) return inScrap(this) ? 0 : 1
    return this.ride?.tube ?? mallRoof(this.x, this.z)
  }
  get elevation() {
    return this.lift + (this.ride?.height ?? (this.onFloor ? floorY + rollHeight(this.x, this.z) : 0))
  }
  get groundSpeed() {
    const r = this.ride
    if (r?.crest) return Math.hypot(r.crest.x, r.crest.y, r.crest.z)
    if (r?.jump && r.track.dive) return Math.hypot(r.v, r.du, r.vertical)
    return r ? Math.hypot(r.v, r.du) : Math.hypot(this.vx, this.vz)
  }
  spec: CarSpec
  gel = new Gel()
  x = 0
  z = 0
  heading = 0
  vx = 0
  vz = 0
  yaw = 0
  speed = 0
  nitro = 0
  glue = 0
  oil = 0
  smoke = 0
  frozen = 0
  thaw = 0
  iceCooldown = 0
  get gripScale() {
    return this.frozen ? 0.075 : this.oil ? 0.45 : 1
  }
  get glued() {
    return this.glue > 0 && !this.oil && !this.frozen
  }
  get driveRatio() {
    return 1 + (this.spec.nitro.multiplier - 1) * this.nitro
  }
  lateral = 0
  steer = 0
  get wheelAngle() {
    return this.steer
  }
  hand = 0
  private sliding = 0
  travelled = 0
  engine = new Powertrain()
  tyres = new Traction()
  contact = { x: 0, z: 0, nx: 0, nz: 0, speed: 0 }
  get rpm() {
    return this.engine.rpm
  }
  get gear() {
    return this.engine.gear
  }
  get shift() {
    return this.engine.shift
  }
  throttle = 0
  brake = 0
  slip = 0
  ax = 0
  ay = 0
  bounce = 0
  wheelY = [0, 0, 0, 0]
  film = [0, 0, 0, 0]
  spin = [0, 0, 0, 0]
  loads = [0, 0, 0, 0]
  private support = [0.5, 0.5]
  height = 0
  pitch = 0
  roll = 0
  heaveV = 0
  pitchV = 0
  rollV = 0
  constructor(spec: CarSpec) {
    this.spec = spec
  }
  place(x: number, z: number, heading: number) {
    const spec = this.spec
    Object.assign(this, new Car(spec), { x, z, heading })
    this.height = surface(x, z)
    this.wheelY.fill(this.height)
    this.loads.fill(spec.mass * g * 0.25)
    return this
  }
  impact(nx: number, nz: number, closing: number, offset: number) {
    const s = Math.sin(this.heading),
      c = Math.cos(this.heading)
    const hit = this.contact
    if (closing > hit.speed) {
      hit.speed = closing
      hit.x = this.x + s * offset - nx
      hit.z = this.z - c * offset - nz
      hit.nx = nx
      hit.nz = nz
    }
    const localX = nx * c + nz * s,
      localZ = -nx * s + nz * c
    this.gel.hit(-localX, -offset - localZ, localX, localZ, closing)
    this.bounce = Math.max(this.bounce, clamp(closing / 18))
  }
  step(input: Controls, wet: number, dt = STEP, traction = 1) {
    const { spec, vx, vz, heading } = this
    const glued = this.glued
    if (this.frozen) input = neutral()
    traction *= this.gripScale
    const { mass, axle, drive } = spec
    const s = Math.sin(heading),
      c = Math.cos(heading)
    const u = vx * s - vz * c,
      v = vx * c + vz * s
    const a = Math.abs(u)
    // The nitro drive turns engine-side speed into actual road speed.
    // The clutch, tyre slip and drag see the unboosted drivetrain. The
    // chassis, collision solver, GPS, odometer and wheels see real metres.
    const ratio = u < 0 ? 1 : this.driveRatio
    const driveSpeed = u / ratio
    const driveAbs = Math.abs(driveSpeed)
    const forward = input.gas > 0,
      reverse = input.brake > 0 && u <= DIRECTION_SPEED && !forward
    const brake = forward && u < -DIRECTION_SPEED ? input.gas : reverse ? 0 : input.brake
    const demand = brake > 0 ? 0 : reverse ? -input.brake : input.gas
    this.hand = glued ? 0 : damp(this.hand, +input.drift, input.drift ? 18 : 4.8, dt)
    // A deliberate handbrake slide stays loose until the rear tyres hook
    // back up. Normal cornering gets a much stiffer contact patch.
    if (glued) this.sliding = 0
    else if (input.drift) this.sliding = 1
    else if (this.slip < 0.23 || !input.turn) this.sliding = Math.max(0, this.sliding - dt * 1.9)
    const adhesion =
      this.ride || this.oil || this.frozen || glued ? 0 : smooth((u - 4) / 9) * (1 - this.sliding)
    const lock = smooth((Math.abs(input.turn) - 0.42) / 0.58) * adhesion * smooth((a - 12) / 13)
    this.throttle = damp(this.throttle, demand * (1 - lock * 0.71), 15, dt)
    this.brake = Math.max(brake, this.hand)
    const grip = spec.grip * (glued ? 1 : 1 - wet * 0.076)
    const steerLimit = (0.584 / (1 + Math.pow(a / 11, 1.88)) + 0.043) * spec.steer
    // Rack travel is rate limited. More lock is available for countersteer.
    const turn = input.turn * steerLimit * (1 + this.hand * 0.48)
    this.steer = damp(this.steer, turn, input.turn === 0 ? 13 + 11 * adhesion : 8.5 + 5 * adhesion, dt)
    const delta = this.steer,
      cos = Math.cos(delta),
      sin = Math.sin(delta)
    // The launch compound bites under forward torque. Ease it out by
    // third gear and release it immediately for braking and drifting.
    const launch =
      spec.launchGrip && demand > 0 && !input.drift && !this.oil
        ? (spec.launchGrip / spec.grip - 1) * smooth(this.throttle) * (1 - smooth((driveAbs - 18) / 14))
        : 0
    const norm = clamp(grip * (1 + 0.00011 * driveAbs * driveAbs), 0.68, 1.95) * traction * (1 + launch)
    const down = clamp(0.5 - (this.ax * 0.5) / (g * axle * 2), 0.335, 0.685)
    // Spring loads from the last substep carry the transient pitch and
    // left/right load transfer. The quasi-static term anticipates pitch.
    // Water is expelled less efficiently at speed. Losing the front
    // patch first gives a brief push, followed by a slide at the rear.
    const waterLoss = glued ? 0 : 0.115 + 0.25 * smooth((a - 9) / 39)
    const frontFilm = (this.film[0] + this.film[1]) * 0.5
    const rearFilm = (this.film[2] + this.film[3]) * 0.5
    const frontLimit = norm * mass * g * mix(down, this.support[0], 0.8) * (1 - waterLoss * frontFilm)
    const rearLimit = norm * mass * g * mix(1 - down, this.support[1], 0.8) * (1 - waterLoss * rearFilm)
    // The front contact clears part of the water in the rear's path.
    // Unequal water resistance pulls towards the wetter wheel.
    const waterDrag = mass * 0.00071 * driveSpeed * Math.min(55, driveAbs)
    const drag =
      // Ice locks the wheels. The car still coasts on its incoming vector,
      // shedding speed as the frozen shell ploughs through the air.
      (this.frozen ? mass * driveSpeed * 0.32 : 0) +
      0.403 * driveSpeed * driveAbs +
      mass * 0.144 * Math.tanh(driveSpeed * 2) +
      waterDrag * (frontFilm * 0.7 + rearFilm * 0.3)
    const braking = Math.sign(u) * Math.min((driveAbs * mass) / dt, brake * mass * 13.8)
    // Brake proportioning follows the front tyre load as the chassis
    // pitches. Include engine drag in the balance so a rear-driven car
    // keeps enough lateral grip to change lanes under braking.
    const weight = frontLimit / (frontLimit + rearLimit)
    const balance = clamp(weight + 0.052, 0.566, 0.84)
    this.tyres.prepare(driveSpeed, frontLimit, rearLimit, mass, drive, brake, braking, balance, this.hand, dt)
    this.engine.step(
      spec,
      driveSpeed,
      this.throttle,
      reverse,
      brake,
      dt,
      this.hand > 0.94 && a < 1,
      this.tyres,
    )
    const ff = this.tyres.front.force
    const rr = this.tyres.rear.force
    if (glued && !this.ride) {
      // The jelly pins both contact patches to the road. Rotate the
      // longitudinal velocity with the chassis, even at nitro speeds.
      // Full lock follows a 29 m city corner at speed.
      const target = (input.turn * u) / Math.min(29, 5 + 1.12 * a)
      this.yaw = damp(this.yaw, target, 27 + 0.25 * a, dt)
      this.heading += this.yaw * dt
      const acc = (ff + rr - drag) / mass
      this.speed = u + acc * ratio * dt
      this.vx = this.speed * Math.sin(this.heading)
      this.vz = -this.speed * Math.cos(this.heading)
      this.x += this.vx * dt
      this.z += this.vz * dt
      this.travelled += u * dt
      this.lateral = this.slip = 0
      this.ax = damp(this.ax, acc, 12, dt)
      this.ay = damp(this.ay, clamp(this.yaw * u, -21, 21), 14, dt)
      this.suspension(dt, s, c, wet)
      this.gel.step(dt, this.ax, this.ay, this.heaveV)
      return
    }
    // Slip angles from the actual contact velocities. A friction ellipse
    // limits the lateral force available under braking and acceleration.
    const sideF = (v + axle * this.yaw) * cos - u * sin
    const sideR = v - axle * this.yaw
    const inv = 1 / Math.max(3.1, a)
    const slipF = Math.atan(sideF * inv),
      slipR = Math.atan(sideR * inv)
    // Extra lateral adhesion at speed keeps the car on a city-block arc.
    // Spread it across the axles so lifting and accelerating in a bend do
    // not abruptly switch the balance. Water still acts on each axle.
    const cornering = adhesion * smooth(Math.max(Math.abs(delta) / steerLimit, Math.abs(v) * 0.5) / 0.39)
    const reserve = 0.54 * norm * mass * g * cornering * Math.min(2.05, 0.6 + 0.00165 * a * a)
    const cornerF = frontLimit + reserve * (1 - 1.4 * waterLoss * frontFilm)
    // Catch lift-off oversteer as the rear unloads. A handbrake slide
    // still bypasses this assist because it releases the grip reserve.
    const rearAssist = 1 + 0.14 * smooth((Math.abs(slipR) - 0.03) / 0.055)
    const cornerR = rearLimit + reserve * rearAssist * (1 - 1.4 * waterLoss * rearFilm)
    const fyF =
      -Math.tanh(slipF * (11.1 + 8 * cornering)) * Math.sqrt(Math.max(0, cornerF ** 2 - (ff * 0.87) ** 2))
    const fyR =
      -Math.tanh(slipR * (12.2 + 10 * cornering)) *
      Math.sqrt(Math.max(0, cornerR ** 2 - (rr * 0.77) ** 2)) *
      (1 - this.hand * 0.69)
    const frontSide = fyF * cos + ff * sin
    const acc = (ff * cos + rr - fyF * sin - drag) / mass,
      lat = (frontSide + fyR) / mass
    // Under trail braking the rear unloads and can step out as the driver
    // unwinds the steering. Move some brake pressure to the outside wheel.
    // The corrective moment is limited by brake demand and spare tyre grip.
    const sideAngle = Math.atan(v * inv)
    const expectedYaw = (u * Math.tan(delta)) / (2 * axle)
    const oversteer = Math.sign(sideAngle) * Math.max(0, (expectedYaw - this.yaw) * Math.sign(sideAngle))
    const control =
      smooth((Math.abs(sideAngle) - 0.017) / 0.068) * smooth((u - 9) / 12) * (1 - this.hand) ** 3
    const budget = Math.min(
      Math.abs(braking),
      Math.max(0, frontLimit + rearLimit - Math.abs(ff) - Math.abs(rr)),
    )
    const moment = spec.track[0] * control * clamp((sideAngle * 23 + oversteer * 2.8) * mass, -budget, budget)
    const pull =
      waterDrag *
      ((this.film[1] - this.film[0]) * 0.35 * spec.track[0] +
        (this.film[3] - this.film[2]) * 0.15 * spec.track[1])
    const yawAcc = (axle * (frontSide - fyR) + moment + pull) / (mass * 1.735)
    this.yaw += yawAcc * dt
    // Assist gently catches a slide when the handbrake is released.
    const catchRate = smooth((Math.abs(sideAngle) - 0.08) / 0.4) * (1 - this.hand * 0.75)
    this.yaw += sideAngle * catchRate * 5.2 * dt
    this.yaw *= Math.exp(-dt * (0.81 + catchRate * 3.4 + this.hand * 0.91))
    const maxYaw = ((norm * g + (2 * reserve) / mass) / Math.max(8, a) + this.hand * 0.76) * 1.18
    this.yaw = clamp(this.yaw, -maxYaw, maxYaw)
    this.vx += (acc * ratio * s + lat * c) * dt
    this.vz += (-acc * ratio * c + lat * s) * dt
    this.heading += this.yaw * dt
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.travelled += u * dt
    this.speed = u
    this.lateral = v
    this.ax = damp(this.ax, acc, 12, dt)
    this.ay = damp(this.ay, lat, 14, dt)
    this.slip = damp(
      this.slip,
      clamp((Math.abs(slipR) - 0.068) * 3 + this.hand * 0.58) * smooth(a / 7),
      11,
      dt,
    )
    this.suspension(dt, s, c, wet)
    this.gel.step(dt, this.ax, this.ay, this.heaveV)
  }
  freeFlight(input: Controls, dt: number) {
    this.engine.step(this.spec, this.speed, this.frozen ? 0 : input.gas, false, 0, dt, true)
    this.ax = damp(this.ax, 0, 14, dt)
    this.ay = damp(this.ay, 0, 14, dt)
    this.slip = this.yaw = 0
    this.heaveV = damp(this.heaveV, 0, 18, dt)
    this.height = damp(this.height, 0.05, 14, dt)
    this.roll = damp(this.roll, 0, 6, dt)
    this.pitch = damp(this.pitch, 0, 6, dt)
    this.rollV = this.pitchV = 0
    this.loads.fill(0)
    this.travelled += this.speed * dt
    for (let i = 0; i < 4; i++) {
      this.wheelY[i] = damp(this.wheelY[i], -0.054, 15, dt)
      this.spin[i] -= (this.speed * dt) / 0.368
      this.film[i] = damp(this.film[i], 0, 8, dt)
    }
    this.gel.step(dt, 0, 0, this.heaveV)
  }
  settle(dt: number, wet: number) {
    // The race clock and wheels have stopped. Let the springs unload on
    // the actual surface beneath the four tyres while the camera orbits.
    this.ax = this.ay = 0
    this.suspension(dt, Math.sin(this.heading), Math.cos(this.heading), wet, true)
    this.gel.step(dt, 0, 0, this.heaveV)
  }
  private suspension(dt: number, s: number, c: number, wet: number, parked = false) {
    const { axle, mass, springs, track } = this.spec
    const onFloor = this.onFloor
    const base = onFloor ? rollHeight(this.x, this.z) : 0
    const stiffness = mass * 58 * springs
    const damping = mass * 4.38 * Math.sqrt(springs)
    let lift = 0,
      roll = 0,
      pitch = 0
    for (let i = 0; i < 4; i++) {
      const x = track[i >> 1] * (i % 2 ? 1 : -1),
        z = i < 2 ? -axle : axle
      const px = this.x + c * x - s * z,
        pz = this.z + s * x + c * z
      const h = this.ride?.point
        ? 0.0019 * Math.sin(pz * 2.35 + px * 0.66)
        : onFloor
          ? rollHeight(px, pz) - base
          : surface(px, pz)
      const depth = waterAt(px, pz, wet, !!this.ride)
      this.film[i] = damp(this.film[i], depth, depth > this.film[i] ? 78 : 17, dt)
      const dh = clamp((h - this.wheelY[i]) / dt, -1.5, 1.5)
      this.wheelY[i] = h
      if (!parked) {
        const slip = i < 2 ? this.tyres.front.slip : this.tyres.rear.slip
        this.spin[i] -=
          ((dt * (this.speed + slip - this.yaw * x)) / radius) * (i < 2 ? 1 : 1 - this.hand * 0.91)
      }
      const stroke = this.height + x * this.roll - z * this.pitch
      const velocity = this.heaveV + x * this.rollV - z * this.pitchV
      const f = clamp(
        mass * g * 0.25 + stiffness * (h - stroke) + damping * (dh - velocity),
        0,
        mass * g * 1.7,
      )
      this.loads[i] = f
      lift += f
      roll += f * x
      pitch -= f * z
    }
    // A loaded tyre gains slightly less grip than its unloaded partner
    // loses. Filter at the tyre relaxation rate to reject road microtexture.
    const inv = 4 / (mass * g)
    for (let i = 0; i < 2; i++) {
      const a = clamp(this.loads[i * 2] * inv, 0, 2.61)
      const b = clamp(this.loads[i * 2 + 1] * inv, 0, 2.61)
      const share = 0.25 * (Math.pow(a, 0.924) + Math.pow(b, 0.924))
      this.support[i] = damp(this.support[i], share, 31, dt)
    }
    // The sprung mass resists the road curving under it. A progressive
    // bump stop takes excess load at the foot of a vertical loop.
    const normal = this.ride && !parked ? clamp(this.ride.normal, 3.9, 24.2) : g
    // Rebound stops limit droop on the back of a crest. An unloaded
    // contact patch cannot keep applying a full lateral roll moment.
    const support = clamp(lift / (mass * g), 0, 1)
    const [fl, fr, rl, rr] = this.wheelY
    const road = (fl + fr + rl + rr) * 0.25
    const droop = Math.max(0, this.height - road - 0.072)
    const topOut = droop > 0 ? 483 * droop + Math.max(0, this.heaveV) * 17 : 0
    // The anti-roll bar resists differential travel, not the bank of
    // the road. Its progressive stops still work with an unloaded tyre.
    const twist = this.roll - ((fr - fl) / track[0] + (rr - rl) / track[1]) * 0.25
    const bar = (66 + 24000 * twist * twist) * springs * twist + 9 * this.rollV
    this.heaveV += (lift / mass - normal - topOut) * dt
    this.rollV += ((roll / mass + 0.59 * this.ay * support - bar) * dt) / 0.68
    this.pitchV += ((pitch / mass + 0.62 * this.ax * support) * dt) / 1.54
    // Cancel velocity into a travel stop. Otherwise the damper keeps
    // applying a force for rotation the shell can no longer make.
    const height = this.height + this.heaveV * dt
    this.height = clamp(height, road - 0.088, road + 0.115)
    if (this.height !== height && (height - this.height) * this.heaveV > 0) this.heaveV = 0
    this.pitch = clamp(this.pitch + this.pitchV * dt, -0.131, 0.131)
    this.roll = clamp(this.roll + this.rollV * dt, -0.143, 0.143)
    if (Math.abs(this.pitch) === 0.131 && this.pitch * this.pitchV > 0) this.pitchV = 0
    if (Math.abs(this.roll) === 0.143 && this.roll * this.rollV > 0) this.rollV = 0
    this.bounce = mix(this.bounce, 0, 1 - Math.exp(-6 * dt))
  }
}
