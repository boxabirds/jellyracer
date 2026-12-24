import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atlas } from '../src/game/atlas.ts'
import {
  advanceStation,
  belts,
  beltVelocity,
  candyId,
  discharge,
  factory,
  feed,
  inFactory,
  roadMetres,
} from '../src/game/candy.ts'
import { Circuit, courseKm, Progress } from '../src/game/circuit.ts'
import { cars } from '../src/game/cars.ts'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { Game } from '../src/game/game.ts'
import { PowerField } from '../src/game/powers.ts'
import { Nitro } from '../src/game/nitro.ts'
import { Records } from '../src/game/records.ts'
import { attach, skyContact, recoverSky } from '../src/game/ride.ts'
import { candyTrack as track, deckHalfWidth, onTrack, dot3, Skyway } from '../src/game/skyway.ts'
import { mountain } from '../src/render/mountain.ts'
import { district } from '../src/ui/map.ts'
import { distance } from '../src/game/math.ts'
const f = track.fork!
const beltMid = (f.belt + f.coast) * 0.5
const close = (a: number, b: number, tolerance = 1e-5) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

const lip = deckHalfWidth - 0.492
test('Cruise holds, Sport catches a glancing hit and Pro has no barrier on either belt or the open deck', () => {
  for (const s of [650, beltMid, f.end + 811]) {
    for (const wide of [false, true]) {
      for (const side of [-1, 1]) {
        for (const [v, du, firstFall] of [
          [32, 1.4, 2],
          [59, 3.3, 2],
          [59, 5.8, 1],
        ]) {
          for (const level of [0, 1, 2]) {
            const car = new Car(cars[0])
            const r = attach(car, s, 0, v, track, wide)
            r.u = side * lip
            r.du = side * du
            r.drive(car, neutral(), 1, level, STEP)
            assert.equal(r.tube, +(s === beltMid))
            if (level >= firstFall) {
              assert.equal(r.air?.cause, 'edge')
              assert.ok(r.du * side > 0 && r.impact === 0)
            } else {
              assert.ok(!r.air && r.impact > 0 && r.du * side < 0)
            }
          }
        }
      }
    }
  }
})

test('Pro steering balances the camber without an invisible pull to the middle', () => {
  const car = new Car(cars[0])
  const straight = attach(car, 470, 4, 42, track)
  for (let i = 0; i < 120; i++) straight.drive(car, neutral(), 0, 2, STEP)
  close(straight.u, 4)
  const r = attach(car, 470, 6.5, 42, track)
  r.u = 7.9
  r.du = 0.5
  for (let i = 0; i < 120; i++) r.drive(car, neutral(), 0, 2, STEP)
  assert.ok(r.u < 7.9 && r.du < 0 && !r.air)
  // Stay on the curved part of each bank. At the design speed the
  // horizontal component of the normal force carries the turn unaided.
  for (const wide of [false, true]) {
    const p = track.at(beltMid, wide)
    const v = Math.sqrt((-9.81 * p.right.y) / p.sideBend)
    const belt = attach(car, beltMid - 28, 0, v, track, wide)
    for (let i = 0; i < 120; i++) {
      belt.v = v
      belt.drive(car, neutral(), 1, 2, STEP)
    }
    assert.ok(Math.abs(belt.u) < 0.01)
  }
})

test('At 155 km/h on wet Sherbet Quay, Pro needs steering while Sport and Cruise can carry a straight input', () => {
  const run = (level: number, steer: boolean) => {
    const car = new Car(cars[0])
    const r = attach(car, 170, 0, 43, track)
    const input = neutral()
    for (let step = 0; step < 950 && !r.air && r.s < 375; step++) {
      r.v = 43
      // Use only digital steering, sampled every 150 ms.
      if (steer && step % 18 === 0) input.turn = r.u + r.du * 0.85 < -0.6 ? 1 : 0
      r.drive(car, input, 1, level, STEP)
    }
    return r
  }
  for (const level of [0, 1]) assert.ok(run(level, false).s >= 375)
  assert.equal(run(2, false).air?.cause, 'edge')
  const steered = run(2, true)
  assert.ok(steered.s >= 375 && !steered.air)
})

