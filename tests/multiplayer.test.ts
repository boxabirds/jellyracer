import assert from 'node:assert/strict'
import test from 'node:test'
import { Circuit } from '../src/game/circuit.ts'
import { newTag, tagDuration } from '../src/game/tag.ts'
import { Game } from '../src/game/game.ts'
import { candyId } from '../src/game/candy.ts'
import { railroadId } from '../src/game/railroad.ts'
import {
  skyway,
  towerId,
  towerTrack,
  alpineId,
  alpineTrack,
  candyTrack,
  railroadTrack,
  trackId,
} from '../src/game/skyway.ts'
import { attach } from '../src/game/ride.ts'
import { neutral } from '../src/game/physics.ts'
import { layout, type Action } from '../src/game/pickups.ts'
import { Duel } from '../src/net/duel.ts'
import {
  displayCode,
  inviteURL,
  newCode,
  raceEnded,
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
    assert.equal(g.soloRivals.length, 0)
    assert.equal(g.opponents.length, 3)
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

test('Switching tabs releases the controls while the room keeps racing, even across a suspended countdown', () => {
  const g = new Game()
  let now = 1000
  const updates: Pose[] = []
  const duel = new Duel(
    0,
    { ...lobby(2), start: 3000 },
    () => now,
    (pose) => updates.push(pose),
    () => {},
  )
  g.start(true, duel)
  g.paused = true
  assert.equal(g.paused, false)
  now = 4000
  g.continueOnline()
  assert.equal(g.mode, 'race')
  assert.equal(g.timer, 1)
  assert.ok(updates.length)
  assert.ok(g.boost())
  g.powers.apply(g.player, 0)
  g.player.vz = -20
  g.player.speed = 20
  const z = g.player.z
  for (const delta of [23, 80, 103, 57, 737]) {
    now += delta
    g.continueOnline()
    const before = g.time
    g.continueOnline()
    assert.equal(g.time, before)
  }
  assert.ok(Math.abs(g.player.glue - 4) < 1e-6)
  assert.ok(g.player.z < z - 6 && !g.player.throttle)
  now += 5900
  g.continueOnline()
  assert.equal(g.timer, 7.9)
  assert.ok(g.nitro.cooldown > 18 && g.nitro.cooldown < 18.2)
  assert.ok(Math.abs(g.player.speed) < 0.81)
  assert.equal(g.player.glue, 0)
  assert.equal(g.mode, 'race')
  now += 120000
  g.continueOnline()
  assert.equal(g.timer, 127.9)
  assert.ok(g.nitro.ready)
  assert.ok(g.time < 40)
  g.park()
  g.start(false)
  g.paused = true
  const time = g.time
  g.continueOnline()
  g.frame(neutral(), 1)
  assert.equal(g.time, time)
})

test('Factory prediction clears syrup and jump height even if the peer stops sending updates', () => {
  let now = 5200
  const link = new Duel(
    0,
    { ...lobby(2), tag: true, factoryOnly: true, start: 1000, chase: newTag(0) },
    () => now,
    () => {},
    () => {},
  )
  const g = new Game()
  g.start(true, link)
  const car = g.rival
  const pose: Pose = [884, 1326, -Math.PI / 2, -24, 0, 0, 3200, 2, 1, 0, 0, 0, 0, 0]
  const predict = () => link.predict(car, g.aiLap, 1, 1 / 120, false)
  link.receive(pose, now, 0, 1, [3.5, 1.65, 3])
  predict()
  assert.equal(car.shelter, 1)
  assert.equal(car.syrup, 1.65)
  assert.equal(car.dye, 3)
  assert.equal(car.lift, 3.5)
  now += 680
  predict()
  assert.equal(car.lift, 0)
  assert.ok(car.syrup > 0.9 && car.syrup < 1)
  now += 1100
  predict()
  assert.equal(car.syrup, 0)
  const yard: Pose = [1124, 1181, 0, 0, 0, 0, 900, 1, 0, 0, 0, 0, 0, 0]
  link.receive(yard, now)
  predict()
  assert.equal(car.shelter, 0)
})

test('A stale pose brakes on the peer, can be bumped, and follows fresh inputs again', () => {
  let now = 2000
  const race = new Duel(
    0,
    { ...lobby(2), start: 1000 },
    () => now,
    () => {},
    () => {},
  )
  const game = new Game()
  game.start(true, race)
  const { rival, aiLap } = game
  const pose: Pose = [2.18, -30, 0, 0, -21, 0, 3500, 2, 1, 0, 0, 0, 0, 42]
  race.receive(pose, now)
  const advance = (seconds: number) => {
    for (let i = 0; i < 120 * seconds; i++) {
      now += 1000 / 120
      race.predict(rival, aiLap, 0, 1 / 120, false)
    }
  }
  advance(6)
  assert.ok(rival.z < -48 && Math.abs(rival.speed) < 0.82)
  rival.x += 2
  advance(1)
  assert.ok(rival.x > 4)
  race.receive([1, -97, 0, 0, -22, 0, 4200, 3, 1, 0, 0, 0, 0, 109], now)
  advance(0.1)
  assert.ok(rival.z < -97 && rival.speed > 20)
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
    disconnect(i: number, code = 1000) {
      sockets[i].readyState = 3
      server.webSocketClose(sockets[i] as unknown as Peer, code)
    },
    alarm() {
      server.alarm()
    },
    ready(i: number, name = 'Player ' + i) {
      tell(i, { type: 'ready', name, ready: true, car: 2, continuous: true, roam: room.roam, tag: room.tag })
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

test('Four-player Tag is decided by bumper contact until the room clock expires, including after sleep', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const group = session({ ...lobby(4), tag: true, rounds: 1 })
  group.tell(0, { type: 'rounds', count: 5 })
  group.tell(0, { type: 'ready', name: 'Old client', ready: true, car: 0 })
  assert.equal(group.room.players[0]?.ready, false)
  assert.equal(group.room.rounds, 1)
  for (let i = 0; i < 4; i++) group.ready(i)
  const { start, chase } = group.room
  assert.ok(chase)
  assert.equal(start, 103500)
  assert.equal(group.room.order, undefined)
  const hunter = chase.it
  const runner = (hunter + 1) % 4
  const third = (hunter + 2) % 4
  const pose = (i: number, z: number, gate = 0) =>
    group.tell(i, { type: 'pose', start, pose: [0, z, 0, 0, 0, 0, 900, 1, 0, 0, 0, 0, gate, 0] })
  pose(hunter, 0)
  pose(runner, 2)
  assert.equal(group.room.chase?.it, hunter)
  t.mock.timers.tick(3560)
  group.tell(runner, { type: 'tag', it: third, start })
  pose(hunter, 0)
  pose(runner, 2, 1)
  assert.equal(group.room.chase?.it, hunter)
  pose(runner, 2)
  assert.equal(group.room.chase?.it, runner)
  for (const socket of group.sockets) assert.equal(socket.saved.room.chase?.it, runner)
  group.wake()
  t.mock.timers.tick(400)
  pose(runner, 2)
  pose(hunter, 0)
  assert.equal(group.room.chase?.it, runner)
  pose(third, 4)
  assert.equal(group.room.chase?.it, third)
  assert.equal(
    group.room.gates.reduce((a, b) => a + b),
    0,
  )
  group.wake()
  t.mock.timers.tick(tagDuration * 1000 - 461)
  group.alarm()
  assert.equal(raceEnded(group.room), false)
  t.mock.timers.tick(1)
  group.alarm()
  assert.ok(raceEnded(group.room))
  assert.equal(group.room.time, tagDuration)
  assert.equal(group.room.chase?.it, third)
  assert.equal(group.room.winner, -1)
  assert.ok(group.room.players.every((p) => !p?.ready))
  for (let i = 0; i < 4; i++) group.ready(i)
  assert.deepEqual(group.room.chase, newTag(third))
  assert.equal(raceEnded(group.room), false)
  assert.ok(group.room.start > start)
  pose(hunter, 0)
  pose(third, 2)
  group.alarm()
  assert.deepEqual(group.room.chase, newTag(third))
  group.disconnect(third)
  assert.notEqual(group.room.chase?.it, third)
  assert.equal(group.room.time, 0)
  assert.equal(
    group.room.chase?.tags.reduce((a, b) => a + b),
    0,
  )
})

test('The room rejects a late tag-back and requires separation before a fresh bump', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const g = session({ ...lobby(2), tag: true })
  g.ready(0)
  g.ready(1)
  const { start, chase } = g.room
  const a = chase!.it,
    b = 1 - a
  const pair = (delta: number, gap: number, lag = 0) => {
    t.mock.timers.tick(delta)
    for (const i of [a, b])
      g.tell(i, {
        type: 'pose',
        start,
        sampled: Date.now() - lag,
        pose: [0, i === a ? 0 : gap, 0, 0, 0, 0, 900, 1, 0, 0, 0, 0, 0, 0],
      })
  }
  pair(3700, 3)
  assert.equal(g.room.chase!.it, b)
  // Samples 2.85s and 2.95s after the handoff. The latter arrives at 3.05s.
  pair(2850, 10)
  pair(200, 3, 100)
  assert.equal(g.room.chase!.it, b)
  pair(50, 3)
  assert.equal(g.room.chase!.it, b)
  pair(50, 11)
  pair(50, 3)
  assert.equal(g.room.chase!.it, a)
  assert.deepEqual(g.room.chase!.tags, [1, 1, 0, 0])
})

test('Tag enforces city streets, independent power-ups, and the 30-second refill after hibernation', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const group = session({ ...lobby(2), tag: true })
  group.ready(0)
  group.ready(1)
  const { start, chase } = group.room
  t.mock.timers.tick(3650)
  const listener = group.sockets[1]
  const at = (x: number, z: number): Extract<Pose, { length: 14 }> => [
    x,
    z,
    0,
    0,
    0,
    0,
    900,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
  ]
  const publish = (pose: Pose, action?: Action) =>
    group.tell(0, { type: action ? 'power' : 'pose', start, pose, action })
  listener.latest = undefined
  publish(at(0, -582))
  publish([...at(0, 0), 450, 0, 18, 0, 1, 0, 0, 0, 0, 0, trackId(candyTrack)])
  assert.equal(listener.latest, undefined)
  const items = layout(new Circuit(0), group.room.pace, false, true)
  const emit = (pose: Pose, action: Action): Update | undefined => {
    listener.latest = undefined
    publish(pose, action)
    return group.sockets[1].latest
  }
  for (const use of [0, 1, 2, 3] as const) {
    const item = items.find((p) => p.kind === use)!
    const p = at(item.x, item.z)
    assert.equal(emit(p, { use }), undefined)
    publish(at(item.x + 14, item.z), { take: item.id })
    assert.equal(emit(p, { use }), undefined)
    publish(p, { take: item.id })
    if (use === 3) group.tell(1, { type: 'pose', start, pose: at(item.x, item.z - 20) })
    const event = emit(p, { use })
    assert.ok(event?.type === 'pose' && 'kind' in event)
    assert.equal(event.kind, use)
    if (use === 3) assert.deepEqual(event.targets, [1])
    assert.equal(emit(p, { use }), undefined)
  }
  assert.deepEqual(group.room.chase, chase)
  const first = items.find((p) => p.kind === 0)!
  const pose = at(first.x, first.z)
  group.wake()
  t.mock.timers.tick(28000)
  publish(pose, { take: first.id })
  assert.equal(emit(pose, { use: 0 }), undefined)
  t.mock.timers.tick(2000)
  publish(pose, { take: first.id })
  assert.ok(emit(pose, { use: 0 }))
  group.tell(1, { type: 'power', start, pose, action: { take: first.id } })
  group.tell(1, { type: 'power', start, pose, action: { use: 0 } })
  const other = group.sockets[0].latest
  assert.ok(other?.type === 'pose' && 'kind' in other && other.kind === 0)
})

test('Two-driver Tag keeps the shared clock live through tab switching and closes if one leaves', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 500000 })
  const group = session({ ...lobby(2), tag: true })
  group.ready(0)
  group.ready(1)
  const chase = group.room.chase!
  const game = new Game()
  const room = group.room
  game.start(
    true,
    new Duel(
      0,
      room,
      Date.now,
      () => {},
      () => {},
    ),
  )
  assert.ok(game.tag)
  game.paused = true
  assert.equal(game.paused, false)
  assert.equal(game.canRecover, false)
  t.mock.timers.tick(13500)
  game.continueOnline()
  assert.equal(game.timer, 10)
  group.disconnect(chase.it)
  assert.equal(group.room.start, 0)
  assert.equal(group.room.chase, undefined)
})

