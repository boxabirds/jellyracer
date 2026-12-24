import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { RaceRoom } from '../worker/src/room.ts'
import { Circuit } from '../src/game/circuit.ts'
import { layout } from '../src/game/pickups.ts'
import { iceDuration } from '../src/game/ice.ts'
import { tagDuration } from '../src/game/tag.ts'
import { stacks, resetAfter, coatTime } from '../src/game/works.ts'
import { arcade } from '../src/game/mall.ts'
import { reconnectWindowMs, type Pose, type Update } from '../src/net/protocol.ts'

type Peer = Parameters<RaceRoom['webSocketMessage']>[0]
type State = Extract<Update, { type: 'state' }>
class Tab {
  readyState = 1
  code = 0
  attachment?: unknown
  packets: Update[] = []
  get state() {
    return this.packets.findLast((p): p is State => p.type === 'state')!
  }
  get peer() {
    return this as unknown as Peer
  }
  accept() {}
  send(json: string) {
    this.packets.push(JSON.parse(json))
  }
  close(code: number) {
    this.readyState = 3
    this.code = code
  }
  serializeAttachment(value: unknown) {
    this.attachment = structuredClone(value)
  }
  deserializeAttachment() {
    return structuredClone(this.attachment)
  }
}

// Model a Durable Object's two distinct wake-up paths. Hibernation retains
// sockets. A Worker restart may leave only storage, without any close events.
async function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date'], now: 9000000 })
  const store = new Map<string, unknown>()
  let tabs: Tab[] = []
  let latest: Tab
  const old = Object.getOwnPropertyDescriptor(globalThis, 'WebSocketPair')
  const NativeResponse = globalThis.Response
  Object.defineProperty(globalThis, 'WebSocketPair', {
    configurable: true,
    value: class {
      0 = {}
      1 = (latest = new Tab())
    },
  })
  // Node does not support an HTTP 101 WebSocket response.
  globalThis.Response = class {} as typeof Response
  t.after(() => {
    globalThis.Response = NativeResponse
    if (old) Object.defineProperty(globalThis, 'WebSocketPair', old)
    else Reflect.deleteProperty(globalThis, 'WebSocketPair')
  })
  let at = 0,
    writes = 0
  let pending: Promise<unknown>
  const ctx = {
    getWebSockets: () => tabs.filter((p) => p.readyState === 1),
    acceptWebSocket: (p: Tab) => tabs.push(p),
    storage: {
      async get(key: string) {
        return structuredClone(store.get(key))
      },
      async put(key: string, v: unknown) {
        store.set(key, structuredClone(v))
        writes++
      },
      async delete(key: string) {
        return store.delete(key)
      },
      async setAlarm(time: number) {
        at = time
      },
    },
    blockConcurrencyWhile(fn: () => Promise<unknown>) {
      return (pending = fn())
    },
  }
  let server: RaceRoom
  const wake = async (cold = false) => {
    if (cold) tabs = []
    server = new RaceRoom(ctx as unknown as ConstructorParameters<typeof RaceRoom>[0])
    await pending
  }
  await wake()
  const send = (tab: Tab, packet: object) => server.webSocketMessage(tab.peer, JSON.stringify(packet))
  const join = (ticket?: string, query = '') => {
    server.fetch(
      new Request('https://example.test/api/rooms/001122' + query, {
        headers: ticket ? { 'Sec-WebSocket-Protocol': 'resume.' + ticket } : {},
      }),
    )
    return latest
  }
  function ready(p: Tab, mallOnly = !!p.state.room.mallOnly) {
    send(p, {
      type: 'ready',
      name: 'Car' + p.state.slot,
      car: p.state.slot,
      ready: true,
      continuous: true,
      tag: true,
      roam: true,
      mallOnly,
      factoryOnly: !!p.state.room.factoryOnly,
    })
  }
  const start = (query = '', size = 2) => {
    const players = Array.from({ length: size }, (_, i) => join(undefined, i ? '' : '?create=1' + query))
    players.forEach((p) => ready(p))
    assert.ok(players[0].state.room.start)
    return players
  }
  return {
    wake,
    join,
    start,
    send,
    ready,
    store,
    get alarmAt() {
      return at
    },
    get writes() {
      return writes
    },
    alarm() {
      server.alarm()
    },
    drop(p: Tab, code = 1006) {
      p.close(code)
      server.webSocketClose(p.peer, code)
    },
  }
}
const street = (x: number, z: number): Pose => [x, z, 0, 0, -24, 0, 2800, 2, 1, 0, 0, 0, 0, 0]

