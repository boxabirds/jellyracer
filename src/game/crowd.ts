import { blocks, inlet, type ObstacleField } from './collision.ts'
import { lanesX, lanesZ, surface, LIMIT_X, LIMIT_Z, northPier } from './map.ts'
import { arcade } from './mall.ts'
import { clamp, damp, mod, random, smooth } from './math.ts'
import type { Car } from './physics.ts'

// Pedestrian routes follow the four pavements of each block, plus two
// crosswalks at every junction. People return to their walk after landing.
export type Person = {
  x: number
  z: number
  y: number
  yaw: number
  originX: number
  originZ: number
  dirX: number
  dirZ: number
  distance: number
  phase: number
  pace: number
  scale: number
  kind: number
  tone: number
  stride: number
  lean: number
  compression: number
  spring: number
  spin: number
  vx: number
  vy: number
  vz: number
  bouncing: number
  cooldown: number
  avoidX: number
  avoidZ: number
  tower?: Person[]
  carrier?: Person
  tier?: number
  lift?: number
  look?: number
}

function makePeople(mall: boolean) {
  const random01 = random(79515),
    people: Person[] = []
  function route(
    x: number,
    z: number,
    horizontal: boolean,
    distance: number,
    offset = random01() * 2,
    kind = people.length % 4,
    pace = 0.86 + random01() * 0.91,
  ) {
    const dirX = +horizontal,
      dirZ = 1 - dirX
    const f = offset > 1 ? 2 - offset : offset
    people.push({
      x: x + dirX * f * distance,
      z: z + dirZ * f * distance,
      y: 0,
      yaw: 0,
      originX: x,
      originZ: z,
      dirX,
      dirZ,
      distance,
      phase: offset * distance,
      pace,
      kind,
      scale: 0.88 + random01() * 0.476,
      tone: Math.floor(random01() * 8),
      stride: 0,
      lean: 0,
      compression: 0,
      spring: 0,
      spin: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      bouncing: 0,
      cooldown: 0,
      avoidX: 0,
      avoidZ: 0,
    })
  }
  for (const b of blocks)
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        route(b.x + s * (46.52 + random01() * 0.862), b.z - 42, false, 84)
        route(b.x - 42, b.z + s * (46.52 + random01() * 0.862), true, 84)
      }
  for (const x of lanesX)
    for (const z of lanesZ) {
      if ((x !== 0 || z !== -60) && z < LIMIT_Z) route(x - 13.47, z + 13.13, true, 26.94)
      if (x < LIMIT_X) route(x + 13.57, z - 13.52, false, 27.04)
      if (random01() < 0.76 && z > -LIMIT_Z) route(x - 13.17, z - 13.556, true, 26.34)
      if (random01() < 0.52 && x > -LIMIT_X) route(x - 13.83, z - 13.279, false, 26.558)
    }
  route(-13.5, -46.27, true, 27, 0.318, 1, 1.19)
  route(-13.5, -46.36, true, 27, 1.332, 0, 1.53)
  route(-13.5, -44.68, true, 27, 0.195, 2, 1.47)
  // Two locals periodically come over to see the cars on display.
  route(-12.5, 1, true, 7.6, 0.78, 0, 0.634)
  route(6.3, -2, true, 6.5, 1.89, 3, 0.713)
  const fashion = random(4908)
  for (const walker of people) {
    walker.yaw = Math.atan2(walker.dirX, walker.dirZ)
    const x = walker.originX + walker.dirX * walker.distance * 0.5
    const chance = fashion()
    if (chance < (x < -146 ? 0.47 : 0.091)) {
      walker.kind = 4
      walker.tone = fashion() < 0.72 ? 5 : 2
    } else if (chance > (x > 146 ? 0.53 : 0.88)) {
      walker.kind = 5
      walker.tone = fashion() < 0.61 ? 1 : 7
    }
  }
  if (mall) {
    // Stagger the crossings. Each wave leaves room for at least one
    // passing lane. The whole tower has to fit beneath the sky bridges.
    function wave(cx: number, cz: number, heading: number, side: number, height: number, travel: number) {
      const across = Math.abs(Math.cos(heading)) > 0.5
      const dist = 1.6 + random01() * 2.5
      const dx = across ? 1 : 0
      const dz = 1 - dx
      const x = cx + Math.cos(heading) * side - dx * dist * 0.5
      const z = cz + Math.sin(heading) * side - dz * dist * 0.5
      const phase = random01() * 2
      const tower: Person[] = []
      const tint = Math.floor(random01() * 8)
      for (let j = 0; j < height; j++) {
        route(x, z, across, dist, phase, Math.floor(random01() * 6), travel)
        const p = people.at(-1)!
        p.scale = 1.26 - 0.095 * j
        p.tone = (tint + 3 * j) % 8
        p.yaw = p.look = -heading
        p.tier = j
        p.lift = 1
        if (j === 0) p.tower = tower
        else p.carrier = tower[j - 1]
        tower.push(p)
      }
    }
    function aisle(x: number, z: number, heading: number, rows: number[], pattern: number) {
      for (const [i, along] of rows.entries()) {
        const dir = (i + pattern) % 2 ? -1 : 1
        const cx = x + Math.sin(heading) * along,
          cz = z - Math.cos(heading) * along
        wave(cx, cz, heading, dir * 2.15, 3 + (i % 2), 0.53 + random01() * 0.85)
        wave(cx, cz, heading, dir * 6.7, 2 + ((i + 1) % 2), 0.79 + random01() * 0.52)
        if (i % 3 === 0) wave(cx, cz, heading, -dir * 7.42, 2, 0.93)
      }
    }
    const { west, middle, east, front, north, cross } = arcade
    aisle(west, front, 0, [27, 63, 119, 163], 1)
    aisle(west, north, Math.PI / 2, [53, 92, 144, 190], 0)
    aisle(east, north, Math.PI, [48, 80], 1)
    aisle(east, cross, -Math.PI / 2, [42, 76], 0)
    aisle(middle, cross, Math.PI, [40, 74], 0)
  }
  return people
}

