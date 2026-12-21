import { Circuit, courses } from '../../src/game/circuit.ts'
import { cars } from '../../src/game/cars.ts'
import {
  collect,
  isPower,
  layout,
  loadout,
  oilHasRoad,
  touches,
  type Loadout,
  type Pickup,
} from '../../src/game/pickups.ts'
import { deckHalfWidth, deckSpeedLimit } from '../../src/game/skyway.ts'
import { climates, lightingModes } from '../../src/game/weather.ts'
import { hasNextRound, newSeries, scoreRound, validRounds } from '../../src/game/rounds.ts'
import {
  cleanName,
  nameError,
  MAX_DRIVERS,
  occupied,
  racingSlots,
  type Pose,
  type Room,
  type Rules,
  type Update,
} from '../../src/net/protocol.ts'
import { RaceOrder } from './order.ts'

// Live names, progress and results only exist with the socket attachments.
// Persist just the game settings so old links reopen the same race.
type Attachment = { slot: number; room: Room; kit?: Loadout }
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
    get<T>(key: string): Promise<T | undefined>
    put<T>(key: string, value: T): Promise<void>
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
  const rounds = Number(url.searchParams.get('rounds'))
  return {
    course: choice('course', courses.length),
    lighting: choice('lighting', lightingModes.length),
    weather: choice('weather', climates.length),
    pace: choice('pace', 3),
    rounds: validRounds(rounds) ? rounds : 1,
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
function validPose(p: unknown, circuit: Circuit, car: number, nitro = 0): p is Pose {
  const skyway = circuit.track
  const skyline = !!skyway
  if (!Array.isArray(p) || !p.every(Number.isFinite)) return false
  if (!Number.isFinite(nitro) || nitro < 0 || nitro > 1) return false
  // The deck can carry up to 91 m/s through each car's nitro drive
  // ratio on descents. Street driving stays below 190 m/s for all cars.
  const boosted = skyline ? deckSpeedLimit * cars[car].nitro.multiplier + 8 : 190
  const limit = 125 + (boosted - 125) * nitro
  if (p.length === 24 && skyline) {
    if (
      p[14] < skyway.entry - 2 ||
      p[14] > skyway.exit + 2 ||
      Math.abs(p[15]) > (skyway.dive && p[23] !== 0 ? 32 : 16) ||
      Math.abs(p[16]) > limit ||
      Math.abs(p[17]) > 85 ||
      Math.abs(p[18]) > 500 ||
      Math.abs(p[19]) > 20 ||
      Math.abs(p[20]) > 50 ||
      Math.abs(p[21]) > 50 ||
      Math.abs(p[22]) > limit ||
      ![0, 1, 2].includes(p[23])
    )
      return false
  } else if (p.length !== 14) return false
  return (
    Math.abs(p[0]) < (skyway?.alpine ? 1650 : skyline ? 755 : 600) &&
    Math.abs(p[1]) < (skyway?.alpine ? 2800 : skyline ? 1750 : 650) &&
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
    p[13] < (skyway?.alpine ? circuit.length + 10 : 5000)
  )
}

// Drivers report each crossing immediately, even between normal updates.
// Only the room advances the shared score and decides the winner.
export function crosses(route: Circuit, next: number, pose: Pose, elapsed: number) {
  const gate = route.gates[next]
  if (!gate || pose[12] !== next + 1 || elapsed * 105 < gate.s) return false
  const dx = pose[0] - gate.x
  const dz = pose[1] - gate.z
  const skyway = route.track
  if (skyway && gate.s > skyway.entry && gate.s < skyway.exit) {
    return (
      pose.length === 24 &&
      pose[23] === 0 &&
      pose[16] > 0 &&
      pose[14] >= gate.s - 0.02 &&
      pose[14] <= gate.s + 3.8 &&
      Math.abs(pose[15]) < deckHalfWidth &&
      Math.hypot(dx, dz) < 12 &&
      Math.abs(pose[18] - skyway.at(gate.s).pos.y) < 9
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
  private kits = Array.from({ length: MAX_DRIVERS }, loadout)
  private pickups?: Pickup[]
  private rules?: Rules
  private room!: Room
  private circuit!: Circuit
  constructor(ctx: State) {
    this.ctx = ctx
    for (const socket of ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment()
      this.sockets.set(socket, attachment.slot)
      if (attachment.kit) this.kits[attachment.slot] = attachment.kit
      this.room = attachment.room
    }
    if (this.room) this.circuit = new Circuit(this.room.course)
    if (ctx.storage) {
      void ctx.blockConcurrencyWhile(async () => {
        this.rules = await ctx.storage.get<Rules>('rules')
      })
    }
  }
  fetch(request: Request) {
    const { 0: client, 1: socket } = new WebSocketPair()
    const upgrade = { status: 101, webSocket: client }
    const url = new URL(request.url)
    const create = url.searchParams.get('create') === '1'
    const exists = this.sockets.size > 0 || !!this.rules
    const full = this.sockets.size >= MAX_DRIVERS
    const reject = (code: number, reason: string) => {
      socket.accept()
      socket.close(code, reason)
      return new Response(null, upgrade)
    }
    // The room itself arbitrates collisions, including simultaneous hosts.
    // A mistyped invite must never allocate a second lobby.
    if (create && exists) return reject(4006, 'Code already used.')
    if (!create && !exists && /\/\d{6}$/.test(url.pathname)) return reject(4007, 'Unknown code.')
    if (full) return reject(4004, 'All four places are taken.')
    // A vacant seat must not let a newcomer inherit points between rounds.
    if (this.sockets.size && this.room.start && (this.room.winner < 0 || hasNextRound(this.room.series)))
      return reject(4005, 'Race in progress.')
    if (!this.sockets.size) {
      if (!this.rules) {
        this.rules = rulesFrom(url)
        void this.ctx.storage.put('rules', this.rules)
      }
      this.room = openRoom(this.rules)
      this.circuit = new Circuit(this.room.course)
    }
    // Migrate a sleeping two-seat lobby without breaking its existing URL.
    while (this.room.players.length < MAX_DRIVERS) {
      this.room.players.push(null)
      this.room.gates.push(0)
    }
    const slot = this.room.players.indexOf(null)
    this.room.host ??= occupied(this.room)[0] ?? slot
    this.room.players[slot] = { name: '', car: 0, ready: false }
    this.ctx.acceptWebSocket(socket)
    this.sockets.set(socket, slot)
    this.broadcast()
    return new Response(null, upgrade)
  }
  private save() {
    for (const [socket, slot] of this.sockets)
      socket.serializeAttachment({ slot, room: this.room, kit: this.kits[slot] })
  }
  private broadcast() {
    this.save()
    const now = Date.now()
    for (const [socket, slot] of this.sockets) send(socket, { type: 'state', room: this.room, slot, now })
  }
  private finish(winner: number, now: number) {
    this.room.winner = winner
    this.room.leader = winner
    this.room.order = [winner, ...(this.room.order ?? occupied(this.room)).filter((i) => i !== winner)]
    this.room.time = (now - this.room.start) / 1000
    if (this.room.series) {
      const completed = this.room.gates[winner] === this.circuit.gates.length
      scoreRound(this.room.series, this.room.order, completed ? this.room.time : 0, this.room.retired)
    }
    for (const driver of this.room.players) if (driver) driver.ready = false
    this.broadcast()
  }
  private readyGrid(now: number) {
    const room = this.room
    const slots = occupied(room)
    const between = room.winner >= 0 && hasNextRound(room.series)
    if (slots.length >= (between ? 2 : (room.minimum ?? 2)) && slots.every((i) => room.players[i]!.ready)) {
      if (between) room.series!.round++
      else room.series = newSeries(room.rounds, room.players.length)
      room.start = now + 3500
      room.time = 0
      room.winner = -1
      room.order = slots
      room.leader = slots[0]
      this.order = new RaceOrder()
      delete room.offTrack
      delete room.retired
      room.gates.fill(0)
      this.last.fill(0)
      this.kits = Array.from({ length: MAX_DRIVERS }, loadout)
      this.pickups = layout(this.circuit, room.pace)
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
    if (data?.type === 'ping' && Number.isFinite(data.sent)) {
      send(socket, { type: 'pong', now, sent: data.sent })
      return
    }
    const waiting = !room.start || room.winner >= 0
    const between = room.winner >= 0 && hasNextRound(room.series)
    const mayConfigure = waiting && !between && slot === (room.host ?? 0)
    if (data?.type === 'rounds' && mayConfigure && !room.players[slot]!.ready) {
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
    if (data?.type === 'minimum' && mayConfigure) {
      if (!Number.isInteger(data.count) || data.count < 2 || data.count > MAX_DRIVERS) return
      room.minimum = data.count
      this.readyGrid(now)
      return
    }
    if (data?.type === 'ready' && waiting) {
      if (data.ready === false) {
        room.players[slot]!.ready = false
        this.broadcast()
        return
      }
      if (typeof data.name !== 'string' || !Number.isInteger(data.car) || !cars[data.car]) return
      if (data.rounds !== undefined && data.rounds !== (room.rounds ?? 1))
        return error(socket, 'The host changed the round count. Check it and ready up again.')
      const name = cleanName(data.name)
      if (between && name !== room.players[slot]!.name)
        return error(socket, 'Keep the same driver name until the final round.')
      const reason = nameError(name)
      if (reason) return error(socket, reason)
      if (room.players.some((p, i) => i !== slot && p?.name.toLowerCase() === name.toLowerCase()))
        return error(socket, 'Another driver already chose that name.')
      room.players[slot] = { name, car: data.car, ready: true }
      this.readyGrid(now)
      return
    }
    if (waiting || data?.start !== room.start || room.retired?.includes(slot)) return
    if (data.type === 'offTrack' && this.circuit.skyline && room.pace === 2 && now >= room.start) {
      room.offTrack = slot
      ;(room.retired ??= []).unshift(slot)
      const active = (room.order ?? occupied(room)).filter((i) => !room.retired!.includes(i))
      room.order = [...active, ...room.retired]
      room.leader = active[0]
      if (active.length === 1) this.finish(active[0], now)
      else this.broadcast()
      return
    }
    if (
      (data.type !== 'pose' && data.type !== 'power') ||
      !validPose(data.pose, this.circuit, room.players[slot]!.car, data.nitro)
    )
      return
    const pose: Pose = data.pose
    const passed = room.gates[slot]
    // Power events bypass the pose throttle. They never advance gates or
    // change the room order. Only spending a charge is visible to peers.
    if (data.type === 'power') {
      if (now < room.start || pose[12] !== passed || (pose.length === 24 && pose[23] !== 0)) return
      const kit = this.kits[slot]
      const { use, take } = data.action ?? {}
      if (isPower(use) && take === undefined) {
        if (!kit.stock[use] || (use === 1 && !oilHasRoad(pose[14], this.circuit.track))) return
        kit.stock[use]--
        for (const [peer, id] of this.sockets) {
          if (slot !== id)
            send(peer, { type: 'pose', slot, kind: use, start: room.start, pose, now, nitro: data.nitro })
        }
      } else if (Number.isInteger(take) && use === undefined) {
        const item = (this.pickups ??= layout(this.circuit, room.pace))[take]
        if (!item || !touches(item, pose[0], pose[1], pose[14], pose[15], 0.01) || !collect(kit, item)) return
      } else return
      socket.serializeAttachment({ slot, room, kit })
      return
    }
    if (pose[12] !== passed) {
      const elapsed = (now - room.start) / 1000
      if (!crosses(this.circuit, passed, pose, elapsed)) return
      room.gates[slot]++
      if (room.gates[slot] === this.circuit.gates.length) {
        this.finish(slot, now)
        return
      }
    } else if (now - this.last[slot] < 20) return
    this.last[slot] = now
    const previous = room.order ?? occupied(room)
    const active = previous.filter((i) => !room.retired?.includes(i))
    const ranked =
      now >= room.start
        ? this.order.update(slot, room.gates[slot], pose[13], now, data.sampled, active, room.gates)
        : active
    if (room.gates[slot] !== passed || ranked.some((id, i) => previous[i] !== id)) {
      room.order = [...ranked, ...(room.retired ?? [])]
      room.leader = ranked[0]
      this.broadcast()
    }
    for (const [peer, i] of this.sockets) {
      if (i !== slot) send(peer, { type: 'pose', slot, pose, start: room.start, now, nitro: data.nitro })
    }
  }
  webSocketClose(socket: Socket) {
    const slot = this.sockets.get(socket)
    if (slot === undefined) return
    this.sockets.delete(socket)
    const room = this.room
    room.players[slot] = null
    if (room.host === slot) room.host = occupied(room)[0]
    if (room.start && room.winner < 0 && occupied(room).length >= 2) {
      room.order = (room.order ?? occupied(room)).filter((i) => i !== slot)
      room.retired = room.retired?.filter((i) => i !== slot)
      if (room.offTrack === slot) room.offTrack = room.retired?.[0]
      const remaining = racingSlots(room)
      room.leader = room.order[0]
      if (remaining.length === 1) this.finish(remaining[0], Date.now())
      else this.broadcast()
      return
    }
    const abandoned = room.winner >= 0 && hasNextRound(room.series) && occupied(room).length < 2
    if (!room.start || (room.winner >= 0 && !abandoned)) {
      // A driver leaving the lobby must not clear the others' choices.
      this.readyGrid(Date.now())
      return
    }
    room.start = 0
    room.winner = -1
    delete room.series
    delete room.leader
    delete room.offTrack
    delete room.order
    delete room.retired
    room.time = 0
    room.gates.fill(0)
    for (const driver of room.players) if (driver) driver.ready = false
    this.broadcast()
  }
  webSocketError(socket: Socket) {
    this.webSocketClose(socket)
  }
}
