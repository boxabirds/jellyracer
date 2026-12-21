import { cars } from './cars.ts'
import { grid, Pilot, Progress, type Circuit, type RacingLine } from './circuit.ts'
import { clamp, distance, smooth } from './math.ts'
import { brakeToStop, Car, neutral } from './physics.ts'
import { Nitro } from './nitro.ts'
import { maxCharges, slickLength, slickWidth, spent, type Pickup } from './pickups.ts'
import type { PowerField } from './powers.ts'
import { gridLanes } from '../net/protocol.ts'

// Each column is Cruise, Sport, Pro. These are driving targets. The cars
// still have to find grip and brake, steer and accelerate to reach them.
export const rivals = [
  {
    name: 'Mochi',
    color: '#52f4df',
    shape: 'bunny',
    trait: 'Corner specialist',
    description: 'Brakes early and saves glue for tight turns.',
    car: 1,
    launch: [0.69, 0.39, 0.19],
    pedal: [0.69, 0.87, 1],
    straight: [0.575, 0.75, 0.93],
    corner: [0.684, 0.864, 1.04],
    braking: [6.1, 7.55, 8.32],
  },
  {
    name: 'Tora',
    color: '#ffbc42',
    shape: 'tiger',
    trait: 'Sprinter',
    description: 'Quick off the line. Uses nitro on clear straights.',
    car: 2,
    launch: [0.34, 0.18, 0.06],
    pedal: [0.81, 0.96, 1],
    straight: [0.737, 0.934, 1.123],
    corner: [0.564, 0.722, 0.918],
    braking: [6.43, 7.95, 8.84],
  },
  {
    name: 'Sumi',
    color: '#c69aff',
    shape: 'cat',
    trait: 'Tactician',
    description: 'Hunts for bottles, saves long boosts and drops oil on Pro.',
    car: 3,
    launch: [1.02, 0.59, 0.28],
    pedal: [0.71, 0.92, 1],
    straight: [0.679, 0.891, 1.066],
    corner: [0.63, 0.843, 1.034],
    braking: [6.45, 7.9, 8.62],
  },
] as const
export type Profile = (typeof rivals)[number]

export type Driver = { slot: number; car: Car; lap: Progress }

export function compareLaps(a: Progress, b: Progress) {
  if (a.finish || b.finish) return (a.finish || Infinity) - (b.finish || Infinity)
  return b.passed - a.passed || b.s - a.s
}

// All four car models appear once. When a driver picks a rival's usual
// car, that rival takes the spare Sakura instead.
export const modelFor = (profile: Profile, player: number) => cars[player === profile.car ? 0 : profile.car]

export class Rival implements Driver, RacingLine {
  readonly slot: number
  readonly profile: Profile
  readonly pilot: Pilot
  readonly car: Car
  readonly lap: Progress
  readonly nitro = new Nitro()
  straight = 0
  line = 0
  braking = 0
  evading = false
  stuck = 0
  retired = 0
  private bottle?: Pickup
  private scanAt = 0

  constructor(index: number, circuit: Circuit, laps: number, player: number) {
    this.slot = index + 1
    this.profile = rivals[index]
    this.pilot = new Pilot(circuit)
    this.car = new Car(modelFor(this.profile, player)).place(gridLanes[this.slot], grid.z, 0)
    this.lap = new Progress(circuit, laps)
  }

  // Find the car to pass and the car bearing down on us separately. A
  // pursuer on a lower deck of the spiral cannot trigger a counterattack.
  private traffic(drivers: Car[]) {
    const car = this.car
    const sin = Math.sin(car.heading),
      cos = Math.cos(car.heading)
    let near: Car | null = null,
      behind = car,
      nearest = 80,
      tail = 80
    for (const other of drivers) {
      if (other === car || Math.abs(car.elevation - other.elevation) > 5) continue
      const dx = other.x - car.x,
        dz = other.z - car.z
      let ahead = dx * sin - dz * cos
      let side = dx * cos + dz * sin
      if (car.ride && other.ride) {
        ahead = other.ride.s - car.ride.s
        side = other.ride.u - car.ride.u
      }
      if (Math.abs(side) > 11) continue
      const risk = Math.abs(ahead) + Math.abs(side) * 1.8
      if (ahead >= -6 && risk < nearest) {
        nearest = risk
        near = other
      }
      if (ahead < 0 && Math.abs(side) < 3.3 && -ahead < tail) {
        tail = -ahead
        behind = other
      }
    }
    return { near, behind }
  }
  private seekBottle(field: PowerField, time: number) {
    const { car, lap } = this
    const { kit } = field.rival(car)
    if (time >= this.scanAt) {
      this.scanAt = time + 0.15
      this.bottle = field.items.find(
        (p) =>
          p.s > lap.s &&
          p.s - lap.s < 60 &&
          p.deck === !!car.ride &&
          !spent(kit, p.id) &&
          kit.stock[p.kind] < maxCharges,
      )
    }
    const target = this.bottle
    if (!target || target.s <= lap.s || target.deck !== !!car.ride) return 0
    return target.u * smooth((62 - (target.s - lap.s)) / 28)
  }

