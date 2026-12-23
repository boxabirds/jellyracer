// This module runs in an AudioWorklet. No recordings or pitched sample loops.
// Delays are in metres of gas path. The exhaust valve events come directly
// from the four-stroke crank angle, with one pulse per cylinder per 720°.
const tau = Math.PI * 2
const clamp = (x) => Math.min(1, Math.max(0, x))
const headers = {
  4: [0.43, 0.648, 0.471, 0.714],
  6: [0.612, 0.571, 0.694, 0.652, 0.714, 0.661],
  10: [0.53, 0.488, 0.471, 0.523, 0.431, 0.475, 0.533, 0.45, 0.512, 0.425],
}

// Crank-angle lookup tables for a slider-crank and the two exhaust valves
// per cylinder. Degrees from exhaust opening, in quarter-degree increments.
const gamma = 1.32
const valveOpen = 118,
  valveClose = 381,
  resolution = 4
const count = (valveClose - valveOpen) * resolution
const swept = new Float64Array(count + 1),
  curtain = new Float64Array(count + 1)
// Intake flow over the whole cycle. The piston draws fresh charge through
// the open intake from 349° to 588°. A little flows back as it starts up.
const intakeCount = 720 * resolution
const breathing = new Float32Array(intakeCount + 1)
for (let i = 349 * resolution; i <= 588 * resolution; i++) {
  const deg = i / resolution,
    theta = (deg * tau) / 360
  const s = Math.sin(theta),
    c = Math.cos(theta)
  const derivative = (0.5 * (s + (s * c) / Math.sqrt(3.48 ** 2 - s * s)) * tau) / 360
  const seat = Math.min(1, 2.18 * Math.sin(((deg - 349) / 239) * Math.PI) ** 2)
  breathing[i] = derivative * seat * (derivative < 0 ? 0.52 : 1)
}
for (let i = 0; i <= count; i++) {
  const angle = i / resolution + valveOpen
  const a = (angle * tau) / 360,
    ratio = 3.48
  swept[i] = 0.5 * (1 - Math.cos(a) + ratio - Math.sqrt(ratio * ratio - Math.sin(a) ** 2))
  // Area is limited by the smaller of valve curtain area and throat area.
  const lift = Math.sin((i / count) * Math.PI) ** 2
  curtain[i] = Math.min(1, 1.63 * lift)
}
// Isentropic orifice discharge. Below the critical pressure ratio the
// throat reaches Mach 1. Use a lookup to avoid powers on the audio thread.
const discharge = new Float32Array(1025)
for (let i = 0; i <= 1024; i++) {
  const ratio = Math.max((2 / (gamma + 1)) ** (gamma / (gamma - 1)), i / 1024)
  discharge[i] = Math.sqrt(
    ((2 * gamma) / (gamma - 1)) * (ratio ** (2 / gamma) - ratio ** ((gamma + 1) / gamma)),
  )
}

class Exhaust {
  constructor(rate, cylinders, header) {
    this.rate = rate
    this.n = cylinders
    this.primaries = header
    this.sweptVolume = cylinders === 10 ? 0.00052 : 0.0005
    this.clearance = 1 / ((cylinders === 10 ? 12.5 : cylinders === 6 ? 9.5 : 10) - 1)
    this.portArea = cylinders === 10 ? 0.000814 : 0.000718
    this.angle = new Float64Array(cylinders).fill(count)
    this.p = new Float64Array(cylinders)
    this.volume = new Float64Array(cylinders)
    this.previous = new Float64Array(cylinders)
    this.delay = new Float64Array(cylinders)
    this.c = new Float64Array(cylinders)
    this.last = 0
  }
  open(index, charge, load, rev) {
    // Effective pressure at the end of the expansion stroke in atmospheres.
    // Gas temperature determines both wave speed and rate of discharge.
    this.angle[index] = 0
    this.p[index] = 1 + charge * (2.94 + 0.55 * load)
    this.volume[index] = (this.clearance + swept[0]) * this.sweptVolume
    this.previous[index] = 0
    this.c[index] = Math.sqrt(287 * gamma * (648 + 242 * load + 115 * rev))
    this.delay[index] = (headers[this.n][index] * this.rate) / this.c[index]
  }
  tick(crankStep, cursor, returnWave) {
    this.last += (returnWave - this.last) * Math.min(0.8, 1430 / this.rate)
    const outlet = 1.012 + Math.min(0.024, Math.max(-0.012, this.last * 0.013))
    const dt = 1 / this.rate
    for (let i = 0; i < this.n; i++) {
      const a = this.angle[i]
      if (a >= count) continue
      const j = a | 0,
        t = a - j
      const v = this.sweptVolume * (this.clearance + swept[j] + t * (swept[j + 1] - swept[j]))
      // Adiabatic work of the piston, followed by pressure lost to the
      // mass flow out of the cylinder. Volume is in m³, area in m².
      const relative = this.volume[i] / v - 1
      const adiabatic = 1 + gamma * relative * (1 + 0.5 * (gamma - 1) * relative)
      const p = this.p[i] * adiabatic
      const area = this.portArea * (curtain[j] + t * (curtain[j + 1] - curtain[j]))
      const w = Math.min(1023.999999, (1024 * outlet) / p)
      const idx = w | 0
      const coefficient = discharge[idx] + (w - idx) * (discharge[idx + 1] - discharge[idx])
      const flux = Math.max(
        0,
        Math.min((area * p * coefficient * this.c[i]) / Math.sqrt(gamma), ((p - outlet) * v) / (gamma * dt)),
      )
      const h = p - Math.min(p - outlet, (gamma * flux * dt) / v)
      // Intake overlap near TDC equalises the remaining pressure.
      const overlap = clamp((a / resolution + valveOpen - 324) / 35)
      this.p[i] = h + (outlet - h) * Math.min(1, overlap * dt * 2663)
      this.volume[i] = v
      this.angle[i] += crankStep * resolution
      // Radiated pressure combines the outgoing wave and its time
      // derivative. Fractional delay preserves each primary's length.
      const change = (flux - this.previous[i]) * Math.min(0.92, 7800 * dt)
      this.previous[i] += change
      const pressure = this.previous[i] * 0.45 + change * (this.rate * 0.00132)
      const delay = this.delay[i]
      const at = (cursor + (delay | 0)) & 2047
      const f = delay - (delay | 0)
      this.primaries[at] += pressure * (1 - f)
      this.primaries[(at + 1) & 2047] += pressure * f
    }
  }
}

