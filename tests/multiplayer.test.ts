import assert from 'node:assert/strict'
import test from 'node:test'
import { Circuit } from '../src/game/circuit.ts'
import { Game } from '../src/game/game.ts'
import { skyway, towerId, towerTrack, alpineId, alpineTrack } from '../src/game/skyway.ts'
import { attach } from '../src/game/ride.ts'
import { neutral } from '../src/game/physics.ts'
import { layout, type Action } from '../src/game/pickups.ts'
import { Duel } from '../src/net/duel.ts'
import {
  displayCode,
  inviteURL,
  newCode,
  roomId,
  type Pose,
  type Room,
  type Update,
} from '../src/net/protocol.ts'
import { parseInvite, RecentGames } from '../src/ui/recents.ts'
import { RaceRoom } from '../worker/src/room.ts'
import { RaceOrder } from '../worker/src/order.ts'

const origin = 'https://jellyracer.away.software'
const lobby = (n: number): Room => ({
  players: Array.from({ length: 4 }, (_, i) => (i < n ? { name: '', car: 0, ready: false } : null)),
  minimum: 2,
  host: 0,
  course: 0,
  pace: 1,
  lighting: 1,
  weather: 2,
  time: 0,
  gates: [0, 0, 0, 0],
  winner: -1,
  start: 0,
})

test('A slow online renderer keeps the same launch, boost, gate and travel as a 60 Hz driver', () => {
  function run(fps: number) {
    let now = 0
    const gates: number[] = []
    const items: number[] = []
    const duel = new Duel(
      0,
      { ...lobby(4), course: towerId, start: 1000 },
      () => now,
      (pose, immediate, _nitro, action) => {
        if (action && 'take' in action) items.push(action.take)
        else if (immediate) gates.push(pose[12])
      },
      () => {},
    )
    const g = new Game()
    g.start(true, duel)
    const input = { ...neutral(), gas: 1, nitroHeld: true }
    for (let i = 1; i <= fps * 8; i++) {
      now = (i * 1000) / fps
      g.frame(input, 1 / fps)
      if (now < 1000) assert.equal(g.mode, 'countdown')
      if (now === 1000) {
        assert.equal(g.mode, 'race')
        assert.equal(g.nitro.remaining, 5)
      }
      assert.equal(duel.elapsed, (now - 1000) / 1000)
    }
    assert.ok(gates.length > 0 && gates[0] === 1)
    assert.equal(items[0], 0)
    assert.ok(g.lap.s > 206 && g.nitro.cooldown > 17.9 && g.nitro.cooldown < 18.1)
    return [g.timer, g.lap.s, g.player.speed, g.nitro.cooldown, gates, items]
  }
  const fast = run(60)
  for (const rate of [12, 8, 5, 4]) assert.deepEqual(run(rate), fast)
})

test('A long presentation stall has bounded catch-up and publishes the latest pose', () => {
  const sent: Pose[] = []
  const g = new Game()
  const duel = new Duel(
    0,
    lobby(2),
    () => 3000,
    (pose) => sent.push(pose),
    () => {},
  )
  g.start(true, duel)
  g.mode = 'race'
  g.player.vz = -22
  g.frame({ ...neutral(), gas: 1 }, 8)
  assert.ok(Math.abs(g.time - 0.25) < 1e-7)
  assert.equal(sent.length, 1)
  assert.ok(Math.abs(sent[0][1] - g.player.z) < 0.001)
  assert.equal(duel.elapsed, 3)
})

test('Manual reset is solo only. A missed roof jump still auto-rights in multiplayer', () => {
  for (const count of [2, 3, 4]) {
    const room = { ...lobby(count), course: towerId, start: 1000 }
    const g = new Game()
    const duel = new Duel(
      0,
      room,
      () => 0,
      () => {},
      () => {},
    )
    g.start(true, duel)
    const car = g.player
    for (const mode of ['countdown', 'race'] as const) {
      g.mode = mode
      car.place(120, -53, Math.PI)
      g.rejoin.cause = 'off'
      g.recover()
      assert.equal(g.canRecover, false)
      assert.deepEqual([car.x, car.z, g.rejoin.cause], [120, -53, 'off'])
    }
    const gap = towerTrack.gap!
    g.lap.s = gap.start - 1
    const next = (g.lap.next = towerTrack.gates.filter((s) => s < gap.start).length)
    const r = attach(car, g.lap.s, 0, 23, towerTrack)
    g.recover()
    assert.equal(r === car.ride, true)
    let bounced = false
    for (let i = 0; i < 1500 && r === car.ride; i++) {
      g.tick(neutral())
      if (r.air?.bounces) bounced = true
    }
    assert.ok(bounced && car.ride && car.ride !== r && car.ride.s < gap.start)
    assert.equal(g.lap.next, next)
    g.park()
    g.start(false)
    car.place(120, -53, Math.PI)
    g.recover()
    assert.equal(g.canRecover, true)
    assert.ok(Math.abs(car.x) < 3 && car.z === 12)
  }
})