  // Look down the current street. An oil patch on a different deck or
  // around a blind corner should not cause an evasive move.
  private avoidOil(field: PowerField, level: number) {
    const { car, lap } = this
    if (!level || car.ride || car.oil || !field.slicks.length) return
    const reach = clamp(car.speed * (level === 2 ? 2.2 : 1.45), 24, 74)
    let closest = reach
    let line: number | undefined
    for (const slick of field.slicks) {
      if (slick.owner === car || slick.s !== undefined) continue
      const dx = slick.x - car.x,
        dz = slick.z - car.z
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
      const near = lap.circuit.nearest(slick.x, slick.z)
      const dist = near.s - lap.s
      if (
        dist < -slickLength - car.spec.half ||
        dist > closest ||
        Math.cos(near.point.heading - car.heading) < 0.84 ||
        near.distance > 7
      )
        continue
      const offset =
        (slick.x - near.point.x) * Math.cos(near.point.heading) +
        (slick.z - near.point.z) * Math.sin(near.point.heading)
      const direction = Math.abs(offset) > 0.45 ? -Math.sign(offset) : lap.goal.turn || 1
      line = clamp(offset + direction * (slickWidth + 2), -5.45, 5.45)
      closest = dist
    }
    return line
  }

  controls(drivers: Car[], field: PowerField, level: number, wet: number, time: number, dt: number) {
    const { car, lap, profile, nitro } = this
    if (lap.finish) return brakeToStop(car)
    if (time < profile.launch[level]) return neutral()
    const { near, behind } = this.traffic(drivers)
    const sprint = profile.name === 'Tora'
    const tactical = profile.name === 'Sumi'
    const toGate = lap.goal.s - lap.s
    const onDeck = car.ride
    const bend = onDeck ? onDeck.point.sideBend : lap.circuit.sample(lap.s + 12).bend
    field.defend(car, behind, tactical ? level : sprint ? Math.min(level, 1) : 0)
    const { kit } = field.rival(car)
    if (level && kit.stock[0] && car.speed > 12 && !car.glued) {
      const approaching = onDeck ? Math.abs(bend) > 0.017 : lap.goal.turn && toGate < 48 && toGate > 18
      if (approaching && (!sprint || level === 2)) field.use(car, 0, kit)
    }
    // Use the production tank and recharge cycle. Avoid boosting onto a
    // stunt, into a traffic jam or too close to the next braking zone.
    const visibility = field.visibility(car)
    const dodge = visibility === 1 ? this.avoidOil(field, level) : undefined
    // Sumi saves the Boba's 7.5-second tank for a straight long enough
    // to plan a pass at 64 m/s. Tora prefers shorter, clear sprints.
    const longRun = tactical && car.spec.id === 'boba' && toGate > 64 * car.spec.nitro.duration
    const clear = !near || (longRun && distance(car, near) > 23)
    if (
      (sprint || longRun) &&
      dodge === undefined &&
      level > 0 &&
      nitro.ready &&
      clear &&
      !onDeck &&
      !bend &&
      !car.oil &&
      car.speed > 7 &&
      car.speed < (tactical ? 24 : 29) &&
      toGate > (level === 2 ? 250 : 314) &&
      (!lap.circuit.track || lap.s > lap.circuit.track.exit)
    )
      nitro.fire(car)
    nitro.tick(car, dt)
    const boostTarget = tactical ? 1.68 : 1.18
    this.straight = profile.straight[level] * visibility * (car.nitro > 0 ? boostTarget : 1)
    this.braking = profile.braking[level]
    const gridLine = gridLanes[this.slot] * smooth((56 - lap.s) / 38)
    this.line =
      lap.round === 1 && lap.s < 56 ? gridLine : tactical && !bend ? this.seekBottle(field, time) : 0
    let corner = profile.corner[level] * visibility
    this.evading = dodge !== undefined
    if (dodge !== undefined) {
      this.line = dodge
      this.straight = Math.min(this.straight, 0.52)
      corner *= 0.83
    } else if (car.oil && !onDeck) {
      this.straight = 0.25
      corner *= 0.6
    }
    const input = this.pilot.drive(car, near, wet, corner, dt, this)
    // Keep enough launch speed for jumps and inversions on every setting.
    if (!onDeck && (!lap.circuit.track || lap.s > lap.circuit.track.exit || lap.s < 95))
      input.gas *= profile.pedal[level]
    return input
  }
  recover(dt: number, time: number) {
    const { car, lap, pilot } = this
    if (car.ride || lap.finish) return
    const trouble = lap.off > 14 || lap.missed || (Math.abs(car.speed) < 1.75 && time > 2)
    this.stuck = trouble ? clamp(this.stuck + dt, 0, 4) : 0
    if (this.stuck > 3.5) {
      lap.restore(car)
      this.nitro.interrupt(car)
      this.stuck = pilot.stuck = pilot.backing = 0
    }
  }
}