class Pipe {
  constructor(rate, length, speed, loss, reflection) {
    this.buf = new Float32Array(Math.max(2, Math.round((rate * length) / speed)))
    this.index = 0
    this.loss = loss
    this.reflection = reflection
    this.low = 0
  }
  tick(input) {
    const out = this.buf[this.index]
    this.low += this.loss * (out - this.low)
    this.buf[this.index] = input + this.low * this.reflection
    this.index = (this.index + 1) % this.buf.length
    return this.low
  }
}

// Damped acoustic mode. The pole radius encodes the decay time of the air
// column. Returning a pressure difference removes static back pressure.
class Mode {
  constructor(rate, hz, decay) {
    const r = Math.exp(-1 / (decay * rate))
    this.a = 2 * Math.cos((tau * hz) / rate) * r
    this.b = -r * r
    this.g = Math.sqrt(1 - r)
    this.x = 0
    this.y = 0
  }
  tick(input) {
    const p = input + this.a * this.x + this.b * this.y
    const dx = p - this.y
    this.y = this.x
    this.x = p
    return dx * this.g
  }
}

export class Motor {
  constructor(rate, cylinders = 6, outlets = 2) {
    this.rate = rate
    this.cylinders = cylinders
    this.seed = 0x931dc ^ cylinders
    this.crank = 0
    this.rpm = 967
    this.load = 0.021
    this.boost = 0
    this.gear = 1
    this.blowoff = 0
    this.bursts = 0
    this.bang = 0
    this.charged = 0
    this.residue = 0
    this.filling = 0
    this.armed = false
    this.intake = 0
    this.exhaust = 0
    this.piston = 0
    this.turbine = 0
    this.turboPhase = 0
    this.whine = 0
    this.dc = 0
    this.spark = 0
    this.air = 0
    this.flutter = 0
    this.header = new Float32Array(2048)
    this.cursor = 0
    this.gasPath = new Exhaust(rate, cylinders, this.header)
    const triple = outlets === 3
    this.junction = new Pipe(rate, triple ? 0.734 : cylinders === 4 ? 0.86 : 1.14, 545, 0.68, -0.48)
    this.exhaustL = new Pipe(rate, cylinders === 10 ? 1.493 : 2.074, 470, 0.769, -0.64)
    this.exhaustR = new Pipe(rate, cylinders === 10 ? 1.538 : 2.173, 465, 0.753, -0.59)
    // Boba's larger centre pipe has a shorter, straight route from the
    // collector. Its pressure wave arrives before the two bent branches.
    this.exhaustC = triple ? new Pipe(rate, 1.676, 486, 0.795, -0.62) : null
    this.manifold = new Pipe(rate, 0.387, 342, 0.79, -0.58)
    this.chamber = new Mode(rate, cylinders === 4 ? 105 : cylinders === 6 ? 126 : 163, 0.017)
    this.horn = new Mode(rate, cylinders === 4 ? 478 : cylinders === 6 ? 529 : 740, 0.0045)
    this.body = new Mode(rate, 217, 0.009)
    this.rasp = new Mode(rate, cylinders === 4 ? 1031 : 1273, 0.0024)
    this.left = 0
    this.right = 0
    this.gain = 0
    this.update({ rpm: 967, load: 0, boost: 0, gear: 1, volume: 1, speed: 0 })
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 2147483648 - 1
  }
  update(control) {
    // Charge in the manifold outlasts the driver's pedal movement. Compare
    // against the retained charge so lift-off works at any graphics rate.
    const drop = this.charged - control.load
    if (control.load > 0.723) this.armed = true
    if (this.armed && drop > 0.385 && this.rpm > 2750 && this.bursts <= 0) {
      this.armed = false
      this.bursts = 0.097 + 0.128 * drop + 0.066 * this.random()
      this.residue = this.charged * clamp(this.rpm / 6500)
      this.charged = control.load
      if (this.cylinders !== 10) this.blowoff = this.boost
    }
    if (control.gear !== this.gear) {
      this.gear = control.gear
      if (this.rpm > 2700) this.bang = 0.76
    }
    this.control = control
  }
  tick() {
    const dt = 1 / this.rate,
      ctrl = this.control
    this.rpm += (ctrl.rpm - this.rpm) * dt * 67
    this.load += (ctrl.load - this.load) * dt * 103
    this.boost += (ctrl.boost - this.boost) * dt * 28
    this.gain += (ctrl.volume - this.gain) * dt * 17
    const gas = this.load,
      rev = this.rpm / 8400
    this.charged += (gas - this.charged) * dt * (gas > this.charged ? 51 : 5.78)
    const noise = this.random()
    const prev = this.crank | 0
    const wobble = (1 - clamp(rev * 2)) * 0.014 * Math.sin((this.crank * tau) / this.cylinders)
    const degrees = this.rpm * 6 * dt * (1 + wobble)
    this.crank += (degrees * this.cylinders) / 720
    if ((this.crank | 0) !== prev) {
      const index = prev % this.cylinders
      if (this.crank >= this.cylinders) this.crank -= this.cylinders
      const fire = ctrl.cut ? 0.114 : 1
      const pressure =
        (0.128 + (0.139 + 0.757 * gas + 0.103 * rev) * fire) * (1 + this.random() * (0.146 - 0.082 * gas))
      this.gasPath.open(index, pressure * (index % 2 ? 0.936 : 1.053), gas, rev)
      // Hot residual fuel can light in a primary as the next slug arrives.
      if (this.bursts > 0 && this.residue > 0.03 && this.random() > 0.914 - 0.076 * this.residue) {
        this.bang += this.residue * (0.983 + this.random() * 0.493)
        this.residue *= 0.613
      }
      this.intake += pressure * 0.46
      this.piston += pressure
    }
    if (this.bursts > 0) this.bursts -= dt
    this.residue *= 1 - dt * 3.72
    let volumeFlow = 0
    const step = intakeCount / this.cylinders
    for (let idx = (this.crank % 1) * step + valveOpen * resolution; idx < 588 * resolution; idx += step) {
      if (idx < 349 * resolution) continue
      const cell = idx | 0
      volumeFlow += breathing[cell] + (breathing[cell + 1] - breathing[cell]) * (idx - cell)
    }
    const intakeFlow = volumeFlow * this.gasPath.sweptVolume * degrees * this.rate
    const slope = intakeFlow - this.filling
    this.filling += slope * dt * 10890
    this.gasPath.tick(degrees, this.cursor, this.junction.low)
    const firing = this.header[this.cursor]
    this.header[this.cursor] = 0
    this.cursor = (this.cursor + 1) & 2047
    this.exhaust = firing
    this.spark += (this.exhaust - this.spark) * Math.min(1, dt * 9640)
    this.piston *= 1 - dt * 2814
    this.intake *= 1 - dt * 911
    this.bang *= 1 - dt * 194
    this.air += (noise - this.air) * dt * 5300
    const breath = noise - this.air
    const blast = this.spark * (1 + noise * (0.046 + 0.106 * gas)) + this.bang * (0.78 + 0.54 * noise)
    const merged = this.junction.tick(blast) + 0.64 * blast
    const exhaust = merged * 0.447 + this.chamber.tick(merged) * 0.064 + this.body.tick(merged) * 0.032
    const induction = this.manifold.tick(
      this.intake + (this.filling * 0.966 + slope * 8.6) * (0.352 + gas) + 0.069 * this.air * gas,
    )
    const snarl = this.horn.tick(induction) * 0.113 + this.rasp.tick(merged) * (0.036 + 0.049 * gas)
    this.turbine += (this.boost - this.turbine) * dt * 5.1
    this.turboPhase = (this.turboPhase + (834 + 2518 * this.turbine) * dt) % 1
    this.flutter = (this.flutter + (18 + this.blowoff * 11) * dt) % 1
    const boostRatio = 1 / (1 + 1.41 * this.blowoff)
    const rush = discharge[(1024 * boostRatio) | 0] * this.blowoff
    this.blowoff = Math.max(0, this.blowoff - dt * (3.4 * this.blowoff + 4.91 * rush))
    const air =
      this.turbine * (0.042 * breath + 0.018 * Math.sin(this.turboPhase * tau)) +
      rush * breath * (0.34 + 0.166 * Math.sin(this.flutter * tau))
    this.whine = (this.whine + dt * (this.rpm / 60) * 13) % 1
    const gears = Math.sin(this.whine * tau) * rev * 0.016 * (0.51 + gas) * clamp(ctrl.speed * 0.2)
    const signal = exhaust + snarl * 1.24 + induction * 0.177 + air + gears + this.piston * 0.114
    this.dc += (signal - this.dc) * dt * 139
    const mid = signal - this.dc
    const left = this.exhaustL.tick(mid)
    const right = this.exhaustR.tick(mid)
    const idleMix = 1 + (this.cylinders === 10 ? -0.13 : 1.31) * clamp(1 - rev * 2.27) * (1 - gas)
    const gain = (this.cylinders === 4 ? 1.045 : this.cylinders === 6 ? 1.091 : 1.368) * idleMix * this.gain
    const centre = this.exhaustC ? this.exhaustC.tick(mid) * 0.36 : 0
    const sides = this.exhaustC ? 0.64 : 1
    this.left = (mid * 0.55 + centre + (left * 0.706 + right * 0.229) * sides) * gain
    this.right = (mid * 0.55 + centre + (right * 0.706 + left * 0.229) * sides) * gain
  }
}

