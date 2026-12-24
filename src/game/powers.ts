import { floorHeight } from './works.ts'
import { cone, icePoint, inBlast, iceDuration, thawProtection, blastLife, type Cone } from './ice.ts'
import type { Inventory } from '../net/protocol.ts'
import type { Car } from './physics.ts'
import { Circuit } from './circuit.ts'
import { roadMetres, beltVelocity, advanceStation } from './candy.ts'
import { onTrack, trackFor, trackId, type Axis } from './skyway.ts'
import { clamp } from './math.ts'
import {
  behind,
  bottleReturnSeconds,
  collect,
  glueDuration,
  layout,
  loadout,
  maxCharges,
  oilHasRoad,
  skidDuration,
  slickDuration,
  slickLength,
  slickWidth,
  smokeDuration,
  spent,
  touches,
  type Location,
  type Power,
} from './pickups.ts'

export type Slick = Location & { owner: Car; left: number; frozen?: boolean }
export type Blast = { cone: Cone; age: number; hits: number; oil: number; owner: Car }
export type Cloud = Axis & { owner: Car; age: number; phase: number }
export const cloudLife = 1.9
const decay = (t: number, dt: number) => (t > dt + 1e-9 ? t - dt : 0)
const emissionRate = 32

function moveOil(slick: Slick, dt: number) {
  if (slick.s === undefined || slick.road === undefined) return
  const track = trackFor(slick.road)
  const f = track?.fork
  if (!track || !f || slick.s < f.belt || slick.s > f.coast) return
  const v = beltVelocity(f, slick.s, !!slick.outside)
  slick.s = clamp(advanceStation(f, slick.s, dt * v, !!slick.outside), f.belt, f.coast)
  const p = track.at(slick.s, slick.outside)
  const pos = onTrack(p, slick.u!)
  slick.x = pos.x
  slick.z = pos.z
  slick.heading = Math.atan2(p.forward.x, -p.forward.z)
}

function onSlick(car: Car, slick: Slick) {
  if (
    car.lift > 0.88 ||
    slick.frozen ||
    car.frozen ||
    car === slick.owner ||
    !!car.ride !== (slick.s !== undefined)
  )
    return false
  let along, side
  if (car.ride) {
    if (car.ride.air || car.ride.jump || slick.road !== trackId(car.ride.track)) return false
    if (car.ride.outside !== !!slick.outside) return false
    along = car.ride.metres - roadMetres(car.ride.track.fork, slick.s!, car.ride.outside)
    side = car.ride.u - slick.u!
  } else {
    const x = car.x - slick.x,
      z = car.z - slick.z
    if (Math.abs(x) > 8 || Math.abs(z) > 8) return false
    const sin = Math.sin(slick.heading),
      cos = Math.cos(slick.heading)
    along = x * sin - z * cos
    side = x * cos + z * sin
  }
  // Expand the film by the footprint of the four tyre contacts.
  return (
    (Math.max(0, Math.abs(side) - 0.95) / slickWidth) ** 2 +
      (Math.max(0, Math.abs(along) - car.spec.axle) / slickLength) ** 2 <=
    1
  )
}

function skid(car: Car, slick: Slick) {
  // Uneven wheel loading gives even a straight-running car a small kick
  // on entry. Staying on the film refreshes the coating, never the kick.
  const kick =
    Math.min(4, Math.abs(car.speed) * 0.22) *
    (Math.sign(car.lateral || car.steer) || (car.x < slick.x ? -1 : 1))
  if (car.ride) car.ride.du += kick
  else {
    car.vx += Math.cos(car.heading) * kick
    car.vz += Math.sin(car.heading) * kick
    car.yaw -= kick * 0.08
  }
  car.gel.hit(0, 0, kick * 0.12, 0, Math.abs(kick))
}