test('Pro rivals all finish a wet Sugar Rush lap using the same exposed edges', () => {
  const game = new Game()
  game.route(candyId)
  game.difficulty = 2
  game.weather.preset = 2
  game.start(true)
  game.player.place(331, 425, Math.PI / 2)
  const coast = neutral()
  const belts = new Set<number>()
  // Require at least 144 km/h across the longer lap including the
  // production floor. Allow four seconds for the starting countdown.
  const budget = 4 + track.length / 40
  for (let i = 0; i < budget / STEP && game.soloRivals.some((bot) => !bot.lap.finish); i++) {
    game.tick(coast)
    for (const bot of game.soloRivals) {
      const r = bot.car.ride
      if (bot.car.onFloor) assert.equal(bot.car.nitro, 0, bot.profile.name + ' boosted into the lift')
      if (r && Math.abs(r.s - beltMid) < 1) belts.add(r.belt)
    }
  }
  assert.deepEqual(belts, new Set([9, -6]))
  for (const rival of game.soloRivals) {
    assert.equal(rival.retired, 0, rival.profile.name)
    assert.equal(rival.lap.next, track.gates.length)
    assert.ok(rival.lap.finish > 0)
  }
})

test('The Y joints allow a slide onto the adjoining deck only while the two roads meet', () => {
  for (const wide of [false, true]) {
    for (const s of [f.start + 25, f.end - 25, f.start + 60, f.end - 60]) {
      const car = new Car(cars[0])
      const side = wide ? 1 : -1
      const r = attach(car, s, 0, 43, track, wide)
      r.u = side * lip
      r.du = side * 3
      r.pose(car)
      const { x, z, vx, vz } = car
      r.drive(car, neutral(), 1, 2, STEP)
      const joined = Math.min(s - f.start, f.end - s) < 30
      assert.equal(!!r.air, !joined)
      assert.equal(r.outside, joined ? !wide : wide)
      assert.ok(Math.hypot(x + vx * STEP - car.x, z + vz * STEP - car.z) < 0.08)
      assert.ok(Math.hypot(vx - car.vx, vz - car.vz) < 0.5)
    }
  }
})

test('Falling inside Candyworks hits the floor, falling above it hits the roof, and no fall earns a gate', () => {
  for (const s of [beltMid, f.end + 811]) {
    for (const level of [1, 2]) {
      const game = new Game()
      game.route(candyId)
      game.difficulty = level
      game.start(true)
      game.mode = 'race'
      const gate = track.gates.findIndex((g) => g > s)
      game.lap.next = gate
      const r = attach(game.player, s, 0, 58, track, true)
      r.u = -lip
      r.du = -6
      game.tick(neutral())
      const a = r.air!
      assert.equal(a.cause, 'edge')
      assert.equal(a.eliminated, level === 2)
      // The rule is fixed at departure even if the driver opens Settings.
      game.difficulty = 3 - level
      const floor = s === beltMid ? factory.floor : factory.roof + factory.roofThickness
      for (let i = 0; i < 1200 && game.player.ride === r; i++) {
        game.tick(neutral())
        assert.ok(r.height >= floor)
      }
      assert.ok(a.bounces >= 2)
      assert.equal(game.lap.next, gate)
      assert.equal(game.player.ride?.outside, s === beltMid)
      assert.equal(game.out, level === 2)
      assert.equal(game.mode, level === 2 ? 'results' : 'race')
    }
  }
})

test('One dry factory covers both conveyors, with an open-air crossing on the way back', () => {
  assert.equal(track.covers.length, 1)
  const [[entry, exit]] = track.covers
  assert.ok(entry < f.start)
  close(exit, f.end)
  const start = track.at(entry).pos,
    end = track.at(exit).pos
  close(start.x, factory.west)
  close(start.z, feed)
  close(end.x, discharge)
  close(end.z, factory.south)
  close(track.enclosure(entry - 8), 0)
  close(track.enclosure(exit + 8), 0)
  for (const wide of [false, true]) {
    for (let s = entry + 8; s < exit - 8; s += 0.5) {
      close(track.enclosure(s), 1)
      const p = track.at(s, wide)
      for (const u of [-8.7, 0, 8.7]) assert.ok(inFactory(onTrack(p, u)), s + ' at ' + u)
    }
  }
  const crossing = track.points.filter(
    ({ s, pos: p }) =>
      s > exit + 90 &&
      p.x >= factory.west &&
      p.x <= factory.east &&
      p.z >= factory.north &&
      p.z <= factory.south,
  )
  assert.ok(crossing.length > 100)
  for (const p of crossing) {
    assert.ok(p.pos.y > factory.roof)
    close(track.enclosure(p.s), 0)
    assert.ok(!inFactory(p.pos))
  }
})

