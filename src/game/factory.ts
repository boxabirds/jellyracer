import type { Car } from './physics.ts'
import { clamp, distance, smooth } from './math.ts'
import { ObstacleField, hitCity, type Obstacle } from './collision.ts'
import { footprint } from './candy.ts'
import {
  arm,
  armWidth,
  bridge,
  coatTime,
  docked,
  dropAt,
  chutes,
  dispatch,
  domino,
  floorObstacles,
  floorY,
  gapRadius,
  resetAfter,
  shift,
  shuttles,
  stackContact,
  stacks,
  tippedAt,
  vats,
  workers,
  type Topple,
} from './works.ts'

export const floorField = new ObstacleField(floorObstacles)
// Route through the centre of a transfer span. A runner parked on an
// arm must still be reachable, even when the approach requires a jump.
class Aisles extends ObstacleField {
  override clear(x: number, z: number, radius: number) {
    for (const v of vats) {
      const dx = x - v.x,
        dz = z - v.z
      if (dx * dx + dz * dz < (v.r + radius) ** 2 && Math.abs(v.axis ? dx : dz) + radius > armWidth)
        return false
    }
    return super.clear(x, z, radius)
  }
}
export const chaseField = new Aisles(floorObstacles)
// Most of the shift is several aisles away. Reject entire walking and
// delivery paths before animating their exact pose for a physics step.
function nearPath(car: Car, p: { x: number; z: number; x1: number; z1: number }, radius: number) {
  return (
    car.x >= Math.min(p.x, p.x1) - radius &&
    car.x <= Math.max(p.x, p.x1) + radius &&
    car.z >= Math.min(p.z, p.z1) - radius &&
    car.z <= Math.max(p.z, p.z1) + radius
  )
}
type Strike = { at: number; x: number; z: number; vx: number; vz: number }
export class ProductionFloor {
  topples: Topple[] = []
  bumped = new Map<number, Strike>()
  private jammed = new WeakMap<Car, number>()
  private dipped = new WeakMap<Car, number>()
  private touched = new WeakMap<Car, number>()
  private fallen = stacks.map(() =>
    Array.from({ length: 4 }, (): Obstacle => ({ x: 0, z: 0, hw: 0.91, hd: 0.91, r: 0.32 })),
  )