// The echo travels to a facade and back. Crossfade discontinuities at
// junctions by fading out before moving the read head to the new wall.
class StreetEcho {
  constructor(rate, metres) {
    this.rate = rate
    this.history = new Float32Array(Math.ceil(rate * 0.28))
    this.index = 0
    this.set(metres)
    this.tap = this.target
    this.gain = 0
    this.tone = 0
  }
  set(metres) {
    this.target = Math.max(2, (2 * metres * this.rate) / 343)
    this.level = (clamp((43 - metres) / 15) * 0.424) / (1 + 0.034 * metres)
  }
  tick(sample) {
    const data = this.history,
      n = data.length
    data[this.index] = sample
    const change = this.target - this.tap
    const jump = Math.abs(change) > 0.022 * this.rate
    this.gain += (((jump ? 0 : this.level) - this.gain) * (jump ? 480 : 72)) / this.rate
    if (jump) {
      if (this.gain < 0.002) this.tap = this.target
    } else this.tap += Math.max(-0.27, Math.min(0.27, (change * 122) / this.rate))
    const lag = this.index - this.tap
    const read = lag < 0 ? lag + n : lag
    const j = read | 0
    const value = data[j] + (data[j + 1 === n ? 0 : j + 1] - data[j]) * (read - j)
    this.index = this.index + 1 === n ? 0 : this.index + 1
    this.tone += (value - this.tone) * Math.min(0.89, 20120 / this.rate)
    return this.tone * this.gain
  }
}