export class Crowd {
  all: Person[]
  mall: boolean
  constructor(mall = false) {
    this.mall = mall
    this.all = makePeople(mall)
  }
  active: Person[] = []
  private close: Person[] = []
  time = 0
  tick(
    dt: number,
    player: Car,
    rival: Car,
    drive: boolean,
    onBump: (p: Person) => void,
    obstacles?: ObstacleField,
    drivers: readonly Car[] = [player, rival],
  ) {
    this.time += dt
    this.active.length = this.close.length = 0
    const relax = Math.exp(-dt * 3.21)
    const slow = drivers.filter((car) => Math.abs(car.vx) + Math.abs(car.vz) < 2.3)
    for (const p of this.all) {
      const near =
        Math.abs(p.originX - player.x) < 151 + p.dirX * p.distance &&
        Math.abs(p.originZ - player.z) < 151 + p.dirZ * p.distance
      let nearCar = false
      for (const car of drivers) {
        if (car === player || car.ride) continue
        if (
          Math.abs(p.originX - car.x) < 8 + p.dirX * p.distance &&
          Math.abs(p.originZ - car.z) < 8 + p.dirZ * p.distance
        ) {
          nearCar = true
          break
        }
      }
      if (!near && !nearCar && !p.bouncing) continue
      const arc = mod(this.time * p.pace + p.phase, 2 * p.distance)
      const along = arc < p.distance ? arc : 2 * p.distance - arc
      const turn = arc < p.distance ? 1 : -1
      const x = p.originX + p.dirX * along,
        z = p.originZ + p.dirZ * along
      p.cooldown = Math.max(0, p.cooldown - dt)
      p.stride = (this.time * p.pace + p.phase) * 5.964
      const facing = Math.atan2(turn * p.dirX, turn * p.dirZ)
      const dx = player.x - x,
        dz = player.z - z
      const greeting = !drive && dx * dx + dz * dz < 595
      const aim = p.look ?? (greeting ? Math.atan2(dx, dz) : facing)
      if (p.carrier && !p.bouncing) {
        const below = p.carrier
        const lift = (p.lift = clamp((p.lift ?? 0) + dt * 2.3))
        const wobble = Math.sin(p.stride * 0.48 - p.tier! * 0.68)
        const tilt = 0.087 * wobble - below.lean * 0.42
        p.x = damp(p.x, below.x + Math.cos(aim) * tilt, lift < 1 ? 6 : 22, dt)
        p.z = damp(p.z, below.z - Math.sin(aim) * tilt, lift < 1 ? 6 : 22, dt)
        p.y =
          (below.y + below.scale * (1.32 + below.compression + 0.034 * Math.sin(p.stride * 2))) * smooth(lift)
        p.lean = tilt
        p.yaw = aim + 0.26 * wobble
        p.compression = 0.03 * Math.sin(p.stride)
        if (near && dx * dx + dz * dz < 113 * 113) this.active.push(p)
        continue
      }
      if (!p.bouncing) {
        p.avoidX *= relax
        p.avoidZ *= relax
        for (const car of slow)
          if (Math.abs(car.x - x) < 7 && Math.abs(car.z - z) < 7) sidestep(p, car, x, z, 1 - relax)
        p.x = x + p.avoidX
        p.z = z + p.avoidZ
        p.y = surface(p.x, p.z) + Math.abs(Math.sin(p.stride)) * 0.068
        p.yaw += Math.atan2(Math.sin(aim - p.yaw), Math.cos(aim - p.yaw)) * Math.min(1, dt * 7)
        p.lean = Math.sin(p.stride) * 0.067
      } else {
        p.vy -= 14.6 * dt
        p.y += p.vy * dt
        p.x += p.vx * dt
        p.z += p.vz * dt
        const ground = surface(p.x, p.z)
        if (p.y < ground) {
          p.y = ground
          if (p.vy < -0.91) {
            p.spring -= Math.min(7, -p.vy * 0.693)
            p.vy *= -0.547
          } else p.vy = 0
          p.spin *= 0.79
        }
        p.yaw += p.spin * dt
        p.lean = damp(p.lean, p.vy * 0.081, 10, dt)
        p.bouncing = Math.max(0.001, p.bouncing - dt)
        if (p.bouncing < 0.15) {
          p.vx = damp(p.vx, (x - p.x) * 2.92, 6, dt)
          p.vz = damp(p.vz, (z - p.z) * 2.92, 6, dt)
          if (Math.hypot(x - p.x, z - p.z) < 0.86 && p.y < 0.21) {
            p.bouncing = 0
            p.avoidX = p.x - x
            p.avoidZ = p.z - z
            p.vx = p.vz = p.vy = 0
          }
        } else {
          p.vx *= Math.exp(-dt * 2.83)
          p.vz *= Math.exp(-dt * 2.83)
        }
      }
      if (p.compression || p.spring) {
        p.spring += (-194 * p.compression - p.spring * 6.64) * dt
        p.compression = clamp(p.compression + p.spring * dt, -0.514, 0.449)
      }
      if (
        p.bouncing ||
        dx * dx + dz * dz < 55 * 55 ||
        (nearCar && drivers.some((car) => Math.abs(car.x - p.x) < 13 && Math.abs(car.z - p.z) < 13))
      ) {
        for (const q of this.close) separate(p, q)
        this.close.push(p)
      }
      if (near && dx * dx + dz * dz < 113 * 113) this.active.push(p)
    }
    for (const p of this.close) {
      constrain(p, obstacles)
      if (drive && p.cooldown === 0 && p.y < 1.32) {
        for (const car of drivers) {
          if (!car.ride && touch(p, car)) {
            if (car === player) onBump(p)
            break
          }
        }
      }
    }
  }
}