test('Free roam stays live for late arrivals and the last remaining driver without a race order', () => {
  const group = session({ ...lobby(2), roam: true, rounds: 1 })
  group.tell(0, { type: 'rounds', count: 5 })
  group.ready(0)
  assert.equal(group.room.start, 0)
  group.ready(1)
  assert.ok(group.room.start && group.room.start <= Date.now())
  const start = group.room.start
  assert.equal(group.room.rounds, 1)
  assert.equal(group.room.order, undefined)
  assert.equal(group.room.leader, undefined)
  // Add a third socket to a hibernated room with two active cars.
  for (const socket of group.sockets) {
    socket.saved.room = structuredClone(group.room)
    socket.saved.room.players[2] = { name: '', car: 0, ready: false }
  }
  group.wake()
  const pose: Pose = [3, -10, 0, 0, -5, 0, 2000, 1, 0, 0, 0, 0, 0, 0]
  const before = group.sockets[1].latest
  group.tell(2, { type: 'pose', start, pose })
  assert.equal(group.sockets[1].latest, before)
  group.ready(2, 'Player 1')
  assert.equal(group.sockets[2].latest?.type, 'error')
  group.ready(2)
  assert.equal(group.room.start, start)
  const peer = group.sockets[0]
  group.tell(2, { type: 'pose', start, pose })
  assert.equal(peer.latest?.type, 'pose')
  const update = peer.latest
  group.tell(1, { type: 'pose', start, pose: pose.with(12, 1) })
  group.tell(1, { type: 'offTrack', start })
  assert.equal(peer.latest, update)
  group.disconnect(0)
  group.disconnect(2)
  group.wake()
  assert.equal(group.room.start, start)
  assert.equal(group.room.host, 1)
  assert.equal(group.room.players[1]?.ready, true)
  assert.deepEqual(group.room.gates, [0, 0, 0, 0])
  assert.equal(group.room.order, undefined)
  assert.equal(group.room.winner, -1)
})