// A moving emitter radiates into a fractional delay line. A changing path
// length shifts frequency continuously. Split it at the listener's ears,
// including a small interaural time difference and high frequency shadow.
export class AirPath {
  constructor(rate, seconds = 0.48) {
    this.rate = rate
    this.line = new Float32Array(Math.ceil(seconds * rate))
    this.head = 0
    this.left = 0
    this.right = 0
    this.tail = 0
    this.tone = 0
    this.pan = 0
  }
  set(metres, pan, blocked = false) {
    const target = Math.min(this.line.length - 64, (Math.max(1, metres) * this.rate) / 343)
    if (!this.tail || Math.abs(this.delay - target) > this.rate * 0.052) {
      // A recovery or a grid restart can relocate the emitter instantly.
      this.line.fill(0)
      this.delay = target
      this.tone = 0
      this.pan = pan
    }
    this.target = target
    this.direction = pan
    this.tail = this.line.length
    const cutoff = blocked ? 788 : 16100 / (1 + 0.0165 * metres)
    this.response = 1 - Math.exp((-tau * cutoff) / this.rate)
  }
  read(tap) {
    const line = this.line
    const pos = tap < 0 ? tap + line.length : tap
    const i = pos | 0
    const next = i + 1 === line.length ? 0 : i + 1
    return line[i] + (line[next] - line[i]) * (pos - i)
  }
  tick(pressure) {
    const rate = this.rate
    this.tail--
    this.delay += Math.max(-0.52, Math.min(0.52, ((this.target - this.delay) * 26) / rate))
    this.pan += ((this.direction - this.pan) * 62) / rate
    this.tone += (pressure - this.tone) * this.response
    this.line[this.head] = this.tone
    const pos = this.head - this.delay
    const ears = (0.09 * this.pan * rate) / 343
    const l = this.read(pos - ears),
      r = this.read(pos + ears)
    this.left = l * (1 - 0.61 * this.pan)
    this.right = r * (1 + 0.61 * this.pan)
    this.head = this.head + 1 === this.line.length ? 0 : this.head + 1
  }
}

// Five brass chimes fed by the same air valve. Pressure builds before
// the reeds lock, then the higher harmonics fall away as the valve closes.
class TrainHorn {
  constructor(rate) {
    this.path = new AirPath(rate, 1.02)
    this.phase = 0
    this.pressure = 0
    this.gain = 0
  }
  update(cab) {
    this.open = !!cab?.sounding
    if (!cab) return
    this.path.set(cab.metres, cab.pan)
    this.target = cab.gain
  }
  tick(noise) {
    const dt = 1 / this.path.rate
    this.pressure += (+this.open - this.pressure) * dt * (this.open ? 24 : 13)
    this.gain += (this.target - this.gain) * dt * 44
    const p = this.pressure
    let signal = 0
    if (p > 0.0001) {
      this.phase = (this.phase + dt * (0.978 + 0.022 * p)) % 1
      const a = tau * this.phase
      const chord =
        Math.sin(a * 233) +
        0.9 * Math.sin(a * 311) +
        0.78 * Math.sin(a * 369) +
        0.62 * Math.sin(a * 415) +
        0.53 * Math.sin(a * 554)
      const brass =
        Math.sin(a * 466) +
        0.84 * Math.sin(a * 622) +
        0.72 * Math.sin(a * 738) +
        0.51 * Math.sin(a * 933) +
        0.43 * Math.sin(a * 1107)
      signal = 0.235 * p * Math.tanh(0.66 * chord + p * 0.31 * brass + noise * (0.24 - 0.19 * p))
    }
    this.path.tick(signal)
  }
}