// Project the car onto the path, and start walking around its nearer end
// a few paces in advance. Choosing a side from the undisturbed path avoids
// flipping sides mid-step when pushed by another walker.
function sidestep(p: Person, car: Car, x: number, z: number, blend: number) {
  const a = Math.abs(Math.cos(car.heading)),
    b = Math.abs(Math.sin(car.heading))
  const width = p.dirX ? b : a,
    length = p.dirX ? a : b
  const across = p.dirX ? z - car.z : x - car.x,
    along = p.dirX ? x - car.x : z - car.z
  const clearance = p.scale * 0.63 + 0.31
  const halfAcross = width * 0.9 + length * (car.spec.half - 0.19) + clearance
  if (Math.abs(across) >= halfAcross) return
  const halfAlong = length * 0.9 + width * (car.spec.half - 0.19) + clearance
  const move = smooth(1 - (Math.abs(along) - halfAlong - 0.35) / 2.9)
  const shift = (Math.sign(across || 1) * halfAcross - across) * move * blend
  p.avoidX += p.dirZ * shift
  p.avoidZ += p.dirX * shift
}

function nudge(p: Person, x: number, z: number) {
  p.x += x
  p.z += z
  if (!p.bouncing) {
    p.avoidX += x
    p.avoidZ += z
  }
}