test('Free roam keeps personal routes local, transmits the actual road and restores bottles after 30 seconds', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const group = session({ ...lobby(2), roam: true })
  group.ready(0)
  group.ready(1)
  const { start } = group.room
  const owner = new Game()
  let updates = 0
  const duel = new Duel(
    0,
    group.room,
    Date.now,
    (pose, _, nitro, action) => {
      updates++
      group.tell(0, { type: action ? 'power' : 'pose', pose, action, nitro, start })
    },
    () => assert.fail('no retirements on an open drive'),
  )
  owner.start(false, duel)
  owner.route(railroadId)
  const still = neutral()
  const item = owner.powers.items.find(
    (p) => p.road === trackId(railroadTrack) && !p.outside && p.kind === 0,
  )!
  assert.ok(item)
  attach(owner.player, item.s, item.u, 0, railroadTrack)
  duel.publish(owner.player, owner.lap, still, true)
  const packet = group.sockets[1].latest
  assert.ok(packet?.type === 'pose')
  assert.equal(packet.pose[24], trackId(railroadTrack))
  assert.equal(packet.pose[13], 0)
  const grab = () => {
    const before = group.sockets[1].latest
    duel.publish(owner.player, owner.lap, still, true, { take: item.id })
    duel.publish(owner.player, owner.lap, still, true, { use: item.kind })
    return group.sockets[1].latest !== before
  }
  assert.ok(grab())
  group.wake()
  t.mock.timers.tick(28000)
  assert.equal(grab(), false)
  t.mock.timers.tick(2000)
  assert.ok(grab())
  assert.ok(updates >= 7)
  // Even when the pinned route matches, peers still need the road ID.
  owner.route(candyId)
  attach(owner.player, candyTrack.fork!.belt + 75, 0, 16, candyTrack, true)
  duel.publish(owner.player, owner.lap, still, true)
  const outer = group.sockets[1].latest
  assert.ok(outer?.type === 'pose')
  assert.equal(outer.pose[24], candyId)
  assert.equal(outer.pose[23], 3)
  const viewer = new Game()
  const guest = new Duel(
    1,
    group.room,
    Date.now,
    () => {},
    () => {},
  )
  viewer.start(false, guest)
  assert.equal(viewer.timer, 30)
  assert.equal(viewer.railTime, 30)
  assert.equal(viewer.weather.clock, 30)
  guest.receive(outer.pose, outer.now, 0, 0)
  viewer.tick(still)
  assert.equal(viewer.opponents[0].car.ride?.track, candyTrack)
  assert.equal(viewer.opponents[0].car.ride?.outside, true)
  assert.equal(viewer.course, 0)
})