// Rail-wheel noise excites the deck and individual rails. Each carriage
// has two bogies at +/- 3.749 m on the Sculta model. Their crossing of
// repeated expansion joints supplies paired impacts at the running speed.
export class RailSound {
  constructor(rate) {
    this.rate = rate
    this.bellAge = 0
    this.bellPan = 0
    this.horns = [new TrainHorn(rate), new TrainHorn(rate)]
    this.chime = 0
    this.deck = new Mode(rate, 96, 0.029)
    this.steel = new Mode(rate, 621, 0.011)
    this.path = new AirPath(rate)
    this.previous = 0
    this.level = 0
    this.angle = 0
  }
  get active() {
    return (
      this.train ||
      this.path.tail > 0 ||
      this.chime > 0.0001 ||
      this.horns[0].path.tail > 0 ||
      this.horns[1].path.tail > 0
    )
  }
  update(train) {
    for (let i = 0; i < this.horns.length; i++) this.horns[i].update(train?.horns?.[i])
    if (train?.bell && !this.train?.bell) this.bellAge = 0
    this.train = train
    if (!train) return
    if (this.position === undefined || Math.abs(this.position - train.centre) > 2) {
      this.position = train.centre
      const s = this.position / train.pitch
      this.previous = Math.max(
        0,
        1 - Math.abs(Math.abs(s - Math.round(s)) * train.pitch - (train.axle ?? 3.749)) * 16,
      )
    }
    // Follow the visual clock without steps at graphics frame boundaries.
    this.velocity = train.speed + 4 * (train.centre - this.position)
    this.path.set(train.metres, train.pan)
  }
  tick(noise) {
    const train = this.train
    let value = 0
    if (train) {
      const dt = 1 / this.rate
      this.level += (train.volume - this.level) * Math.min(1, dt * 35)
      this.position += this.velocity * dt
      const s = this.position / train.pitch
      const axle = Math.abs(s - Math.round(s)) * train.pitch - (train.axle ?? 3.749)
      const joint = Math.max(0, 1 - Math.abs(axle) * 16)
      const impulse = (joint - this.previous) * this.rate * 0.000049
      this.previous = joint
      const roll = this.deck.tick(noise * 0.035 + impulse * 0.62)
      const rattle = this.steel.tick(noise * (0.009 + 0.116 * joint) + impulse * 0.349)
      this.angle = (this.angle + Math.abs(train.speed) * 15.14 * dt) % 1
      const motor = 0.018 * Math.sin(tau * this.angle)
      value = (roll + rattle + motor) * this.level
    }
    this.left = this.right = 0
    if (this.path.tail > 0) {
      this.path.tick(value)
      this.left = this.path.left
      this.right = this.path.right
    }
    // Never send the signal bell through a carriage delay. Distance
    // and driver orientation change only its volume and stereo balance.
    const dt = 1 / this.rate
    this.chime += ((train?.bell || 0) - this.chime) * dt * 75
    if (this.chime > 0.0001) {
      this.bellPan += ((train?.bellPan || 0) - this.bellPan) * dt * 52
      const t = (this.bellAge = (this.bellAge + dt) % 0.42)
      const knock = (1 - Math.exp(-t * 760)) * Math.exp(-t * 10.4)
      const ring =
        0.105 *
        this.chime *
        knock *
        (Math.sin(t * tau * 923) + 0.55 * Math.sin(t * tau * 1462) + 0.34 * Math.sin(t * tau * 2339))
      this.left += ring * (1 - this.bellPan * 0.61)
      this.right += ring * (1 + this.bellPan * 0.61)
    }
    for (let i = 0; i < this.horns.length; i++) {
      const horn = this.horns[i]
      if (horn.path.tail <= 0) continue
      horn.tick(noise)
      this.left += horn.path.left * horn.gain
      this.right += horn.path.right * horn.gain
    }
  }
}

// Late reflections in the concrete tubes. The first paths are the two
// side walls (StreetEcho). Longer paths return via a four-line scattering
// junction. The normalised Hadamard matrix conserves energy before wall
// absorption. Loss is frequency dependent and increases with path length.
export class Tunnel {
  constructor(rate) {
    const lengths = [15.29, 23.53, 32.17, 45.23]
    this.lines = lengths.map((m) => new Float32Array(Math.round((rate * m) / 343)))
    this.damping = 1 - Math.exp((-tau * 3900) / rate)
    this.loss = lengths.map((m) => 10 ** ((-3 * m) / (343 * 1.55)))
    this.cursor = new Int32Array(4)
    this.out = new Float64Array(4)
    this.left = this.right = 0
  }
  feed(i, sample) {
    const line = this.lines[i]
    const at = this.cursor[i]
    this.out[i] += (line[at] - this.out[i]) * this.damping
    line[at] = sample
    this.cursor[i] = at + 1 === line.length ? 0 : at + 1
  }
  tick(input) {
    const a = this.out[0],
      b = this.out[1],
      c = this.out[2],
      d = this.out[3]
    this.feed(0, input + 0.5 * (a + b + c + d) * this.loss[0])
    this.feed(1, input + 0.5 * (a - b + c - d) * this.loss[1])
    this.feed(2, -input + 0.5 * (a + b - c - d) * this.loss[2])
    this.feed(3, input + 0.5 * (a - b - c + d) * this.loss[3])
    this.left = (a + b - c * 0.37) * 0.21
    this.right = (b * 0.29 + c + d) * 0.26
  }
}