// Step aside on parallel walks, with enough give to squeeze past on a
// narrow pavement. Airborne neighbours can sail over each other.
function separate(p: Person, q: Person) {
  const x = p.x - q.x,
    z = p.z - q.z
  if (Math.abs(x) > 2 || Math.abs(z) > 2 || Math.abs(p.y - q.y) > 1.15) return
  const radius = 0.637 * (p.scale + q.scale)
  const dsq = x * x + z * z
  if (dsq >= radius * radius) return
  const d = Math.sqrt(dsq)
  let nx = x / Math.max(0.001, d),
    nz = z / Math.max(0.001, d)
  if (p.dirX === q.dirX && !p.bouncing && !q.bouncing) {
    nx = p.dirZ * Math.sign(x || 1)
    nz = p.dirX * Math.sign(z || 1)
  } else if (!d) nx = 1
  const push = (radius - d) * 0.302
  nudge(p, nx * push, nz * push)
  nudge(q, -nx * push, -nz * push)
  const closing = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz
  if (closing > 1) {
    if (p.bouncing) {
      p.vx += nx * closing * 0.89
      p.vz += nz * closing * 0.89
    }
    if (q.bouncing) {
      q.vx -= nx * closing * 0.89
      q.vz -= nz * closing * 0.89
    }
    p.spring -= Math.min(2, closing * 0.21)
    q.spring -= Math.min(2, closing * 0.21)
  }
}

const water = [inlet]
function constrain(p: Person, obstacles?: ObstacleField) {
  const radius = p.scale * 0.525
  const limitX = LIMIT_X + 13.08 - radius,
    limitZ = (p.z < 0 ? -northPier.north : LIMIT_Z) + 13.08 - radius
  if (Math.abs(p.x) > limitX) {
    const sign = Math.sign(p.x)
    nudge(p, limitX * sign - p.x, 0)
    p.vx = -sign * Math.abs(p.vx) * 0.58
  }
  if (Math.abs(p.z) > limitZ) {
    const sign = Math.sign(p.z)
    nudge(p, 0, limitZ * sign - p.z)
    p.vz = -sign * Math.abs(p.vz) * 0.58
  }
  for (const b of obstacles?.near(p.x, p.z) ?? water) {
    const x = p.x - b.x,
      z = p.z - b.z
    if (Math.abs(x) > b.hw + radius || Math.abs(z) > b.hd + radius) continue
    const dx = x - clamp(x, b.r - b.hw, b.hw - b.r),
      dz = z - clamp(z, b.r - b.hd, b.hd - b.r)
    const d = Math.hypot(dx, dz)
    if (d >= b.r + radius) continue
    let nx = 0,
      nz = 0,
      depth = b.r + radius - d
    if (d > 0.0001) {
      nx = dx / d
      nz = dz / d
    } else if (b.hw - Math.abs(x) < b.hd - Math.abs(z)) {
      nx = Math.sign(x || 1)
      depth = b.hw + radius - Math.abs(x)
    } else {
      nz = Math.sign(z || 1)
      depth = b.hd + radius - Math.abs(z)
    }
    nudge(p, depth * nx, depth * nz)
    const speed = -nx * p.vx - nz * p.vz
    if (speed > 0) {
      p.vx += nx * speed * 1.56
      p.vz += nz * speed * 1.56
      if (speed > 2) {
        p.spring -= Math.min(6, speed * 0.61)
        b.flex?.kick(nx, nz, speed * 0.261)
      }
    }
  }
}