test('six-digit codes preserve zeros, accept a dash, and resolve to the same short link', () => {
  assert.equal(displayCode('001009'), '001-009')
  for (const typed of [
    '001-009',
    '001009',
    '001 009',
    '００１－００９',
    '/001-009',
    origin + '/001-009/?from=share',
  ])
    assert.equal(parseInvite(typed), '001009')
  for (let i = 0; i < 100; i++) {
    const code = newCode()
    assert.match(code, /^\d{6}$/)
    assert.equal(parseInvite(displayCode(code)), code)
    const url = inviteURL(origin, code)
    assert.equal(url.href, origin + '/' + code)
    assert.equal(roomId(new URL(url.href.toUpperCase() + '/')), code)
    assert.equal(parseInvite(' ' + code.toUpperCase() + ' '), code)
    assert.equal(parseInvite(url.host + url.pathname), code)
    assert.equal(parseInvite(url.href), code)
  }
  const old = 'abcd'.repeat(8)
  assert.equal(roomId(inviteURL(origin, old)), old)
  assert.equal(parseInvite(origin + '/?room=' + old), old)
  assert.equal(parseInvite(origin + '/AbC123'), 'abc123')
  for (const bad of [
    '',
    'short',
    'giant777',
    '/a1',
    'a!b!c!',
    'abc123',
    'assets',
    'models',
    '12345',
    '1234567',
    '1-23456',
    '111-11x',
    origin + '/assets',
    origin + '/models',
    origin + '/api/rooms/abc123',
  ])
    assert.equal(parseInvite(bad), '')
})

test('recent rooms survive reloads, deduplicate, restore the chosen car, and can be forgotten locally', () => {
  let saved = 'broken'
  const storage = {
    getItem: () => saved,
    setItem: (_: string, value: string) => {
      saved = value
    },
  }
  const recent = new RecentGames(storage)
  assert.deepEqual(recent.list(), [])
  const room = lobby(3)
  room.players[1]!.name = 'Mira'
  room.players[2]!.name = 'Sora'
  for (let i = 0; i < 8; i++) recent.remember('test1' + i, room, 0, 0, 'Nova')
  assert.deepEqual(
    recent.list().map((g) => g.code),
    ['test17', 'test16', 'test15', 'test14', 'test13', 'test12'],
  )
  recent.remember('test14', room, 0, 3, 'Nova')
  const again = new RecentGames(storage)
  assert.equal(again.list().length, 6)
  assert.equal(again.list()[0].code, 'test14')
  assert.equal(again.list()[0].car, 3)
  assert.deepEqual(again.list()[0].friends, ['Mira', 'Sora'])
  again.remove('test14')
  assert.equal(recent.list().length, 5)
  saved = JSON.stringify([{ ...recent.list()[0], code: '../x' }, null, { car: -1 }])
  assert.deepEqual(recent.list(), [])
  const denied = new RecentGames({
    getItem() {
      throw Error()
    },
    setItem() {
      throw Error()
    },
  })
  denied.remember('foobar', room, 0, 1, 'Nova')
  assert.equal(denied.list()[0].name, 'Nova')
})

function session(room: Room) {
  type Peer = Parameters<RaceRoom['webSocketMessage']>[0]
  const sockets = room.players.map((_, slot) => ({
    readyState: 1,
    latest: undefined as Update | undefined,
    saved: { slot, room: structuredClone(room) },
    send(json: string) {
      this.latest = JSON.parse(json)
    },
    serializeAttachment(a: { slot: number; room: Room }) {
      this.saved = structuredClone(a)
    },
    deserializeAttachment() {
      return structuredClone(this.saved)
    },
  }))
  const ctx = {
    getWebSockets: () => sockets.filter((s) => s.saved.room.players[s.saved.slot] && s.readyState === 1),
  }
  const wake = () => new RaceRoom(ctx as unknown as ConstructorParameters<typeof RaceRoom>[0])
  let server = wake()
  const tell = (i: number, msg: unknown) =>
    server.webSocketMessage(sockets[i] as unknown as Peer, JSON.stringify(msg))
  return {
    sockets,
    tell,
    get room() {
      return ctx.getWebSockets()[0].saved.room
    },
    disconnect(i: number) {
      sockets[i].readyState = 3
      server.webSocketClose(sockets[i] as unknown as Peer)
    },
    ready(i: number, name = 'Player ' + i) {
      tell(i, { type: 'ready', name, ready: true, car: 2 })
    },
    wake() {
      server = wake()
    },
    advance(seconds: number) {
      const start = Date.now() - seconds * 1000
      for (const s of sockets) s.saved.room.start = start
      server = wake()
      return start
    },
  }
}

