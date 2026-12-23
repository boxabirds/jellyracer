import { yardSound } from '../game/railroad.ts'
import { nearbyTrain } from '../game/rail.ts'
import { presses } from '../game/moulds.ts'
import motorUrl from './motor.js?url'
import type { Car } from '../game/physics.ts'
import { wallDistance } from '../game/collision.ts'
import { clamp } from '../game/math.ts'
import { Radio } from './radio.ts'
import { limiter } from './mix.ts'

const state = (car: Car, volume: number, pan = 0) => ({
  cylinders: car.spec.cylinders,
  outlets: car.spec.outlets.x.length,
  rpm: car.rpm,
  load: car.engine.load,
  boost: car.engine.boost,
  // Pressure amplitude follows the square root of the relative jet power.
  nitro: car.nitro * Math.sqrt(car.spec.nitro.multiplier / 2),
  gear: car.gear,
  cut: car.engine.cut,
  speed: Math.abs(car.speed),
  slip: car.ride?.air || car.ride?.jump ? 0 : car.slip,
  spin: car.ride?.air || car.ride?.jump ? 0 : car.tyres.spin,
  leftGrass: car.ride?.grass ? (car.ride.loose(car, 0) + car.ride.loose(car, 2)) * 0.5 : 0,
  rightGrass: car.ride?.grass ? (car.ride.loose(car, 1) + car.ride.loose(car, 3)) * 0.5 : 0,
  leftWater: car.ride?.air || car.ride?.jump ? 0 : (car.film[0] + car.film[2]) * 0.5,
  rightWater: car.ride?.air || car.ride?.jump ? 0 : (car.film[1] + car.film[3]) * 0.5,
  volume,
  pan,
})

export class Sound {
  readonly radio = new Radio()
  cabin = false
  wipe = 0
  tunnel = 0
  private ctx?: AudioContext
  private worklet?: AudioWorkletNode
  enabled = true
  volume = 0.69
  ready = false
  constructor() {
    document.addEventListener('visibilitychange', () => {
      this.radio.setMuted(!this.enabled)
      if (!this.ctx) return
      if (document.hidden) void this.ctx.suspend()
      else if (this.enabled) void this.ctx.resume()
    })
  }
  async unlock() {
    if (!this.enabled || document.hidden) return
    if (this.ctx) {
      this.radio.unlock()
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') await this.ctx.resume()
      return
    }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
    // Leave independent level controls on the radio and engine. Limit only
    // the loudest combined peaks, such as a gear change over a kick drum.
    const mix = ctx.createDynamicsCompressor()
    for (const [key, value] of Object.entries(limiter)) {
      mix[key as keyof typeof limiter].value = value
    }
    mix.connect(ctx.destination)
    this.radio.connect(ctx, mix)
    try {
      await ctx.resume()
      await ctx.audioWorklet.addModule(motorUrl)
      this.worklet = new AudioWorkletNode(ctx, 'rally-audio', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      })
      this.worklet.connect(mix)
      this.ready = true
    } catch (e) {
      console.error('Engine audio', e)
    }
  }
  toggle() {
    this.enabled = !this.enabled
    this.radio.setMuted(!this.enabled)
    if (this.enabled) void this.unlock()
    else {
      // A pause dialog can freeze the render loop while the audio context
      // is suspended. Do not replay its last live throttle on resume.
      this.worklet?.port.postMessage({ mute: true })
      void this.ctx?.suspend()
    }
  }
  update(
    car: Car,
    rival: Car | null,
    rain: number,
    wet: number,
    gain: number,
    time: number,
    railTime = time,
  ) {
    if (!this.enabled || !this.worklet) return
    const c = Math.cos(car.heading),
      s = Math.sin(car.heading)
    const left = car.ride ? 44 : wallDistance(car.x, car.z, -c, -s, 44)
    const right = car.ride ? 44 : wallDistance(car.x, car.z, c, s, 44)
    let other
    if (rival) {
      const x = rival.x - car.x,
        y = rival.elevation - car.elevation,
        z = rival.z - car.z
      const d = Math.max(1, Math.hypot(x, y, z))
      if (d < 114) {
        // Retarded source position at the time this sound left the exhaust.
        // Solve |offset - sourceVelocity * t| = c*t for positive travel time.
        // The worklet varies that delay on the whole pressure signal, so a
        // passing car shifts the pitch of valve noise and overrun as well.
        const vy = rival.ride?.vy ?? 0
        const dot = x * rival.vx + y * vy + z * rival.vz
        const a = 343 ** 2 - rival.vx ** 2 - vy ** 2 - rival.vz ** 2
        const travel = (d * d) / (Math.sqrt(dot * dot + a * d * d) + dot)
        const metres = 343 * travel
        const side = car.ride?.right
        const pan = clamp(
          ((side?.x ?? c) * (x - rival.vx * travel) +
            (side?.y ?? 0) * (y - vy * travel) +
            (side?.z ?? s) * (z - rival.vz * travel)) /
            metres,
          -1,
          1,
        )
        const blocked =
          car.ride || rival.ride
            ? Math.abs(car.elevation - rival.elevation) > 22 &&
              Math.abs((car.ride?.s ?? 0) - (rival.ride?.s ?? 0)) > 55
            : wallDistance(car.x, car.z, x / d, z / d, d, -0.35) < d
        const level = (clamp((114 - d) / 19) * (blocked ? 0.172 : 0.673)) / (1 + metres * 0.129)
        other = { ...state(rival, level, pan), metres, blocked }
      }
    }
    this.worklet.port.postMessage({
      gain: gain * this.volume,
      player: state(car, 1),
      other,
      rail: car.ride?.track.railroad
        ? yardSound(car.x, car.z, car.elevation, car.heading, railTime)
        : nearbyTrain(car.x, car.z, car.heading, time),
      factory:
        car.ride?.track.candy && car.ride.tube > 0
          ? presses(car.x, car.elevation + 1.2, car.z, car.heading, time, car.ride.tube)
          : undefined,
      rain,
      wet,
      left: left * (1 - this.tunnel) + this.tunnel * 7.1,
      right: right * (1 - this.tunnel) + this.tunnel * 9.2,
      cabin: this.cabin,
      tunnel: this.tunnel,
      wipe: this.wipe,
    })
  }
  ice(near: boolean) {
    if (this.enabled) this.worklet?.port.postMessage({ ice: near ? 1 : 0.28 })
  }
  splash(strength: number, pan: number) {
    if (this.enabled) this.worklet?.port.postMessage({ splash: clamp(strength), pan })
  }
  hit(strength: number) {
    if (this.enabled && strength > 2) this.worklet?.port.postMessage({ crash: clamp(strength / 34) })
    if (strength > 4) this.pop(strength / 25)
  }
  pop(level = 1) {
    if (this.enabled) this.worklet?.port.postMessage({ pop: clamp(level, 0.3, 1.18) })
  }
  fanfare(win: boolean) {
    if (this.enabled)
      this.worklet?.port.postMessage({
        tune: win ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [587.33, 493.88, 392],
      })
  }
  chime(hz: number) {
    if (this.enabled) this.worklet?.port.postMessage({ bleep: hz })
  }
}