test('Free roaming friends enter and leave without replacing other cars, pausing or restarting', () => {
  const room = { ...lobby(2), roam: true, start: 1000 }
  for (const d of room.players) if (d) d.ready = true
  const updates: Pose[] = []
  let now = 13000
  const duel = new Duel(
    0,
    room,
    () => now,
    (p) => updates.push(p),
    () => assert.fail(),
  )
  const g = new Game()
  g.start(true, duel)
  assert.equal(g.mode, 'roam')
  assert.equal(g.onlineActive, true)
  assert.equal(g.canRecover, false)
  assert.equal(g.drivers.length, 2)
  assert.equal(g.soloRivals.length, 0)
  assert.equal(g.opponents.length, 1)
  const first = g.opponents[0].car
  const initial = g.player.z
  g.player.vz = -9
  g.paused = true
  g.restart()
  g.recover()
  g.route(alpineId)
  g.continueOnline()
  assert.equal(g.paused, false)
  now += 500
  g.continueOnline()
  assert.ok(g.player.z < initial)
  assert.equal(g.railTime, 12.5)
  assert.equal(updates.length, 1)
  assert.deepEqual(updates[0].slice(12, 14), [0, 0])
  room.players[3] = { name: 'Lily', car: 3, ready: false }
  g.syncGrid()
  assert.equal(g.drivers.length, 2)
  room.players[3]!.ready = true
  g.syncGrid()
  assert.equal(g.drivers.length, 3)
  assert.equal(g.drivers[1], first)
  assert.equal(g.drivers[2].z, initial)
  assert.equal(g.drivers[2].spec.name, 'Boba Jet')
  const stale: Pose = [36, -200, 0, 0, -17, 0, 3100, 2, 1, 0, 0, 0, 0, 0]
  duel.receive(stale, now, 0, 3)
  room.players[1] = room.players[3] = null
  g.syncGrid()
  assert.deepEqual(g.drivers, [g.player])
  room.players[3] = { name: 'Coco', car: 1, ready: true }
  g.syncGrid()
  g.tick(neutral())
  assert.equal(g.opponents[0].car.z, initial)
  assert.equal(g.opponents[0].car.spec.name, 'Ramune RS')
  assert.equal(g.course, alpineId)
  assert.equal(g.lap.passed, 0)
  assert.equal(g.online, duel)
  assert.equal(g.mode, 'roam')
  const recent = new RecentGames()
  recent.remember('234567', room, 0, 0, 'Kimi')
  assert.equal(recent.list()[0].roam, true)
  assert.deepEqual(recent.list()[0].friends, ['Coco'])
})

