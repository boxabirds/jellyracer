import { clamp, damp, TAU } from './math.ts'

// Phase counts complete out-and-back sweeps. The glass shader uses this
// crank angle and the same pivots as the two physical arms.
export class Wipers {
  active = false
  private manual?: boolean
  private cycle = 0
  private wet = false
  stopped = 20
  speed = 1
  film = 0
  // Syrup is a single impact. Rain that was wiped before the impact
  // must have no bearing on which parts of this spill are still wet.
  syrupAge = 0
  syrupTurns = 0
  cleared = 0
  get phase() {
    return this.cycle % 1
  }
  get angle() {
    return 0.042 + 0.936 * (1 - Math.cos(TAU * this.phase))
  }
  toggle() {
    this.active = this.manual = !this.active
  }
  reset() {
    this.manual = undefined
    this.active = this.wet = false
    this.cycle = 0
    this.stopped = 20
    this.film = 0
    this.syrupAge = this.syrupTurns = this.cleared = 0
  }
  tick(dt: number, rain: number, advanced: boolean, speed: number, coated = false) {
    const cycle = this.cycle
    const angle = coated ? this.angle : 0
    const wet = rain > (this.wet ? 0.061 : 0.154)
    if (!wet && this.wet && !advanced) this.manual = undefined
    this.wet = wet
    this.active = this.manual ?? (this.wet && !advanced)
    this.film = damp(
      this.film,
      clamp(rain * (0.93 + Math.abs(speed) * 0.014)),
      this.film < rain ? 1.53 : 0.098,
      dt,
    )
    if (this.active || this.phase > 0) {
      this.speed = damp(this.speed, 0.72 + 0.73 * rain, 5, dt)
      const next = this.cycle + dt * this.speed
      this.cycle = this.active ? next : Math.min(Math.ceil(this.cycle), next)
      this.stopped = 0
    } else this.stopped += dt
    this.syrupAge = coated ? this.syrupAge + dt : 0
    this.syrupTurns = coated ? this.syrupTurns + (this.cycle - cycle) : 0
    // Seconds of extra drainage per radian, including a return to park.
    this.cleared = coated ? 0.6 * Math.abs(this.angle - angle) : 0
  }
  get travel() {
    return Math.min(this.cycle, 1 + this.phase)
  }
}
