import { floatTime, gravity, waterDensity, type WaterEntry } from './harbour.ts'
import { angle, clamp, mix, random, smooth, TAU } from './math.ts'

export const samples = 85,
  spacing = 0.32,
  centre = (samples - 1) / 2,
  parcelLimit = 1248,
  wakeDuration = 3.5
const area = spacing * spacing,
  count = samples * samples,
  dt = 1 / 60
const matrix = () => new Float32Array(count)
const airDensity = 1.2
type Parcel = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  r: number
  volume: number
  drag: number
}

// A short, local version of Moonlander's splashdown model. The car's
// waterplane displaces columns, the change launches gravity waves, and
// airborne parcels return their volume to the surface where they hit.
export class Seawater {
  entry!: WaterEntry
  time = 0
  readonly height = matrix()
  readonly velocity = matrix()
  readonly foam = matrix()
  private readonly occupied = matrix()
  private readonly sponge = matrix()
  private readonly change = matrix()
  private readonly water = matrix()
  readonly drops: Parcel[] = []
  private pathIndex = 0
  private rng = random(0)
  private spawned = 0
  energy = 0
  private phase = 0
  constructor() {
    for (let i = 0; i < count; i++) {
      const edge = Math.max(Math.abs((i % samples) - centre), Math.abs(Math.floor(i / samples) - centre))
      this.sponge[i] = Math.exp(-dt * 17 * smooth((edge / centre - 0.74) / 0.26))
    }
  }
  start(hit: WaterEntry) {
    this.entry = hit
    this.time = this.spawned = this.pathIndex = this.drops.length = 0
    this.rng = random(Math.round(hit.x * 211 + hit.z * 73 + hit.speed * 457))
    this.phase = this.rng() * TAU
    this.energy = clamp((hit.impactSpeed * Math.sqrt(hit.mass / 1380)) / 30, 0.1, 1.48)
    for (const array of [this.height, this.foam, this.occupied]) array.fill(0)
    // The hull pushes the centre down and forces a compensating wave
    // out along the rim. A radial Laplacian of a Gaussian has zero net
    // volume flux, so only the submerged part adds displaced water.
    const radius2 = 1.71 * hit.half * hit.beam
    const pressure = Math.min(2.8, 0.064 * hit.speed * Math.sqrt(hit.mass / 1380))
    for (let i = 0; i < count; i++) {
      const r2 = (area * (((i % samples) - centre) ** 2 + (Math.floor(i / samples) - centre) ** 2)) / radius2
      this.velocity[i] = pressure * (r2 - 1) * Math.exp(-r2)
    }
  }

  // Adjacent jets share low frequency lobes. The projected velocity
  // favours the bow on a shallow, fast entry and the whole rim on a dive.
  jet(theta: number) {
    const h = this.entry,
      sn = Math.sin(h.heading),
      cs = Math.cos(h.heading)
    const side = Math.cos(theta),
      nose = Math.sin(theta)
    const dx = side * cs + nose * sn,
      dz = side * sn - nose * cs
    const { beam, half } = h.path[0]
    const bow = clamp((h.vx * dx + h.vz * dz) / 29, -0.45, 1)
    const f = theta + this.phase
    const lobe =
      0.94 +
      0.17 * Math.sin(6 * f) +
      0.1 * Math.cos(11 * f) +
      0.09 * Math.cos(19 * f) +
      0.06 * Math.sin(31 * f)
    const kick = Math.sqrt(this.energy) * lobe * (1 + 0.27 * bow)
    const out = kick * (5.4 + 1.8 * Math.abs(nose))
    return {
      x: side * beam * cs + nose * half * sn,
      z: side * beam * sn - nose * half * cs,
      vx: dx * out + h.vx * 0.26,
      vz: dz * out + h.vz * 0.26,
      vy: kick * (12.8 + 1.8 * Math.cos(3 * f)),
    }
  }