test('The room checks pickup locations, personal charges and round identity across hibernation', () => {
  const group = session(lobby(4))
  for (const i of [0, 1, 2, 3]) group.ready(i)
  const item = layout(new Circuit(0), 1)[0]
  const pose: Pose = [item.x, item.z, 0, 0, -22, 0, 3500, 2, 1, 0, 0, 0, 0, item.s]
  const action = (slot: number, action: Action, at: Pose = pose, start = group.room.start) => {
    const other = group.sockets[(slot + 1) % 4]
    const before = other.latest
    group.tell(slot, { type: 'power', action, start, pose: at })
    return other.latest !== before ? other.latest : undefined
  }
  assert.equal(action(0, { use: 0 }), undefined)
  const start = group.advance(8)
  assert.equal(action(0, { use: 0 }, pose, start - 1), undefined)
  assert.equal(action(0, { use: 0 }, pose.with(12, 4) as Pose), undefined)
  assert.equal(action(0, { use: 0 }, pose.with(0, -4000) as Pose), undefined)
  assert.equal(action(0, { use: 0 })?.type, 'pose')
  for (const peer of group.sockets.slice(1)) {
    assert.equal(peer.latest?.type, 'pose')
    assert.ok(peer.latest && 'kind' in peer.latest)
    assert.equal(peer.latest.kind, 0)
    assert.equal(peer.latest.slot, 0)
    assert.deepEqual(peer.latest.pose, pose)
  }
  group.wake()
  assert.equal(action(0, { use: 0 }), undefined)
  assert.equal(action(0, { take: 0 }, pose.with(1, -9) as Pose), undefined)
  assert.equal(action(0, { take: 255 }), undefined)
  assert.equal(action(0, { use: 0 }), undefined)
  assert.equal(action(0, { take: 0 }), undefined)
  group.wake()
  assert.equal(action(0, { use: 0 })?.type, 'pose')
  action(0, { take: 0 })
  assert.equal(action(0, { use: 0 }), undefined)
  // Every driver has their own copy of the pickup. Two consecutive
  // actions and a gate packet may all arrive within 20 ms.
  action(1, { take: 0 })
  assert.equal(action(1, { use: 0 })?.type, 'pose')
  assert.equal(action(1, { use: 0 })?.type, 'pose')
  assert.equal(action(1, { use: 0 }), undefined)
  assert.equal(action(1, { use: 2 })?.type, 'pose')
  assert.deepEqual(group.room.gates, [0, 0, 0, 0])
})

test('A delayed power update uses the deployment point on the pass and the shared race clock', () => {
  const room = { ...lobby(2), course: alpineId, start: 1000 }
  const g = new Game()
  g.start(
    true,
    new Duel(
      0,
      room,
      () => 10000,
      () => {},
      () => {},
    ),
  )
  g.mode = 'race'
  const s = 6907,
    p = alpineTrack.at(s)
  const pose: Pose = [
    p.pos.x,
    p.pos.z,
    0,
    0,
    -40,
    0,
    3820,
    4,
    1,
    0,
    0,
    0,
    0,
    s,
    s,
    1,
    40,
    0,
    p.pos.y,
    0,
    0,
    0,
    0,
    0,
  ]
  const packet = { type: 'pose' as const, slot: 1, start: 1000, now: 9600, pose }
  g.receivePower({ ...packet, kind: 1, start: 900 })
  assert.equal(g.powers.slicks.length, 0)
  g.receivePower({ ...packet, kind: 1 })
  const slick = g.powers.slicks[0]
  assert.equal(slick.owner, g.rival)
  assert.ok(Math.abs(slick.s! - (s - 6.2)) < 0.001)
  assert.equal(slick.u, 1)
  assert.equal(slick.left, 11.6)
  g.receivePower({ ...packet, kind: 2 })
  assert.equal(g.rival.smoke, 4.6)
  g.receivePower({ ...packet, kind: 0, now: 3000 })
  assert.equal(g.rival.glue, 0)
  assert.equal(g.player.glue, 0)
})

