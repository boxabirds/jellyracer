import test from 'node:test'
import assert from 'node:assert/strict'
import { cars } from '../src/game/cars.ts'
import { Circuit } from '../src/game/circuit.ts'
import { clamp } from '../src/game/math.ts'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { attach, skyPilot } from '../src/game/ride.ts'
import { alpineId, alpineTrack as track, Skyway, dot3, onTrack } from '../src/game/skyway.ts'
import { driftSpeed, hairpin, snowAt } from '../src/game/snow.ts'
import { fieldSamples, fieldSize, waterLine } from '../src/render/hills.ts'
import { liftPitch, liftRoutes, mountain } from '../src/render/mountain.ts'

const pins = track.sections.filter(hairpin)
test('Alpine Escape is a closed mountain pass with ten hairpins and long acceleration zones', () => {
  const circuit = new Circuit(alpineId)
  assert.equal(circuit.name, 'Alpine Escape')
  assert.equal(circuit.track, track)
  assert.equal(pins.length, 10)
  assert.equal(track.gates.length, 27)
  assert.ok(track.length > 13800 && track.length < 13900)
  for (const pin of pins) {
    const a = track.at(pin.start),
      b = track.at(pin.end)
    assert.ok(dot3(a.forward, b.forward) < -0.99999)
    assert.ok(a.up.y > 0.999 && b.up.y > 0.999)
    const i = track.sections.indexOf(pin)
    const before = track.sections[i - 1]
    assert.ok(before.end - before.start >= 345)
  }
  assert.ok(Math.abs(track.at(track.exit).pos.x - 288) < 0.001)
  assert.ok(Math.abs(track.at(track.exit).pos.z - 180) < 0.001)
  assert.ok(Math.abs(track.at(track.length).pos.x + 72) < 0.001)
  assert.ok(Math.abs(track.at(track.length).pos.z + 60) < 0.001)
  assert.equal(Math.max(...track.points.map((p) => p.pos.y)), 448)
  for (let i = 1; i < track.points.length; i++) {
    const p = track.points[i],
      q = track.points[i - 1]
    assert.ok(Math.abs(p.forward.y) < 0.2)
    assert.ok(dot3(p.forward, q.forward) > 0.999)
    assert.ok(Math.abs(dot3(p.forward, p.up)) < 1e-6)
    assert.ok(Math.abs(p.pos.y - q.pos.y) < 0.2, p.section.name)
  }
})

test('Snow and rock remain below both edges of the banked pass, with a sightline to town', () => {
  const track = new Skyway('alpine', true),
    countryTrack = new Skyway('country', true)
  const hills = mountain(track, countryTrack)
  for (const { s, side } of liftRoutes(track))
    for (let i = 0; i < 4; i++) {
      const p = onTrack(track.at(s), side * (i - 1.5) * liftPitch)
      assert.ok(hills.clearance(p.x, p.z) > 18, 'cableway supports clear all adjacent hairpins')
    }
  const step = fieldSize / fieldSamples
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
  for (let s = track.entry; s < track.exit; s += 0.71) {
    const p = track.at(s)
    if (p.pos.z > waterLine) continue
    for (const u of [-8.6, -6, -3, 0, 3, 6, 8.6]) {
      const { x, y, z } = onTrack(p, u)
      assert.ok(y - level(x, z) > 0.08, p.section.name + ' / ' + s + ' / ' + u)
    }
  }
  const eye = track.at(6980).pos
  const mill = onTrack(countryTrack.at(1117), -71)
  mill.y = hills.at(mill.x, mill.z) + 18
  for (const dest of [{ x: 0, y: 115, z: 0 }, mill]) {
    for (let i = 0; i < 100; i++) {
      const a = i / 100,
        b = 1 - a
      assert.ok(level(eye.x * b + dest.x * a, eye.z * b + dest.z * a) < (eye.y + 5) * b + dest.y * a)
    }
  }
})

test('A visible patch of snow reduces grip and increases stopping distance in dry weather', () => {
  const s = track.sections.find((a) => a.name === 'Skyline Vista')!.start
  const station = s + 141
  assert.ok(snowAt(track, station, -3) > 0.9 && snowAt(track, station, 3) < 0.12)
  const measure = (u: number, turn: number) => {
    const c = new Car(cars[0])
    const r = attach(c, station, u, 27, track)
    let snow = 0
    for (let i = 0; i < 32; i++) {
      r.drive(c, { ...neutral(), brake: turn ? 0 : 1, turn }, 0, 2, STEP)
      snow += r.snow
    }
    return { speed: r.v, side: r.du, snow: snow / 32 }
  }
  const ice = measure(-3, 0),
    road = measure(3, 0)
  assert.ok(ice.snow > 0.67 && road.snow < 0.1)
  assert.ok(ice.speed > road.speed + 0.42)
  assert.ok(measure(-3, 1).side < measure(3, 1).side * 0.72)
  assert.equal(snowAt(track, 500, 8), 0)
})

test('A well-timed drift beats late braking through all ten hairpins in each car', () => {
  for (const spec of cars) {
    function run(drift: boolean) {
      let time = 0
      for (const pin of pins) {
        const entry = driftSpeed(pin.radius) * 0.965
        const target = drift ? entry : Math.sqrt(11 * pin.radius)
        const c = new Car(spec)
        const r = attach(c, pin.start - 14, 0, entry, track)
        let angle = 0
        for (let i = 0; i < 20 / STEP && r.s < pin.end + 30; i++) {
          const active = r.s < pin.end
          const turn = active
            ? drift
              ? pin.turn
              : clamp(r.bankSteer + 0.06 * pin.turn - r.u * 0.176 - r.du * 0.112, -1, 1)
            : 0
          r.drive(
            c,
            {
              turn,
              drift: active && drift,
              gas: active ? clamp(0.35 + (target - r.v) * 0.47) : 1,
              brake: clamp((r.v - target) * 0.3),
            },
            0.2,
            1,
            STEP,
          )
          time += STEP
          angle = Math.max(angle, r.yaw * pin.turn)
          assert.equal(r.impact, 0)
        }
        assert.ok(r.s > pin.end)
        if (drift) assert.ok(angle > 0.42)
        assert.ok(Math.abs(r.yaw) < 0.12)
      }
      return time
    }
    assert.ok(run(true) < run(false) * 0.87)
  }
})

test('The rival can ascend and descend in all four cars across all difficulties in wet and dry conditions', () => {
  for (const wet of [0, 1])
    for (const [level, pace] of [0.663, 0.839, 1.016].entries())
      for (const spec of cars) {
        const car = new Car(spec)
        const r = attach(car, track.entry, -2.18, 51, track)
        let slides = 0,
          drifting = false
        for (let i = 0; i < 460 / STEP && r.s < track.exit; i++) {
          const controls = skyPilot(car, null, pace)
          if (controls.drift && !drifting) slides++
          drifting = controls.drift
          r.drive(car, controls, wet, level, STEP)
          assert.ok(!r.air && !r.jump && !r.impact, spec.name + ' ' + r.point.section.name + ' ' + r.s)
        }
        assert.ok(r.s >= track.exit)
        assert.equal(slides, 10)
      }
})