  private cell(x: number, z: number) {
    return (
      clamp(centre + Math.round(x / spacing), 1, samples - 2) +
      samples * clamp(centre + Math.round(z / spacing), 1, samples - 2)
    )
  }
  private eject(x: number, z: number, volume: number, n: number) {
    const rng = this.rng
    for (let i = 0; i < n; i++) {
      const j = this.jet((TAU * (i + rng())) / n)
      const speed = 0.54 + 0.81 * rng()
      const vx = j.vx * speed + (rng() - 0.5) * 4.4,
        vy = j.vy * speed,
        vz = j.vz * speed + (rng() - 0.5) * 4.4
      // Each visible bead represents a cluster. Smaller drops have a
      // greater drag per unit mass and fall nearer to the impact.
      const size = rng() ** 2
      const diameter = 0.0006 + 0.0031 * size
      this.drops.push({
        x: x + j.x,
        y: 0.065,
        z: z + j.z,
        vx,
        vy,
        vz,
        volume: volume / n,
        r: (0.012 + 0.049 * size) * (0.77 + 0.25 * this.energy),
        drag: (3 * 0.47 * airDensity) / (4 * waterDensity * diameter),
      })
    }
    this.spawned += n
  }
  private fly() {
    const a = this.drops
    for (let i = a.length - 1; i >= 0; i--) {
      const drop = a[i]
      const drag = 1 + dt * drop.drag * Math.hypot(drop.vx, drop.vy, drop.vz)
      drop.vx /= drag
      drop.vy = (drop.vy - gravity * dt) / drag
      drop.vz /= drag
      drop.x += drop.vx * dt
      drop.y += drop.vy * dt
      drop.z += drop.vz * dt
      const k = this.cell(drop.x, drop.z)
      if (drop.vy < 0 && drop.y <= Math.max(0, this.height[k])) {
        this.change[k] += drop.volume / area
        this.foam[k] = Math.min(1, this.foam[k] + 0.45)
        a[i] = a[a.length - 1]
        a.pop()
      }
    }
  }
  private displace() {
    const { path } = this.entry
    let k = this.pathIndex
    while (k + 1 < path.length && path[k + 1].time <= this.time) k++
    this.pathIndex = k
    const a = path[k],
      b = path[k + 1] ?? a
    const blend = a === b ? 0 : clamp((this.time - a.time) / (b.time - a.time))
    const x = mix(a.x, b.x, blend),
      z = mix(a.z, b.z, blend)
    const heading = a.heading + angle(b.heading - a.heading) * blend
    const half = mix(a.half, b.half, blend),
      beam = mix(a.beam, b.beam, blend)
    const cs = Math.cos(heading),
      sn = Math.sin(heading)
    const draft = clamp(-mix(a.y, b.y, blend), 0, 1.4) * (1 - smooth((this.time - floatTime) / 0.4))
    this.water.fill(0)
    const extent = Math.ceil(Math.max(half, beam) / spacing) + 2
    const mid = this.cell(x, z)
    for (let row = -extent; row <= extent; row++) {
      for (let col = -extent; col <= extent; col++) {
        const i = mid + row * samples + col
        if (i < 0 || i >= count) continue
        const dx = ((i % samples) - centre) * spacing - x,
          dz = (Math.floor(i / samples) - centre) * spacing - z
        const radius2 = ((dx * cs + dz * sn) / beam) ** 2 + ((dx * sn - dz * cs) / half) ** 2
        if (radius2 < 1) this.water[i] = draft * clamp((1 - radius2) * 2.3)
      }
    }
    let swept = 0
    for (let i = 0; i < count; i++) {
      const q = this.water[i] - this.occupied[i]
      this.change[i] = q
      swept += Math.max(0, q)
    }
    this.occupied.set(this.water)
    const portion = Math.min(0.24, 0.18 * this.energy)
    const jets = this.time < 0.19 ? Math.min(parcelLimit - this.spawned, Math.floor(swept * area * 350)) : 0
    if (jets > 0) {
      this.eject(x, z, swept * area * portion, jets)
      for (let i = 0; i < count; i++) if (this.change[i] > 0) this.change[i] *= 1 - portion
    }
  }
  private step() {
    this.time += dt
    this.displace()
    this.fly()
    const n = samples,
      h = this.height,
      v = this.velocity
    // Deep-water wave speed at one car length. Keep the Courant number
    // below 1/sqrt(2) on this two-dimensional grid.
    const c2 = (gravity * 2 * this.entry.half) / TAU
    const last = count - n - 1
    for (let i = n + 1; i < last; i++) {
      if (i % n === 0 || i % n === n - 1) continue
      const lap = h[i - 1] + h[i + 1] + h[i - n] + h[i + n] - 4 * h[i]
      v[i] = (v[i] + (dt * c2 * lap) / area) * 0.985 * this.sponge[i]
      const steep = Math.abs(h[i - 1] - h[i + 1]) + Math.abs(h[i - n] - h[i + n])
      const broken = Math.max(0, steep - 0.27) * Math.abs(v[i]) * 0.095
      const air = 6.4 * Math.abs(this.change[i]) + broken
      this.foam[i] = Math.min(1, this.foam[i] * 0.984 + air) * this.sponge[i]
    }
    for (let i = n + 1; i < last; i++) {
      // Smooth the swept volume over the four adjacent columns so that
      // the bow moving across cell boundaries doesn't leave grid lines.
      const q = this.change
      const swept = 0.5 * q[i] + 0.125 * (q[i - 1] + q[i + 1] + q[i + n] + q[i - n])
      h[i] = (h[i] + v[i] * dt + swept) * this.sponge[i]
    }
  }
  advance(age: number) {
    while (this.time + dt <= age + 1e-7 && this.time < wakeDuration) this.step()
  }
}