test('The room accepts the 448 metre summit and all Alpine Escape gates in order', () => {
  const group = session({ ...lobby(4), course: alpineId })
  for (const i of [0, 1, 2, 3]) group.ready(i)
  const start = group.advance(367)
  const circuit = new Circuit(alpineId)
  for (const [i, gate] of circuit.gates.entries()) {
    const p = alpineTrack.at(gate.s)
    const pose: Pose = [
      gate.x,
      gate.z,
      gate.heading,
      p.forward.x * 31,
      p.forward.z * 31,
      0,
      4100,
      3,
      1,
      0,
      0,
      0,
      i + 1,
      gate.s,
    ]
    if (gate.s > alpineTrack.entry && gate.s < alpineTrack.exit) {
      const sky: Pose = [...pose, gate.s, 0, 31, 0, p.pos.y, 0, 0, 0, 0, 0]
      const invalid = sky.slice()
      invalid[18] += 20
      group.tell(2, { type: 'pose', start, pose: invalid })
      assert.equal(group.room.gates[2], i)
      group.tell(2, { type: 'pose', start, pose: sky })
    } else group.tell(2, { type: 'pose', start, pose })
    assert.equal(group.room.gates[2], i + 1)
  }
  assert.equal(group.room.winner, 2)
})

test('only the host can choose valid rounds before the start and everyone confirms the new length', () => {
  const group = session(lobby(2))
  group.tell(1, { type: 'rounds', count: 3 })
  for (const count of [0, -1, '4', 1.4, 11]) group.tell(0, { type: 'rounds', count })
  assert.equal(group.room.rounds, undefined)
  group.ready(1)
  group.tell(0, { type: 'rounds', count: 10 })
  group.wake()
  assert.equal(group.room.rounds, 10)
  assert.ok(group.room.players.every((player) => !player?.ready))
  group.ready(0)
  group.tell(0, { type: 'rounds', count: 2 })
  group.tell(1, { type: 'ready', ready: true, name: 'Mira', car: 0, rounds: 1 })
  assert.equal(group.sockets[1].latest?.type, 'error')
  assert.equal(group.room.start, 0)
  group.ready(1)
  group.tell(0, { type: 'rounds', count: 2 })
  assert.equal(group.room.series?.total, 10)
})

test('ordered finishes carry across rounds and hibernation, then reset for a rematch', () => {
  const group = session({ ...lobby(4), rounds: 2 })
  const circuit = new Circuit()
  const race = (winner: number, seconds: number) => {
    const start = group.advance(seconds)
    for (const [i, gate] of circuit.gates.entries()) {
      const pose: Pose = [
        gate.x,
        gate.z,
        gate.heading,
        Math.sin(gate.heading) * 25,
        -Math.cos(gate.heading) * 25,
        0,
        4300,
        4,
        1,
        0,
        0,
        0,
        i + 1,
        gate.s,
      ]
      group.tell(winner, { type: 'pose', start, pose })
    }
    assert.equal(group.room.winner, winner)
    group.wake()
    for (const socket of group.sockets) assert.deepEqual(socket.saved.room.series, group.room.series)
  }
  for (const slot of [2, 3, 0, 1]) group.ready(slot)
  race(1, 70)
  assert.deepEqual(group.room.series?.points, [2, 3, 1, 0])
  group.tell(0, { type: 'rounds', count: 1 })
  group.tell(0, { type: 'minimum', count: 3 })
  assert.equal(group.room.rounds, 2)
  assert.equal(group.room.minimum, 2)
  group.ready(0, 'Changed')
  assert.equal(group.sockets[0].latest?.type, 'error')
  group.ready(0)
  group.tell(0, { type: 'ready', ready: false })
  for (const slot of [1, 2, 3]) group.ready(slot)
  group.wake()
  assert.equal(group.room.winner, 1)
  group.ready(0)
  assert.equal(group.room.series?.round, 2)
  assert.deepEqual(group.room.gates, [0, 0, 0, 0])
  race(0, 80)
  assert.deepEqual(group.room.series?.points, [5, 5, 2, 0])
  assert.deepEqual(group.room.series?.order, [1, 0, 2, 3])
  for (const slot of [0, 1, 2, 3]) group.ready(slot)
  assert.equal(group.room.series?.round, 1)
  assert.deepEqual(group.room.series?.points, [0, 0, 0, 0])
  assert.deepEqual(group.room.series?.best, [0, 0, 0, 0])
})

