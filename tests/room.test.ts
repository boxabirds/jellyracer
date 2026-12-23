import test from 'node:test'
import assert from 'node:assert/strict'
import { RaceRoom } from '../worker/src/room.ts'
import { Circuit } from '../src/game/circuit.ts'
import { nameError, cleanName, type Room, type Update, type Pose } from '../src/net/protocol.ts'
test('driver names allow Unicode but reject basic profanity, punctuation tricks and empty names', () => {
  for (const free of ['Éloïse', 'Jelly.Driver', '星 39', 'Cassidy']) assert.equal(nameError(free), '')
  for (const blocked of ['  ', '\u0000', '    _', 's.h.1.t', 'fùck', 'A very very long driver name'])
    assert.ok(nameError(blocked))
  assert.equal(cleanName('   Nova  Tokyo　 '), 'Nova Tokyo')
})
test('race room restores both drivers, enforces ordered gates and awards one winner', () => {
  const room: Room = {
    players: [0, 1].map(() => ({ name: '', car: 0, ready: false })),
    course: 0,
    weather: 0,
    lighting: 0,
    pace: 1,
    start: 0,
    winner: -1,
    time: 0,
    gates: [0, 0],
  }
  const sockets = [0, 1].map((slot) => ({
    last: undefined as Update | undefined,
    readyState: 1,
    save: { slot, room: structuredClone(room) },
    send(s: string) {
      this.last = JSON.parse(s)
    },
    serializeAttachment(value: { slot: number; room: Room }) {
      this.save = structuredClone(value)
    },
    deserializeAttachment() {
      return structuredClone(this.save)
    },
    accept() {},
  }))
  const ctx = { getWebSockets: () => sockets, acceptWebSocket() {} }
  const recover = () => new RaceRoom(ctx as unknown as ConstructorParameters<typeof RaceRoom>[0])
  let server = recover()
  const tell = (slot: number, message: object) =>
    server.webSocketMessage(
      sockets[slot] as unknown as Parameters<RaceRoom['webSocketMessage']>[0],
      JSON.stringify(message),
    )
  const ready = (slot: number, name: string) => tell(slot, { type: 'ready', ready: true, car: slot, name })
  ready(0, 's.h.1.t')
  assert.equal(sockets[0].last?.type, 'error')
  ready(0, 'Nova')
  assert.equal(sockets[1].save.room.start, 0)
  server = recover()
  ready(1, 'NOVA')
  assert.equal(sockets[1].last?.type, 'error')
  ready(1, 'Sora')
  assert.ok(sockets[0].save.room.start > Date.now())
  assert.deepEqual(
    sockets.map((s) => s.save.room.leader),
    [0, 0],
  )
  const start = Date.now() - 100000
  for (const s of sockets) s.save.room.start = start
  server = recover()
  const course = new Circuit(0)
  // Let the guest pass. Both saved attachments must agree even if the
  // Durable Object hibernates before the next message or gate crossing.
  const drive = (slot: number, distance: number) => {
    const pose: Pose = [slot ? 2 : -2, 12 - distance, 0, 0, -25, 0, 3000, 2, 1, 0, 0, 0, 0, distance]
    tell(slot, { type: 'pose', pose, start, sampled: start + 99900 })
  }
  drive(0, 26)
  drive(1, 27)
  assert.deepEqual(
    sockets.map((s) => s.save.room.leader),
    [1, 1],
  )
  server = recover()
  const pass = (slot: number, index: number, dir = 1) => {
    const gate = course.gates[index]
    const p: Pose = [
      gate.x,
      gate.z,
      gate.heading,
      Math.sin(gate.heading) * dir * 15,
      -Math.cos(gate.heading) * dir * 15,
      0,
      3900,
      2,
      0.5,
      0,
      0,
      0,
      index + 1,
      gate.s,
    ]
    tell(slot, { type: 'pose', pose: p, start })
  }
  pass(0, 1)
  pass(0, 0, -1)
  assert.deepEqual(sockets[0].save.room.gates, [0, 0])
  for (let i = 0; i < course.gates.length; i++) {
    pass(1, i)
    server = recover()
    pass(0, i)
  }
  assert.equal(sockets[0].save.room.winner, 1)
  const margins = sockets[0].save.room.gaps!
  assert.deepEqual(margins[1], { seconds: 0, metres: 0 })
  assert.ok(margins[0].seconds > 0)
  assert.equal(margins[0].metres, course.length - course.gates.at(-2)!.s)
  assert.equal(sockets[0].save.room.leader, 1)
  assert.deepEqual(sockets[1].save.room, sockets[0].save.room)
  ready(0, 'Nova')
  ready(1, 'Sora')
  assert.equal(sockets[0].save.room.gaps, undefined)
  assert.deepEqual(
    sockets.map((s) => s.save.room.leader),
    [0, 0],
  )
  server.webSocketClose(sockets[0] as unknown as Parameters<RaceRoom['webSocketClose']>[0])
  assert.equal(sockets[1].save.room.leader, undefined)
  assert.equal(sockets[1].save.room.start, 0)
  assert.equal(sockets[1].save.room.players[0], null)
})