test('The room validates the outer conveyor, including travel on it during a detour', () => {
  const f = candyTrack.fork!
  for (const course of [candyId, 0]) {
    const group = session({ ...lobby(2), course })
    group.ready(0)
    group.ready(1)
    const start = group.advance(41)
    let outgoing: Pose | undefined
    const noop = () => {}
    const owner = new Duel(
      0,
      group.room,
      Date.now,
      (p) => {
        outgoing = p
      },
      noop,
    )
    const g = new Game()
    g.start(true, owner)
    attach(g.player, f.belt + 85, -1, 60, candyTrack, true)
    owner.publish(g.player, g.lap, neutral(), true)
    assert.ok(outgoing)
    const pose: Pose = outgoing
    assert.equal(pose.length, course === candyId ? 24 : 25)
    assert.equal(pose[23], 3)
    const peer = group.sockets[1]
    const send = (p: Pose) => group.tell(0, { type: 'pose', start, pose: p })
    const previous = peer.latest
    send(pose.with(14, f.end + 8) as Pose)
    send(pose.with(23, 4) as Pose)
    assert.equal(peer.latest, previous)
    send(pose)
    const update = peer.latest
    assert.ok(update?.type === 'pose')
    assert.deepEqual(update.pose, pose)
    const viewer = new Duel(1, group.room, () => update.now + 100, noop, noop)
    viewer.receive(update.pose, update.now)
    const remote = g.opponents[0]
    viewer.predict(remote.car, remote.lap, 0, 1 / 120, false)
    const ride = remote.car.ride
    assert.equal(ride?.track, candyTrack)
    assert.equal(ride?.outside, true)
    assert.ok(Math.abs(ride!.s - pose[14]! - 4.5) < 0.01)
    assert.ok(Math.hypot(remote.car.x - g.player.x, remote.car.z - g.player.z) < 6.2)
  }
})

test('Falling off either Sugar Rush belt is relayed in world space and cannot advance a gate', () => {
  for (const outside of [false, true]) {
    const group = session({ ...lobby(2), course: candyId, pace: 2 })
    group.ready(0)
    group.ready(1)
    const start = group.advance(45)
    const send = (pose: Pose) => group.tell(0, { type: 'pose', start, pose })
    const noop = () => {}
    const owner = new Duel(0, group.room, Date.now, send, noop)
    const g = new Game()
    g.start(true, owner)
    const r = attach(g.player, candyTrack.fork!.belt + 120, 0, 58, candyTrack, outside)
    r.u = outside ? -8.205 : 8.205
    r.du = outside ? -6 : 6
    for (let i = 0; i < 24; i++) r.drive(g.player, neutral(), 0, 2, 1 / 120)
    assert.ok(r.air)
    owner.publish(g.player, g.lap, neutral(), true)
    const update = group.sockets[1].latest
    assert.ok(update?.type === 'pose')
    assert.equal(update.pose[23], 2)
    const viewer = new Duel(1, group.room, () => update.now, noop, noop)
    viewer.receive(update.pose, update.now)
    viewer.predict(g.rival, g.aiLap, 0, 1 / 120, false)
    assert.ok(g.rival.ride?.air)
    assert.ok(Math.hypot(g.rival.x - g.player.x, g.rival.z - g.player.z, g.rival.elevation - r.height) < 0.01)
    const falseGate = update.pose.slice() as Pose
    const gate = g.circuit.gates[0]
    falseGate[0] = gate.x
    falseGate[1] = gate.z
    falseGate[3] = 40
    falseGate[12] = 1
    send(falseGate)
    assert.equal(group.room.gates[0], 0)
    group.tell(0, { type: 'offTrack', start })
    assert.deepEqual(group.room.retired, [0])
    assert.equal(group.room.winner, 1)
  }
})