test('Pro retirements clear between rounds and losing the rest of the grid abandons the scorecard', () => {
  const group = session({ ...lobby(4), minimum: 4, rounds: 3, course: 3, pace: 2 })
  for (const slot of [0, 1, 2, 3]) group.ready(slot)
  const start = group.advance(8)
  for (const slot of [0, 1, 2, 2]) group.tell(slot, { type: 'offTrack', start })
  assert.deepEqual(group.room.series?.points, [0, 0, 0, 3])
  assert.deepEqual(group.room.series?.best, [0, 0, 0, 0])
  group.disconnect(0)
  assert.equal(group.room.host, 1)
  for (const slot of [1, 2, 3]) group.ready(slot)
  assert.equal(group.room.series?.round, 2)
  assert.deepEqual(group.room.order, [1, 2, 3])
  assert.equal(group.room.retired, undefined)
  const second = group.advance(10)
  group.tell(2, { type: 'offTrack', start })
  assert.equal(group.room.retired, undefined)
  for (const slot of [1, 3]) group.tell(slot, { type: 'offTrack', start: second })
  assert.deepEqual(group.room.series?.points, [0, 0, 2, 3])
  group.disconnect(1)
  group.disconnect(2)
  assert.equal(group.room.start, 0)
  assert.equal(group.room.rounds, 3)
  assert.equal(group.room.series, undefined)
  assert.equal(group.room.host, 3)
})

test('a host can reserve seats, reject duplicate names across the entire grid and switch hosts', () => {
  const group = session(lobby(3))
  group.tell(0, { type: 'minimum', count: 4 })
  group.tell(1, { type: 'minimum', count: 2 })
  assert.equal(group.room.minimum, 4)
  group.ready(0)
  group.ready(1)
  group.ready(2, 'PLAYER 0')
  assert.equal(group.sockets[2].latest?.type, 'error')
  group.ready(2)
  assert.equal(group.room.start, 0)
  group.disconnect(0)
  assert.equal(group.room.host, 1)
  group.tell(1, { type: 'minimum', count: 2 })
  assert.ok(group.room.start > Date.now())
  assert.deepEqual(group.room.order, [1, 2])
})
test('a three-player grid starts only when everyone present has locked in', () => {
  const group = session(lobby(3))
  group.ready(2)
  group.ready(0)
  assert.equal(group.room.start, 0)
  group.ready(1)
  assert.deepEqual(group.room.order, [0, 1, 2])
  assert.ok(group.room.start > Date.now())
})
test('a Jet can register and transmit a boosted descent without expanding limits for the other cars', () => {
  const group = session({ ...lobby(2), course: 3 })
  const choose = (car: number) => group.tell(0, { type: 'ready', ready: true, name: 'Mira', car })
  for (const invalid of [-1, 4, 3.1]) {
    choose(invalid)
    assert.ok(!group.room.players[0]!.ready)
  }
  choose(3)
  group.ready(1)
  assert.equal(group.room.players[0]!.car, 3)
  const start = Date.now() - 10000
  for (const s of group.sockets) s.saved.room.start = start
  group.wake()
  const pose: Pose = [
    0,
    -350,
    0,
    0,
    -207,
    0,
    6400,
    6,
    1,
    0,
    0,
    0,
    0,
    skyway.entry,
    skyway.entry,
    0,
    207,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]
  group.tell(1, { type: 'pose', pose, start, nitro: 1 })
  assert.notEqual(group.sockets[0].latest?.type, 'pose')
  group.tell(0, { type: 'pose', pose, start, nitro: 0 })
  assert.notEqual(group.sockets[1].latest?.type, 'pose')
  group.tell(0, { type: 'pose', pose, start, nitro: 1 })
  assert.equal(group.sockets[1].latest?.type, 'pose')
})
test('all peers see legal nitro speed, gates and standings, even after a room wakes or one driver leaves', () => {
  const group = session(lobby(4))
  for (const seat of [2, 0, 3, 1]) group.ready(seat)
  const start = Date.now() - 120000
  for (const s of group.sockets) s.saved.room.start = start
  group.wake()
  const pose: Pose = [6, 2, 0, 0, -171, 0, 7000, 6, 1, 0, 0, 0, 0, 10]
  for (const nitro of [undefined, 12, -0.1, '1']) {
    group.tell(3, { type: 'pose', pose, start, nitro })
    assert.equal(group.sockets[0].latest?.type, 'state')
  }
  group.tell(3, { type: 'pose', pose, start, nitro: 1 })
  for (const s of group.sockets.slice(0, 3)) {
    const packet = s.latest
    assert.equal(packet?.type, 'pose')
    assert.equal(packet.slot, 3)
    assert.equal(packet.pose[4], -171)
    assert.equal(packet.nitro, 1)
  }
  group.disconnect(1)
  assert.deepEqual(group.room.order, [0, 2, 3])
  const course = new Circuit(0)
  for (const [i, g] of course.gates.entries()) {
    const p: Pose = [
      g.x,
      g.z,
      g.heading,
      Math.sin(g.heading) * 26,
      -Math.cos(g.heading) * 26,
      0,
      3800,
      3,
      1,
      0,
      0,
      0,
      i + 1,
      g.s,
    ]
    group.tell(2, { type: 'pose', start, pose: p })
    group.wake()
    for (const id of [0, 2, 3]) assert.equal(group.sockets[id].saved.room.gates[2], i + 1)
    assert.equal(group.room.leader, 2)
  }
  assert.equal(group.room.winner, 2)
  assert.equal(group.room.order?.[0], 2)
  for (const i of [0, 2, 3]) group.ready(i)
  assert.ok(group.room.start > start)
  assert.deepEqual(group.room.order, [0, 2, 3])
  assert.deepEqual(group.room.gates, [0, 0, 0, 0])
})
test('leaving the elevated track on Pro eliminates only that driver until one remains', () => {
  const start = Date.now() - 5000
  const room = { ...lobby(4), start, course: 3, pace: 2, order: [3, 0, 2, 1] }
  const group = session(room)
  group.tell(0, { type: 'offTrack', start })
  group.tell(0, { type: 'offTrack', start })
  group.wake()
  assert.equal(group.room.winner, -1)
  assert.deepEqual(group.room.order, [3, 2, 1, 0])
  group.tell(3, { type: 'offTrack', start })
  assert.equal(group.room.winner, -1)
  group.tell(1, { type: 'offTrack', start })
  assert.equal(group.room.winner, 2)
  assert.deepEqual(group.room.order, [2, 1, 3, 0])
})
for (const speed of [0.165, 0.27])
  test('a four-car order compares the same instant at ' + speed * 1000 + ' m/s', () => {
    const rank = new RaceOrder()
    let order = [0, 1, 2, 3]
    for (let frame = 0; frame < 25; frame++) {
      for (const i of [1, 3, 0, 2]) {
        const t = 1000 + frame * 50 + i * 11
        order = rank.update(i, 0, t * speed + i * 1.2, t + 50, t, order)
      }
      if (frame >= 1) assert.deepEqual(order, [3, 2, 1, 0])
    }
  })
