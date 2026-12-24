import { candyTrack, entrances, railroadTrack, railRace, stationEntry, stationExit } from './skyway.ts'
import { RaceTiming, type Gap } from './timing.ts'
import {
  tagBarriers,
  mallBarriers,
  bumper,
  Contacts,
  newTag,
  tagDuration,
  tagGrid,
  tagLocked,
  touching,
  type TagState,
} from './tag.ts'
import { TagPilot } from './tag-pilot.ts'
import { Tour } from './tour.ts'
import { Rejoin } from './rejoin.ts'
import { Companion } from './companion.ts'
import { Crowd } from './crowd.ts'
import { cars } from './cars.ts'
import { Circuit, grid, Pilot, Progress, courses } from './circuit.ts'
import { attach, advanceScore, recoverSky, skyContact } from './ride.ts'
import { hitCars, hitCity, foundations, ObstacleField } from './collision.ts'
import { angle, clamp, distance, mod } from './math.ts'
import { brakeToStop, Car, neutral, STEP, type Controls } from './physics.ts'
import { Weather } from './weather.ts'
import { ProductionFloor, floorField, chaseField } from './factory.ts'
import { aisleNodes, liftMouth } from './works.ts'
import { Wipers } from './wipers.ts'
import { Nitro } from './nitro.ts'
import { icePose } from './ice.ts'
import { PowerField } from './powers.ts'
import { isPower, location, type Power } from './pickups.ts'
import type { Duel } from '../net/duel.ts'
import { compareLaps, rivals, Rival, type Driver } from './rivals.ts'
import { driverColors, gridLanes, occupied, racingSlots, type PowerUpdate } from '../net/protocol.ts'

export type Mode = 'garage' | 'countdown' | 'race' | 'roam' | 'results'
export type Notice =
  | 'tag'
  | 'start'
  | 'gate'
  | 'lap'
  | 'impact'
  | 'splash'
  | 'bump'
  | 'finish'
  | 'count'
  | 'reset'
  | 'star'
  | 'fall'
  | 'nitro'
  | 'pickup'
  | 'power'
  | 'slick'
  | 'ice'
  | 'train'