test('A remote detour shows the right mountain and cannot earn gates or bottles on a different course', () => {
  const group = session({ ...lobby(2), course: towerId })
  group.ready(0)
  group.ready(1)
  const start = group.advance(65)
  const g = new Game()
  let outgoing: Pose | undefined
  const noop = () => {}
  const owner = new Duel(
    0,
    group.room,
    Date.now,
    (pose) => {
      outgoing = pose
    },
    noop,
  )
  g.start(true, owner)
  attach(g.player, 6907, -2, 45, alpineTrack)
  owner.publish(g.player, g.lap, neutral(), true)
  assert.ok(outgoing)
  const pose: Pose = outgoing
  assert.equal(pose.length, 25)
  assert.equal(pose[24], alpineId)
  const peer = group.sockets[1]
  const send = (p: Pose) => group.tell(0, { type: 'pose', start, pose: p })
  const previous = peer.latest
  send(pose.with(24, 99) as Pose)
  send(pose.with(24, towerId) as Pose)
  assert.equal(peer.latest, previous)
  send(pose)
  const update = peer.latest
  assert.ok(update?.type === 'pose')
  assert.deepEqual(update.pose, pose)
  const viewer = new Duel(1, group.room, () => update.now, noop, noop)
  viewer.receive(update.pose, update.now)
  const remote = g.opponents[0]
  viewer.predict(remote.car, remote.lap, 0, 1 / 120, false)
  assert.equal(remote.car.ride?.track, alpineTrack)
  assert.ok(Math.hypot(remote.car.x - g.player.x, remote.car.z - g.player.z) < 0.01)
  const first = g.circuit.gates[0]
  send(pose.with(0, first.x).with(1, first.z).with(4, -35).with(12, 1) as Pose)
  assert.equal(group.room.gates[0], 0)
  const item = layout(g.circuit, group.room.pace).find((p) => p.deck)!
  const lookalike = pose.with(14, item.s).with(15, item.u) as Pose
  for (const action of [{ take: item.id }, { use: item.kind }]) {
    group.tell(0, { type: 'power', start, pose: lookalike, action })
    group.wake()
  }
  assert.equal(peer.latest, update)
})

test('A frozen browser cannot cancel the race, block a finish or keep the other drivers from a rematch', () => {
  for (const count of [2, 3]) {
    const group = session({ ...lobby(count), rounds: 2 })
    for (let i = 0; i < count; i++) group.ready(i)
    const start = group.advance(160)
    const circuit = new Circuit()
    const tickets = group.sockets.slice(0, count).map((s) => {
      const packet = s.latest
      assert.ok(packet?.type === 'state' && packet.ticket)
      return packet.ticket
    })
    assert.equal(new Set(tickets).size, count)
    const bottle = layout(circuit, 1)[0]
    group.tell(0, {
      type: 'power',
      action: { take: 0 },
      start,
      pose: [bottle.x, bottle.z, 0, 0, -20, 0, 3000, 3, 1, 0, 0, 0, 0, 100],
    })
    group.disconnect(0, count === 2 ? 1001 : 1006)
    group.wake()
    assert.equal(group.room.start, start)
    assert.equal(group.room.winner, -1)
    assert.equal(group.room.host, 1)
    assert.equal(JSON.stringify(group.sockets[1].latest).includes(tickets[0]), false)
    const attachment = group.sockets[1].saved as { away?: { ticket: string; kit: { stock: number[] } }[] }
    assert.equal(attachment.away?.[0].ticket, tickets[0])
    assert.deepEqual(attachment.away?.[0].kit.stock, [1, 0, 0, 0])
    for (let lap = 0; lap < 2; lap++) {
      for (const [i, gate] of circuit.gates.entries()) {
        const passed = lap * circuit.gates.length + i + 1
        const pose: Pose = [
          gate.x,
          gate.z,
          gate.heading,
          24 * Math.sin(gate.heading),
          -24 * Math.cos(gate.heading),
          0,
          4600,
          3,
          1,
          0,
          0,
          0,
          passed,
          gate.s,
        ]
        group.tell(1, { type: 'pose', pose, start })
      }
      assert.equal(group.room.winner, lap === 0 ? -1 : 1)
      group.wake()
    }
    if (count === 3) {
      group.ready(1)
      group.ready(2)
      assert.ok(group.room.start > start)
      assert.equal(group.room.players[0], null)
      assert.deepEqual(group.room.order, [1, 2])
    }
  }
})

test('The room checks pickup locations, personal charges and race identity across hibernation', () => {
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
  for (const use of [0, 1, 2] as const) assert.equal(action(0, { use }), undefined)
  assert.equal(action(0, { take: 0 }, pose.with(1, -9) as Pose), undefined)
  assert.equal(action(0, { take: 255 }), undefined)
  assert.equal(action(0, { use: 0 }), undefined)
  action(0, { take: 0 })
  group.wake()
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
  assert.equal(action(0, { take: 0 }), undefined)
  group.wake()
  assert.equal(action(0, { use: 0 }), undefined)
  // Every driver has their own copy of the pickup. Two consecutive
  // actions and a gate packet may all arrive within 20 ms.
  action(1, { take: 0 })
  assert.equal(action(1, { use: 0 })?.type, 'pose')
  assert.equal(action(1, { use: 0 }), undefined)
  assert.equal(action(1, { use: 2 }), undefined)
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
  group.tell(1, { type: 'ready', ready: true, name: 'Mira', car: 0, rounds: 10 })
  assert.ok(group.sockets[1].latest?.type === 'error' && group.sockets[1].latest.reason.includes('Refresh'))
  assert.equal(group.room.start, 0)
  group.ready(1)
  group.tell(0, { type: 'rounds', count: 2 })
  assert.equal(group.room.rounds, 10)
  assert.ok(group.room.start > 0)
})

