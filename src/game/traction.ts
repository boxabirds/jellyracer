import { clamp, mix, smooth } from './math.ts'

// Each axle stores its circumferential speed relative to the pavement (m/s).
// Applied torque divided by the tyre radius and the contact force are in N.
// A backward Euler step keeps the stiff rolling limit stable near standstill.
class Axle {
  slip = 0
  force = 0
  spin = 0
  private limit = 0
  private minSlip = 0
  private maxSlip = 0
  private preload = 0
  private slope = 0
  private multiplier = 0
  prepare(change: number, limit: number, brake: number, inertia: number, speed: number, spinLimit: number) {
    this.limit = limit
    this.slope = inertia
    // Linear part of the brush curve, up to the local adhesion limit.
    const peak = 0.074 * Math.max(2.8, Math.abs(speed))
    this.multiplier = limit / (limit + peak * inertia)
    this.preload = (this.slip - change) * inertia - brake
    // ABS and traction control act as opposing torques once a wheel leaves
    // its useful slip range. The rear-drive supercar permits more spin.
    const abs = Math.min(peak * 1.25, Math.abs(speed))
    this.minSlip = speed < 0 ? -spinLimit : -abs
    this.maxSlip = speed < 0 ? abs : spinLimit
  }
  solve(drive: number) {
    const free = this.preload + drive
    this.force = clamp(free * this.multiplier, -this.limit, this.limit)
    this.slip = clamp((free - this.force) / this.slope, this.minSlip, this.maxSlip)
    return this.slip
  }
  finish(speed: number) {
    const differential = Math.abs(this.slip)
    this.spin =
      smooth((differential / Math.max(5, Math.abs(speed)) - 0.086) / 0.169) * smooth(differential / 3.3)
  }
}

/** Couple the front and rear tyre speeds to a common input shaft. */
export class Traction {
  front = new Axle()
  rear = new Axle()
  spin = 0
  private last = NaN
  private speed = 0
  private drive = 0
  private brakingShare = 0
  prepare(
    speed: number,
    front: number,
    rear: number,
    mass: number,
    drive: number,
    brake: number,
    braking: number,
    balance: number,
    hand: number,
    dt: number,
  ) {
    // A collision can reverse the body in one step. Bound the momentum in
    // a spinning pair so an impact cannot also cause a large wheel kick.
    const change = Number.isFinite(this.last) ? clamp(speed - this.last, -0.9, 0.9) : 0
    this.speed = this.last = speed
    this.drive = drive
    this.brakingShare = mix(drive, balance, brake)
    const magnitude = Math.abs(speed)
    // Equivalent wheel and halfshaft masses I/r², per axle.
    const inertia = (mass * 0.0128) / dt
    this.front.prepare(change, front, braking * balance, inertia, speed, 1 + 0.101 * magnitude)
    this.rear.prepare(
      change,
      rear,
      braking * (1 - balance) + hand * mass * 3.1 * Math.tanh(speed),
      inertia * 1.066,
      speed,
      drive === 0 ? 2.57 + 0.138 * magnitude : 1.49 + 0.112 * magnitude,
    )
  }
  // Force from the driven wheels and angular speed at the clutch depend on
  // each other. Solve the monotone clutch residual rather than delaying
  // feedback by a whole tick or injecting energy with an explicit step.
  couple(request: number, capacity: number, stiffness: number, driveRatio: number) {
    let lo = -capacity,
      hi = capacity
    let torque = clamp(request, lo, hi)
    const share = driveRatio * request * this.speed < 0 ? this.brakingShare : this.drive
    for (let i = 0; i < 14; i++) {
      const force = torque * driveRatio
      const f = this.front.solve(force * share)
      const r = this.rear.solve(force * (1 - share))
      const shaft = f * share + r * (1 - share)
      const error = torque + stiffness * shaft - request
      if (Math.abs(error) < 0.025 || (error < 0 && torque === hi) || (error > 0 && torque === lo) || i === 13)
        break
      if (error > 0) hi = torque
      else lo = torque
      torque = (lo + hi) * 0.5
    }
    this.front.finish(this.speed)
    this.rear.finish(this.speed)
    this.spin = Math.max(this.rear.spin, this.front.spin)
    return torque
  }
  get shaftSlip() {
    return this.front.slip * this.drive + this.rear.slip * (1 - this.drive)
  }
}
