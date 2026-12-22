// Exercise four race simulations over the real Worker without running
// four WebGPU renderers at once. All control inputs go through the game.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { Game } from '../src/game/game.ts'
import { Pilot } from '../src/game/circuit.ts'
import { neutral } from '../src/game/physics.ts'
import { Duel } from '../src/net/duel.ts'
import { newCode, raceEnded } from '../src/net/protocol.ts'

const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const code = newCode()
const players = []
const laps = 2
let error
const wait = async (fn, timeout = 15000) => {
  const until = Date.now() + timeout
  while (!fn()) {
    if (error) throw error
    if (Date.now() > until) throw new Error('Timed out waiting for ' + fn.toString())
    await delay(25)
  }
}
const connect = async (slot) => {
  const url = new URL('/api/rooms/' + code, origin)
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
  if (!slot) url.search = '?create=1&rounds=2&course=0&pace=1'
  const ws = new WebSocket(url, { headers: { Origin: origin } })
  const game = new Game()
  const driver = {
    game,
    ws,
    send: (data) => ws.send(JSON.stringify(data)),
    laps: 0,
    ends: 0,
    pickups: 0,
    glue: 0,
  }
  players.push(driver)
  game.onEvent = (name) => {
    if (name === 'pickup') driver.pickups++
    if (name === 'lap') {
      driver.laps++
      console.log(
        'Lap',
        game.lap.round,
        'driver',
        slot,
        game.timer.toFixed(2),
        'seconds',
        game.player.speed.toFixed(2),
        'm/s',
      )
      assert.ok(game.player.speed > 4 && !game.lap.finish && game.racing && !game.wonGame)
    }
    if (name === 'finish') driver.ends++
  }
  ws.onerror = (e) => {
    error = new Error(e.message || 'Socket failed')
  }
  ws.onmessage = (e) => {
    try {
      const packet = JSON.parse(e.data)
      if (packet.type === 'error') throw new Error(packet.reason)
      if (packet.type === 'pose') {
        if ('kind' in packet) {
          assert.equal(packet.slot, 0)
          assert.equal(packet.kind, 0)
          driver.glue++
          game.receivePower(packet)
        } else if (packet.start === game.online?.room.start)
          game.online.receive(packet.pose, packet.now, packet.nitro, packet.slot)
        return
      }
      if (packet.type !== 'state') return
      const room = (driver.room = packet.room)
      assert.equal(packet.slot, slot)
      if (!room.start) return
      if (room.start !== game.online?.room.start) {
        const duel = new Duel(
          slot,
          room,
          Date.now,
          (pose, _, nitro, action) =>
            driver.send({
              type: action ? 'power' : 'pose',
              pose,
              nitro,
              action,
              start: room.start,
              sampled: Date.now(),
            }),
          () => driver.send({ type: 'offTrack', start: room.start }),
        )
        game.start(true, duel)
        assert.deepEqual(game.powers.kit.stock, [0, 0, 0, 0])
        driver.pilot = new Pilot(game.circuit)
      } else Object.assign(game.online.room, room)
      if (raceEnded(room) && game.racing) {
        game.timer = room.time
        game.finish()
      }
    } catch (e) {
      error = e
    }
  }
  await wait(() => driver.room)
}
const ready = () =>
  players.forEach(({ send }, slot) =>
    send({
      type: 'ready',
      ready: true,
      continuous: true,
      name: ['Nova', 'Mira', 'Sora', 'Kai'][slot],
      car: [1, 0, 2, 3][slot],
      rounds: laps,
    }),
  )
try {
  for (let i = 0; i < 4; i++) await connect(i)
  await wait(() => players.every((p) => p.room.players.every(Boolean)))
  ready()
  await wait(() => players.every((p) => p.game.mode === 'countdown'))
  const start = players[0].room.start
  const count = players[0].game.circuit.gates.length
  let last = performance.now(),
    reported = -1,
    half = false,
    used = false
  while (players.some((p) => p.game.mode !== 'results')) {
    if (error) throw error
    const now = performance.now(),
      dt = Math.min((now - last) / 1000, 0.12)
    last = now
    const t = (Date.now() - start) / 1000
    if (t > 245) throw new Error('Race timed out')
    if (t >= reported + 20) {
      console.log('Clock', Math.round(t), players[0].room.gates, 'order', players[0].room.order)
      reported = t
    }
    for (const [i, p] of players.entries()) {
      const { game: g, pilot, room } = p
      if (g.mode === 'results') continue
      assert.equal(room.start, start)
      const car = g.player
      const pace = i === 0 ? (g.lap.round === 1 ? 0.993 : 0.72) : 0.993 - i * 0.046
      const other = g.opponents
        .map((o) => o.car)
        .sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z))[0]
      const input =
        g.mode === 'race' && t > i * 1.35 ? pilot.drive(car, other, g.weather.water, pace, dt) : neutral()
      g.frame(input, dt)
      if (i === 0 && !used && g.powers.kit.stock[0]) {
        assert.ok(p.pickups > 0)
        assert.ok(g.usePower(0))
        used = true
        console.log('Collected and spent glue on lap', g.lap.round)
      }
    }
    if (!half && players.every((p) => Math.max(...p.room.gates) >= count)) {
      for (const p of players) {
        assert.equal(p.room.winner, -1)
        assert.equal(p.room.time, 0)
        assert.equal(p.ends, 0)
        assert.ok(p.game.racing && !p.game.wonGame)
      }
      console.log('First lap complete with no winner', players[0].room.gates)
      half = true
    }
    await delay(22)
  }
  if (error) throw error
  assert.ok(half && used)
  assert.deepEqual(
    players.map((p) => p.glue),
    [0, 1, 1, 1],
  )
  const result = players[0].room
  for (const p of players) {
    assert.equal(p.laps, 1)
    assert.equal(p.ends, 1)
    assert.equal(p.room.winner, result.winner)
    assert.deepEqual(p.room.order, result.order)
    assert.deepEqual(p.room.gates, result.gates)
    assert.equal(p.room.time, result.time)
    assert.equal(p.room.gates[result.winner], count * laps)
  }
  assert.equal(players.filter((p) => p.game.wonGame).length, 1)
  console.log('Winner', result.winner, 'time', result.time, 'gates', result.gates, 'order', result.order)
  ready()
  await wait(() => players.every((p) => p.room.start > start && p.game.mode === 'countdown'))
  for (const p of players) {
    assert.equal(p.game.lap.round, 1)
    assert.equal(p.game.lap.rounds, laps)
    assert.deepEqual(p.room.gates, [0, 0, 0, 0])
    assert.equal(p.room.winner, -1)
  }
  console.log('All peers saw the collected glue. Same room rematch starts empty with two new laps.')
} finally {
  for (const p of players) p.ws.close()
}