test('Every driver crosses the stripe independently, and only the full distance decides a rematch', () => {
  const group = session({ ...lobby(4), rounds: 2 })
  const circuit = new Circuit()
  for (const slot of [2, 3, 0, 1]) group.ready(slot)
  const start = group.advance(155)
  const count = circuit.gates.length
  const pass = (slot: number, index: number, reported = index + 1) => {
    const gate = circuit.gates[index % count]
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
      reported,
      reported === count ? 0 : gate.s,
    ]
    group.tell(slot, { type: 'pose', start, pose })
  }
  const lap = (slot: number, offset = 0) => {
    for (let i = 0; i < count; i++) pass(slot, i + offset)
  }
  // A first-lap lead can't win the race. A waking room keeps the lead
  // even though that driver's local station is back at zero.
  lap(1)
  group.wake()
  assert.equal(group.room.winner, -1)
  assert.equal(group.room.time, 0)
  assert.equal(group.room.start, start)
  for (let i = 0; i < count - 1; i++) pass(0, i)
  assert.deepEqual(group.room.gates, [count - 1, count, 0, 0])
  assert.equal(group.room.leader, 1)
  pass(1, count, 2 * count)
  pass(1, count - 1, count + 1)
  pass(1, count, 1)
  assert.equal(group.room.gates[1], count)
  group.tell(0, { type: 'rounds', count: 1 })
  group.tell(0, { type: 'minimum', count: 3 })
  assert.equal(group.room.rounds, 2)
  assert.equal(group.room.minimum, 2)
  pass(0, count - 1)
  lap(3)
  pass(0, count)
  group.wake()
  assert.equal(group.room.leader, 0)
  assert.equal(group.room.winner, -1)
  for (let i = count + 1; i < count * 2; i++) pass(0, i)
  group.wake()
  for (const socket of group.sockets) {
    assert.equal(socket.saved.room.winner, 0)
    assert.equal(socket.saved.room.order?.[0], 0)
    assert.deepEqual(socket.saved.room.gates, [2 * count, count, 0, count])
  }
  lap(1, count)
  assert.equal(group.room.winner, 0)
  for (const slot of [0, 1, 2, 3]) group.ready(slot)
  assert.ok(group.room.start > start)
  assert.equal(group.room.rounds, 2)
  assert.equal(group.room.winner, -1)
  assert.deepEqual(group.room.gates, [0, 0, 0, 0])
})

test('Power refills renew for each driver at their own line crossing without restoring spent charges', () => {
  const group = session({ ...lobby(2), rounds: 2 })
  for (const i of [0, 1]) group.ready(i)
  const start = group.advance(88),
    c = new Circuit()
  const bottle = layout(c, 1)[0]
  const power = (slot: number, passed: number, action: Action) => {
    const pose: Pose = [bottle.x, bottle.z, 0, 0, -23, 0, 3400, 3, 1, 0, 0, 0, passed, bottle.s]
    const last = group.sockets[1 - slot].latest
    group.tell(slot, { type: 'power', start, pose, action })
    return last !== group.sockets[1 - slot].latest
  }
  for (const i of [0, 1]) {
    assert.equal(power(i, 0, { use: 0 }), false)
    power(i, 0, { take: 0 })
    assert.ok(power(i, 0, { use: 0 }))
  }
  for (const [i, g] of c.gates.entries())
    group.tell(0, {
      type: 'pose',
      start,
      pose: [
        g.x,
        g.z,
        g.heading,
        25 * Math.sin(g.heading),
        -25 * Math.cos(g.heading),
        0,
        4000,
        3,
        1,
        0,
        0,
        0,
        i + 1,
        g.s,
      ],
    })
  group.wake()
  const n = c.gates.length
  assert.equal(power(0, n, { use: 0 }), false)
  power(0, 0, { take: 0 })
  assert.equal(power(0, n, { use: 0 }), false)
  power(0, n, { take: 0 })
  power(1, 0, { take: 0 })
  assert.ok(power(0, n, { use: 0 }))
  assert.equal(power(1, 0, { use: 0 }), false)
})