test('Sugar Pier runs east onto a 600 m straight, over the outbound road and back home', () => {
  const c = new Circuit(candyId)
  assert.equal(c.track, track)
  const start = c.sample(0)
  assert.deepEqual([start.x, start.z], [300, 420])
  assert.equal(district(start.x, start.z), 'Sugar Pier')
  assert.equal(district(370, 300), 'Sugar Pier')
  close(start.heading, Math.PI / 2)
  const straight = track.sections.find((p) => p.end - p.start > 500)!
  close(straight.end - straight.start, 600)
  assert.ok(track.points.some((p) => p.pos.y > 99))
  assert.equal(c.gates.filter((g) => g.s > f.start && g.s < f.end).length, 0)
  assert.ok(c.gates.some((g) => g.s === f.end))
  const chart = atlas().routes[candyId]
  assert.equal(chart.district, 'Southeast')
  assert.ok(chart.belts?.outside.length)
  assert.ok(chart.belts.outside.every((p) => p.x <= chart.bounds.right && p.z <= chart.bounds.bottom))
  assert.equal(courseKm(c.length, 1, true), '5.45–5.53 km')
  assert.equal(courseKm(c.length, 2, true), '10.90–11.06 km')
  for (const s of [f.start, f.end]) {
    const a = track.at(s),
      b = track.at(s, true)
    close(distance(a.pos, b.pos), 0)
    close(dot3(a.forward, b.forward), 1, 0.0001)
    close(dot3(a.right, b.right), 1, 0.0001)
    close(a.up.y, 1)
  }
  for (const s of [590, 764]) {
    const near = track.points.filter(
      (p) => Math.abs(p.pos.x - s) < 2 && Math.abs(p.pos.z - (s === 590 ? 1030 : 1233.4)) < 2,
    )
    assert.ok(near.length > 1)
    assert.ok(Math.max(...near.map((p) => p.pos.y)) - Math.min(...near.map((p) => p.pos.y)) > 45)
  }
})

test('Both bank angles and belt lengths are measured on the model, including steps over a seam', () => {
  for (const wide of [false, true]) {
    const belt = wide ? belts.outside : belts.inside
    const p = track.at(beltMid, wide)
    close((Math.acos(p.up.y) * 180) / Math.PI, belt.bank, 0.01)
    close(dot3(p.up, p.forward), 0)
    close(beltVelocity(f, p.s, wide), belt.velocity)
    let last = track.at(f.belt, wide).pos,
      metres = 0
    for (let i = 1; i <= 320; i++) {
      const next = track.at(f.belt + ((f.coast - f.belt) * i) / 320, wide).pos
      metres += distance(last, next)
      last = next
    }
    close(metres, belt.length, 0.01)
    close(advanceStation(f, f.belt - 12, belt.length + 32, wide), f.coast + 20, 0.01)
    close(advanceStation(f, f.coast + 20, -belt.length - 32, wide), f.belt - 12, 0.01)
  }
})

test('The guide counts future choices and the remaining length of the selected belt', () => {
  const race = new Progress(new Circuit(candyId), 2)
  assert.equal(race.remainingKm(), '10.90–11.06 km')
  race.s = beltMid
  const base = track.length * 2 - beltMid
  const km = (s: number) => (s / 1000).toFixed(2)
  assert.equal(race.remainingKm(false), km(base) + '–' + km(base + 80) + ' km')
  assert.equal(race.remainingKm(true), km(base + 40) + '–' + km(base + 120) + ' km')
  race.round = 2
  assert.equal(race.remainingKm(true), km(track.length - beltMid + 40) + ' km')
  race.s = f.coast
  assert.equal(race.remainingKm(false), race.remainingKm(true))
  assert.equal(race.remainingKm(), km(track.length - f.coast) + ' km')
})

test('Nitro multiplies wheel speed and leaves the moving floor alone', () => {
  for (const outside of [false, true])
    for (const spec of cars) {
      const car = new Car(spec),
        tank = new Nitro()
      const belt = outside ? 9 : -6
      const ride = attach(car, beltMid, 0, 35 + belt, track, outside)
      assert.ok(tank.fire(car))
      for (let i = 0; i < 55; i++) tank.tick(car, STEP)
      close(ride.v, 35 * spec.nitro.multiplier + belt)
      while (tank.remaining) tank.tick(car, STEP)
      close(ride.v, 35 + belt)
    }
})

test('Both cars resolve the same physical overlap across an outer belt seam', () => {
  for (const at of [f.belt, f.coast])
    for (const reverse of [false, true]) {
      const a = new Car(cars[0]),
        b = new Car(cars[1])
      const first = attach(a, advanceStation(f, at, -1.5, true), 0, 37, track, true)
      const second = attach(b, advanceStation(f, at, 1.5, true), 0, 29, track, true)
      close(second.metres - first.metres, 3)
      close(reverse ? skyContact(b, a) : skyContact(a, b), 8)
      close(second.metres - first.metres, 3 + 2 * 1.3 * 0.374)
    }
})