export const difficulties = ['Cruise', 'Sport', 'Pro']
export class Game {
  time = 0
  private remainder = 0
  private timing = new RaceTiming()
  gaps?: Gap[]
  player = new Car(cars[0])
  rival = new Car(cars[1])
  weather = new Weather()
  wipers = new Wipers()
  nitro = new Nitro()
  powers = new PowerField()
  crowd = new Crowd(true)
  tour = new Tour()
  rejoin = new Rejoin()
  companion = new Companion()
  selected = 0
  course = 0
  rounds = 1
  mode: Mode = 'garage'
  private stopped = false
  get paused() {
    return this.stopped
  }
  set paused(value: boolean) {
    this.stopped = value && !this.online
  }
  difficulty = 1
  racePace = 1
  circuit = new Circuit()
  lap = new Progress(this.circuit)
  aiLap = new Progress(this.circuit)
  soloRivals: Rival[] = []
  opponents: Driver[] = [{ slot: 1, car: this.rival, lap: this.aiLap }]
  drivers = [this.player, this.rival]
  pilot = new Pilot(this.circuit)
  timer = 0
  celebration = 0
  topSpeed = 0
  countdown = 0
  combo = 0
  drift = 0
  driftTimer = 0
  driftBest = 0
  roamingDistance = 0
  playerBumps = 0
  rivalStuck = 0
  tag?: TagState
  mallOnly = false
  factoryOnly = false
  plant = new ProductionFloor()
  private plantSource?: ProductionFloor['topples']
  private tagCity?: ObstacleField
  private tagTour?: Tour
  private shopTour?: Tour
  private aisles() {
    if (!this.shopTour) {
      this.shopTour = new Tour()
      this.shopTour.bind(chaseField, aisleNodes)
    }
    return this.shopTour
  }
  private toLift?: ReturnType<Tour['approach']>
  private aisleUpdate = -1
  // Keep pinned city stops intact. Offer an aisle-by-aisle way back
  // to the road when exploring an unmarked part of the factory.
  get liftPath() {
    const car = this.viewCar
    if (!car.onFloor || this.tag || this.racing) return []
    const floor = this.aisles()
    if (
      this.time - this.aisleUpdate > 0.15 ||
      this.time < this.aisleUpdate ||
      !floor.path.length ||
      distance(floor.path[0], car) > 4
    ) {
      this.toLift ??= floor.approach({ x: liftMouth.x + 11, z: liftMouth.z })
      const crossing = Math.abs(car.z - liftMouth.z) < 8.4 && car.x >= liftMouth.x && car.x < 932
      const path = crossing ? [{ x: car.x, z: car.z }] : this.toLift(car)
      if (path.length > 2 && distance(path[1], car) < 6 && floor.clear(car, path[2], 1.42)) path.splice(1, 1)
      path.push(liftMouth)
      floor.path = path
      this.aisleUpdate = this.time
    }
    return floor.path
  }
  private tagContacts = new Contacts()
  private tagPilots: TagPilot[] = []
  online?: Duel
  out = false
  obstacles?: ObstacleField
  onEvent: (notice: Notice, strength: number, car?: Car, second?: Car) => void = () => {}
  get railTime() {
    if (this.mode === 'countdown') return -this.countdown
    if (this.mode === 'race' || (this.mode === 'roam' && this.online)) return this.timer
    if (this.mode === 'results') return this.timer + this.celebration
    return this.time
  }
  get racing() {
    return this.mode === 'race' || this.mode === 'countdown'
  }
  get onlineActive() {
    return !!this.online && (this.racing || this.mode === 'roam')
  }
  get slot() {
    return this.online?.slot ?? 0
  }
  get tagCar() {
    const it = this.tag?.it
    return it === this.slot ? this.player : this.opponents.find((o) => o.slot === it)?.car
  }
  get tagTarget() {
    const state = this.tag
    if (!state) return
    if (state.it !== this.slot) return this.opponents.find((o) => o.slot === state.it)
    const immune = tagLocked(state, this.timer) ? state.previous : -1
    let nearest: Driver | undefined,
      best = Infinity
    for (const other of this.opponents) {
      const d =
        Math.hypot(
          this.player.x - other.car.x,
          this.player.z - other.car.z,
          this.player.elevation - other.car.elevation,
        ) + (other.slot === immune ? 10000 : 0)
      if (d < best) {
        nearest = other
        best = d
      }
    }
    return nearest
  }
  updateTag(state?: TagState) {
    const old = this.tag
    if (!state || !old) return
    this.tag = state
    if (state.it !== old.it && this.racing) this.onEvent('tag', state.it, this.tagCar)
  }
  get wonGame() {
    if (this.mode !== 'results') return false
    if (this.tag) return this.tag.it !== this.slot
    if (this.online) return this.online.room.winner === this.online.slot
    return !!this.lap.finish && this.leading
  }
  get place() {
    const race = this.online
    if (race?.room.order) return race.room.order.indexOf(race.slot) + 1
    return 1 + this.opponents.filter((d) => compareLaps(d.lap, this.lap) < 0).length
  }
  get bestRival() {
    return this.opponents.reduce<Driver | undefined>(
      (best, d) => (!best || compareLaps(d.lap, best.lap) < 0 ? d : best),
      undefined,
    )
  }
  // Keep retired drivers in the final order, behind all active racers.
  get soloOrder() {
    return [
      { slot: 0, lap: this.lap, car: this.player, retired: 0, topSpeed: this.topSpeed },
      ...this.soloRivals,
    ].sort((a, b) => {
      if (a.retired && b.retired) return b.retired - a.retired
      if (a.retired || b.retired) return a.retired ? 1 : -1
      return compareLaps(a.lap, b.lap)
    })
  }
  driverName(slot: number) {
    if (this.online) return this.online.room.players[slot]?.name ?? 'Driver'
    return rivals[slot - 1]?.name ?? 'You'
  }
  driverColor(slot: number) {
    if (this.online) return driverColors[slot]
    return rivals[slot - 1]?.color ?? '#ffeb62'
  }
  get watching() {
    if (!this.out || !this.online) return
    const leader = this.online.room.leader
    return this.opponents.find((o) => o.slot === leader) ?? this.opponents[0]
  }
  get viewCar() {
    return this.watching?.car ?? this.player
  }
  get viewLap() {
    return this.watching?.lap ?? this.lap
  }
  private get rivalSpec() {
    // Free roam keeps the original companion pairing.
    return this.player.spec.id === 'yuzu' ? cars[0] : cars[(this.selected + 1) % cars.length]
  }
  // Keep the grid in seat order for stable car colours and collision pairs.
  // A disconnect or Pro retirement removes only that driver's chassis.
  syncGrid() {
    if (this.online) {
      const online = this.online
      const slots = racingSlots(online.room)
      const ids = occupied(online.room)
      for (const o of this.opponents) if (!slots.includes(o.slot)) online.forget(o.slot)
      // Late arrivals spawn at the city grid even if the local driver
      // has pinned directions to a course in a different district.
      const others: Driver[] = []
      this.drivers = slots.map((id) => {
        if (id === online.slot) return this.player
        let driver = this.opponents.find((o) => o.slot === id)
        if (!driver) {
          const circuit = this.course === online.room.course ? this.circuit : new Circuit(online.room.course)
          const lane = gridLanes[online.room.roam ? id : ids.indexOf(id)]
          driver = {
            slot: id,
            car: circuit.place(new Car(cars[online.room.players[id]!.car]), lane),
            lap: new Progress(circuit, this.lap.rounds),
          }
        }
        others.push(driver)
        return driver.car
      })
      this.opponents = others
      if (this.opponents.length) {
        this.rival = this.opponents[0].car
        this.aiLap = this.opponents[0].lap
      }
    } else if (this.soloRivals.length) {
      const active = this.soloRivals.filter((r) => !r.retired)
      this.opponents = active
      this.drivers = [this.player, ...active.map((d) => d.car)]
      const first = active[0] ?? this.soloRivals[0]
      this.rival = first.car
      this.aiLap = first.lap
      this.pilot = first.pilot
    } else {
      this.opponents = [{ slot: 1, car: this.rival, lap: this.aiLap }]
      this.drivers = [this.player, this.rival]
    }
  }
  get leading() {
    if (this.tag) return this.tag.it !== this.slot
    if (this.out) return false
    if (this.online && this.online.room.winner >= 0) return this.online.room.winner === this.online.slot
    if (this.online && this.online.room.leader !== undefined)
      return this.online.room.leader === this.online.slot
    return this.opponents.every((d) => compareLaps(this.lap, d.lap) <= 0)
  }
  constructor() {
    this.park()
  }
  select(id: number) {
    this.selected = mod(id, cars.length)
    this.player.spec = cars[this.selected]
    this.park()
  }
  route(id: number, rounds = 1) {
    this.rejoin.reset()
    this.course = mod(id, courses.length)
    this.circuit = new Circuit(this.course)
    this.pilot = new Pilot(this.circuit)
    this.lap = new Progress(this.circuit, rounds)
    this.aiLap = new Progress(this.circuit, rounds)
  }
  park() {
    this.tag = undefined
    this.tagCity = this.tagTour = undefined
    this.mallOnly = this.factoryOnly = false
    this.plant = new ProductionFloor()
    this.nitro = new Nitro()
    this.powers = new PowerField()
    this.rejoin.reset()
    this.online = undefined
    this.soloRivals = []
    this.syncGrid()
    this.out = false
    this.rival.spec = this.rivalSpec
    this.mode = 'garage'
    this.paused = false
    this.player.place(-1.7, grid.z, -0.797)
    this.rival.place(3.51, -7, -0.096)
  }
  start(race: boolean, online?: Duel) {
    this.grid(online ? !online.room.roam : race, online)
  }
  startTag(mallOnly = false, factoryOnly = false) {
    this.grid(true, undefined, true, mallOnly, factoryOnly)
  }
  restart() {
    if (this.online || !(this.racing || this.mode === 'roam')) return
    this.grid(this.racing, undefined, !!this.tag, this.mallOnly, this.factoryOnly)
  }
  private grid(
    race: boolean,
    online?: Duel,
    tagging = !!online?.room.tag,
    mallOnly = !!online?.room.mallOnly,
    factoryOnly = !!online?.room.factoryOnly,
  ) {
    this.factoryOnly = tagging && factoryOnly
    this.plant = new ProductionFloor()
    this.mallOnly = tagging && !factoryOnly && mallOnly
    this.tag = tagging
      ? (online?.room.chase ?? newTag(this.tag && this.mode === 'results' ? this.tag.it : 0))
      : undefined
    this.tagCity = this.factoryOnly
      ? chaseField
      : tagging
        ? new ObstacleField([
            ...(this.obstacles?.objects ?? foundations),
            ...(this.mallOnly ? mallBarriers : tagBarriers),
          ])
        : undefined
    this.tagTour = undefined
    if (this.tagCity && !online) {
      this.tagTour = this.factoryOnly ? this.aisles() : new Tour()
      if (!this.factoryOnly) this.tagTour.bind(this.tagCity)
    }
    this.tagContacts = new Contacts()
    this.tagPilots = []
    this.remainder = 0
    if (this.tour.course >= 0) this.tour.pick(-1)
    this.nitro = new Nitro()
    this.out = false
    this.online = online
    if (online) {
      this.time = 0
      this.selected = online.self.car
      this.player.spec = cars[online.self.car]
      this.course = online.room.course
      this.difficulty = online.room.pace
      Object.assign(this.weather, new Weather(), {
        preset: online.room.weather,
        lighting: online.room.lighting,
        night: +(online.room.lighting === 1),
      })
    }
    this.mode = race ? 'countdown' : 'roam'
    this.wipers.reset()
    this.paused = false
    this.route(this.course, tagging ? 1 : online ? online.room.rounds : race ? this.rounds : 1)
    this.powers = new PowerField(
      this.circuit,
      this.difficulty,
      !race,
      tagging,
      this.mallOnly,
      this.factoryOnly,
    )
    this.powers.onBlast = (burst) => this.onEvent('ice', burst.hits, burst.owner)
    this.weather.begin(online?.room.start)
    this.crowd = new Crowd(true)
    this.companion = new Companion()
    this.timer = 0
    this.timing = new RaceTiming()
    this.gaps = undefined
    this.rivalStuck = 0
    this.celebration = 0
    this.topSpeed = 0
    this.drift = this.driftTimer = this.driftBest = this.combo = this.roamingDistance = this.playerBumps = 0
    this.countdown = race ? (online ? -online.elapsed : 3.21) : 0
    this.racePace = this.difficulty
    this.soloRivals = []
    if (online) {
      if (online.room.roam || online.recovery) {
        this.time = this.timer = Math.max(0, online.elapsed)
        if (online.room.retired?.includes(online.slot)) this.out = true
        if (!online.room.roam && this.timer > 0) this.mode = 'race'
        this.weather.tick(this.timer)
      }
      const lane = online.room.roam ? online.slot : occupied(online.room).indexOf(online.slot)
      this.circuit.place(this.player, gridLanes[lane])
      this.opponents = []
    } else if (race) {
      this.circuit.place(this.player, gridLanes[0])
      this.soloRivals = rivals.map((_, i) => new Rival(i, this.circuit, this.lap.rounds, this.selected))
    } else {
      this.circuit.place(this.player, gridLanes[0])
      this.rival.spec = this.rivalSpec
      this.circuit.place(this.rival, gridLanes[1], 9)
    }
    this.syncGrid()
    if (this.tag) {
      const seats = online ? occupied(online.room) : [0, ...this.soloRivals.map((bot) => bot.slot)]
      this.drivers.forEach((car, i) =>
        tagGrid(car, seats, this.tag!.it, seats[i], this.mallOnly, this.factoryOnly),
      )
      this.tagPilots = this.soloRivals.map((bot) => new TagPilot(bot, this.mallOnly, this.factoryOnly))
    }
    if (online?.recovery) {
      online.restore(this.player, this.lap)
      const now = online.room.start + this.timer * 1000
      this.powers.restore(online.recovery.kit, now)
      if (online.recovery.nitroReadyAt)
        this.nitro.restore(this.player, (online.recovery.nitroReadyAt - now) / 1000)
    }
    this.onEvent('start', +race)
  }
  boost() {
    if (this.paused || this.out || (this.mode !== 'race' && this.mode !== 'roam') || this.lap.finish)
      return false
    if (!this.nitro.fire(this.player)) return false
    this.onEvent('nitro', 1, this.player)
    return true
  }
  usePower(kind: Power) {
    if (
      this.paused ||
      this.out ||
      !isPower(kind) ||
      (this.mode !== 'race' && this.mode !== 'roam') ||
      this.lap.finish
    )
      return false
    if (!this.powers.use(this.player, kind, this.powers.kit, this.online ? undefined : this.drivers))
      return false
    this.online?.publish(this.player, this.lap, neutral(), true, { use: kind })
    this.onEvent('power', kind, this.player)
    return true
  }
  receivePower(event: PowerUpdate) {
    if (this.online?.room.start !== event.start || !this.onlineActive) return
    const car =
      event.slot === this.online.slot ? this.player : this.opponents.find((o) => o.slot === event.slot)?.car
    if (!car) return
    const age = Math.max(0, this.online.elapsed - (event.now - event.start) / 1000)
    if (event.kind === 3) {
      const hits = event.targets
        ?.map((id) =>
          id === this.online!.slot ? this.player : this.opponents.find((o) => o.slot === id)?.car,
        )
        .filter((c): c is Car => !!c)
      this.powers.blast(car, this.drivers, age, icePose(event.pose, this.course), hits)
      return
    }
    this.powers.apply(car, event.kind, age, location(event.pose), this.circuit)
  }
  get canRecover() {
    return !this.tag && !this.online && !this.out && (this.racing || this.mode === 'roam')
  }
  recover() {
    // Every manual input, including a controller shortcut, passes here.
    // Finishing a physical fall still goes through drive() in every mode.
    if (!this.canRecover) return
    this.rejoin.reset()
    if (this.player.ride) {
      if (this.player.ride.air) return
      if (this.racing && !this.onCourse(this.player, this.lap)) this.lap.restore(this.player)
      else recoverSky(this.player, this.racing ? this.lap : undefined)
    } else if (this.racing) this.lap.restore(this.player)
    else this.circuit.place(this.player, gridLanes[0])
    this.nitro.interrupt(this.player)
    this.onEvent('reset', 1)
  }
  finish() {
    if (this.mode === 'results') return
    this.mode = 'results'
    this.nitro.interrupt(this.player)
    this.onEvent('finish', +this.wonGame)
    for (const car of this.drivers) {
      car.nitro = car.frozen = car.syrup = car.lift = car.liftSpeed = 0
      car.gel.rigid = false
      car.vx = car.vz = car.speed = car.lateral = car.yaw = car.slip = car.brake = 0
      if (car.ride) car.ride.du = car.ride.v = 0
      car.steer = car.hand = car.ax = car.ay = 0
      car.tyres.spin = car.tyres.front.spin = car.tyres.rear.spin = 0
      car.gel.hit(0, 0, 0, 1, 4)
    }
  }
  private drive(car: Car, input: Controls, wet: number, dt: number, bot?: Rival) {
    const human = car === this.player
    const lap = bot?.lap ?? (human ? this.lap : this.aiLap)
    if (!car.ride) {
      if (car.lift > 0) {
        car.x += car.vx * dt
        car.z += car.vz * dt
        car.pitch = clamp(car.liftSpeed * 0.012, -0.14, 0.14)
        car.freeFlight(input, dt)
      } else car.step(input, wet * (1 - this.roof(car)), dt)
      if (this.tag) return
      if (car.onFloor) {
        const floor = candyTrack.production!
        const lift = candyTrack.at(floor.lift).pos
        const along = car.x - lift.x,
          side = lift.z - car.z
        const racingHere = this.racing && lap.circuit.track === candyTrack
        if (
          along <= floor.lift - floor.exit &&
          along > 0 &&
          Math.abs(side) < 8.4 &&
          car.vx < -0.3 &&
          (!racingHere || lap.goal.s >= floor.lift)
        ) {
          // Carry the approach pose into the curving ramp, including a
          // slide. Its first 16 metres are still flat on the shop floor.
          const du = -car.vz,
            yaw = angle(car.heading + Math.PI / 2)
          const r = attach(car, floor.lift - along, side, -car.vx, candyTrack)
          r.u = side
          r.du = du
          r.yaw = yaw
          r.pose(car)
        }
        return
      }
      // Each entrance is a one-way joint. Carry forward and sideways
      // momentum across it, even if the selected course goes elsewhere.
      for (const track of entrances) {
        const { entry, sin, cos } = track.approach
        const dx = car.x - entry.x,
          dz = car.z - entry.z
        if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue
        const s = dx * sin - dz * cos,
          u = dx * cos + dz * sin,
          speed = car.vx * sin - car.vz * cos
        if (s < 0 || s > 4 || Math.abs(u) >= 8.62 || speed <= 1) continue
        const du = car.vx * cos + car.vz * sin
        const road =
          this.racing && track === stationEntry && lap.circuit.track === railRace ? railRace : track
        const ride = attach(car, road.entry + s, u, speed, road)
        ride.du = du
        ride.pose(car)
        break
      }
      return
    }
    const r = car.ride
    const falling = r.air
    const landed = r.drive(car, input, wet, this.difficulty, dt)
    if (r.track.onFloor(r.s) && !r.air && !r.jump) {
      // The production floor is shared by Tag, Free Roam and Sugar Rush.
      // Beyond the shutter there are no invisible edges on the painted line.
      car.ride = undefined
      return
    }
    if (r.track.railroad) r.windmill(car, this.railTime)
    if (r.track.railroad && r.train(car, this.railTime)) {
      if (bot) bot.avoidTracks = true
      this.onEvent('train', r.impact, car)
    }
    if (!falling && r.air) {
      // A difficulty change during the tumble must not change the result.
      r.air.eliminated =
        !this.tag && r.air.cause === 'edge' && this.difficulty === 2 && this.racing && this.onCourse(car, lap)
      if (human && r.air.cause !== 'train')
        this.onEvent('fall', r.air.cause === 'edge' ? 1 : r.air.cause === 'short' ? 2 : 0)
    }
    if (r.impact > 1.75 && (human || distance(this.player, car) < 21)) {
      car.contact.x = car.x
      car.contact.z = car.z
      car.contact.speed = r.impact
      this.onEvent('impact', r.impact, car)
    }
    if (landed) {
      const out = r.air?.eliminated
      bot?.nitro.interrupt(car)
      if (bot && out) {
        bot.retired = this.timer
        this.syncGrid()
        return
      }
      recoverSky(car, !this.tag && this.racing && this.onCourse(car, lap) ? lap : undefined)
      if (human) {
        this.nitro.interrupt(car)
        this.onEvent('reset', 1)
      }
      if (out) {
        this.out = true
        this.rejoin.reset()
        if (this.online) this.online.offTrack()
        else this.finish()
      }
    }
    // Off the racing line, the two city spurs meet the loop at its
    // tangent points. Preserve forward and lateral speeds across the seam.
    if (r.track.railroad && !r.air && !landed) {
      if (r.track.spur === 'in' && r.s >= r.track.exit) {
        const start = railroadTrack.sections.at(-1)!.start
        r.transfer(car, railroadTrack, start + r.s - r.track.exit)
      } else if (r.track.closed) {
        if (r.s >= railroadTrack.exit) r.transfer(car, railroadTrack, r.s - railroadTrack.exit)
        else if (
          r.s >= railroadTrack.cityExit &&
          r.s - r.v * dt < railroadTrack.cityExit &&
          (!human || input.turn < 0.32)
        )
          r.transfer(car, stationExit, r.s - railroadTrack.cityExit)
      }
      if ((r.track.closed || r.track.spur === 'out') && r.s < 0) {
        r.v = r.s = 0
        r.pose(car)
      }
    }
    if (r.s < r.track.entry && !r.air) {
      car.ride = undefined
      const p = r.track.approach.point(r.u, -347.9)
      car.x = p.x
      car.z = p.z
    }
  }
  onCourse(car: Car, lap: Progress) {
    if (!car.ride) return true
    return (
      car.ride.track === lap.circuit.track &&
      lap.next > 0 &&
      (lap.goal.s <= car.ride.track.exit || car.ride.s >= car.ride.track.exit)
    )
  }
  private recordGaps() {
    if (this.gaps) return
    this.timing.record(0, this.lap.distance, this.timer)
    let finished = !!this.lap.finish
    for (const bot of this.soloRivals) {
      if (bot.retired) continue
      this.timing.record(bot.slot, bot.lap.distance, this.timer)
      if (bot.lap.finish) finished = true
    }
    // In a one-lap solo race the player can still drive home after an AI
    // wins. Freeze both measurements on the tick that decides the win.
    if (finished) {
      const order = this.soloOrder
      const positions: number[] = []
      for (const driver of order) positions[driver.slot] = driver.lap.distance
      const { slot, lap } = order[0]
      this.gaps = this.timing.atFlag(slot, this.circuit.length * lap.rounds, lap.finish, positions)
    }
  }
  private score(lap: Progress, car: Car) {
    if (!car.ride) return lap.update(car, this.timer)
    // A free detour must not credit gates on an unrelated road.
    const active = this.onCourse(car, lap)
    if (!active) {
      lap.detour = 'off'
      lap.offerRecovery = true
    }
    const pass = active && advanceScore(lap, car.ride, this.timer)
    if (car.ride.s >= car.ride.track.exit && !car.ride.air && !car.ride.jump && !car.ride.track.closed)
      car.ride = undefined
    return pass
  }
  // Keep short rendering stalls on the simulation clock. A local car
  // catches up over several frames, with at most eight tyre steps per
  // update. Online drivers must catch up to the shared clock immediately.
  frame(input: Controls, elapsed: number) {
    if (this.paused) return
    const room = this.onlineActive ? this.online : undefined
    const local = !room && (this.mode === 'race' || this.mode === 'roam')
    if (local) this.remainder = Math.min(0.25, this.remainder + Math.max(0, elapsed))
    else this.remainder += clamp(elapsed, 0, room ? 0.25 : 0.066)
    const steps = Math.min(local ? 8 : Infinity, Math.floor((this.remainder + 1e-10) / STEP))
    this.remainder = Math.max(0, this.remainder - steps * STEP)
    for (let remaining = steps - 1; remaining >= 0; remaining--) {
      room?.setStepLag(remaining * STEP)
      this.tick(input)
    }
  }
  // A hidden tab can lose animation frames or even all JS callbacks.
  // Use the same room clock on packets, the fallback timer and resume.
  // Multiple wakeups for the same instant must not advance the car twice.
  continueOnline() {
    const race = this.online
    if (!race || !this.onlineActive) return
    const previous = this.mode === 'countdown' ? -this.countdown : this.timer
    const gap = race.elapsed - previous
    if (gap < STEP) return
    // Bound work on return from a long device sleep. Thirty seconds covers
    // braking from top speed, every active effect and a full nitro cycle.
    this.remainder += Math.min(gap, 30)
    const steps = Math.floor((this.remainder + 1e-10) / STEP)
    this.remainder = Math.max(0, this.remainder - steps * STEP)
    const input = neutral()
    for (let remaining = steps - 1; remaining >= 0; remaining--) {
      race.setStepLag(remaining * STEP)
      this.tick(brakeToStop(this.player, input))
    }
  }
  tick(input: Controls, dt = STEP) {
    if (this.paused) return
    // A boosted supercar can cross a thin rail between 120 Hz samples.
    // Allow 46 cm of gel compression inside the 1.03 m bumper radius. Split
    // the same game time, including track gates, tyre and gel dynamics.
    let travel = 0
    for (const car of this.drivers) travel = Math.max(travel, car.groundSpeed * dt)
    const steps = Math.max(1, Math.ceil(travel / 0.5))
    for (let i = 0; i < steps; i++) this.advance(input, dt / steps)
  }
  roof(car: Car) {
    return car.shelter
  }
  private advance(input: Controls, dt: number) {
    this.time += dt
    const player = this.player,
      rival = this.rival
    for (const car of this.drivers) car.contact.speed = 0
    this.crowd.tick(
      dt,
      player,
      rival,
      this.mode === 'race' || this.mode === 'roam',
      (p) => {
        this.playerBumps++
        this.onEvent('bump', p.tone, player)
      },
      this.obstacles,
      this.drivers,
    )
    if (this.mode === 'garage') {
      this.weather.tick(dt, true)
      player.engine.step(player.spec, 0, input.rev ? 1 : 0, false, 0, dt, true)
      player.gel.step(dt, 0, input.rev ? Math.sin(this.time * 48) * 11 : 0, 0)
      return
    }
    if (this.mode === 'results') {
      this.celebration += dt
      for (const car of this.drivers) {
        car.engine.step(car.spec, 0, 0, false, 0, dt, true)
        car.settle(dt, this.weather.water)
      }
      return
    }
    this.weather.tick(dt)
    this.wipers.tick(
      dt,
      this.weather.rain * (1 - this.roof(player)),
      this.difficulty === 2,
      player.speed,
      player.syrup > 0,
    )
    const wet = this.weather.water,
      online = this.online
    if (this.mode === 'countdown') {
      const count = Math.ceil(this.countdown)
      this.countdown = online ? -online.elapsed : this.countdown - dt
      if (Math.ceil(this.countdown) < count) this.onEvent('count', count - 1)
      player.engine.step(player.spec, 0, input.gas, false, 0, dt, true)
      if (online) {
        for (const o of this.opponents) online.predict(o.car, o.lap, wet, dt, true, o.slot)
        online.publish(player, this.lap, input)
      } else
        for (const { car, slot } of this.soloRivals)
          car.engine.step(
            car.spec,
            0,
            0.27 + slot * 0.018 + 0.072 * Math.sin(this.time * (9 + slot * 3)),
            false,
            0,
            dt,
            true,
          )
      if (this.countdown <= 0) {
        this.mode = 'race'
        // Sample the held button exactly once at green. A released tap
        // is cancelled and keeping it down never spends the next tank.
        if (input.nitroHeld) this.boost()
      }
      return
    }
    const before = this.timer
    this.timer = online ? Math.max(this.timer, online.elapsed) : this.timer + dt
    if (
      this.tag &&
      this.timer >= tagDuration - 5 &&
      this.timer < tagDuration &&
      Math.floor(before) < Math.floor(this.timer)
    )
      this.onEvent('count', Math.ceil(tagDuration - this.timer))
    if (this.tag && this.timer >= tagDuration) {
      this.timer = tagDuration
      if (online) online.publish(player, this.lap, input)
      else this.finish()
      return
    }
    this.racePace = Math.min(this.racePace, this.difficulty)
    this.countdown = Math.max(-5, this.countdown - dt)
    if (this.powers.tick(this.drivers, dt, player)) this.onEvent('slick', 1, player)
    const guide =
      !online && this.mode === 'roam' && !rival.ride
        ? this.companion.drive(rival, player, this.tour, this.circuit, wet, dt)
        : undefined
    if (online) {
      for (const o of this.opponents) online.predict(o.car, o.lap, wet, dt, false, o.slot)
      if (this.out) return
    } else if (this.tag) {
      for (const pilot of this.tagPilots) {
        const controls = pilot.drive(
          this.tag,
          this.drivers,
          this.tagTour!,
          this.timer,
          this.difficulty,
          dt,
          this.powers,
        )
        this.drive(pilot.bot.car, controls, wet, dt, pilot.bot)
      }
    } else if (this.mode === 'race') {
      for (const bot of this.soloRivals) {
        if (bot.retired) continue
        const ai = bot.controls(this.drivers, this.powers, this.difficulty, wet, this.timer, dt)
        this.drive(bot.car, ai, wet, dt, bot)
      }
    } else {
      const visibility = this.powers.visibility(rival)
      this.drive(rival, guide ?? this.pilot.drive(rival, player, wet, 0.74 * visibility, dt), wet, dt)
    }
    this.nitro.tick(player, dt)
    this.drive(player, input, wet, dt)
    if (this.out) return
    if (online?.room.topples && this.plantSource !== online.room.topples) {
      this.plant.sync(online.room.topples, this.timer)
      this.plantSource = online.room.topples
    }
    for (const car of this.drivers) {
      if (online && car !== player) continue
      car.syrup = Math.max(0, car.syrup - dt - (car === player ? this.wipers.cleared : 0))
      if (car.onFloor || car.ride?.track.candy || car.lift) {
        const slot = car === player ? this.slot : this.opponents.find((o) => o.car === car)!.slot
        this.plant.drive(car, slot, this.railTime, dt)
      }
    }
    const pickup = this.powers.pickup(player, this.mode === 'roam' || !!this.tag)
    if (pickup) {
      online?.publish(player, this.lap, input, true, { take: pickup.id })
      this.onEvent('pickup', pickup.kind, player)
    }
    this.topSpeed = Math.max(this.topSpeed, player.groundSpeed)
    for (let i = 0; i < this.drivers.length; i++) {
      const a = this.drivers[i]
      for (let j = i + 1; j < this.drivers.length; j++) {
        const b = this.drivers[j]
        if (this.tag && !online && (i === this.tag.it || j === this.tag.it)) {
          const contact = !a.ride?.air && !b.ride?.air && touching(bumper(a), bumper(b))
          if (
            this.tagContacts.meet(this.tag, i, j, contact, this.timer, this.drivers[this.tag.it].frozen > 0)
          )
            this.onEvent('tag', this.tag.it, this.tagCar)
        }
        if ((a.lift || b.lift) && Math.abs(a.elevation - b.elevation) > 1.55) continue
        const collision = a.ride || b.ride ? skyContact(a, b) : hitCars(a, b, dt)
        const local = a === player || b === player
        if (collision > 2 && (local || distance(a, player) < 12))
          this.onEvent(
            'impact',
            collision * (local ? 1 : 0.47),
            b === player ? b : a,
            collision > 3.45 ? (b === player ? a : b) : undefined,
          )
      }
    }
    for (const car of this.drivers) {
      // Local drivers and predicted online opponents use the same fall.
      const entry = car.ride?.air?.water
      if (entry && !entry.announced) {
        entry.announced = true
        this.onEvent('splash', entry.speed, car)
      }
      const hit = car.ride
        ? 0
        : car.onFloor
          ? hitCity(car, floorField, dt, false)
          : hitCity(car, this.tagCity ?? this.obstacles, dt)
      if (hit > 2 && (car === player || distance(player, car) < 12))
        this.onEvent('impact', hit * (car === player ? 1 : 0.47), car)
    }
    const drifting =
      !player.oil &&
      !player.frozen &&
      !player.ride?.air &&
      !player.ride?.jump &&
      player.slip > 0.248 &&
      (Math.abs(player.lateral) > 1.784 || Math.abs(player.ride?.driftAngle ?? 0) > 0.18) &&
      Math.abs(player.speed) > 6
    if (drifting) {
      this.combo += Math.hypot(player.speed, player.lateral) * dt
      this.drift = this.combo
      this.driftBest = Math.max(this.driftBest, this.combo)
      this.driftTimer = 1.62
    } else {
      this.driftTimer = Math.max(0, this.driftTimer - dt)
      if (this.driftTimer < 1.32) this.combo = 0
    }
    // Recovery is reserved for an AI knocked off course and unable to get
    // moving. Its previous checkpoint remains the last one credited.
    if (this.mode === 'race' && !this.tag) {
      for (const bot of this.soloRivals) {
        if (bot.retired) continue
        if (!bot.lap.finish) bot.topSpeed = Math.max(bot.topSpeed, bot.car.groundSpeed)
        if (this.score(bot.lap, bot.car) && !bot.lap.next) {
          this.powers.nextLap(bot.car)
          bot.avoidTracks = false
        }
        bot.recover(dt, this.timer)
      }
      const passed = this.score(this.lap, player)
      if (!online) this.recordGaps()
      if (!online && this.lap.rounds > 1 && this.soloRivals.some((b) => b.lap.finish)) {
        this.finish()
        return
      }
      this.rejoin.update(this.lap, player, player.onFloor ? this.aisles() : this.tour, this.timer)
      online?.publish(player, this.lap, input, passed)
      if (passed) {
        if (this.lap.finish) {
          if (!online) this.finish()
        } else if (!this.lap.next) {
          this.powers.nextLap()
          this.onEvent('lap', this.lap.round)
        } else this.onEvent('gate', this.lap.next)
      }
    } else {
      for (const car of online ? [player] : this.drivers)
        if (
          car.ride &&
          !car.ride.track.closed &&
          car.ride.s >= car.ride.track.exit &&
          !car.ride.air &&
          !car.ride.jump
        )
          car.ride = undefined
      if (this.tag) {
        online?.publish(player, this.lap, input)
        return
      }
      const stop = player.ride || player.onFloor ? -1 : this.tour.tick(player, this.time)
      if (stop >= 0) this.onEvent('star', stop)
      this.roamingDistance += player.groundSpeed * dt
      if (online) {
        online.publish(player, this.lap, input)
        return
      }
      if (rival.ride) return
      this.rivalStuck = guide ? 0 : clamp(this.rivalStuck + (Math.abs(rival.speed) < 1.2 ? dt : -dt), 0, 6)
      if (this.rivalStuck >= 6) {
        this.circuit.place(rival, gridLanes[1])
        this.rivalStuck = 0
      }
    }
  }
}