test('On Pro the last active car must still finish every lap, and an all-DNF rematch starts clean', () => {
  const group = session({ ...lobby(4), minimum: 4, rounds: 3, course: 3, pace: 2 })
  for (const i of [0, 1, 2, 3]) group.ready(i)
  const start = group.advance(8)
  for (const slot of [0, 1, 2, 2]) group.tell(slot, { type: 'offTrack', start })
  group.wake()
  assert.deepEqual(group.room.retired, [2, 1, 0])
  assert.equal(group.room.winner, -1)
  assert.equal(group.room.leader, 3)
  assert.ok(!group.room.noFinish)
  group.tell(3, { type: 'offTrack', start })
  assert.equal(group.room.winner, -1)
  assert.equal(group.room.noFinish, true)
  for (const slot of [0, 1, 2, 3]) group.ready(slot)
  assert.equal(group.room.noFinish, undefined)
  assert.equal(group.room.retired, undefined)
  group.disconnect(0)
  assert.equal(group.room.host, 1)
  group.disconnect(1)
  group.disconnect(2)
  assert.equal(group.room.start, 0)
  assert.equal(group.room.rounds, 3)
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

test('The room resolves Ice Blast once for every seat, counting only drivers ahead', () => {
  const group = session(lobby(4))
  for (let i = 0; i < 4; i++) group.ready(i)
  const start = group.advance(12)
  const bottle = layout(new Circuit(0), 1).find((p) => p.kind === 3)!
  const pose = (ahead: number): Pose => [
    bottle.x,
    bottle.z - ahead,
    0,
    0,
    -33,
    0,
    4700,
    3,
    1,
    0,
    0,
    0,
    0,
    bottle.s + ahead,
  ]
  for (const [i, z] of [0, 40, 98, -11].entries()) group.tell(i, { type: 'pose', start, pose: pose(z) })
  group.tell(0, { type: 'power', pose: pose(0), start, action: { take: bottle.id } })
  group.tell(0, { type: 'power', pose: pose(0), start, action: { use: 3 } })
  for (const peer of group.sockets) {
    const packet = peer.latest
    assert.ok(packet?.type === 'pose' && 'kind' in packet && packet.kind === 3)
    assert.deepEqual(packet.targets, [1, 2])
  }
  const last = group.sockets[1].latest
  group.tell(0, { type: 'power', pose: pose(0), start, action: { use: 3 } })
  assert.equal(last, group.sockets[1].latest)
})

test('Waterfront pickups require the right branch and survive room hibernation', () => {
  const group = session({ ...lobby(2), course: railroadId })
  group.ready(0)
  group.ready(1)
  const start = group.advance(40)
  const circuit = new Circuit(railroadId)
  const bottle = layout(circuit, group.room.pace).find((p) => p.outside && p.kind === 1)!
  function power(outside: boolean, action: Action) {
    const { pos, forward } = circuit.track!.at(bottle.s, outside)
    const pose: Pose = [
      pos.x,
      pos.z,
      Math.atan2(forward.x, -forward.z),
      forward.x * 35,
      forward.z * 35,
      0,
      4200,
      4,
      1,
      0,
      0,
      0,
      0,
      bottle.s,
      bottle.s,
      0,
      35,
      0,
      pos.y,
      0,
      0,
      0,
      0,
      outside ? 3 : 0,
    ]
    const peer = group.sockets[1]
    const before = peer.latest
    group.tell(0, { type: 'power', start, pose, action })
    return peer.latest !== before
  }
  power(false, { take: bottle.id })
  assert.ok(!power(false, { use: 1 }))
  power(true, { take: bottle.id })
  group.wake()
  assert.ok(power(true, { use: 1 }))
  const packet = group.sockets[1].latest
  assert.ok(packet?.type === 'pose' && 'kind' in packet && packet.kind === 1 && packet.pose[23] === 3)
  power(true, { take: bottle.id })
  assert.ok(!power(true, { use: 1 }))
})

test('Every Railroad Peril lap crosses the city line and five laps award a single win', () => {
  const g = session({ ...lobby(2), rounds: 5, course: 8 })
  g.ready(0)
  g.ready(1)
  const start = g.advance(400)
  const c = new Circuit(8),
    track = c.track!
  assert.equal(c.gates.length, 10)
  for (let passed = 1; passed <= 50; passed++) {
    const gate = c.gates[(passed - 1) % c.gates.length]
    const s = gate.s
    const p = track.at(s)
    const ground: Pose = [
      gate.x,
      gate.z,
      gate.heading,
      p.forward.x * 47,
      p.forward.z * 47,
      0,
      4200,
      4,
      1,
      0,
      0,
      0,
      passed,
      passed % 10 === 0 && passed < 50 ? 0 : s,
    ]
    const deck: Pose = [...ground, s, 0, 47, 0, p.pos.y, 0, 0, 0, 0, 0]
    const pose: Pose = s > track.entry && s < track.exit ? deck : ground
    if (pose === deck) {
      g.tell(0, { type: 'pose', start, pose: ground })
      assert.equal(g.room.gates[0], passed - 1)
    }
    g.tell(0, { type: 'pose', start, pose })
    assert.equal(g.room.gates[0], passed)
    if (passed < 50) assert.equal(g.room.winner, -1)
  }
  assert.equal(g.room.winner, 0)
})
