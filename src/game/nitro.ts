import { smooth } from './math.ts'
import type { Car } from './physics.ts'

// Timed by the race simulation, separate from both the engine's turbo and
// the chassis (which is replaced on recovery). A tap spends one full tank.
export class Nitro {
  private duration = 0
  private recharge = 0
  remaining = 0
  cooldown = 0
  get ready() {
    return !this.remaining && !this.cooldown
  }
  get readyIn() {
    return this.remaining ? this.remaining + this.recharge : this.cooldown
  }
  // A page reload can span the transition from boost to recharge.
  restore(car: Car, readyIn: number) {
    this.duration = car.spec.nitro.duration
    this.recharge = car.spec.nitro.recharge
    this.remaining = Math.max(0, Math.min(this.duration, readyIn - this.recharge))
    this.cooldown = this.remaining ? 0 : Math.max(0, readyIn)
    car.nitro = this.boostLevel()
  }
  private boostLevel() {
    return smooth((this.duration - this.remaining) / 0.3) * smooth(this.remaining / 0.42)
  }
  get charge() {
    if (this.ready) return 1
    return this.remaining ? this.remaining / this.duration : 1 - this.cooldown / this.recharge
  }
  fire(car: Car) {
    if (!this.ready || car.frozen || car.speed < -0.35 || car.ride?.air || car.ride?.jump) return false
    this.duration = this.remaining = car.spec.nitro.duration
    this.recharge = car.spec.nitro.recharge
    return true
  }
  interrupt(car: Car) {
    if (this.remaining) this.cooldown = this.recharge
    this.remaining = car.nitro = 0
  }
  tick(car: Car, dt: number) {
    if (!this.remaining) {
      this.cooldown = this.cooldown <= dt + 1e-9 ? 0 : this.cooldown - dt
      return
    }
    const left = this.remaining - dt
    this.remaining = left < 1e-9 ? 0 : left
    if (!this.remaining) this.cooldown = this.recharge
    // Engage and unwind the taller drive ratio over several frames. Scale
    // only the forward component, so impacts and side slip stay physical.
    const previous = car.driveRatio
    car.nitro = this.boostLevel()
    const ratio = car.driveRatio / previous
    if (ratio === 1) return
    const ride = car.ride
    if (ride) {
      if (!ride.air && !ride.crest && !(ride.jump && ride.track.dive) && ride.v > ride.belt)
        ride.v += (ride.v - ride.belt) * (ratio - 1)
      return
    }
    const s = Math.sin(car.heading),
      c = Math.cos(car.heading)
    const dv = Math.max(0, car.vx * s - car.vz * c) * (ratio - 1)
    car.vx += s * dv
    car.vz -= c * dv
  }
}