// Tyre howl, water thrown up by the treads, and early street reflections.
export class Soundscape {
  constructor(rate) {
    this.rate = rate
    this.banks = Array.from({ length: 2 }, () => [
      new Motor(rate, 4, 1),
      new Motor(rate, 6),
      new Motor(rate, 10),
      new Motor(rate, 4, 3),
    ])
    this.local = this.banks[0][1]
    this.nearby = this.banks[1][0]
    this.rain = 0
    this.tyre = 0
    this.skid = 0
    this.spin = 0
    this.wind = 0
    this.nitro = 0
    this.bottle = 0
    this.ice = 0
    this.jets = new Mode(rate, 143, 0.0039)
    this.valve = new Mode(rate, 2180, 0.0006)
    this.sprayL = 0
    this.sprayR = 0
    this.surgeL = 0
    this.surgeR = 0
    this.rolloff = 1 - Math.exp((-tau * 4840) / rate)
    this.patter = new Mode(rate, 1825, 0.00146)
    this.road = new Mode(rate, 391, 0.0026)
    this.verge = new Mode(rate, 114, 0.014)
    this.clods = new Mode(rate, 637, 0.0036)
    this.grassL = this.grassR = 0
    this.squeal = new Mode(rate, 967, 0.009)
    this.scrub = new Mode(rate, 1444, 0.0036)
    this.wallL = new StreetEcho(rate, 14.7)
    this.wallR = new StreetEcho(rate, 20.2)
    this.tube = new Tunnel(rate)
    this.inTunnel = this.tunnelMix = this.tunnelTail = 0
    this.cabin = this.seated = this.filterL = this.filterR = 0
    this.rubber = new Mode(rate, 527, 0.0038)
    this.linkage = new Mode(rate, 138, 0.012)
    this.wipeGoal = this.wipe = this.motorPhase = this.turning = this.click = 0
    this.glass = new Mode(rate, 2864, 0.00184)
    this.rival = new AirPath(rate)
    this.rail = new RailSound(rate)
    this.rollers = new Mode(rate, 89, 0.024)
    this.press = new Mode(rate, 194, 0.012)
    this.hiss = new Mode(rate, 1710, 0.00067)
    this.mill = this.millL = this.millR = 0
    this.crash = 0
    this.splash = 0
    this.surge = new Mode(rate, 94, 0.042)
    this.bubbles = new Mode(rate, 431, 0.005)
    this.washL = this.washR = 0
    this.pop = 0
    this.popPhase = 0
    this.bleep = 0
    this.bleepHz = 0
    this.bleepPhase = 0
    this.tune = []
    this.note = 0
    this.beat = 0
    this.gain = 0
    this.master = 0
  }
  internal(bank, ctrl) {
    const m =
      this.banks[bank][ctrl.outlets === 3 ? 3 : ctrl.cylinders === 4 ? 0 : ctrl.cylinders === 6 ? 1 : 2]
    m.update(ctrl)
    return m
  }
  update(data) {
    if (data.mute) {
      this.ice = 0
      this.splash = 0
      this.master = this.gain = 0
      return
    }
    if (data.tune) {
      this.tune = data.tune
      this.note = this.beat = 0
      return
    }
    if (data.ice) {
      this.ice = data.ice
      this.chillTime = this.crystal = this.chillL = this.chillR = 0
      return
    }
    if (data.splash) {
      if (this.splash && this.splashAge < 0.36 && data.splash < this.splash) return
      this.splash = data.splash
      this.splashPan = data.pan || 0
      this.splashAge = 0
      return
    }
    if (data.pop) {
      this.pop = data.pop
      this.popPhase = 0
      return
    }
    if (data.bleep) {
      this.note = this.tune.length
      this.bleep = 1
      this.bleepHz = data.bleep
      this.bleepPhase = 0
      return
    }
    if (data.crash) {
      this.crash = data.crash
      return
    }
    this.local = this.internal(0, data.player)
    this.nearby = data.other ? this.internal(1, data.other) : null
    if (data.other) this.rival.set(data.other.metres ?? 5, data.other.pan || 0, data.other.blocked)
    this.rail.update(data.rail)
    this.factory = data.factory
    this.wallL.set(data.left ?? 14.7)
    this.wallR.set(data.right ?? 20.2)
    this.rain = data.rain
    this.cabin = data.cabin ? 1 : 0
    this.inTunnel = clamp(data.tunnel ?? 0)
    if (this.inTunnel > 0.001) this.tunnelTail = this.rate * 1.7
    this.wipeGoal = data.wipe || 0
    const direction = Math.sign(this.wipeGoal)
    if (direction !== this.turning && this.turning) this.click = 1
    this.turning = direction
    this.wet = data.wet
    this.master = data.gain
  }
  render(l, r) {
    if (this.master === 0 && this.gain < 0.0001) {
      l.fill(0)
      r.fill(0)
      return
    }
    const driver = this.local,
      ai = this.nearby,
      dt = 1 / this.rate
    for (let i = 0; i < l.length; i++) {
      driver.tick()
      let a = driver.left,
        b = driver.right
      if (ai || this.rival.tail > 0) {
        if (ai) ai.tick()
        this.rival.tick(ai ? (ai.left + ai.right) * 0.5 : 0)
        a += this.rival.left
        b += this.rival.right
      }
      const noise = driver.random()
      if (this.rail.active) {
        this.rail.tick(noise)
        a += this.rail.left
        b += this.rail.right
      }
      this.tyre += (clamp(driver.control.speed / 61) - this.tyre) * dt * 12
      this.skid += ((driver.control.slip || 0) - this.skid) * dt * 21
      this.spin += ((driver.control.spin || 0) - this.spin) * dt * 34
      this.wind += (noise - this.wind) * dt * 1291
      const roadNoise = this.rain * 0.067 + this.tyre * 0.05
      const leftWater = driver.control.leftWater ?? this.wet ?? 0
      const rightWater = driver.control.rightWater ?? this.wet ?? 0
      // Each side throws a brief sheet of water, then sheds the remaining
      // spray more slowly. Interpolate the physics control at audio rate.
      this.surgeL += (leftWater - this.surgeL) * dt * (leftWater > this.surgeL ? 114 : 12)
      this.surgeR += (rightWater - this.surgeR) * dt * (rightWater > this.surgeR ? 114 : 12)
      const waterNoise = this.tyre * 0.186 + this.spin * 0.092
      const showerL = roadNoise + waterNoise * this.surgeL
      const showerR = roadNoise + waterNoise * this.surgeR
      const diffuse = driver.random()
      this.sprayL += ((noise - this.wind) * showerL - this.sprayL) * this.rolloff
      this.sprayR += ((noise * 0.78 + diffuse * 0.624 - this.wind) * showerR - this.sprayR) * this.rolloff
      const drop = this.patter.tick(diffuse > 1 - this.rain * dt * 440 ? 1 : 0) * 0.296
      const rumble = this.road.tick(noise) * this.tyre * 0.077 + this.wind * this.tyre * 0.415
      // A short pressure release as the valve opens, then a lower roar
      // which follows air speed. Both feed the street and tunnel returns.
      this.nitro += ((driver.control.nitro || 0) - this.nitro) * dt * 40
      this.bottle += (this.nitro - this.bottle) * dt * 4.8
      let rush = 0
      if (this.nitro > 0.0001 || this.bottle > 0.0001) {
        const opening = Math.max(0, this.nitro - this.bottle)
        rush =
          this.jets.tick(noise) * (opening * 0.32 + this.nitro * this.tyre * 0.094) +
          this.valve.tick(diffuse) * (opening * 0.24 + this.nitro * 0.026)
      }
      const scrub = Math.max(this.skid, this.spin * (0.65 - 0.209 * (leftWater + rightWater)))
      const slide = (this.squeal.tick(noise) * 0.238 + this.scrub.tick(noise) * 0.102) * scrub
      this.popPhase += dt * (124 + this.pop * 389)
      this.pop *= 1 - dt * 9
      if (this.note < this.tune.length && this.beat-- <= 0) {
        this.bleepHz = this.tune[this.note++]
        this.bleepPhase = 0
        this.bleep = 1.41
        this.beat = 0.124 * this.rate
      }
      this.bleepPhase += dt * this.bleepHz
      this.bleep *= 1 - dt * 6
      this.crash *= 1 - dt * 15
      const fx =
        this.pop * Math.sin(this.popPhase * tau) * 0.65 +
        this.bleep * Math.sin(this.bleepPhase * tau) * 0.22 +
        this.crash * (noise * 0.25 + Math.sin(this.crash * 35) * 0.84)
      const common = fx + rumble + slide + rush
      const echoL = this.wallL.tick(a + common),
        echoR = this.wallR.tick(b + common)
      this.gain += (this.master - this.gain) * dt * 14
      let outL = a + common + this.sprayL + drop + echoL * 0.86 + echoR * 0.23
      let outR = b + common + this.sprayR + drop * 0.8 + echoR * 0.86 + echoL * 0.23
      if (this.ice) {
        // Short icy crack followed by a widening gust and ringing glass.
        const t = (this.chillTime += dt)
        const env = this.ice * Math.min(1, t * 400) * Math.exp(-6 * t)
        this.crystal += dt * tau * (1480 + 980 * Math.exp(-t * 32))
        const chink = env * (0.13 * Math.sin(this.crystal) + 0.078 * Math.sin(this.crystal * 1.488))
        const k = Math.min(0.78, dt * (2182 + 18140 * Math.exp(-t * 9)))
        this.chillL += (noise - this.chillL) * k
        this.chillR += (diffuse - this.chillR) * k
        outL += chink + env * this.chillL * 0.66
        outR += chink + env * this.chillR * 0.66
        if (t >= 1.12) this.ice = 0
      }
      if (this.splash) {
        // Underwater pressure pulse, then a wide wash as the sheet
        // breaks up, with a second softer patter as the spray falls back.
        const t = this.splashAge
        const force = this.splash * Math.min(1, t * 164)
        const knock = this.surge.tick(noise) * 0.64 * Math.exp(-t * 10)
        const returnFlow = Math.exp(-8 * (t - 1.07) ** 2)
        const rush = force * (Math.exp(-t * 3.18) + 0.176 * returnFlow)
        const turbulence = this.bubbles.tick(diffuse) * 0.19
        const wash = Math.min(0.86, dt * (8690 + returnFlow * 10500))
        this.washL += (noise - this.washL) * wash
        this.washR += (diffuse - this.washR) * wash
        const centre = force * knock + rush * turbulence
        outL += (centre + rush * (this.washL * 1.04 + 0.107 * noise)) * (1 - 0.72 * this.splashPan)
        outR += (centre + rush * (this.washR * 1.04 + 0.107 * diffuse)) * (1 + 0.72 * this.splashPan)
        this.splashAge += dt
        if (this.splashAge > 2.4) this.splash = 0
      }
      if (this.factory || this.mill > 0.0001) {
        // Low roller resonance under the race. Each press excites the
        // steel frame and exhaust valve on its own side of the listener.
        this.mill += ((this.factory?.cover ?? 0) - this.mill) * dt * 16
        this.millL += ((this.factory?.left ?? 0) - this.millL) * dt * 148
        this.millR += ((this.factory?.right ?? 0) - this.millR) * dt * 148
        const roller = this.rollers.tick(diffuse) * this.mill * 0.021
        const puff = this.press.tick(noise) * 0.209 + this.hiss.tick(diffuse) * 0.084
        outL += roller + this.millL * puff
        outR += roller + this.millR * puff
      }
      // Soil shakes the suspension. Small clods knock against the wheel
      // arch on the side that left the road, more often at higher speed.
      this.grassL += ((driver.control.leftGrass || 0) - this.grassL) * dt * 38
      this.grassR += ((driver.control.rightGrass || 0) - this.grassR) * dt * 38
      if (this.grassL + this.grassR > 0.0001) {
        const knock = diffuse > 1 - dt * this.tyre * 386 ? 1 : 0
        const soil =
          (this.verge.tick(noise) * 0.197 + this.clods.tick(knock) * 0.67 + diffuse * 0.073) * this.tyre
        outL += soil * (this.grassL + 0.23 * this.grassR)
        outR += soil * (this.grassR + 0.23 * this.grassL)
      }
      if (this.tunnelTail > 0) {
        this.tunnelTail--
        this.tunnelMix += (this.inTunnel - this.tunnelMix) * dt * 8.74
        this.tube.tick(((a + b) * 0.5 + rumble + slide + rush + this.crash * noise * 0.22) * this.tunnelMix)
        outL += this.tube.left
        outR += this.tube.right
      }
      this.seated += (this.cabin - this.seated) * dt * 19
      if (this.seated > 0.0001) {
        // The cabin attenuates high-frequency exhaust and tyre hiss.
        // Impacts on the glass and reversals of the linkage arrive directly.
        this.filterL += (outL - this.filterL) * Math.min(0.86, 8910 * dt)
        this.filterR += (outR - this.filterR) * Math.min(0.86, 8910 * dt)
        this.wipe += (this.wipeGoal - this.wipe) * dt * 72
        const speed = Math.abs(this.wipe)
        this.motorPhase += dt * (97 + speed * 38)
        const swish =
          (this.rubber.tick(noise) * 0.084 + this.wind * 0.082 + Math.sin(this.motorPhase * tau) * 0.009) *
          speed
        const clack = this.linkage.tick(this.click * noise) * 0.183
        this.click *= 1 - dt * 112
        const tap = this.glass.tick(noise > 1 - this.rain * dt * (95 + this.tyre * 375) ? 1 : 0) * 0.43
        const forward = swish + clack + tap
        outL += this.seated * (0.93 * this.filterL - 0.73 * outL + forward * (0.94 - 0.21 * this.wipe))
        outR += this.seated * (0.93 * this.filterR - 0.73 * outR + forward * (0.94 + 0.21 * this.wipe))
      }
      l[i] = Math.tanh(outL) * this.gain
      r[i] = Math.tanh(outR) * this.gain
    }
  }
}

if (typeof AudioWorkletProcessor !== 'undefined') {
  class RallyAudio extends AudioWorkletProcessor {
    constructor() {
      super()
      this.scene = new Soundscape(sampleRate)
      this.port.onmessage = (e) => this.scene.update(e.data)
    }
    process(inputs, outputs) {
      this.scene.render(outputs[0][0], outputs[0][1])
      return true
    }
  }
  registerProcessor('rally-audio', RallyAudio)
}
