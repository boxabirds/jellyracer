import { changeIt, newTag, TagContacts, tagDuration } from '../../src/game/tag.ts'
import { cone, icePose, inBlast, iceDuration, thawProtection } from '../../src/game/ice.ts'
import { Circuit, courses } from '../../src/game/circuit.ts'
import { cars } from '../../src/game/cars.ts'
import {
  bottleReturnSeconds,
  collect,
  isPower,
  layout,
  loadout,
  oilHasRoad,
  touches,
  type Pickup,
} from '../../src/game/pickups.ts'
import { insideMall } from '../../src/game/mall.ts'
import {
  coatTime,
  flavours,
  floorPoint,
  floorY,
  resetAfter,
  rollHeight,
  stackContact,
  tippedAt,
} from '../../src/game/works.ts'
import type { FactoryPose } from '../../src/net/protocol.ts'
import { inCity } from '../../src/game/map.ts'
import { onFork, beltVelocity } from '../../src/game/candy.ts'
import { deckHalfWidth, deckSpeedLimit, trackFor, onTrack } from '../../src/game/skyway.ts'
import { climates, lightingModes } from '../../src/game/weather.ts'
import { validRounds } from '../../src/game/rounds.ts'
import {
  cleanName,
  nameError,
  MAX_DRIVERS,
  occupied,
  raceEnded,
  reconnectWindowMs,
  racingSlots,
  type Inventory,
  type Pose,
  type Recovery,
  type Room,
  type Rules,
  type Update,
} from '../../src/net/protocol.ts'
import { raceDistance, RaceTiming } from '../../src/game/timing.ts'
import { RaceOrder } from './order.ts'

// Old sockets carry a full attachment. During a live match, store the
// private seat data once for the room, independently of any one socket.
type Seat = {
  slot: number
  reservedUntil?: number
  nitroReadyAt?: number
  ticket?: string
  kit?: Inventory
  ack?: number
}
type Checkpoint = {
  room: Room
  seats: Seat[]
  poses: (Pose | undefined)[]
  splits: number[][]
  protectedUntil: number[]
  expires: number
}
type Attachment = Seat & { room: Room; away?: Seat[] }
interface Socket extends WebSocket {
  accept(): void
  serializeAttachment(value: Attachment): void
  deserializeAttachment(): Attachment
}
declare const WebSocketPair: new () => { 0: Socket; 1: Socket }
interface State {
  getWebSockets(): Socket[]
  acceptWebSocket(socket: Socket): void
  storage: {
    setAlarm?(time: number): Promise<void>
    get<T>(key: string): Promise<T | undefined>
    put<T>(key: string, value: T): Promise<void>
    delete(key: string): Promise<boolean>
  }
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>
}
export interface Rooms {
  idFromName(name: string): unknown
  get(id: unknown): { fetch(request: Request): Promise<Response> }
}

const send = (socket: Socket, message: Update) => {
  if (socket.readyState === 1) socket.send(JSON.stringify(message))
}
const error = (socket: Socket, reason: string) => send(socket, { type: 'error', reason })

