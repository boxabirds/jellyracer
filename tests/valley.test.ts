import test from 'node:test'
import assert from 'node:assert/strict'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { Circuit, Pilot } from '../src/game/circuit.ts'
import { attach, valleySpeed } from '../src/game/ride.ts'
import { Skyway, countryId, countryTrack as track, deckHalfWidth, dot3, onTrack } from '../src/game/skyway.ts'
import { fieldSamples, fieldSize, Hills, waterLine } from '../src/render/hills.ts'
import { crosses } from '../worker/src/room.ts'
import type { Pose } from '../src/net/protocol.ts'

test('Meadow Run crosses the river twice, climbs the pass and connects to both city streets', () => {
  const circuit = new Circuit(countryId)
  assert.equal(circuit.name, 'Meadow Run')
  assert.equal(circuit.track, track)
  assert.equal(circuit.gates.length, 15)
  assert.equal(track.country, true)
  assert.equal(track.gap, undefined)
  assert.equal(track.covers.length, 0)
  assert.ok(Math.abs(track.length - 4128.5) < 0.1)
  for (const [station, x] of [
    [track.entry, 0],
    [track.exit, 240],
  ]) {
    const p = track.at(station)
    assert.ok(
      Math.abs(p.pos.z - (180 - x)) < 0.001 && Math.abs(p.pos.y) < 0.001 && Math.abs(p.pos.x + 288) < 0.001,
    )
    assert.ok(Math.abs(p.forward.x) > 0.9999)
  }
  for (const [station, x] of [
    [track.entry + 155, 0],
    [track.exit - 155, 240],
  ]) {
    const p = track.at(station)
    assert.ok(Math.abs(p.pos.z - (180 - x)) < 0.001 && p.pos.y > 14)
  }
  const bends = track.sections.filter((s) => s.radius && s.start >= track.entry && s.end <= track.exit)
  assert.equal(bends.length, 8)
  assert.ok(bends.some((s) => s.turn < 0) && bends.some((s) => s.turn > 0))
  for (const bend of bends) assert.ok(valleySpeed(bend.radius) > 34 && valleySpeed(bend.radius) < 42)
  let last = track.at(track.entry),
    high = 0
  for (let s = track.entry; s < track.exit; s += 0.5) {
    const p = track.at(s)
    assert.ok(Math.abs(dot3(p.up, p.forward)) < 0.0001)
    assert.ok(dot3(p.forward, last.forward) > 0.999 && dot3(p.up, last.up) > 0.999)
    assert.ok(p.up.y > 0.94)
    last = p
    high = Math.max(high, p.pos.y)
  }
  assert.ok(high > 68 && high < 69)
})

test('The tessellated meadow stays below both banked road edges as well as the centre line', () => {
  const track = new Skyway('country', true)
  const hills = new Hills(track)
  const step = fieldSize / fieldSamples
  // Mirror both triangles in each rendered grid cell, including its diagonal.
  const level = (x: number, z: number) => {
    const l = Math.floor(x / step) * step,
      n = Math.floor((z - waterLine) / step) * step + waterLine
    const u = (x - l) / step,
      v = (z - n) / step
    const b = hills.at(l + step, n),
      c = hills.at(l, n + step)
    return u + v < 1
      ? hills.at(l, n) * (1 - u - v) + u * b + v * c
      : hills.at(l + step, n + step) * (u + v - 1) + (1 - v) * b + (1 - u) * c
  }
  for (let s = track.entry; s < track.exit; s += 0.54) {
    const p = track.at(s)
    if (p.pos.z > waterLine) continue
    for (const u of [-8.5, -6, -3, 0, 3, 6, 8.5]) {
      const { x, y, z } = onTrack(p, u)
      assert.ok(y - level(x, z) > 0.09, 'Terrain cuts the road at ' + s + ' / ' + u)
    }
  }
})

test('Every car drives both rural bridges and the switchbacks in dry and wet conditions on all difficulties', () => {
  const circuit = new Circuit(countryId)
  for (const wet of [0, 1])
    for (const difficulty of [0, 1, 2])
      for (const spec of cars) {
        const car = new Car(spec)
        const pilot = new Pilot(circuit)
        const ride = attach(car, track.entry, -2.22, 51, track)
        for (let i = 0; i < 145 / STEP && ride.s < track.exit; i++) {
          const input = pilot.drive(car, null, wet, [0.72, 0.894, 1.011][difficulty])
          ride.drive(car, input, wet, difficulty, STEP)
          assert.ok(!ride.air && Math.abs(ride.u) < deckHalfWidth)
          if (ride.jump) assert.ok(ride.crest && ride.normal === 0)
        }
        assert.ok(ride.s >= track.exit, spec.name + ' stopped at ' + ride.s)
      }
})

test('Rural verges slow an overshoot and an impact pushes the car back onto the track', () => {
  function straight(offset: number) {
    const car = new Car(cars[0])
    const ride = attach(car, 1840, offset, 43, track)
    for (let i = 0; i < 44; i++) ride.drive(car, neutral(), 0.61, 2, STEP)
    return ride.v
  }
  assert.ok(straight(0) - straight(7.2) > 1.3)
  for (const side of [-1, 1]) {
    const car = new Car(cars[0])
    const ride = attach(car, 1856, side * 7.2, 79, track)
    ride.du = side * 12
    for (let i = 0; i < 40 && !ride.impact; i++) ride.drive(car, neutral(), 0.8, 2, STEP)
    assert.ok(ride.impact > 2)
    assert.ok(!ride.air && ride.du * side < 0 && ride.v < 75)
  }
})

test('Every car slows more at speed on either grass verge and keeps its grip on the bridge', () => {
  for (const spec of cars) {
    const coast = (u: number, v: number, station = 1840) => {
      const car = new Car(spec)
      const r = attach(car, station, u, v, track)
      for (let i = 0; i < 36; i++) r.drive(car, neutral(), 0, 2, STEP)
      return r
    }
    for (const side of [-1, 1]) {
      const offset = side * 6.5
      const high = coast(offset, 53)
      const penalty = coast(0, 53).v - high.v
      assert.equal(high.grass, 0.5)
      assert.equal(coast(side * 5, 53).grass, 0)
      assert.equal(coast(offset, 53, 481).grass, 0)
      assert.ok(penalty > 3.6, spec.name)
      const low = coast(0, 22).v - coast(offset, 22).v
      assert.ok(low > 0 && penalty > 3 * low, spec.name)
    }
  }
})

test('The room accepts each Valley gate on its own section at the correct altitude', () => {
  const circuit = new Circuit(countryId)
  for (const [index, gate] of circuit.gates.entries()) {
    const p = track.at(gate.s)
    const pose: Pose = [
      gate.x,
      gate.z,
      gate.heading,
      38 * Math.sin(gate.heading),
      -38 * Math.cos(gate.heading),
      0,
      2500,
      1,
      1,
      0,
      0,
      0,
      index + 1,
      gate.s,
      gate.s,
      0,
      38,
      0,
      p.pos.y,
      0,
      0,
      0,
      0,
      0,
    ]
    assert.ok(crosses(circuit, index, pose, 145))
    if (gate.s > track.entry && gate.s < track.exit) {
      pose[18] += 22
      assert.ok(!crosses(circuit, index, pose, 145))
      pose[18] = p.pos.y
      pose[14] -= 35
      assert.ok(!crosses(circuit, index, pose, 145))
    }
    pose[12]--
    assert.ok(!crosses(circuit, index, pose, 145))
  }
})
