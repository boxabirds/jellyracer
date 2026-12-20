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
  }
  tick(dt: number, rain: number, advanced: boolean, speed: number) {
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
  }
  get travel() {
    return Math.min(this.cycle, 1 + this.phase)
  }
}