test('A cold restart with no close callbacks restores a four-car race, gates, inventory and receipts', async (t) => {
  const f = await fixture(t)
  const players = f.start('&rounds=3', 4)
  const start = players[0].state.room.start
  const tickets = players.map((p) => p.state.ticket!)
  t.mock.timers.tick(20000)
  const circuit = new Circuit(0)
  const item = layout(circuit, 0)[0]
  const pose = street(item.x, item.z)
  const take = { type: 'power', start, seq: 1, pose, action: { take: 0 } }
  f.send(players[2], take)
  const g = circuit.gates[0]
  const cross: Pose = [
    g.x,
    g.z,
    g.heading,
    16 * Math.sin(g.heading),
    -16 * Math.cos(g.heading),
    0,
    3000,
    2,
    1,
    0,
    0,
    0,
    1,
    g.s,
  ]
  f.send(players[2], { type: 'pose', start, seq: 2, pose: cross, recharge: 12600 })
  assert.equal(players[0].state.room.gates[2], 1)
  await f.wake(true)
  assert.equal(f.join().code, 4005)
  assert.equal(f.join('unknown').code, 4008)
  const b = f.join(tickets[2])
  assert.equal(b.state.slot, 2)
  assert.equal(b.state.room.start, start)
  assert.equal(b.state.room.rounds, 3)
  assert.equal(b.state.room.players[2]?.car, 2)
  assert.equal(b.state.room.host, 2)
  assert.deepEqual(b.state.room.gates, [0, 0, 1, 0])
  assert.deepEqual(b.state.recovery?.pose, cross)
  assert.equal(b.state.recovery?.nitroReadyAt, Date.now() + 12600)
  assert.deepEqual(b.state.recovery?.kit.stock, [1, 0, 0, 0])
  assert.equal(b.state.recovery?.ack, 2)
  assert.equal(b.state.recovery?.splits.length, 1)
  const a = f.join(tickets[0])
  const use = { type: 'power', start, seq: 3, pose: cross, action: { use: 0 } }
  f.send(b, use)
  f.send(b, use)
  assert.equal(a.packets.filter((p) => 'kind' in p).length, 1)
  assert.ok(!JSON.stringify(a.packets).includes(tickets[2]))
  assert.equal(a.state.recovery?.kit.stock[0], 0)
  await f.wake()
  const replacement = f.join(tickets[2])
  assert.equal(b.code, 1000)
  f.drop(b)
  assert.equal(replacement.state.recovery?.ack, 3)
  assert.equal(replacement.state.recovery?.kit.stock[0], 0)
  for (const id of [1, 3]) assert.equal(f.join(tickets[id]).state.slot, id)
  assert.equal(a.state.room.start, start)
  assert.equal(a.state.recovery, undefined)
})

test('Mall Tag preserves the two-second freeze across Worker sleep and allows a new bump during thaw protection', async (t) => {
  const f = await fixture(t)
  const players = f.start('&tag=1&area=mall', 3)
  const { start, chase, pace } = players[0].state.room
  const it = chase!.it
  const runner = (it + 1) % 3,
    shooter = (it + 2) % 3
  const sample = (slot: number, gap: number) =>
    f.send(players[slot], { type: 'pose', start, pose: street(arcade.middle, arcade.cross + gap) })
  const bottle = layout(new Circuit(0), pace, false, true, true).find((p) => p.kind === 3)!
  t.mock.timers.tick(4000)
  sample(it, 0)
  sample(shooter, 23)
  f.send(players[shooter], {
    type: 'power',
    start,
    pose: street(bottle.x, bottle.z),
    action: { take: bottle.id },
  })
  f.send(players[shooter], {
    type: 'power',
    start,
    pose: street(arcade.middle, arcade.cross + 23),
    action: { use: 3 },
  })
  const ice = players[it].packets.at(-1)!
  assert.ok('kind' in ice && ice.kind === 3)
  assert.deepEqual(ice.targets, [it])
  await f.wake()
  for (let elapsed = 0; elapsed <= iceDuration * 1000; elapsed += 50) {
    t.mock.timers.tick(50)
    sample(it, 0)
    sample(runner, 3)
    assert.deepEqual(players[it].state.room.chase, chase)
  }
  for (const gap of [11, 3]) {
    t.mock.timers.tick(50)
    sample(runner, gap)
    sample(it, 0)
  }
  assert.equal(players[it].state.room.chase!.it, runner)
  assert.equal(players[it].state.room.chase!.tags[it], 1)
})

