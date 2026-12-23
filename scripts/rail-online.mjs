// A short four-seat test on an isolated invite, against Wrangler or a release.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { newCode } from '../src/net/protocol.ts'
import { Circuit } from '../src/game/circuit.ts'
import { layout } from '../src/game/pickups.ts'
import { crossingSpeed, railroadId, stopOffset, turnLength } from '../src/game/railroad.ts'

const origin = new URL(process.env.URL || 'http://127.0.0.1:8787').origin
const circuit = new Circuit(railroadId)
const bottles = layout(circuit, 0)
const ice = bottles.find((p) => p.kind === 3)
const oil = bottles.find((p) => p.outside && p.kind === 1)
const code = newCode()
const seats = []
let error
async function waitFor(done) {
  const end = Date.now() + 15000
  while (!done()) {
    if (error) throw error
    if (Date.now() > end) throw Error('Timed out waiting for ' + done)
    await delay(30)
  }
}
try {
  for (let i = 0; i < 4; i++) {
    const url = new URL('/api/rooms/' + code, origin)
    url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
    if (!i) url.search = '?create=1&rounds=5&course=' + railroadId + '&pace=0'
    const ws = new WebSocket(url, { headers: { Origin: origin } })
    const seat = { ws, send: (data) => ws.send(JSON.stringify(data)), poses: [] }
    seats.push(seat)
    ws.onerror = (e) => {
      error = Error(e.message || 'Room connection failed')
    }
    ws.onmessage = (e) => {
      const update = JSON.parse(e.data)
      if (update.type === 'state') seat.room = update.room
      if (update.type === 'error') error = Error(update.reason)
      if (update.type === 'pose') {
        if (update.kind === 3) seat.ice = update
        else if (update.kind === 1) seat.oil = update
        else seat.poses[update.slot] = update.pose
      }
    }
    await waitFor(() => seat.room)
  }
  for (const [i, s] of seats.entries())
    s.send({
      type: 'ready',
      name: ['Nova', 'Mira', 'Kai', 'Momo'][i],
      car: i,
      ready: true,
      rounds: 5,
      continuous: true,
    })
  await waitFor(() => seats.every((s) => s.room?.start))
  const start = seats[0].room.start
  for (const { room } of seats) {
    assert.equal(room.rounds, 5)
    assert.equal(room.course, railroadId)
    assert.equal(room.start, start)
  }
  const pose = (s, passed = 1, outside = false, speed = 41, turn = 0) => {
    // The first and last gates of every lap are at street level.
    // Pack them exactly as the client does, without a deck station.
    if (s < circuit.track.entry || s >= circuit.track.exit) {
      const { x, z, heading } = circuit.sample(s)
      return [
        x,
        z,
        heading,
        Math.sin(heading) * speed,
        -Math.cos(heading) * speed,
        0,
        5300,
        3,
        1,
        0,
        turn,
        0,
        passed,
        s,
      ]
    }
    const p = circuit.track.at(s, outside)
    const { x, z, y } = p.pos,
      f = p.forward
    return [
      x,
      z,
      Math.atan2(f.x, -f.z),
      f.x * speed,
      f.z * speed,
      0,
      speed ? 5300 : 1100,
      speed > 20 ? 3 : 1,
      +!!speed,
      +!speed,
      turn,
      0,
      passed,
      s,
      s,
      0,
      speed,
      0,
      y,
      0,
      0,
      0,
      0,
      +outside * 3,
    ]
  }
  await delay(Math.max(0, start - Date.now() + 1500))
  const first = pose(circuit.gates[0].s)
  assert.equal(first.length, 14)
  for (const s of seats) s.send({ type: 'pose', start, pose: first })
  await waitFor(() => seats.every((s) => s.room.gates.every((n) => n === 1)))
  await delay(75)
  for (const [i, s] of seats.entries())
    s.send({ type: 'pose', start, pose: pose(ice.s + [0, 23, 91, -21][i]) })
  await waitFor(() => seats[0].poses[3]?.[14] === ice.s - 21)
  seats[0].send({ type: 'power', start, pose: pose(ice.s), action: { take: ice.id } })
  seats[0].send({ type: 'power', start, pose: pose(ice.s), action: { use: 3 } })
  await waitFor(() => seats.every((s) => s.ice))
  for (const s of seats) assert.deepEqual(s.ice.targets, [1, 2])
  await delay(60)
  const road = pose(oil.s, 1, true)
  seats[0].send({ type: 'pose', start, pose: road })
  await waitFor(() => seats.slice(1).every((s) => s.poses[0]?.[23] === 3))
  seats[0].send({ type: 'power', start, pose: road, action: { take: oil.id } })
  seats[0].send({ type: 'power', start, pose: road, action: { use: 1 } })
  await waitFor(() => seats.slice(1).every((s) => s.oil))
  for (const peer of seats.slice(1)) {
    assert.equal(peer.oil.pose[23], 3)
    assert.equal(peer.oil.pose[14], oil.s)
  }
  const { start: junction } = circuit.track.fork
  const waiting = pose(junction - stopOffset, 1, false, 0, 1)
  const peers = seats.slice(0, 3)
  seats[3].send({ type: 'pose', start, pose: waiting })
  await waitFor(() => peers.every((s) => s.poses[3]?.[14] === waiting[14]))
  for (const s of peers) {
    assert.equal(s.poses[3][16], 0)
    assert.equal(s.poses[3][10], 1)
  }
  await delay(210)
  const rail = pose(junction + turnLength + 2, 1, false, crossingSpeed)
  seats[3].send({ type: 'pose', start, pose: rail })
  await waitFor(() => peers.every((s) => s.poses[3]?.[14] === rail[14]))
  for (const s of peers) {
    assert.equal(s.poses[3][23], 0)
    assert.ok(Math.sin(s.poses[3][2] - waiting[2]) > 0.999)
  }
  console.log(
    'Four WebSockets agree on the five-lap grid, first gate, Ice Blast, waterfront oil and a stopped right turn at',
    origin,
  )
} finally {
  for (const s of seats) s.ws.close(1000)
}
