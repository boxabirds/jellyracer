import { plazas, plazaAt } from './places.ts'
import { STEP, type Car } from './physics.ts'
import { clamp } from './math.ts'
import { BLOCK, LIMIT_X, LIMIT_Z, northPier } from './map.ts'
export type Obstacle = { x: number; z: number; hw: number; hd: number; r: number; flex?: Bend }

// The base is fixed in the pavement. Two damped bending modes for the top
// receive the same normal impulse as the car, in the opposite direction.
export class Bend {
  x = 0
  z = 0
  vx = 0
  vz = 0
  readonly frequency: number
  constructor(frequency: number) {
    this.frequency = frequency
  }
  kick(nx: number, nz: number, speed: number) {
    const force = Math.min(4.1, speed * 0.21)
    this.vx = clamp(this.vx - nx * force, -4.1, 4.1)
    this.vz = clamp(this.vz - nz * force, -4.1, 4.1)
  }
  step(dt: number) {
    if (dt === 0 || !(this.x || this.z || this.vx || this.vz)) return
    const w = this.frequency,
      loss = 0.214 * w
    const c = Math.cos(dt * w),
      s = Math.sin(dt * w) / w
    const decay = Math.exp(-loss * dt)
    const dx = this.vx + this.x * loss,
      dz = this.vz + this.z * loss
    const x = (this.x * c + dx * s) * decay,
      z = (this.z * c + dz * s) * decay
    this.vx = (dx * c - this.x * w * w * s) * decay - loss * x
    this.vz = (dz * c - this.z * w * w * s) * decay - loss * z
    this.x = x
    this.z = z
    if (Math.abs(x) + Math.abs(z) + Math.abs(this.vx) + Math.abs(this.vz) < 0.0008)
      this.x = this.z = this.vx = this.vz = 0
  }
}
export const blocks: Obstacle[] = []
for (let x = -300; x <= 300; x += BLOCK)
  for (let z = -360; z <= 360; z += BLOCK) {
    if (!plazaAt(x, z)) blocks.push({ x, z, hw: 44.3, hd: 44.3, r: 4 })
  }

// The new shop islands use the normal block clearance. The inside corner
// of the L-shaped waterfront is solid on both faces. A car can slide along
// either wall without snapping between two different north limits.
const shore = northPier.east + 13.17
const bayWidth = LIMIT_X + 22 - shore
export const inlet: Obstacle = {
  x: shore + bayWidth / 2,
  z: -LIMIT_Z - 13.17 - BLOCK,
  hw: bayWidth / 2,
  hd: BLOCK,
  r: 0.42,
}
const solids: Obstacle[] = [
  ...blocks,
  ...northPier.lanes.slice(1).map((x) => ({
    x: x - BLOCK / 2,
    z: northPier.north + BLOCK / 2,
    hw: 44.3,
    hd: 44.3,
    r: 4,
  })),
  inlet,
]
export const foundations: Obstacle[] = [
  ...solids,
  ...plazas.map(({ x, z, radius }) => ({ x, z, r: radius, hw: radius, hd: radius })),
]

// Include the widest navigation clearance so a query near the boundary
// of a cell sees the same obstacles on either side. Contact only needs 3 m.
const queryRadius = 5
export class ObstacleField {
  private buckets = new Map<number, Obstacle[]>()
  readonly objects: Obstacle[]
  constructor(obstacles: Obstacle[]) {
    this.objects = obstacles
    for (const obstacle of obstacles) {
      const { x, z, hw, hd } = obstacle
      for (let i = Math.floor((x - hw - queryRadius) / 24); i <= Math.floor((x + hw + queryRadius) / 24); i++)
        for (
          let j = Math.floor((z - hd - queryRadius) / 24);
          j <= Math.floor((z + hd + queryRadius) / 24);
          j++
        ) {
          const key = i + j * 1024,
            cell = this.buckets.get(key)
          if (cell) cell.push(obstacle)
          else this.buckets.set(key, [obstacle])
        }
    }
  }
  clear(x: number, z: number, radius: number) {
    for (const b of this.near(x, z)) {
      const dx = Math.max(0, Math.abs(x - b.x) - b.hw + b.r)
      const dz = Math.max(0, Math.abs(z - b.z) - b.hd + b.r)
      if (dx * dx + dz * dz < (b.r + radius) ** 2) return false
    }
    return true
  }
  near(x: number, z: number) {
    return this.buckets.get(Math.floor(x / 24) + Math.floor(z / 24) * 1024) ?? empty
  }
}
const empty: Obstacle[] = []
const perimeter = [{}, {}, {}, {}]
export function hitCity(
  car: Car,
  objects: Obstacle[] | ObstacleField = foundations,
  dt = STEP,
  perimeterWalls = true,
) {
  const c = Math.cos(car.heading),
    s = Math.sin(car.heading)
  let impact = 0
  function resolve(other: object, nx: number, nz: number, d: number, offset: number, flex?: Bend) {
    const arm = (c * nx + s * nz) * offset
    const closing = -(nx * car.vx + nz * car.vz + car.yaw * arm)
    const patch = car.gel.compress(other, d, closing, dt)
    car.x += nx * patch.push
    car.z += nz * patch.push
    const impulse = patch.speed / (1 + arm * arm * 0.29)
    car.vx += nx * impulse
    car.vz += nz * impulse
    car.yaw += clamp(arm * impulse * 0.29, -1.5, 1.5)
    if (patch.impact > 0) {
      impact = Math.max(impact, closing)
      car.impact(nx, nz, closing, offset)
      flex?.kick(nx, nz, closing)
    }
  }
  const span = car.spec.half - 1
  for (const o of objects instanceof ObstacleField ? objects.near(car.x, car.z) : objects) {
    if (Math.abs(car.x - o.x) > o.hw + 3 || Math.abs(car.z - o.z) > o.hd + 3) continue
    // Three circles approximate the oriented body. Resolve the deepest
    // patch once so sliding along a flat wall does not triple its stiffness.
    let nx = 0,
      nz = 0,
      depth = 0,
      lever = 0
    for (const offset of [0, span, -span]) {
      const x = car.x + s * offset - o.x,
        z = car.z - c * offset - o.z
      const dx = x - clamp(x, o.r - o.hw, o.hw - o.r),
        dz = z - clamp(z, o.r - o.hd, o.hd - o.r)
      const distance = Math.hypot(dx, dz)
      if (distance >= o.r + 1.03 - depth) continue
      lever = offset
      if (distance > 0.00001) {
        nx = dx / distance
        nz = dz / distance
        depth = o.r + 1.03 - distance
      } else if (o.hw - Math.abs(x) < o.hd - Math.abs(z)) {
        nx = Math.sign(x || 1)
        nz = 0
        depth = o.hw + 1.03 - Math.abs(x)
      } else {
        nz = Math.sign(z || 1)
        nx = 0
        depth = o.hd + 1.03 - Math.abs(z)
      }
    }
    if (depth > 0) resolve(o, nx, nz, depth, lever, o.flex)
  }
  if (!perimeterWalls) return impact
  const dx = Math.abs(car.x) - LIMIT_X - 12.14 + Math.abs(s) * span
  const dz = Math.max(northPier.north - car.z, car.z - LIMIT_Z) - 12.14 + Math.abs(c) * span
  if (dx > 0) resolve(perimeter[car.x < 0 ? 0 : 1], -Math.sign(car.x), 0, dx, Math.sign(car.x * s) * span)
  if (dz > 0) resolve(perimeter[car.z < 0 ? 2 : 3], 0, -Math.sign(car.z), dz, -Math.sign(car.z * c) * span)
  return impact
}