test('four identical cars have independent suspension, controls, timestamps and remote predictions', () => {
  const room = lobby(4)
  room.start = 500
  room.order = [0, 1, 2, 3]
  for (const p of room.players) p!.car = 1
  const race = new Duel(
    3,
    room,
    () => 2000,
    () => {},
    () => {},
  )
  const game = new Game()
  game.start(true, race)
  game.tick(neutral())
  assert.equal(game.mode, 'race')
  assert.equal(new Set(game.drivers.map((c) => c.x)).size, 4)
  assert.equal(new Set(game.drivers.map((c) => c.gel)).size, 4)
  for (const i of [2, 0, 1]) {
    const pose: Pose = [
      game.drivers[i].x,
      -11 - i * 30,
      0,
      0,
      -25,
      0,
      6000,
      4,
      +!i,
      0,
      0,
      +(i === 1),
      0,
      i * 30 + 23,
    ]
    race.receive(pose, 1990 - i, i === 0 ? 1 : 0, i)
    const stale: Pose = [...pose]
    stale[1] = -590
    race.receive(stale, 1500, 0, i)
  }
  for (let n = 0; n < 12; n++) game.tick(neutral())
  for (const [i, peer] of game.opponents.entries()) {
    assert.ok(Math.abs(peer.car.z + 11 + i * 30) < 4)
    assert.equal(peer.car.nitro, +(i === 0))
    assert.equal(peer.car.hand > 0.4, i === 1)
  }
  room.players[0] = null
  room.order = [2, 3, 1]
  game.syncGrid()
  assert.equal(game.drivers.length, 3)
  assert.equal(game.place, 2)
  assert.equal(game.rival, game.opponents[0].car)
})