  sync(events: Topple[], now: number) {
    // Retain an unacknowledged local strike for one round trip. The room
    // decides who reached each pallet first, including after a reconnect.
    this.topples = [
      ...events.filter((t) => now - t.at < resetAfter),
      ...this.topples.filter((t) => now - t.at < 0.45 && !events.some((e) => e.id === t.id)),
    ]
  }
  private splash(car: Car, dye: number, time: number) {
    if ((this.touched.get(car) ?? -10) + 3.25 > time) return
    this.touched.set(car, time)
    car.syrup = coatTime
    car.dye = dye
    car.gel.press(0, 0)
    car.heaveV = -1.35
  }
  private slow(car: Car, time: number, loss: number, side = 0) {
    if ((this.jammed.get(car) ?? -10) + 0.4 > time) return
    this.jammed.set(car, time)
    const speed = car.groundSpeed
    if (car.ride) {
      car.ride.v *= loss
      car.ride.du += side
      car.ride.pose(car)
    } else {
      car.vx = car.vx * loss + Math.cos(car.heading) * side
      car.vz = car.vz * loss + Math.sin(car.heading) * side
    }
    car.gel.hit(0, 1, 0, -1, Math.min(26, speed + 5))
    car.bounce = 1
  }
  private ballistic(car: Car, dt: number) {
    if (car.lift > 0 || car.liftSpeed > 0) {
      car.liftSpeed -= 18 * dt
      car.lift += car.liftSpeed * dt
      if (car.lift > 0) return true
      car.heaveV = -Math.min(2, Math.abs(car.liftSpeed) * 0.34)
      car.gel.press(0, 0)
      car.lift = car.liftSpeed = 0
    }
    return false
  }
  private crossing(car: Car, time: number, dt: number) {
    for (const v of vats) {
      const d = distance(car, v)
      if (d > v.r) continue
      const dx = car.x - v.x,
        dz = car.z - v.z
      const u = v.axis ? dz : dx
      const velocity = v.axis ? car.vz : car.vx
      const support = bridge(v, car, time)
      // A pneumatic kicker throws a fast car across the opening when
      // the transfer arm is away. Slower cars can wait for green.
      const speed = -Math.sign(u) * velocity
      if (
        support === 'apron' &&
        Math.abs(u) < gapRadius + 3.5 &&
        speed >= 18 &&
        (!docked(v, time) || !docked(v, time + 29 / speed))
      ) {
        // With g = 18, a flight of 32 m needs v_y = g * 16 / v_x.
        // A fixed minimum kick can launch a boosted car past the lift.
        car.liftSpeed = (18 * 16) / speed
        car.lift = 0.16
        car.gel.press(0, -0.7)
        return
      }
      if (support === 'arm' && !car.ride) {
        // Apply platform displacement, not a velocity accumulated every tick.
        const a = arm(v, time) - arm(v, time - dt)
        car.x += dx * (Math.cos(a) - 1) - dz * Math.sin(a)
        car.z += dz * (Math.cos(a) - 1) + dx * Math.sin(a)
        car.heading += a
      }
      if (support !== 'syrup' || time < (this.dipped.get(car) ?? 0)) return
      this.dipped.set(car, time + 1.3)
      this.splash(car, v.dye, time)
      this.slow(car, time, 0.43)
      if (car.ride) {
        // The recovery piston lifts a stalled racer onto the exit lip.
        car.ride.v = Math.max(car.ride.v, 24)
        car.ride.pose(car)
      } else {
        const nx = d > 0.001 ? dx / d : 1,
          nz = d > 0.001 ? dz / d : 0
        const push = Math.max(0, (v.r + 3 - d) / 1.1 - car.vx * nx - car.vz * nz)
        car.vx += nx * push
        car.vz += nz * push
      }
      car.lift = 0.05
      car.liftSpeed = 10.8
      return
    }
  }
  // All moving objects sample the match clock. Only a knock changes
  // persistent state, so a crate can block the same aisle on four screens.
  drive(car: Car, slot: number, time: number, dt: number) {
    const airborne = this.ballistic(car, dt)
    if (!footprint(car) || car.ride?.air || car.ride?.jump || (car.ride && car.ride.height > floorY + 0.36))
      return
    if (!airborne) this.crossing(car, time, dt)
    if (car.lift > 1.8) return
    const speed = car.groundSpeed
    const p = stackContact(car.x, car.z, car.heading, car.spec.half)
    if (p && speed > 2 && tippedAt(this.topples, p.id, time) < 0) {
      this.topples = this.topples.filter((t) => time - t.at < resetAfter && t.id !== p.id)
      this.topples.push({ id: p.id, by: slot, at: time })
      this.slow(car, time, 0.86)
      if (p.open) this.splash(car, p.dye, time)
    }
    for (const event of this.topples) {
      const age = time - event.at,
        stack = stacks[event.id]
      if (
        age < 0 ||
        age > resetAfter - 0.26 ||
        distance(stack, car) > 11 ||
        (event.by === slot && age < 0.76)
      )
        continue
      const fallen = this.fallen[stack.id]
      for (let i = 0; i < 4; i++) {
        const piece = domino(stack, i, age)
        // A tipping top crate can swing over a following bonnet before
        // it actually drops. Only create a contact at chassis height.
        fallen[i].x = piece.y < 2.25 + car.lift ? piece.x : Infinity
        fallen[i].z = piece.z
        if (piece.y < 3.15 && distance(car, piece) < 2.18 && age < 1.28) this.splash(car, stack.dye, time)
      }
      if (car.ride) {
        if (fallen.some((o) => distance(o, car) < 2.7)) this.slow(car, time, 0.55, car.ride.u > 0 ? -3 : 3)
      } else {
        const impact = hitCity(car, fallen, dt, false)
        if (impact > 3) this.slow(car, time, 0.75)
      }
    }
    for (const [i, line] of shuttles.entries()) {
      if (!nearPath(car, line, 4.15)) continue
      const cart = dispatch(line, i, time)
      if (distance(cart, car) > 4.15) continue
      const vx = Math.sin(cart.yaw),
        vz = Math.cos(cart.yaw)
      const dx = car.x - cart.x,
        dz = car.z - cart.z
      const side = dx * vz - dz * vx,
        along = dx * vx + dz * vz
      if (Math.abs(side) > 2.5 || Math.abs(along) > 3.7) continue
      const sign = Math.sign(side) || 1
      this.slow(car, time, 0.59, sign * 3.2)
      if (cart.loaded && along > 1.48 && speed > 5) this.splash(car, line.dye, time)
      if (!car.ride) {
        const push = Math.min(9 * dt, 2.5 - Math.abs(side)) * sign
        car.x += vz * push
        car.z -= vx * push
      }
    }
    if (speed >= 1.2)
      for (const [i, w] of workers.entries()) {
        if (!nearPath(car, w, 2.37)) continue
        const last = this.bumped.get(i)
        if (last && time - last.at < 1.65) continue
        const q = shift(w, i, time)
        if (distance(car, q) > 2.37) continue
        this.bumped.set(i, {
          at: time,
          x: q.x,
          z: q.z,
          vx: clamp(car.vx * 0.24, -9, 9),
          vz: clamp(car.vz * 0.24, -9, 9),
        })
        this.slow(car, time, 0.95)
        if (q.carrying) this.splash(car, shuttles[w.line].dye, time)
      }
    for (const chute of chutes) {
      if (distance(chute, car) > 3.34) continue
      const t = dropAt(chute, time).age
      if (t > 0.87 && t < 1.36) this.splash(car, chute.dye, time)
    }
  }
  worker(i: number, time: number) {
    const q = shift(workers[i], i, time),
      hit = this.bumped.get(i)
    const age = hit ? time - hit.at : Infinity
    let y = 0
    if (hit && age >= 0 && age < 1.65) {
      const t = smooth((age - 1) / 0.65)
      q.x = t * q.x + (1 - t) * (hit.x + hit.vx * Math.min(age, 0.86))
      q.z = t * q.z + (1 - t) * (hit.z + hit.vz * Math.min(age, 0.86))
      y = Math.abs(Math.sin(age * 4.3)) * 4 * Math.exp(-age * 1.9) * (1 - t)
      q.yaw += age * 6 * (1 - t)
      q.carrying = false
    }
    return { ...q, y, age }
  }
}
