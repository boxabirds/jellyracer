import { cone, icePoint, inBlast } from './ice.ts'
import { railRisk, yard } from './railroad.ts'
import { cars } from './cars.ts'
import { Pilot, Progress, type Circuit, type RacingLine } from './circuit.ts'
import { clamp, distance, smooth } from './math.ts'
import { brakeToStop, Car, neutral } from './physics.ts'
import { Nitro } from './nitro.ts'
import { maxCharges, slickLength, slickWidth, spent, type Pickup } from './pickups.ts'
import type { PowerField } from './powers.ts'
import { gridLanes } from '../net/protocol.ts'

// Each column is Cruise, Sport, Pro. Launch is in seconds. Top is a fraction
// of the car's gearing target. Corner and deck scale the two grip models.
// Braking is planned deceleration in m/s². Only normal driver inputs move the car.
export const rivals = [
  {
    name: 'Mochi',
    color: '#52f4df',
    shape: 'bunny',
    trait: 'Corner specialist',
    description: 'Uses glue to carry speed through tight turns.',
    car: 1,
    launch: [0.75, 0.36, 0.08],
    pedal: [0.67, 0.88, 1],
    top: [0.65, 0.86, 1.025],
    corner: [0.77, 1.02, 2.125],
    deck: [0.64, 0.758, 1.034],
    braking: [5.97, 6.72, 10.48],
  },
  {
    name: 'Tora',
    color: '#ffbc42',
    shape: 'tiger',
    trait: 'Sprinter',
    description: 'Quick off the line. Uses nitro on clear straights.',
    car: 2,
    launch: [0.44, 0.18, 0.017],
    pedal: [0.72, 0.94, 1],
    top: [0.585, 0.84, 1.03],
    corner: [0.71, 0.96, 2.08],
    deck: [0.58, 0.708, 1.015],
    braking: [6.32, 7.03, 10.9],
  },
  {
    name: 'Sumi',
    color: '#c69aff',
    shape: 'cat',
    trait: 'Tactician',
    description: 'Hunts for bottles, saves long boosts and drops oil on Pro.',
    car: 3,
    launch: [1.02, 0.52, 0.133],
    pedal: [0.7, 0.91, 1],
    top: [0.74, 0.91, 1.08],
    corner: [0.765, 1.05, 2.11],
    deck: [0.63, 0.736, 1.027],
    braking: [6.13, 6.93, 10.78],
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
  topSpeed = 0
  stuck = 0
  retired = 0
  railTime = 0
  avoidTracks = false
  get outside() {
    if (this.car.ride?.track.railroad) {
      if (this.avoidTracks || this.profile.name === 'Mochi') return true
      if (this.profile.name === 'Tora') return false
      const speed = clamp(this.car.speed, 28, 43)
      const arrival = this.railTime + (yard.z - this.car.z + 43) / speed
      return railRisk(arrival, speed)
    }
    if (this.profile.name === 'Mochi') return true
    if (this.profile.name === 'Tora') return false
    return this.car.speed < 51 || !!this.car.oil
  }
  private bottle?: Pickup
  private scanAt = 0

  constructor(index: number, circuit: Circuit, laps: number, player: number) {
    this.slot = index + 1
    this.profile = rivals[index]
    this.pilot = new Pilot(circuit)
    this.car = circuit.place(new Car(modelFor(this.profile, player)), gridLanes[this.slot])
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
      nearest = car.ride ? 177 : 105,
      tail = 80
    for (const other of drivers) {
      if (other === car || Math.abs(car.elevation - other.elevation) > 5) continue
      const dx = other.x - car.x,
        dz = other.z - car.z
      let ahead = dx * sin - dz * cos
      let side = dx * cos + dz * sin
      if (car.ride && other.ride && car.ride.track === other.ride.track) {
        if (car.ride.outside !== other.ride.outside) continue
        ahead = other.ride.metres - car.ride.metres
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
    const outside = !!car.ride?.outside
    const scale = outside ? (car.ride?.track.fork?.rail?.ratio ?? 1) : 1
    const reach = clamp(car.speed * 2.1, 58, 130) * scale
    if (time >= this.scanAt) {
      this.scanAt = time + 0.15
      this.bottle = field.items.find(
        (p) =>
          !!p.outside === outside &&
          p.s > lap.s &&
          p.s - lap.s < reach &&
          (p.kind === 0 || this.profile.name === 'Sumi' || (this.profile.name === 'Tora' && p.kind === 2)) &&
          p.deck === !!car.ride &&
          !spent(kit, p.id) &&
          kit.stock[p.kind] < maxCharges,
      )
    }
    const target = this.bottle
    if (!target || target.s <= lap.s || target.deck !== !!car.ride || !!target.outside !== outside) return 0
    const offset = this.profile.name === 'Sumi' ? target.u : target.u * 0.63
    return offset * smooth((reach - (target.s - lap.s)) / (0.48 * reach))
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
      if (slick.frozen || slick.owner === car || slick.s !== undefined) continue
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

  // Measure the straight to the next turn-in.
  // A gate may mark a straight section of the flyover or the finish line.
  private canBoost(near: Car | null, level: number) {
    const { car, lap, profile } = this
    const road = lap.circuit
    if (!this.nitro.ready || car.frozen || car.oil || lap.off > 7 || car.speed > car.spec.top / 3.6)
      return false
    // The two storage bends and the Sugar Lift leave less than a
    // charge's worth of straight road. A floor gate measures progress
    // through those turns, it doesn't mark the next braking point.
    if (car.onFloor) return false
    const sprint = profile.name === 'Tora'
    const { multiplier } = car.spec.nitro
    const long = multiplier > 2
    const launch = lap.s < 18 && lap.round === 1
    if (launch && (level < 2 || (!sprint && !long))) return false
    if (!car.ride && road.track && lap.s < road.track.entry && !road.track.rural && (long || !launch))
      return false
    if (near && !launch && distance(car, near) < (sprint ? 18 : 23)) return false
    let room: number
    let run: number
    if (car.ride) {
      const { s, track, jump, air, u } = car.ride
      if (jump || air || Math.abs(u) > 4 || car.speed < 17) return false
      if (track.gap && s < track.gap.end) return false
      // The Daybreak tunnel climbs directly into Lantern bend.
      // Boost would leave the tyres airborne past turn-in.
      if (
        track.variant === 'skyline' &&
        track.sections.some((part) => part.name === 'Daybreak' && s < part.end && s > part.start - 190)
      )
        return false
      const loop = car.ride.outside && track.fork?.rail
      const hazard = (loop ? loop.parts : track.sections).find((part) => part.radius && part.end > s)
      room = ((hazard?.start ?? track.exit) - s) / (loop ? loop.ratio : 1)
      run = long ? 365 : level === 2 ? 251 : 307
      // Carry the base car into the power band before spending a tank on
      // a long downhill or tunnel. The taller ratio multiplies that speed.
      if (room > 690 && car.speed < (long ? 46 : 51)) return false
    } else {
      const next = road.corners[lap.next]
      room =
        road.track && lap.s < road.track.entry
          ? road.track.entry - lap.s
          : (next?.s ?? road.length) - lap.s - 23
      run = long ? (launch ? 177 : 221) : sprint ? 141 : 154
      if (!launch && (car.speed < 8 || Math.abs(car.yaw) >= 0.28)) return false
    }
    if (room < Math.max(run, level === 2 ? 0 : 205)) return false
    const boosted = car.speed * multiplier
    const stopping = (boosted ** 2 - 30 ** 2) / (2 * profile.braking[level] * multiplier)
    return stopping + 28 < room
  }

  controls(drivers: Car[], field: PowerField, level: number, wet: number, time: number, dt: number) {
    const { car, lap, profile, nitro } = this
    this.railTime = time
    if (lap.finish) return brakeToStop(car)
    if (time < profile.launch[level]) return neutral()
    const { near, behind } = this.traffic(drivers)
    const sprint = profile.name === 'Tora'
    const tactical = profile.name === 'Sumi'
    const toGate = lap.goal.s - lap.s
    const onDeck = car.ride
    const bend = onDeck ? Math.abs(onDeck.point.sideBend) > 0.0001 : !!lap.circuit.sample(lap.s + 12).bend
    field.defend(car, behind, tactical ? level : sprint ? Math.min(level, 1) : 0)
    const { kit } = field.rival(car)
    // Spend a real bottle to close a gap. Cruise leaves beginners alone.
    if (
      kit.stock[3] &&
      level &&
      time > 8 &&
      (tactical || level === 2) &&
      near &&
      near.speed > 19 &&
      !near.oil &&
      !near.nitro &&
      (near.ride
        ? near.ride.point.section.kind === 'road' &&
          near.ride.point.section.end - near.ride.s > near.speed * 2.8 &&
          !near.ride.track.candy
        : toGate - distance(car, near) > near.speed * 2.3 + 50) &&
      !near.thaw &&
      !near.frozen &&
      !near.ride?.air &&
      !near.ride?.jump &&
      !onDeck?.jump &&
      !onDeck?.air &&
      distance(car, near) > (level === 1 ? 56 : 42) &&
      inBlast(cone(icePoint(car), car.spec.half), icePoint(near))
    ) {
      field.use(car, 3, kit, drivers)
    }
    if (kit.stock[0] && car.speed > 12 && !car.glued) {
      const approaching = onDeck
        ? Math.abs(onDeck.point.sideBend) > 0.017
        : lap.circuit.corners[lap.next] &&
          toGate < (level === 2 ? clamp(car.speed * 3.25, 63, 148) : 55) &&
          toGate > 22
      if (approaching) field.use(car, 0, kit)
    }
    const visibility = field.visibility(car)
    const dodge = visibility === 1 ? this.avoidOil(field, level) : undefined
    if (!bend && dodge === undefined && visibility === 1 && this.canBoost(near, level)) nitro.fire(car)
    nitro.tick(car, dt)
    // The real transmission multiplies longitudinal acceleration as well
    // as speed. Leave a little margin to steer on uneven, wet streets.
    this.straight = (car.spec.top / 3.6) * profile.top[level] * visibility * car.driveRatio
    this.braking = profile.braking[level] * (onDeck ? car.driveRatio : Math.min(2.24, car.driveRatio))
    const gridLine = gridLanes[this.slot] * smooth((56 - lap.s) / 38)
    this.line = lap.round === 1 && lap.s < 56 ? gridLine : !bend ? this.seekBottle(field, time) : 0
    // Separate the grid lanes so a driver turning onto the railway
    // leaves room for through traffic.
    if (onDeck?.track.fork?.rail && onDeck.s <= onDeck.track.fork.start)
      this.line = clamp(gridLanes[this.slot] * 1.5, -3.6, 6.1)
    let corner = (onDeck ? profile.deck : profile.corner)[level] * visibility
    this.evading = dodge !== undefined
    if (dodge !== undefined) {
      this.line = dodge
      this.straight = Math.min(this.straight, 23)
      corner *= 0.83
    } else if (car.oil && !onDeck) {
      this.straight = 11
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