function rulesFrom(url: URL): Rules {
  const choice = (name: string, size: number) => {
    const n = Number(url.searchParams.get(name))
    return Number.isInteger(n) && n >= 0 && n < size ? n : 0
  }
  const tag = url.searchParams.get('tag') === '1'
  const roam = !tag && url.searchParams.get('roam') === '1'
  const rounds = Number(url.searchParams.get('rounds'))
  return {
    ...(roam ? { roam } : tag ? { tag } : {}),
    ...(tag && url.searchParams.get('area') === 'mall' ? { mallOnly: true } : {}),
    ...(tag && url.searchParams.get('area') === 'factory' ? { factoryOnly: true } : {}),
    course: roam || tag ? 0 : choice('course', courses.length),
    lighting: choice('lighting', lightingModes.length),
    weather: choice('weather', climates.length),
    pace: choice('pace', 3),
    rounds: !roam && !tag && validRounds(rounds) ? rounds : 1,
  }
}
function openRoom(rules: Rules): Room {
  return {
    ...rules,
    rounds: validRounds(rules.rounds) ? rules.rounds : 1,
    minimum: 2,
    players: Array(MAX_DRIVERS).fill(null),
    start: 0,
    winner: -1,
    time: 0,
    gates: Array(MAX_DRIVERS).fill(0),
  }
}
function validPlant(value: unknown): value is FactoryPose {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(Number.isFinite) &&
    value[0] >= 0 &&
    value[0] < 8 &&
    value[1] >= 0 &&
    value[1] <= coatTime &&
    Number.isInteger(value[2]) &&
    value[2] >= 0 &&
    value[2] < flavours.length
  )
}
function validPose(p: unknown, circuit: Circuit, car: number, nitro = 0, factory = false): p is Pose {
  if (!Array.isArray(p) || !p.every(Number.isFinite)) return false
  const skyway = p.length === 25 ? trackFor(p[24]) : circuit.track
  const skyline = !!skyway
  if (p.length === 25 && (!skyway || skyway === circuit.track)) return false
  if (!Number.isFinite(nitro) || nitro < 0 || nitro > 1) return false
  // The deck can carry up to 91 m/s through each car's nitro drive
  // ratio on descents. Street driving stays below 190 m/s for all cars.
  const boosted = skyline ? deckSpeedLimit * cars[car].nitro.multiplier + 8 : 190
  const crest = p[23] === 4 || p[23] === 5
  const railDrop = skyway?.railroad && (p[23] === 6 || (p[23] === 7 && onFork(skyway.fork, p[14])))
  const flow =
    skyway?.fork && p.length >= 24 ? beltVelocity(skyway.fork, p[14], p[23] === 3 || p[23] === 5) : 0
  const limit = 125 + (boosted - 125) * (crest || railDrop ? 1 : nitro) + Math.max(0, flow)
  if ((p.length === 24 || p.length === 25) && skyway) {
    if (crest) {
      const ground = onTrack(skyway.at(p[14], p[23] === 5), p[15])
      if (Math.hypot(p[0] - ground.x, p[1] - ground.z) > 3 || p[18] < ground.y - 0.3 || p[18] > ground.y + 65)
        return false
    }
    if (
      p[14] < skyway.entry - 2 ||
      p[14] > skyway.exit + (crest ? 120 : 2) ||
      Math.abs(p[15]) > (skyway.dive && p[23] !== 0 ? 32 : 16) ||
      Math.abs(p[16]) > limit ||
      Math.abs(p[17]) > 85 ||
      Math.abs(p[18]) > 500 ||
      Math.abs(p[19]) > 20 ||
      Math.abs(p[20]) > 50 ||
      Math.abs(p[21]) > 50 ||
      Math.abs(p[22]) > limit ||
      (!railDrop &&
        (skyway.fork
          ? ![0, 2, 4].includes(p[23]) && !((p[23] === 3 || p[23] === 5) && onFork(skyway.fork, p[14]))
          : ![0, 1, 2, 4].includes(p[23])))
    )
      return false
  } else if (p.length !== 14) return false
  const position = { x: p[0], z: p[1] }
  const local = p.length !== 14 && skyway ? skyway.approach.toLocal(position) : position
  return (
    ((factory && p.length === 14 && floorPoint(p[0], p[1])) ||
      (Math.abs(local.x) <
        (skyway?.railroad ? 1900 : skyway?.alpine ? 1650 : skyway?.candy ? 1320 : skyline ? 755 : 600) &&
        Math.abs(local.z) < (skyway?.alpine ? 2800 : skyway?.railroad ? 1850 : skyline ? 1750 : 650))) &&
    Math.abs(p[2]) < 100000 &&
    Math.hypot(p[3], p[4]) < limit &&
    Math.abs(p[5]) < 20 &&
    p[6] >= 0 &&
    p[6] <= 20000 &&
    Number.isInteger(p[7]) &&
    p[7] >= -1 &&
    p[7] <= 6 &&
    p[8] >= 0 &&
    p[8] <= 1 &&
    p[9] >= 0 &&
    p[9] <= 1 &&
    Math.abs(p[10]) <= 1 &&
    (p[11] === 0 || p[11] === 1) &&
    Number.isInteger(p[12]) &&
    p[13] >= -20 &&
    p[13] < circuit.length + 10
  )
}

// Drivers report each crossing immediately, even between normal updates.
// Only the room advances the shared score and decides the winner.
export function crosses(route: Circuit, next: number, pose: Pose, elapsed: number, rounds = 1) {
  const count = route.gates.length
  if (pose[23] === 2 || pose[23] === 6 || pose[23] === 7) return false
  if (pose.length === 25 || next < 0 || next >= count * rounds || pose[12] !== next + 1) return false
  const gate = route.gates[next % count]
  if (!gate || elapsed * 105 < Math.floor(next / count) * route.length + gate.s) return false
  const dx = pose[0] - gate.x
  const dz = pose[1] - gate.z
  const skyway = route.track
  if (
    skyway &&
    gate.s > skyway.entry &&
    !(skyway.onFloor(gate.s) && pose.length === 14) &&
    (gate.s < skyway.exit || (gate.s === skyway.exit && pose[23] === 4))
  ) {
    return (
      pose.length === 24 &&
      (pose[23] === 0 ||
        pose[23] === 4 ||
        ((pose[23] === 3 || pose[23] === 5) && gate.s === skyway.fork?.end)) &&
      pose[16] > 0 &&
      pose[14] >= gate.s - 0.02 &&
      pose[14] <= gate.s + 3.8 &&
      Math.abs(pose[15]) < deckHalfWidth &&
      Math.hypot(dx, dz) < 12 &&
      Math.abs(pose[18] - skyway.at(gate.s).pos.y) < (pose[23] === 4 || pose[23] === 5 ? 65 : 9)
    )
  }
  const s = Math.sin(gate.heading),
    c = Math.cos(gate.heading)
  const ahead = dx * s - dz * c
  return ahead >= -0.05 && ahead <= 4.1 && Math.abs(dx * c + dz * s) < 15.1 && pose[3] * s - pose[4] * c > 0
}

