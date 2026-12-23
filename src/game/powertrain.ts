import { clamp, damp, smooth } from './math.ts'
import type { CarSpec } from './cars.ts'
import type { Traction } from './traction.ts'

// A shared direction-change threshold keeps the brake applied until the
// opposite ratio can actually engage.
export const DIRECTION_SPEED = 0.35
const RAD = Math.PI / 30,
  TYRE = 0.368
// Redline road speed per gear, including the final drive.
const gearing = [0.253, 0.393, 0.525, 0.688, 0.852, 1.018]

/** Flywheel speed and torque through a slipping clutch. SI units until the
 * dashboard / audio boundary. The engine can rev with the wheels stopped. */
export class Powertrain {
  rpm = 984
  gear = 1
  shift = 0
  boost = 0
  load = 0
  cut = false
  blip = 0
  private downshift = false
  private limiter = 0
  private omega = 984 * RAD
  step(
    spec: CarSpec,
    speed: number,
    throttle: number,
    reverse: boolean,
    brake: number,
    dt: number,
    neutral = false,
    patch?: Traction,
  ) {
    const v = Math.abs(speed),
      vmax = spec.top / 3.6
    const gas = Math.abs(throttle),
      red = spec.redline * RAD
    const inertia = spec.cylinders === 4 ? 0.155 : spec.cylinders === 6 ? 0.193 : 0.228
    const peak = (spec.power * 1000) / (red * 0.767)
    const old = this.gear
    if (reverse) this.gear = -1
    else if (speed >= -DIRECTION_SPEED) this.gear = Math.max(1, this.gear)
    this.shift = Math.max(0, this.shift - dt)
    if (this.gear > 0 && !this.shift && !neutral) {
      // Hold the current ratio on lift. A falling pedal near the end of a
      // straight mustn't lower the shift point and provoke an extra upshift.
      const up = gearing[this.gear - 1] * 0.952
      // The short launch ratio has very strong engine braking. Reserve
      // it for tight hairpins so it doesn't unsettle the rear at turn-in.
      const changeAt =
        this.gear === 2 ? 0.414 + 0.111 * gas + 0.079 * brake : 0.598 + Math.max(gas * 0.185, brake * 0.206)
      const down = this.gear === 1 ? 0 : gearing[this.gear - 2] * changeAt
      const shaftSpeed = Math.min(v * 1.119, v + (patch?.shaftSlip || 0))
      if (shaftSpeed > vmax * up && this.gear < 6 && gas > 0.12 && brake < 0.05) this.gear++
      else if (v < vmax * down) this.gear--
    }
    if (old !== this.gear) {
      this.downshift = this.gear < old && this.gear > 0
      this.shift = old > 0 && this.gear > 0 ? (this.downshift ? 0.162 : 0.146) : 0
    }
    const direction = this.gear < 0 ? -1 : 1
    const ratio = (red * TYRE) / (this.gear < 0 ? 14 : vmax * gearing[this.gear - 1])
    const axle = (Math.max(0, direction * speed) * ratio) / TYRE
    const rev = this.omega / red
    const turbo = spec.cylinders !== 10
    // A short throttle blip with the clutch open matches the input shaft
    // speed of the lower gear. The flywheel must actually accelerate under
    // combustion torque, which also drives the exhaust and induction sound.
    this.blip = this.downshift && this.shift > 0.055 && !neutral ? clamp((axle - this.omega - 4) / 74) : 0
    const airDemand = Math.max(gas, this.blip)
    const flow = airDemand * smooth((rev - 0.106) / 0.413)
    this.boost = damp(this.boost, turbo ? flow : 0, flow > this.boost ? 4.16 : 6.6, dt)
    if (rev >= 0.993) this.limiter = 0.056
    this.limiter = Math.max(0, this.limiter - dt)
    this.cut = (!this.downshift && this.shift > 0.061) || this.limiter > 0
    // Combustion torque, pumping loss and an idle air circuit.
    const curve = 0.481 + 0.535 * Math.sin(clamp(rev) * 2.697)
    const air = turbo ? 0.733 + 0.267 * this.boost : 1
    const engineBrake = peak * (0.039 + 0.113 * rev)
    const idle = clamp((1058 * RAD - this.omega) / 54) * peak * 0.405
    this.load = this.cut ? 0 : airDemand * air
    const torque = this.load * (curve * peak + engineBrake) + idle - engineBrake
    this.omega += (torque * dt) / inertia
    const slip = this.omega - axle
    const engagement = this.downshift
      ? smooth((0.076 - this.shift) / 0.058)
      : smooth((0.133 - this.shift) / 0.081)
    const bite = neutral || (gas < 0.02 && v < 2.6) ? 0 : engagement
    const floor = (937 + gas * (turbo ? 2340 : 2580)) * RAD
    const launch = smooth((this.omega - floor + 19) / 41)
    // The rally clutch meters out only the torque the crank can spare
    // above launch rpm. A hard bite would repeatedly bog the engine.
    const limit = peak * 1.74 * bite
    const capacity =
      slip <= 0
        ? limit
        : spec.launchGrip && direction > 0
          ? Math.min(limit, Math.max(0, ((this.omega - floor) * inertia) / dt))
          : limit * launch
    const governor = slip > 0 ? 1 - smooth((v / (this.gear < 0 ? 14 : vmax) - 0.938) / 0.065) : 1
    const gearingRate = (direction * ratio) / TYRE
    const mechanical = gearingRate * 0.938 * governor * (this.gear < 0 ? 0.54 : 1)
    const request = (slip * inertia) / dt
    const transmitted = patch
      ? patch.couple(request, capacity, (inertia * gearingRate) / dt, mechanical)
      : clamp(request, -capacity, capacity)
    this.omega = clamp(this.omega - (transmitted * dt) / inertia, 817 * RAD, red * 1.018)
    this.rpm = this.omega / RAD
    return transmitted * mechanical
  }
}