test('All drivers dropping together keeps Mall Tag, IT and the original buzzer, including after hibernation', async (t) => {
  const f = await fixture(t)
  const players = f.start('&tag=1&area=mall')
  const { start, chase } = players[0].state.room
  const tickets = players.map((p) => p.state.ticket!)
  const it = chase!.it
  const buzzer = start + tagDuration * 1000
  assert.equal(f.alarmAt, buzzer)
  t.mock.timers.tick(8000)
  const pose = street(arcade.middle, arcade.cross)
  f.send(players[it], { type: 'pose', pose, start })
  f.send(players[1 - it], { type: 'pose', pose, start })
  assert.equal(players[0].state.room.chase!.it, 1 - it)
  f.drop(players[0], 1012)
  f.drop(players[1], 1001)
  await f.wake()
  t.mock.timers.tick(28000)
  const a = f.join(tickets[0])
  assert.equal(a.state.room.start, start)
  assert.ok(a.state.room.mallOnly)
  assert.equal(a.state.room.chase!.it, 1 - it)
  assert.equal(a.state.room.chase!.tags[it], 1)
  assert.equal(f.alarmAt, buzzer)
  f.drop(a)
  const expiry = Date.now() + reconnectWindowMs
  await f.wake()
  t.mock.timers.tick(buzzer - Date.now())
  f.alarm()
  assert.equal(f.alarmAt, expiry)
  await f.wake()
  const b = f.join(tickets[1])
  assert.equal(b.state.room.time, tagDuration)
  assert.equal(b.state.room.chase!.it, 1 - it)
  const back = f.join(tickets[0])
  f.ready(b)
  f.ready(back)
  assert.ok(b.state.room.start > start)
  assert.ok(b.state.room.mallOnly)
  assert.equal(f.join(tickets[0]).code, 4008)
})

test('The host can switch Tag area before the start. A mall pose cannot come from outside', async (t) => {
  const f = await fixture(t)
  const a = f.join(undefined, '?create=1&tag=1')
  const b = f.join()
  f.send(b, { type: 'area', mallOnly: true })
  assert.ok(!a.state.room.mallOnly)
  f.ready(b)
  f.send(a, { type: 'area', mallOnly: true })
  assert.equal(b.state.room.players[1]?.ready, false)
  f.ready(b, false)
  assert.equal(b.packets.at(-1)?.type, 'error')
  f.ready(b)
  f.ready(a)
  const start = a.state.room.start
  assert.ok(start)
  f.send(a, { type: 'area', mallOnly: false })
  assert.ok(b.state.room.mallOnly)
  t.mock.timers.tick(5000)
  const before = b.packets.length
  f.send(a, { type: 'pose', start, pose: street(0, 0) })
  assert.equal(b.packets.length, before)
  f.send(a, { type: 'pose', start, pose: street(arcade.middle, arcade.cross) })
  assert.equal(b.packets.at(-1)?.type, 'pose')
  f.drop(a, 1000)
  assert.equal(b.state.room.start, 0)
  f.drop(b, 1000)
  await f.wake()
  assert.ok(f.join().state.room.mallOnly)
})