export function touch(p: Person, car: Car) {
  const dx = p.x - car.x,
    dz = p.z - car.z
  if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false
  const s = Math.sin(car.heading),
    c = Math.cos(car.heading)
  const x = dx * c + dz * s,
    z = dz * c - dx * s
  let ax = x - clamp(x, -0.904, 0.904),
    az = z - clamp(z, 0.19 - car.spec.half, car.spec.half - 0.19)
  const d = Math.hypot(ax, az)
  if (d > p.scale * 0.61 + 0.18) return false
  if (d < 0.001) {
    ax = x < 0 ? -1 : 1
    az = 0
  }
  const n = Math.hypot(ax, az)
  const nx = (ax * c - az * s) / n,
    nz = (ax * s + az * c) / n
  const closing = (car.vx - p.vx) * nx + (car.vz - p.vz) * nz
  if (closing < 1.25 || car.vx * car.vx + car.vz * car.vz < 2.25) {
    const overlap = p.scale * 0.61 + 0.18 - d
    nudge(p, nx * overlap, nz * overlap)
    if (p.bouncing && closing > 0) {
      p.vx += nx * closing * 1.45
      p.vz += nz * closing * 1.45
      p.spring -= Math.min(4, closing * 0.4)
    }
    return false
  }
  const speed = Math.min(closing, 28)
  p.vx = nx * (5 + speed * 0.54) + car.vx * 0.108
  p.vz = nz * (5 + speed * 0.54) + car.vz * 0.108
  p.vy = 5 + speed * 0.229
  p.spin = Math.sign(x || 1) * Math.min(13, speed * 0.6 + 2.7)
  p.spring = -7.7 - speed * 0.24
  p.bouncing = 1.39 + speed * 0.037
  p.cooldown = 0.965
  if (p.tower && !p.tower[1].bouncing && p.tower[1].lift === 1) {
    const count = p.tower.length
    // Knock each passenger loose with a different lateral impulse. They
    // become ordinary bouncy bodies until they can climb back into place.
    for (let i = 1; i < count; i++) {
      const q = p.tower[i]
      const side = (i % 2 ? 1 : -1) * (3.8 + 1.5 * i)
      q.vx = p.vx * (1 - 0.14 * i) + c * side
      q.vz = p.vz * (1 - 0.14 * i) + s * side
      q.vy = 4.5 + speed * 0.117 + i * 0.37
      q.spring = -4.2
      q.spin = side * 1.33
      q.bouncing = p.bouncing + i * 0.31
      q.cooldown = 0.77
      q.lift = 0
    }
    const shove = Math.sign(x || 1) * speed * 0.018 * count
    const drag = 0.042 * count
    car.vx = car.vx * (1 - drag) - shove * c
    car.vz = car.vz * (1 - drag) - shove * s
    car.yaw -= shove * 0.124
  }
  car.vx -= nx * speed * 0.035
  car.vz -= nz * speed * 0.035
  car.impact(-nx, -nz, Math.min(14, speed * 0.694 + 3), -z + az)
  return true
}