export class RaceRoom {
  private ctx: State
  private sockets = new Map<Socket, number>()
  private last = Array<number>(MAX_DRIVERS).fill(0)
  private order = new RaceOrder()
  private timing = new RaceTiming()
  private contacts = new TagContacts()
  private poses: (Pose | undefined)[] = []
  private floorLift: (number | undefined)[] = []
  private protectedUntil: number[] = []
  private kits: Inventory[] = Array.from({ length: MAX_DRIVERS }, loadout)
  private tickets: (string | undefined)[] = []
  private away = new Map<number, number>()
  private receipts: number[] = []
  private nitroReadyAt: number[] = []
  private splits: number[][] = []
  private expires = 0
  private alarmAt = 0
  private pickups?: Pickup[]
  private rules?: Rules
  private room!: Room
  private circuit!: Circuit
  constructor(ctx: State) {
    this.ctx = ctx
    for (const socket of ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment()
      this.sockets.set(socket, attachment.slot)
      this.restoreSeat(attachment)
      for (const seat of attachment.away ?? []) {
        this.away.set(seat.slot, seat.reservedUntil ?? Date.now() + reconnectWindowMs)
        this.restoreSeat(seat)
      }
      this.room = attachment.room
    }
    if (this.room) this.circuit = new Circuit(this.room.course)
    if (ctx.storage) {
      void ctx.blockConcurrencyWhile(async () => {
        const [rules, saved] = await Promise.all([
          ctx.storage.get<Rules>('rules'),
          ctx.storage.get<Checkpoint>('match'),
        ])
        this.rules = rules
        if (!saved || (this.room && saved.room.start !== this.room.start)) return
        this.expires = saved.expires
        if (!this.sockets.size) {
          if (this.expire(Date.now())) return
          this.room = saved.room
          this.circuit = new Circuit(this.room.course)
        }
        this.protectedUntil = saved.protectedUntil
        this.poses = saved.poses
        this.splits = saved.splits
        const here = new Set(this.sockets.values())
        for (const seat of saved.seats) {
          this.restoreSeat(seat)
          const id = seat.slot
          if (!here.has(id)) {
            this.away.set(id, seat.reservedUntil ?? saved.expires)
            if (this.room.roam) this.room.players[id]!.ready = false
          }
          // Rebuild the timing curve from validated checkpoints on a cold start.
          this.splits[id]?.forEach((time, i) => {
            const count = this.circuit.gates.length
            this.timing.record(
              id,
              Math.floor(i / count) * this.circuit.length + this.circuit.gates[i % count].s,
              time,
            )
          })
        }
        for (const id of occupied(this.room)) {
          if (!here.has(id) && !this.tickets[id]) this.room.players[id] = null
        }
        if (!here.has(this.room.host!)) this.room.host = this.sockets.values().next().value
      })
    }
  }
  private restoreSeat(seat: Seat) {
    this.tickets[seat.slot] = seat.ticket
    this.receipts[seat.slot] = seat.ack ?? 0
    this.nitroReadyAt[seat.slot] = seat.nitroReadyAt ?? 0
    if (seat.kit) this.kits[seat.slot] = seat.kit
  }
  fetch(request: Request) {
    const now = Date.now()
    this.expire(now)
    this.endTag(now)
    const { 0: client, 1: socket } = new WebSocketPair()
    // Only the returning tab knows its ticket. Keep it off share links,
    // room broadcasts and URLs. A room code alone never reclaims a car.
    const protocol = request.headers.get('Sec-WebSocket-Protocol')
    const resume = protocol?.startsWith('resume.') ? protocol : undefined
    const upgrade = {
      status: 101,
      webSocket: client,
      headers: resume ? { 'Sec-WebSocket-Protocol': resume } : undefined,
    }
    const url = new URL(request.url)
    const create = url.searchParams.get('create') === '1'
    const exists = this.sockets.size > 0 || !!this.rules
    const full = this.sockets.size >= MAX_DRIVERS
    const reject = (code: number, reason: string) => {
      socket.accept()
      socket.close(code, reason)
      return new Response(null, upgrade)
    }
    if (resume) {
      const slot = this.tickets.indexOf(resume.slice(7))
      if (slot < 0 || !this.room?.start || !this.room.players[slot])
        return reject(4008, 'This race is no longer available.')
      // Close and resume notifications can arrive in either order.
      for (const [old, id] of this.sockets)
        if (id === slot) {
          this.sockets.delete(old)
          if (old.readyState === 1) old.close(1000, 'Resumed')
        }
      this.away.delete(slot)
      this.room.host ??= slot
      if (this.room.roam) this.room.players[slot]!.ready = true
      this.ctx.acceptWebSocket(socket)
      this.sockets.set(socket, slot)
      this.broadcast(socket)
      return new Response(null, upgrade)
    }
    // The room itself arbitrates collisions, including simultaneous hosts.
    // A mistyped invite must never allocate a second lobby.
    if (create && exists) return reject(4006, 'Code already used.')
    if (!create && !exists && /\/\d{6}$/.test(url.pathname)) return reject(4007, 'Unknown code.')
    if (full) return reject(4004, 'All four places are taken.')
    if (this.room?.start && !this.room.roam && !raceEnded(this.room)) return reject(4005, 'Race in progress.')
    if (!this.sockets.size && (!this.room?.start || raceEnded(this.room))) {
      this.away.clear()
      this.tickets = []
      if (!this.rules) {
        this.rules = rulesFrom(url)
        void this.ctx.storage.put('rules', this.rules)
      }
      this.room = openRoom(this.rules)
      this.circuit = new Circuit(this.room.course)
    }
    if (raceEnded(this.room)) this.releaseAway()
    // Migrate a sleeping two-seat lobby without breaking its existing URL.
    while (this.room.players.length < MAX_DRIVERS) {
      this.room.players.push(null)
      this.room.gates.push(0)
    }
    // Free Roam allows late joins. Give disconnected drivers the full
    // retry window before letting a newcomer take their place.
    if (this.room.roam && !this.room.players.includes(null)) {
      const vacant = Array.from(this.away).find(([, until]) => now >= until)?.[0]
      if (vacant === undefined) return reject(4004, 'All four places are taken.')
      this.away.delete(vacant)
      this.room.players[vacant] = null
      this.tickets[vacant] = undefined
    }
    const slot = this.room.players.indexOf(null)
    this.room.host ??= occupied(this.room)[0] ?? slot
    this.room.players[slot] = { name: '', car: 0, ready: false }
    this.ctx.acceptWebSocket(socket)
    this.sockets.set(socket, slot)
    this.broadcast()
    return new Response(null, upgrade)
  }
  private releaseAway() {
    for (const slot of this.away.keys()) {
      this.room.players[slot] = null
      this.tickets[slot] = undefined
    }
    this.away.clear()
  }
  private seat(slot: number): Seat {
    return {
      slot,
      ticket: this.tickets[slot],
      reservedUntil: this.away.get(slot),
      nitroReadyAt: this.nitroReadyAt[slot],
      kit: this.kits[slot],
      ack: this.receipts[slot],
    }
  }
  private recovery(slot: number): Recovery {
    return {
      pose: this.poses[slot],
      nitroReadyAt: this.nitroReadyAt[slot],
      kit: this.kits[slot],
      splits: this.splits[slot] ?? [],
      ack: this.receipts[slot] ?? 0,
    }
  }
  private expire(now: number) {
    if (!this.expires || this.sockets.size || now < this.expires) return false
    this.clearCheckpoint()
    this.tickets = []
    this.away.clear()
    if (this.rules) this.room = openRoom(this.rules)
    return true
  }
  private clearCheckpoint() {
    if (this.expires) void this.ctx.storage.delete('match')
    this.expires = 0
  }
  // The Durable Object has one alarm. Never replace an earlier Tag buzzer
  // with a later cleanup. An early cleanup can just recheck the deadline.
  private schedule() {
    const room = this.room
    const at = room.chase && !raceEnded(room) ? room.start + tagDuration * 1000 : this.expires
    if (at && (!this.alarmAt || this.alarmAt > at)) {
      this.alarmAt = at
      void this.ctx.storage?.setAlarm?.(at)
    }
  }
  private checkpoint(now: number) {
    if (!this.ctx.storage) return
    const seats = occupied(this.room)
      .filter((id) => this.tickets[id])
      .map((id) => this.seat(id))
    if (!this.room.start || !seats.length) return this.clearCheckpoint()
    // A Tag buzzer while everyone is offline must not extend the reservation.
    if (this.sockets.size || !this.expires || !raceEnded(this.room)) this.expires = now + reconnectWindowMs
    void this.ctx.storage.put<Checkpoint>('match', {
      room: this.room,
      seats,
      poses: this.poses,
      splits: this.splits,
      protectedUntil: this.protectedUntil,
      expires: this.expires,
    })
    this.schedule()
  }
  private save() {
    // Keep attachments small. Recovery must also work during a rolling
    // upgrade from rooms whose only records were on the sockets.
    const away =
      !this.ctx.storage && this.away.size
        ? Array.from(this.away.keys(), (slot) => this.seat(slot))
        : undefined
    for (const [socket, slot] of this.sockets) {
      if (socket.readyState !== 1) continue
      const seat = this.ctx.storage ? { slot, ticket: this.tickets[slot] } : this.seat(slot)
      socket.serializeAttachment({ ...seat, room: this.room, away })
    }
  }
  private broadcast(returning?: Socket, orderOnly = false) {
    const now = Date.now()
    if (!orderOnly) this.checkpoint(now)
    this.save()
    for (const [socket, slot] of this.sockets)
      send(socket, {
        type: 'state',
        room: this.room,
        slot,
        now,
        ticket: this.tickets[slot],
        recovery: socket === returning ? this.recovery(slot) : undefined,
      })
  }
  alarm() {
    this.alarmAt = 0
    const now = Date.now()
    if (this.expire(now) || !this.room?.start) return
    this.endTag(now)
    if (this.expires <= now && this.sockets.size) this.checkpoint(now)
    else this.schedule()
  }
  private endTag(now: number) {
    const room = this.room
    if (!room?.chase || !room.start || raceEnded(room) || now < room.start + tagDuration * 1000) return
    room.time = tagDuration
    for (const driver of room.players) if (driver) driver.ready = false
    this.broadcast()
  }
  private finish(winner: number | undefined, now: number) {
    if (winner === undefined) {
      this.room.noFinish = true
      delete this.room.leader
    } else {
      this.room.winner = winner
      this.room.leader = winner
      this.room.order = [winner, ...(this.room.order ?? occupied(this.room)).filter((i) => i !== winner)]
    }
    this.room.time = (now - this.room.start) / 1000
    const rounds = this.room.rounds ?? 1
    if (winner !== undefined && this.room.gates[winner] === this.circuit.gates.length * rounds) {
      const positions = this.room.gates.map((passed, slot) =>
        raceDistance(this.circuit, passed, this.poses[slot]?.[13]),
      )
      this.room.gaps = this.timing.atFlag(winner, this.circuit.length * rounds, this.room.time, positions)
    }
    for (const driver of this.room.players) if (driver) driver.ready = false
    this.broadcast()
  }
  private readyGrid(now: number) {
    const room = this.room
    const slots = occupied(room).filter((id) => !this.away.has(id))
    if (slots.length >= (room.minimum ?? 2) && slots.every((i) => room.players[i]!.ready)) {
      this.releaseAway()
      this.tickets = room.players.map((driver) => (driver ? crypto.randomUUID() : undefined))
      delete room.noFinish
      room.start = room.roam ? now : now + 3500
      room.time = 0
      room.winner = -1
      if (room.tag) {
        const last = room.chase?.it
        const first =
          last !== undefined && slots.includes(last) ? last : slots[Math.floor(Math.random() * slots.length)]
        room.chase = newTag(first)
        this.contacts = new TagContacts()
      } else if (!room.roam) {
        room.order = slots
        room.leader = slots[0]
      }
      this.order = new RaceOrder()
      this.timing = new RaceTiming()
      delete room.topples
      delete room.gaps
      delete room.offTrack
      delete room.retired
      room.gates.fill(0)
      this.last.fill(0)
      this.poses = []
      this.floorLift = []
      this.receipts = []
      this.nitroReadyAt = []
      this.splits = []
      this.protectedUntil = []
      this.kits = Array.from({ length: MAX_DRIVERS }, loadout)
      this.pickups = layout(this.circuit, room.pace, room.roam, room.tag, room.mallOnly, room.factoryOnly)
    }
    this.broadcast()
  }
  webSocketMessage(socket: Socket, message: string | ArrayBuffer) {
    const slot = this.sockets.get(socket)
    if (slot === undefined || typeof message !== 'string' || message.length > 768) return
    let data
    try {
      data = JSON.parse(message)
    } catch {
      return
    }
    const now = Date.now()
    const room = this.room
    this.endTag(now)
    // Checkpoint motion occasionally for sudden Worker loss. Scoring,
    // inventory and membership mutations are always saved immediately.
    if (room.start && !raceEnded(room) && this.expires - now <= reconnectWindowMs - 15000)
      this.checkpoint(now)
    if (data?.type === 'ping' && Number.isFinite(data.sent)) {
      send(socket, { type: 'pong', now, sent: data.sent })
      return
    }
    const waiting = !room.start || raceEnded(room)
    const mayConfigure = waiting && slot === (room.host ?? 0)
    if (data?.type === 'rounds' && !room.roam && !room.tag && mayConfigure && !room.players[slot]!.ready) {
      if (!validRounds(data.count) || data.count === (room.rounds ?? 1)) return
      room.rounds = data.count
      const { course, lighting, pace, weather, rounds } = room
      this.rules = { course, lighting, pace, weather, rounds }
      void this.ctx.storage?.put('rules', this.rules)
      // Changing the length of the game needs a new ready signal from everyone.
      for (const driver of room.players) if (driver) driver.ready = false
      this.broadcast()
      return
    }
    if (data?.type === 'area' && room.tag && mayConfigure && !room.players[slot]!.ready) {
      if (
        typeof data.mallOnly !== 'boolean' ||
        (data.factoryOnly !== undefined && typeof data.factoryOnly !== 'boolean') ||
        (data.mallOnly && data.factoryOnly)
      )
        return
      if (data.mallOnly === !!room.mallOnly && !!data.factoryOnly === !!room.factoryOnly) return
      room.mallOnly = data.mallOnly
      room.factoryOnly = !!data.factoryOnly
      const { course, lighting, pace, weather, rounds, tag, mallOnly, factoryOnly } = room
      this.rules = { course, lighting, pace, weather, rounds, tag, mallOnly, factoryOnly }
      void this.ctx.storage?.put('rules', this.rules)
      for (const driver of room.players) if (driver) driver.ready = false
      this.broadcast()
      return
    }
    if (data?.type === 'minimum' && mayConfigure) {
      if (!Number.isInteger(data.count) || data.count < 2 || data.count > MAX_DRIVERS) return
      room.minimum = data.count
      this.readyGrid(now)
      return
    }
    const joining = room.roam && !waiting && !room.players[slot]!.ready
    if (data?.type === 'ready' && (waiting || joining)) {
      if (data.ready === false) {
        room.players[slot]!.ready = false
        this.broadcast()
        return
      }
      if (typeof data.name !== 'string' || !Number.isInteger(data.car) || !cars[data.car]) return
      if (room.tag && (!!data.mallOnly !== !!room.mallOnly || !!data.factoryOnly !== !!room.factoryOnly))
        return error(socket, 'Check the Tag area and ready up again. Refresh if you cannot see it.')
      if (room.tag && data.tag !== true) return error(socket, 'Refresh Jellyracer to join Tag.')
      if (room.roam && data.roam !== true) return error(socket, 'Refresh Jellyracer to join Free Roam.')
      if (data.rounds !== undefined && data.rounds !== (room.rounds ?? 1))
        return error(socket, 'The host changed the lap count. Check it and ready up again.')
      // Older tabs stop and wait for points after the first lap.
      if ((room.rounds ?? 1) > 1 && data.continuous !== true)
        return error(socket, 'Refresh Jellyracer to race continuous laps.')
      const name = cleanName(data.name)
      const reason = nameError(name)
      if (reason) return error(socket, reason)
      if (room.players.some((p, i) => i !== slot && p?.name.toLowerCase() === name.toLowerCase()))
        return error(socket, 'Another driver already chose that name.')
      room.players[slot] = { name, car: data.car, ready: true }
      if (joining) {
        this.tickets[slot] = crypto.randomUUID()
        this.kits[slot] = loadout()
        this.nitroReadyAt[slot] = 0
        this.last[slot] = this.protectedUntil[slot] = this.receipts[slot] = 0
        delete this.poses[slot]
        this.broadcast()
      } else this.readyGrid(now)
      return
    }
    if (waiting || joining || data?.start !== room.start || room.retired?.includes(slot)) return
    const seq = Number.isSafeInteger(data.seq) && data.seq > 0 ? data.seq : 0
    if (seq && seq <= (this.receipts[slot] ?? 0)) {
      send(socket, { type: 'ack', start: room.start, seq })
      return
    }
    const confirm = () => {
      if (!seq) return
      this.receipts[slot] = seq
      send(socket, { type: 'ack', start: room.start, seq })
    }
    if (
      !room.roam &&
      !room.tag &&
      data.type === 'offTrack' &&
      this.circuit.skyline &&
      room.pace === 2 &&
      now >= room.start
    ) {
      confirm()
      room.offTrack = slot
      ;(room.retired ??= []).unshift(slot)
      const active = (room.order ?? occupied(room)).filter((i) => !room.retired!.includes(i))
      room.order = [...active, ...room.retired]
      room.leader = active[0]
      // In a multi-lap race even the last car still has to go the distance.
      if (!active.length || (active.length === 1 && (room.rounds ?? 1) === 1)) this.finish(active[0], now)
      else this.broadcast()
      return
    }
    if (
      (data.type !== 'pose' && data.type !== 'power') ||
      !validPose(data.pose, this.circuit, room.players[slot]!.car, data.nitro, !room.tag || room.factoryOnly)
    )
      return
    const pose: Pose = data.pose
    if (data.plant !== undefined && !validPlant(data.plant)) return
    const plant: FactoryPose | undefined = data.plant
    const factory = floorPoint(pose[0], pose[1])
    const floor = factory && (pose.length === 14 || (Math.abs(pose[18] - floorY) < 0.36 && pose[23] === 0))
    if (plant?.[0] && !floor) return
    if (
      room.tag &&
      (pose.length !== 14 ||
        !(room.factoryOnly ? factory : inCity(pose[0], pose[1], 14)) ||
        pose[12] !== 0 ||
        pose[13] !== 0)
    )
      return
    if (room.mallOnly && !insideMall(pose[0], pose[1])) return
    if (room.roam && pose[12] !== 0) return
    const passed = room.gates[slot]
    // Power events bypass the pose throttle. They never advance gates or
    // change the room order. Only spending a charge is visible to peers.
    if (data.type === 'power') {
      if (now < room.start || pose[12] !== passed || (pose.length !== 14 && pose[23] !== 0 && pose[23] !== 3))
        return
      const kit = this.kits[slot]
      const { use, take } = data.action ?? {}
      if (isPower(use) && take === undefined) {
        if (!kit.stock[use] || (use === 1 && !oilHasRoad(pose[14], trackFor(pose[24] ?? room.course)))) return
        kit.stock[use]--
        // A single snapshot resolves simultaneous blasts and range boundaries.
        // The shooter supplies only the trigger, never a list of opponents.
        let targets: number[] | undefined
        if (use === 3) {
          const aim = cone(icePose(pose, room.course), cars[room.players[slot]!.car].half)
          targets = racingSlots(room).filter((id) => {
            const other = this.poses[id]
            if (id === slot || !other || this.away.has(id) || now < this.protectedUntil[id]) return false
            if (
              (other.length !== 14 && other[23] !== 0 && other[23] !== 3) ||
              !inBlast(aim, icePose(other, room.course))
            )
              return false
            this.protectedUntil[id] = now + (iceDuration + thawProtection) * 1000
            return true
          })
        }
        for (const [peer, id] of this.sockets) {
          if (slot !== id || use === 3)
            send(peer, {
              type: 'pose',
              slot,
              kind: use,
              targets,
              start: room.start,
              pose,
              now,
              nitro: data.nitro,
            })
        }
      } else if (Number.isInteger(take) && use === undefined) {
        const item = (this.pickups ??= layout(
          this.circuit,
          room.pace,
          room.roam,
          room.tag,
          room.mallOnly,
          room.factoryOnly,
        ))[take]
        if (
          !item ||
          (plant?.[0] ?? 0) > 1.65 ||
          (room.roam ? item.road !== pose[24] : pose.length === 25) ||
          !touches(item, pose[0], pose[1], pose[14], pose[15], pose[23] === 3, 0.01)
        )
          return
        // Use the same personal refill as local free roam. Only outstanding
        // timers need to survive Durable Object hibernation.
        if (room.roam || room.tag) {
          for (const [id, at] of Object.entries(kit.refills ?? {})) {
            if (now + 150 < at) continue
            kit.collected[+id >> 5] &= ~(1 << (+id & 31))
            delete kit.refills![+id]
          }
        }
        if (!collect(kit, item)) return
        if (room.roam || room.tag) (kit.refills ??= {})[take] = now + bottleReturnSeconds * 1000
      } else return
      confirm()
      if (this.ctx.storage) this.checkpoint(now)
      else socket.serializeAttachment({ ...socket.deserializeAttachment(), ...this.seat(slot), room })
      return
    }
    const previousPose = this.poses[slot]
    if (pose[12] !== passed) {
      const elapsed = (now - room.start) / 1000
      if (!crosses(this.circuit, passed, pose, elapsed, room.rounds)) return
      confirm()
      ;(this.splits[slot] ??= []).push(elapsed)
      room.gates[slot]++
      this.poses[slot] = pose
      const count = this.circuit.gates.length
      if (room.gates[slot] === count * (room.rounds ?? 1)) {
        this.finish(slot, now)
        return
      }
      if (room.gates[slot] % count === 0) this.kits[slot].collected.length = 0
    } else if (now - this.last[slot] < 20) return
    const previousLift = now - this.last[slot] <= 200 ? this.floorLift[slot] : undefined
    const lift = plant?.[0] ?? 0
    this.floorLift[slot] = floor ? lift : undefined
    this.poses[slot] = pose
    this.last[slot] = now
    if (now >= room.start && floor && Math.hypot(pose[3], pose[4]) > 2) {
      // Same swept contact as the fixed-step local collision, including
      // a boosted bumper which can skip an entire crate between packets.
      const seconds = (now - room.start) / 1000
      const half = cars[room.players[slot]!.car].half
      const dx = (previousPose?.[0] ?? pose[0]) - pose[0],
        dz = (previousPose?.[1] ?? pose[1]) - pose[1]
      const steps = previousLift === undefined ? 0 : Math.ceil(Math.hypot(dx, dz))
      for (let i = steps > 16 ? 0 : Math.max(0, steps - 1); i >= 0; i--) {
        const k = i / Math.max(1, steps)
        // Sweep in height too, and never join across a reconnect, a fall
        // from a deck or a stale packet.
        if (lift + k * ((previousLift ?? lift) - lift) > 1.8) continue
        const stack = stackContact(pose[0] + k * dx, pose[1] + k * dz, pose[2], half)
        if (!stack || tippedAt(room.topples ?? [], stack.id, seconds) >= 0) continue
        room.topples = (room.topples ?? []).filter((t) => seconds - t.at < resetAfter)
        room.topples.push({ id: stack.id, at: seconds, by: slot })
        this.broadcast()
        break
      }
    }
    this.nitroReadyAt[slot] =
      Number.isSafeInteger(data.recharge) && data.recharge > 0 ? now + Math.min(25000, data.recharge) : 0
    if (room.chase) {
      if (now >= room.start) {
        const at = Number.isFinite(data.sampled)
          ? Math.max(room.start, now - 250, Math.min(data.sampled, now))
          : now
        const half = cars[room.players[slot]!.car].half
        // The room owns Ice Blast hits. Compare the time of the actual
        // contact, even if a late packet arrives after the chaser thaws.
        const protectedUntil = this.protectedUntil[room.chase.it] ?? 0
        if (
          this.contacts.sample(
            room.chase,
            slot,
            {
              x: pose[0],
              z: pose[1],
              y: factory ? rollHeight(pose[0], pose[1]) + (plant?.[0] ?? 0) : 0,
              heading: pose[2],
              half,
              at: at - room.start,
            },
            (now - room.start) / 1000,
            protectedUntil - thawProtection * 1000 - room.start,
          )
        )
          this.broadcast()
      }
    } else if (!room.roam) {
      if (now >= room.start) {
        const distance = raceDistance(this.circuit, room.gates[slot], pose[13])
        this.timing.record(slot, distance, (now - room.start) / 1000)
      }
      const previous = room.order ?? occupied(room)
      const active = previous.filter((i) => !room.retired?.includes(i))
      const ranked =
        now >= room.start
          ? this.order.update(slot, room.gates[slot], pose[13], now, data.sampled, active, room.gates)
          : active
      if (room.gates[slot] !== passed || ranked.some((id, i) => previous[i] !== id)) {
        room.order = [...ranked, ...(room.retired ?? [])]
        room.leader = ranked[0]
        this.broadcast(undefined, room.gates[slot] === passed)
      }
    }
    for (const [peer, i] of this.sockets) {
      if (i !== slot)
        send(peer, { type: 'pose', slot, pose, start: room.start, now, nitro: data.nitro, plant })
    }
  }
  webSocketClose(socket: Socket, code = 1000) {
    const slot = this.sockets.get(socket)
    if (slot === undefined) return
    this.endTag(Date.now())
    this.sockets.delete(socket)
    const room = this.room
    if (room.tag) this.contacts.forget(slot)
    if (code !== 1000 && room.start && this.tickets[slot]) {
      // Even the last driver to lose connectivity keeps a seat. A clean
      // Leave action still frees it immediately.
      this.away.set(slot, Date.now() + reconnectWindowMs)
      if (room.roam) room.players[slot]!.ready = false
      if (room.host === slot) room.host = this.sockets.values().next().value
      this.broadcast()
      return
    }
    this.tickets[slot] = undefined
    room.players[slot] = null
    if (room.host === slot) room.host = occupied(room).find((id) => !this.away.has(id))
    if (room.roam && room.start && (this.sockets.size || this.away.size)) {
      delete this.poses[slot]
      this.broadcast()
      return
    }
    if (room.start && !raceEnded(room) && occupied(room).length >= 2) {
      if (room.chase) {
        if (room.chase.it === slot) {
          const next = occupied(room).find((i) => !this.away.has(i)) ?? occupied(room)[0]
          changeIt(room.chase, next, Math.max(0, (Date.now() - room.start) / 1000), true)
        }
        this.broadcast()
        return
      }
      room.order = (room.order ?? occupied(room)).filter((i) => i !== slot)
      room.retired = room.retired?.filter((i) => i !== slot)
      if (room.offTrack === slot) room.offTrack = room.retired?.[0]
      const remaining = racingSlots(room)
      room.leader = room.order[0]
      if (!remaining.length || (remaining.length === 1 && (room.rounds ?? 1) === 1))
        this.finish(remaining[0], Date.now())
      else this.broadcast()
      return
    }
    if (!room.start || raceEnded(room)) {
      // A driver leaving the lobby must not clear the others' choices.
      this.readyGrid(Date.now())
      return
    }
    room.start = 0
    delete room.chase
    this.tickets = []
    this.releaseAway()
    room.winner = -1
    delete room.noFinish
    delete room.leader
    delete room.offTrack
    delete room.order
    delete room.gaps
    delete room.retired
    room.time = 0
    room.gates.fill(0)
    for (const driver of room.players) if (driver) driver.ready = false
    this.broadcast()
  }
  webSocketError(socket: Socket) {
    this.webSocketClose(socket, 1006)
  }
}