test('Candyworks keeps a toppled stack, owner and original start after all four drivers lose their sockets', async (t) => {
  const f = await fixture(t)
  const players = f.start('&tag=1&area=factory', 4)
  const tickets = players.map((p) => p.state.ticket!)
  const { start, factoryOnly, mallOnly } = players[0].state.room
  assert.ok(factoryOnly && !mallOnly)
  t.mock.timers.tick(4900)
  const stack = stacks[0]
  const drive = (x: number, z: number, plant?: number[]) =>
    f.send(players[0], { type: 'pose', start, pose: street(x, z), plant })
  const count = players[1].packets.length
  drive(0, 0)
  drive(stack.x, stack.z, [10, 0, 1])
  drive(stack.x, stack.z, [0, coatTime + 0.01, 0])
  drive(stack.x, stack.z, [0, 1, 6])
  assert.equal(players[1].packets.length, count)
  drive(stack.x, stack.z, [3.1, 0.4, 2])
  assert.equal(players[0].state.room.topples, undefined, 'jumping clears the crate')
  t.mock.timers.tick(300)
  drive(stack.x, stack.z + 4.8)
  t.mock.timers.tick(58)
  drive(stack.x, stack.z - 4.8, [0, coatTime, stack.dye])
  const events = [{ id: 0, by: 0, at: (Date.now() - start) / 1000 }]
  for (const p of players) assert.deepEqual(p.state.room.topples, events)
  const packet = players[1].packets.at(-1)
  assert.ok(packet?.type === 'pose')
  assert.deepEqual(packet.plant, [0, coatTime, stack.dye])
  t.mock.timers.tick(200)
  f.send(players[2], { type: 'pose', start, pose: street(stack.x, stack.z) })
  assert.deepEqual(players[2].state.room.topples, events)
  for (const p of players) f.drop(p, 1012)
  await f.wake()
  t.mock.timers.tick(1200)
  const resumed = tickets.map((ticket) => f.join(ticket))
  for (const p of resumed) {
    assert.equal(p.state.room.start, start)
    assert.ok(p.state.room.factoryOnly)
    assert.deepEqual(p.state.room.topples, events)
  }
  t.mock.timers.tick(resetAfter * 1000)
  f.send(resumed[1], { type: 'pose', start, pose: street(stack.x, stack.z) })
  assert.deepEqual(resumed[0].state.room.topples, [{ id: stack.id, at: (Date.now() - start) / 1000, by: 1 }])
})

test('A new Free Roam guest cannot take a dropped seat during the retry window', async (t) => {
  const f = await fixture(t)
  const [host, first, second] = f.start('&roam=1', 4)
  const ticket = first.state.ticket!
  const start = host.state.room.start
  f.drop(first)
  await f.wake()
  assert.equal(f.join().code, 4004)
  const back = f.join(ticket)
  assert.equal(back.state.room.start, start)
  assert.equal(back.state.slot, 1)
  const old = second.state.ticket!
  f.drop(second)
  t.mock.timers.tick(reconnectWindowMs - 1)
  assert.equal(f.join().code, 4004)
  t.mock.timers.tick(2)
  const guest = f.join()
  assert.equal(guest.state.slot, 2)
  assert.equal(f.join(old).code, 4008)
  f.ready(guest)
  assert.equal(guest.state.room.start, start)
})

test('Free Roam keeps its clock through an empty room. Expiry clears live data and keeps the invite', async (t) => {
  const f = await fixture(t)
  const [a, b] = f.start('&roam=1')
  const start = a.state.room.start
  const ticket = a.state.ticket!
  const count = f.writes
  for (let i = 0; i < 120; i++) {
    t.mock.timers.tick(50)
    f.send(a, { type: 'pose', start, pose: street(0, -i) })
  }
  assert.equal(f.writes, count, 'no per-frame durable writes')
  f.drop(a)
  f.drop(b)
  await f.wake(true)
  const first = f.join(ticket)
  assert.equal(first.state.room.start, start)
  assert.equal(first.state.room.players[0]?.ready, true)
  assert.equal(first.state.room.players[1]?.ready, false)
  assert.equal(first.state.recovery?.pose?.[1], -119)
  f.drop(first)
  t.mock.timers.tick(reconnectWindowMs + 1)
  f.alarm()
  assert.equal(f.store.has('match'), false)
  assert.equal(f.join(ticket).code, 4008)
  const lobby = f.join().state.room
  assert.equal(lobby.start, 0)
  assert.equal(lobby.roam, true)
  assert.equal(lobby.players.filter(Boolean).length, 1)
})