export class PowerField {
  readonly kit = loadout()
  readonly items: ReturnType<typeof layout>
  readonly slicks: Slick[] = []
  readonly blasts: Blast[] = []
  onBlast?: (burst: Blast) => void
  readonly clouds: Cloud[] = []
  private returns: { kit: ReturnType<typeof loadout>; id: number; ready: number }[] = []
  private clock = 0
  private serial = 0
  private bots = new WeakMap<Car, { kit: ReturnType<typeof loadout>; blind: number; counterAt: number }>()
  rival(car: Car) {
    let state = this.bots.get(car)
    if (!state) {
      state = { kit: loadout(), blind: 0, counterAt: 8 }
      this.bots.set(car, state)
    }
    return state
  }
  nextLap(car?: Car) {
    // Only the bottles return. Keep any charges the driver saved.
    const kit = car ? this.rival(car).kit : this.kit
    kit.collected.length = 0
  }
  constructor(circuit?: Circuit, pace = 1, roam = false, tag = false, mallOnly = false, factoryOnly = false) {
    this.items = circuit ? layout(circuit, pace, roam, tag, mallOnly, factoryOnly) : []
  }
  restore(inventory: Inventory, now: number) {
    const kit = this.kit
    kit.stock = inventory.stock.slice()
    kit.collected = inventory.collected.slice()
    this.returns = []
    for (const [key, at] of Object.entries(inventory.refills ?? {})) {
      const id = Number(key)
      if (at <= now) kit.collected[id >> 5] &= ~(1 << (id & 31))
      else this.returns.push({ kit, id, ready: this.clock + (at - now) / 1000 })
    }
    this.returns.sort((a, b) => a.ready - b.ready)
  }
  available(id: number) {
    return !spent(this.kit, id)
  }
  pickup(car: Car, roam: boolean, kit = this.kit) {
    const r = car.ride
    if (r?.jump || r?.air || car.lift > 1.65) return
    const road = r ? trackId(r.track) : undefined
    for (const item of this.items) {
      if (item.road !== road) continue
      if (kit.stock[item.kind] >= maxCharges || !touches(item, car.x, car.z, r?.s, r?.u, r?.outside)) continue
      if (!collect(kit, item)) continue
      if (roam) this.returns.push({ kit, id: item.id, ready: this.clock + bottleReturnSeconds })
      return item
    }
  }
  canUse(car: Car, kind: Power, kit = this.kit) {
    if (!kit.stock[kind] || car.frozen || car.ride?.air || car.ride?.jump) return false
    if (kind === 0) return !car.glue && !car.oil
    if (kind === 1) return oilHasRoad(car.ride?.s, car.ride?.track)
    if (kind === 3) return !car.iceCooldown
    return !car.smoke
  }
  use(car: Car, kind: Power, kit = this.kit, drivers?: Car[]) {
    if (!this.canUse(car, kind, kit)) return false
    kit.stock[kind]--
    if (kind === 3) {
      car.iceCooldown = blastLife
      // In online play the room echoes the same hit list to all seats.
      if (drivers) this.blast(car, drivers)
    } else this.apply(car, kind)
    return true
  }
  blast(owner: Car, drivers: Car[], age = 0, origin = icePoint(owner), confirmed?: Car[]) {
    const aim = cone(origin, owner.spec.half)
    const burst: Blast = { cone: aim, owner, age, hits: 0, oil: 0 }
    for (const patch of this.slicks) {
      if (patch.frozen) continue
      const y =
        patch.s === undefined
          ? floorHeight(patch.x, patch.z)
          : trackFor(patch.road!)!.at(patch.s, patch.outside).pos.y
      if (inBlast(aim, { ...patch, y })) {
        patch.frozen = true
        burst.oil++
      }
    }
    if (age >= iceDuration) return
    for (const car of drivers) {
      if (car === owner || car.frozen || car.thaw || car.ride?.air || car.ride?.jump) continue
      if (confirmed ? !confirmed.includes(car) : !inBlast(aim, icePoint(car))) continue
      car.frozen = iceDuration - age
      car.gel.solidify()
      car.steer = car.yaw = car.hand = car.throttle = 0
      burst.hits++
    }
    if (age < blastLife) this.blasts.push(burst)
    this.onBlast?.(burst)
  }
  apply(car: Car, kind: Power, age = 0, source?: Location, circuit?: Circuit) {
    if (kind === 3) return
    if (kind === 0) car.glue = decay(glueDuration, age)
    else if (kind === 2) car.smoke = decay(smokeDuration, age)
    else if (age < slickDuration) {
      const at = source ?? {
        x: car.x,
        z: car.z,
        heading: car.heading,
        s: car.ride?.s,
        u: car.ride?.u,
        outside: car.ride?.outside,
      }
      const centre = behind(
        at,
        source?.road !== undefined ? trackFor(source.road) : (circuit?.track ?? car.ride?.track),
      )
      const slick = { ...centre, owner: car, left: slickDuration - age }
      moveOil(slick, age)
      this.slicks.push(slick)
    }
  }
  private exhaust(car: Car) {
    const r = car.ride
    const sin = Math.sin(car.heading),
      cos = Math.cos(car.heading)
    const f = r?.forward,
      up = r?.up
    const back = car.spec.half + 0.39
    const height = car.spec.outlets.y
    const pipes = car.spec.outlets.x
    const pipe = pipes[this.serial % pipes.length]
    this.clouds.push({
      owner: car,
      age: 0,
      phase: this.serial++ * 2.39996,
      x: car.x - (f?.x ?? sin) * back + (up?.x ?? 0) * height + (r?.right.x ?? cos) * pipe,
      y: car.elevation - (f?.y ?? 0) * back + (up?.y ?? 1) * height + (r?.right.y ?? 0) * pipe,
      z: car.z - (f?.z ?? -cos) * back + (up?.z ?? 0) * height + (r?.right.z ?? sin) * pipe,
    })
  }
  tick(drivers: Car[], dt: number, player: Car) {
    this.clock += dt
    for (let i = this.blasts.length - 1; i >= 0; i--)
      if ((this.blasts[i].age += dt) >= blastLife) this.blasts.splice(i, 1)
    // Every player and AI has a personal set of bottles, all with the
    // same refill delay, so the timers expire in pickup order.
    while (this.returns.length && this.clock + 1e-9 >= this.returns[0].ready) {
      const { id, kit } = this.returns.shift()!
      kit.collected[id >> 5] &= ~(1 << (id & 31))
    }
    for (let i = this.slicks.length - 1; i >= 0; i--) {
      const slick = this.slicks[i]
      moveOil(slick, dt)
      slick.left = decay(slick.left, dt)
      if (!slick.left) this.slicks.splice(i, 1)
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      if ((this.clouds[i].age += dt) >= cloudLife) this.clouds.splice(i, 1)
    }
    let hit = false
    for (const car of drivers) {
      car.iceCooldown = decay(car.iceCooldown, dt)
      if (car.frozen) {
        car.frozen = decay(car.frozen, dt)
        if (!car.frozen) {
          car.gel.rigid = false
          car.thaw = thawProtection
          car.gel.hit(0, 0, 0, -1, 4)
        }
      } else car.thaw = decay(car.thaw, dt)
      car.glue = decay(car.glue, dt)
      car.oil = decay(car.oil, dt)
      if (car.smoke) {
        const left = decay(car.smoke, dt)
        if (Math.floor(car.smoke * emissionRate) !== Math.floor(left * emissionRate)) this.exhaust(car)
        car.smoke = left
      }
      for (const slick of this.slicks) {
        if (!onSlick(car, slick)) continue
        if (!car.oil) {
          skid(car, slick)
          if (car === player) hit = true
        }
        car.oil = skidDuration
      }
    }
    return hit
  }
  // Hide name tags when the plume cuts across the line of sight.
  obscured(view: Car, target: Car) {
    if (!this.clouds.length) return false
    const x = target.x - view.x,
      z = target.z - view.z,
      y = target.elevation - view.elevation
    const length2 = Math.max(1, x * x + y * y + z * z)
    for (const c of this.clouds) {
      if (c.owner === view || c.age < 0.08 || c.age > 1.63) continue
      const dx = c.x - view.x,
        dy = c.y - view.elevation,
        dz = c.z - view.z
      const t = clamp((dx * x + dy * y + dz * z) / length2)
      if ((dx - t * x) ** 2 + (dy - t * y) ** 2 + (dz - t * z) ** 2 < 15) return true
    }
    return false
  }
  // The computer driver backs off in a smoke plume, except during
  // stunts where slowing down would immediately end its run.
  visibility(car: Car) {
    const bot = this.rival(car)
    const kind = car.ride?.point.section.kind
    if (car.ride && (car.ride.jump || car.ride.air || kind === 'roll' || kind === 'loop' || kind === 'ramp'))
      return 1
    for (const c of this.clouds) {
      if (c.owner === car || c.age < 0.05 || c.age > 1.65) continue
      if ((car.x - c.x) ** 2 + (car.z - c.z) ** 2 + (car.elevation - c.y) ** 2 < 25) {
        bot.blind = this.clock + 0.75
        break
      }
    }
    return 1 - 0.34 * clamp((bot.blind - this.clock) * 2)
  }
  // A defensive response when a faster player is bearing down. Cruise
  // lets beginners practise unopposed. Each rival needs to hit a bottle just
  // like the player, including before the first chance to defend.
  defend(car: Car, player: Car, pace: number, refill = false) {
    const bot = this.rival(car)
    this.pickup(car, refill, bot.kit)
    if (
      !pace ||
      this.clock < bot.counterAt ||
      car.speed < 13 ||
      player.speed < car.speed - 1 ||
      car.ride?.air ||
      car.ride?.jump ||
      car.oil
    )
      return
    const dx = car.x - player.x,
      dz = car.z - player.z
    const sin = Math.sin(car.heading),
      cos = Math.cos(car.heading)
    const ahead = dx * sin - dz * cos
    // Allow a full second to steer clear of the near edge of the oil.
    // When a driver is already on the bumper, smoke is the fairer play.
    const reaction = ahead - player.speed
    const oil = pace === 2 && bot.kit.stock[1] && reaction >= 13 && reaction <= 31
    if (
      ahead < 13 ||
      (!oil && (ahead > 29 || !bot.kit.stock[2])) ||
      Math.abs(dx * cos + dz * sin) > 3.3 ||
      Math.abs(car.elevation - player.elevation) > 6 ||
      Math.cos(car.heading - player.heading) < 0.83
    )
      return
    if (this.use(car, oil ? 1 : 2, bot.kit)) bot.counterAt = this.clock + 17
  }
}