// An impulse at the deepest pair of contacts transfers momentum and produces
// yaw. Gel strain receives the same pair of equal and opposite impulses.
export function hitCars(a: Car, b: Car, dt = STEP) {
  if (Math.abs(a.x - b.x) > 5.7 || Math.abs(a.z - b.z) > 5.7) return 0
  let best = 2.095,
    nx = 0,
    nz = 0,
    oa = 0,
    ob = 0
  const sa = Math.sin(a.heading),
    sb = Math.sin(b.heading),
    ca = Math.cos(a.heading),
    cb = Math.cos(b.heading)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const x = i * (a.spec.half - 0.93),
        y = j * (b.spec.half - 0.93)
      const dx = a.x - b.x + sa * x - sb * y,
        dz = a.z - b.z - ca * x + cb * y
      const d = Math.hypot(dx, dz)
      if (d < best && d > 0.00001) {
        best = d
        nx = dx / d
        nz = dz / d
        oa = x
        ob = y
      }
    }
  if (!nx && !nz) return 0
  const massA = a.spec.mass,
    massB = b.spec.mass
  const alpha = massA / (massA + massB)
  const armA = (ca * nx + sa * nz) * oa,
    armB = (cb * nx + sb * nz) * ob
  const closing = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz + b.yaw * armB - a.yaw * armA
  const patch = a.gel.compress(b, 2.095 - best, closing, dt, true)
  a.x += (1 - alpha) * nx * patch.push
  a.z += (1 - alpha) * nz * patch.push
  b.x -= alpha * nx * patch.push
  b.z -= alpha * nz * patch.push
  const impulse = patch.speed / ((1 + armA * armA * 0.29) / massA + (1 + armB * armB * 0.29) / massB)
  a.vx += (nx * impulse) / massA
  a.vz += (nz * impulse) / massA
  b.vx -= (nx * impulse) / massB
  b.vz -= (nz * impulse) / massB
  a.yaw += clamp((armA * impulse * 0.29) / massA, -1.5, 1.5)
  b.yaw -= clamp((armB * impulse * 0.29) / massB, -1.5, 1.5)
  if (patch.impact > 0) {
    a.impact(nx, nz, closing, oa)
    b.impact(-nx, -nz, closing, ob)
  }
  return patch.impact
}

// Intersect a horizontal ray with the solid building footprints. The camera,
// HUD, and early audio reflections use the same city geometry as the cars.
export function wallDistance(x: number, z: number, dx: number, dz: number, limit: number, padding = 0) {
  const ix = 1 / (Math.abs(dx) < 1e-7 ? 1e-7 : dx)
  const iz = 1 / (Math.abs(dz) < 1e-7 ? 1e-7 : dz)
  for (const b of solids) {
    const w = b.hw + padding,
      d = b.hd + padding
    if (Math.abs(x - b.x) > w + limit || Math.abs(z - b.z) > d + limit) continue
    const left = (b.x - w - x) * ix,
      right = (b.x + w - x) * ix
    const top = (b.z - d - z) * iz,
      bottom = (b.z + d - z) * iz
    const front = Math.max(Math.min(left, right), Math.min(top, bottom))
    const back = Math.min(Math.max(left, right), Math.max(top, bottom))
    if (back > 0 && front <= back) limit = Math.min(limit, Math.max(0, front))
  }
  for (const place of plazas) {
    const px = place.x - x,
      pz = place.z - z
    const forward = px * dx + pz * dz
    if (forward <= 0) continue
    const radius = place.radius + padding
    const chord = radius * radius - (px * dz - pz * dx) ** 2
    if (chord > 0) limit = Math.min(limit, Math.max(0, forward - Math.sqrt(chord)))
  }
  return limit
}
