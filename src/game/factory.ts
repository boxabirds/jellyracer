import type { Car } from './physics.ts'
import { distance, mix, smooth, TAU } from './math.ts'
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
const recovery = 1.65
type Strike = { at: number; x: number; z: number; dx: number; dz: number; side: number; flight: number }

// Deflect a soft hit around the bonnet. For a centred hit prefer the
// clearer aisle, and stop short of machinery on either side.
function rebound(car: Car, x: number, z: number, i: number, at: number): Strike {
  const speed = Math.hypot(car.vx, car.vz)
  const ux = speed ? car.vx / speed : Math.sin(car.heading)
  const uz = speed ? car.vz / speed : -Math.cos(car.heading)
  const offset = (z - car.z) * ux - (x - car.x) * uz
  const ahead = Math.min(5.8, 0.55 + 0.143 * speed)
  const across = Math.min(6.6, 2.4 + 0.11 * speed)
  const steps = Math.ceil(Math.hypot(ahead, across) / 0.35)
  function path(side: number) {
    const dx = ahead * ux - side * across * uz
    const dz = ahead * uz + side * across * ux
    let f = 0
    for (let k = 1; k <= steps; k++) {
      const s = k / steps
      if (!chaseField.clear(x + dx * s, z + dz * s, 1.06)) break
      f = s
    }
    return { dx: dx * f, dz: dz * f, side, f }
  }
  let turn = path(Math.sign(offset) || (i % 2 ? 1 : -1))
  if (turn.f < 0.7 && Math.abs(offset) < 0.7) {
    const other = path(-turn.side)
    if (other.f > turn.f) turn = other
  }
  return { at, x, z, dx: turn.dx, dz: turn.dz, side: turn.side, flight: Math.min(0.84, 0.49 + speed * 0.01) }
}
export class ProductionFloor {
  topples: Topple[] = []
  bumped = new Map<number, Strike>()
  private jammed = new WeakMap<Car, number>()
  private dipped = new WeakMap<Car, number>()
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
    // Give the driver time to see again before a second splash can land.
    if (car.syrup || time - car.syrupAt < coatTime + 1.25) return
    car.syrupAt = time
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
        if (last && time - last.at < recovery) continue
        const q = shift(w, i, time)
        if (distance(car, q) > 2.37) continue
        this.bumped.set(i, rebound(car, q.x, q.z, i, time))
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
    let y = 0,
      lean = 0,
      compression = 0
    if (hit && age >= 0 && age < recovery) {
      const settle = smooth((age - 0.82) / (recovery - 0.82))
      const travel = 1 - Math.exp(-3.8 * age)
      q.x = mix(hit.x + hit.dx * travel, q.x, settle)
      q.z = mix(hit.z + hit.dz * travel, q.z, settle)
      // Two ballistic arcs and a damped squash at each contact.
      const dt = age - hit.flight
      y = 13 * (dt < 0 ? -dt * age : dt * Math.max(0, 0.45 * hit.flight - dt))
      const squash = (t: number) => -0.25 * Math.sin(24 * t) * Math.exp(-8 * t)
      compression = (squash(age) + (dt > 0 ? squash(dt) * 0.7 : 0)) * (1 - settle)
      lean = hit.side * 0.55 * Math.sin(age * 6.5) * (1 - settle)
      q.yaw += hit.side * TAU * smooth(age / hit.flight)
      q.carrying = false
    }
    return { ...q, y, age, lean, compression }
  }
}