test('At equal wheel speeds mint beats pink at 120 km/h and pink wins at 240', () => {
  // A regulated wheel speed isolates the movement of the surface from
  // the engine. Advance the actual suspension and track solver at 120 Hz.
  function travel(wide: boolean, kph: number) {
    const car = new Car(cars[0])
    car.glue = 20
    const r = attach(car, f.belt, 0, kph / 3.6, track, wide)
    let steps = 0
    while (r.s < f.coast && ++steps < 3000) {
      r.v = kph / 3.6 + r.belt
      r.drive(car, neutral(), 0, 0, STEP)
    }
    assert.equal(r.outside, wide)
    return steps * STEP
  }
  close(travel(false, 120) - travel(true, 120), 1.22, 0.05)
  close(travel(true, 240) - travel(false, 240), 0.27, 0.05)
  close(travel(true, 183.6), travel(false, 183.6), 0.05)
})

test('Steering selects a conveyor, recovery keeps it and the merge releases it', () => {
  for (const outside of [true, false]) {
    const car = new Car(cars[2])
    const r = attach(car, f.start - 25, 0, 38, track)
    const input = { ...neutral(), gas: 0.64, turn: outside ? -1 : 1 }
    for (let i = 0; i < 240 && r.s <= f.start + 8; i++) r.drive(car, input, 0, 1, STEP)
    assert.equal(r.outside, outside)
    attach(car, beltMid, -2, 45, track, outside)
    recoverSky(car)
    assert.equal(car.ride?.outside, outside)
    close(car.ride!.s, beltMid - 55)
    const merge = attach(car, f.end - 0.04, 0, 40, track, outside)
    merge.drive(car, neutral(), 0, 0, STEP)
    assert.equal(merge.outside, false)
    assert.equal(merge.belt, 0)
  }
})

test('Slicks move with the belt and contact cannot cross between opposite conveyor lines', () => {
  for (const outside of [false, true]) {
    const a = new Car(cars[1]),
      b = new Car(cars[2])
    const speed = outside ? 9 : -6
    const r = attach(a, beltMid, 0, 35, track, outside)
    const rival = attach(b, beltMid + 1, 0, 20, track, !outside)
    assert.ok(distance(a, b) > 49)
    assert.equal(skyContact(a, b), 0)
    assert.equal(r.v, 35)
    assert.equal(rival.v, 20)
    const field = new PowerField(new Circuit(candyId), 0)
    field.apply(a, 1)
    const film = field.slicks[0]
    const start = film.s!
    attach(b, start, 0, 29, track, !outside)
    for (let i = 0; i < 120; i++) field.tick([a, b], STEP, a)
    close(roadMetres(f, film.s!, outside) - roadMetres(f, start, outside), speed)
    assert.ok(distance(film, track.at(film.s!, outside).pos) < 0.05)
    assert.equal(b.oil, 0)
    b.glue = 4
    attach(b, film.s!, 0, 29, track, outside)
    field.tick([a, b], STEP, a)
    assert.ok(b.oil > 2 && !b.glued)
    // A rear contact 3 m ahead overlaps lengthwise. At 1 m the
    // solver correctly resolves the shorter, lateral separation.
    attach(b, beltMid + 3, 0, 20, track, outside)
    assert.ok(skyContact(a, b) > 0)
  }
})

test('Alpine terrain clears both lips of the new road throughout the inlet', () => {
  const alpine = new Skyway('alpine', true)
  const h = mountain(alpine, new Skyway('country', true))
  for (const p of [...track.points, ...f.outside.values()]) {
    for (const side of [-8.9, 0, 8.9]) {
      const v = onTrack(p, side),
        q = alpine.approach.toLocal(v)
      if (q.z > -540) continue
      assert.ok(h.at(q.x, q.z) < v.y - 1.35, 'terrain at ' + Math.round(p.s) + ' m')
    }
  }
})

test('Existing Sugar Rush medals survive and old city shortcuts cannot set a Candyworks best', () => {
  const key = 'jellyracer.v1.record.' + candyId
  const legacy = JSON.stringify({ medal: 2, time: 64, splits: [] })
  const data = new Map([
    [key, legacy],
    ['jellyracer.v1.best.' + candyId, '63'],
  ])
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  }
  const saved = new Records(storage)
  assert.deepEqual(saved.list[candyId], { medal: 2, time: Infinity, splits: [] })
  const splits = track.gates.map((_, i) => (i + 1) * 10)
  assert.ok(saved.finish(candyId, splits, 1))
  assert.deepEqual(new Records(storage).list[candyId], { medal: 2, time: splits.at(-1), splits })
  assert.equal(data.get(key), legacy)
})
