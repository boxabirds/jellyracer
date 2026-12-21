import { deflect, offshore } from './candy.ts'
import { inCity, LIMIT_X } from './map.ts'
import { arcade } from './mall.ts'
import { clamp, smooth, TAU } from './math.ts'
import type { Car } from './physics.ts'
import type { Axis } from './skyway.ts'
import { bankHeight } from './terrain.ts'

// Surveyed edges of the paved islands. Water and the central streets
// share a plane at y = 0. The island paving sits just above that plane.
export const islands = {
  spire: { west: -831, east: 749, north: -1851, south: -541 },
  nova: { west: -749, east: 583, north: 541, south: 1851 },
}
const land = Object.values(islands)
export const quayWidth = 13.46

export function openWater(x: number, z: number) {
  if (inCity(x, z, quayWidth)) return false
  if (x >= arcade.left && x <= arcade.right && z >= arcade.back && z <= arcade.front) return false
  for (const b of land) if (x >= b.west && x <= b.east && z >= b.north && z <= b.south) return false
  if (Math.abs(x) <= LIMIT_X) return true
  if (x > LIMIT_X)
    for (const base of offshore) if ((x - base.x) ** 2 + (z - base.z) ** 2 <= base.r ** 2) return false
  return bankHeight(x, z) < 0
}

// A glancing entry can carry the floating car several metres towards
// a quay. Sample the exposed side of the bank to recover its normal,
// keeping tangential motion and damping the reflected component.
function meetBank(p: Axis, v: Axis, x: number, z: number) {
  if (openWater(p.x, p.z)) return
  p.x = x
  p.z = z
  let nx = 0,
    nz = 0
  for (let i = 0; i < 16; i++) {
    const dx = Math.cos((i * TAU) / 16),
      dz = Math.sin((i * TAU) / 16)
    if (openWater(x + dx, z + dz)) {
      nx += dx
      nz += dz
    }
  }
  const length2 = nx * nx + nz * nz
  const incoming = nx * v.x + nz * v.z
  if (length2 > 0.001 && incoming < 0) {
    v.x = (v.x - (1.28 * nx * incoming) / length2) * 0.76
    v.z = (v.z - (1.28 * nz * incoming) / length2) * 0.76
  } else v.x = v.z = 0
}

export const floatTime = 2.1
export const waterDensity = 1025
export const gravity = 9.81
export const hullRadius = 0.747
// Area under the parabolic edge profile used by Seawater.displace.
const waterplane = (half: number, beam: number) => Math.PI * half * beam * (1 - 1 / (2 * 2.3))
type WaterPose = Axis & { time: number; heading: number; half: number; beam: number }
const projection = (radius: number, tilt: number) =>
  Math.hypot(radius * Math.cos(tilt), hullRadius * Math.sin(tilt))

// The waterline crosses the hull between two physics poses. Retain
// the incoming momentum before drag, and a short fixed-step trace for
// the surface solver so a slow display never skips the entry itself.
export class WaterEntry {
  readonly x: number
  readonly z: number
  readonly vx: number
  readonly vz: number
  readonly speed: number
  readonly impactSpeed: number
  readonly heading: number
  readonly half: number
  readonly beam: number
  readonly mass: number
  readonly area: number
  readonly path: WaterPose[] = []
  pitch: number
  roll: number
  private pitchRate: number
  private rollRate: number
  elapsed = 0
  announced = false
  constructor(car: Car, x: number, z: number, v: Axis, pitchRate = 0, rollRate = 0) {
    this.x = x
    this.z = z
    this.vx = v.x
    this.vz = v.z
    this.speed = Math.max(0, -v.y)
    this.impactSpeed = Math.hypot(this.speed, 0.42 * Math.hypot(this.vx, this.vz))
    this.heading = car.heading
    this.half = car.spec.half
    this.beam = Math.max(...car.spec.track) + 0.1
    this.mass = car.spec.mass
    this.area = waterplane(this.half, this.beam)
    this.pitch = car.ride?.pitch ?? 0
    this.roll = car.ride?.roll ?? 0
    this.pitchRate = pitchRate
    this.rollRate = rollRate
    this.record({ x, y: 0, z }, car.heading)
  }
  // Immersion of the rounded lower body sets buoyancy. The instantaneous
  // quadratic drag is integrated implicitly to handle high-speed dives.
  advance(p: Axis, v: Axis, dt: number) {
    const depth = clamp(-p.y, 0, 1.4)
    const beam = projection(this.beam, this.roll)
    const half = projection(this.half, this.pitch)
    const massRatio = (waterplane(half, beam) * waterDensity) / this.mass
    const wet = smooth((depth + 0.07) / 0.32)
    const support = massRatio * depth
    v.y += gravity * (support - 1) * dt
    v.y /= 1 + dt * (2.35 * wet + 0.68 * massRatio * wet * Math.abs(v.y))
    // Righting moment about each axis and viscous resistance to spin.
    // A nose-first entry cuts a narrower hole until the car levels out.
    const restoring = (gravity * this.area * waterDensity) / this.mass
    this.pitchRate -= (this.pitch * restoring + 7.5 * this.pitchRate) * dt
    this.rollRate -= (this.roll * restoring * 0.86 + 6.8 * this.rollRate) * dt
    this.pitch += this.pitchRate * dt
    this.roll += this.rollRate * dt
    const speed = Math.hypot(v.x, v.z)
    const drag = 1 + dt * wet * (1.62 + (0.24 * waterDensity * this.beam * speed) / this.mass)
    v.x /= drag
    v.z /= drag
    const x = p.x,
      z = p.z
    p.x += v.x * dt
    p.z += v.z * dt
    p.y += v.y * dt
    deflect(p, v)
    meetBank(p, v, x, z)
    this.elapsed += dt
  }
  record(p: Axis, heading: number) {
    if (this.elapsed <= floatTime + 0.05)
      this.path.push({
        time: this.elapsed,
        x: p.x - this.x,
        y: p.y,
        z: p.z - this.z,
        heading,
        half: projection(this.half, this.pitch),
        beam: projection(this.beam, this.roll),
      })
  }
}
