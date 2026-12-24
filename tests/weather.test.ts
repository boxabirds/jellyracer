import test from 'node:test'
import assert from 'node:assert/strict'
import { Weather } from '../src/game/weather.ts'
import { Wipers } from '../src/game/wipers.ts'
import { pools, puddleAt, puddleIndex, Wake, waterAt } from '../src/game/puddles.ts'
test('puddles grow with rainfall, match contact patches and settle after 1.6 s', () => {
  const wake = new Wake()
  let count = 0
  for (let i = 0; i < pools.length; i += 4) {
    const x = pools[i],
      z = pools[i + 1],
      radius = pools[i + 2]
    if (!radius || Math.hypot(x, z) > 270) continue
    assert.equal(puddleAt(x, z, 0), 0)
    assert.equal(puddleAt(x, z, 1), 1)
    assert.ok(puddleAt(x + radius * 0.7, z, 0.6) < puddleAt(x + radius * 0.7, z, 0.9))
    assert.equal(i, puddleIndex(x, z))
    assert.equal(waterAt(x, z, 0.94), 0.94)
    assert.equal(wake.disturb(x, z, 0.95, 20), 1)
    assert.equal(wake.data[i + 3], 1)
    count++
  }
  assert.ok(count > 100)
  wake.tick(0.8)
  assert.ok(wake.data.some((x, i) => i % 4 === 3 && x === 0.5))
  wake.tick(0.8)
  assert.equal(
    wake.data.some((x, i) => i % 4 === 3 && x !== 0),
    false,
  )
})
test('auto wipers start in rain, wait for the end of the sweep and park', () => {
  const w = new Wipers()
  for (let i = 0; i < 94; i++) w.tick(1 / 120, 0.9, false, 24)
  assert.ok(w.active && w.film > 0.61 && w.phase > 0)
  const phase = w.phase
  w.tick(1 / 120, 0.02, false, 24)
  assert.ok(!w.active && w.phase > phase)
  for (let i = 0; i < 208; i++) w.tick(1 / 120, 0.02, false, 24)
  assert.equal(w.phase, 0)
  assert.ok(w.stopped > 0)
})
test('Pro keeps the rain on the glass until wipers are explicitly switched on', () => {
  const w = new Wipers()
  for (let i = 0; i < 520; i++) w.tick(1 / 120, 1, true, 36)
  assert.ok(w.film > 0.97 && !w.active && w.travel === 0)
  w.toggle()
  w.tick(1 / 120, 0.9, true, 36)
  assert.ok(w.active && w.travel > 0)
  w.reset()
  assert.ok(!w.active && w.travel === 0)
})
test('Only blade travel after impact clears syrup, even when switched off halfway through a sweep', () => {
  const w = new Wipers()
  const dt = 1 / 120
  w.toggle()
  for (let i = 0; i < 215; i++) w.tick(dt, 0, true, 25)
  assert.ok(w.travel > 1 && w.phase > 0 && w.phase < 0.5)
  const before = w.phase
  let cleaned = 0
  for (let i = 0; i < 15; i++) {
    w.tick(dt, 0, true, 25, true)
    cleaned += w.cleared
  }
  assert.ok(Math.abs(w.phase - before - w.syrupTurns) < 0.00001)
  w.toggle()
  for (let i = 0; i < 2 / dt && w.phase > 0; i++) {
    w.tick(dt, 0, true, 25, true)
    cleaned += w.cleared
  }
  assert.equal(w.phase, 0)
  assert.ok(cleaned > 1 && cleaned < 2.25)
  assert.ok(Math.abs(1 - before - w.syrupTurns) < 0.00001)
  const parked = w.syrupTurns
  w.tick(dt, 0, true, 25, true)
  assert.equal(w.cleared, 0)
  assert.equal(parked, w.syrupTurns)
  w.tick(dt, 0, true, 25)
  assert.equal(w.syrupTurns, 0)
  assert.equal(w.syrupAge, 0)
  w.tick(dt, 0, true, 25, true)
  assert.equal(w.syrupTurns, 0)
  assert.equal(w.syrupAge, dt)
  w.reset()
  assert.equal(w.syrupAge, 0)
})

test('weather off dries the surface and does not stop the sun changing sides', () => {
  const w = new Weather()
  assert.ok(w.enabled)
  w.preset = 2
  w.lighting = 2
  w.enabled = false
  let min = 1,
    max = -1,
    noon = 0
  for (let i = 0; i < 186 * 120; i++) {
    w.tick(1 / 120)
    assert.equal(w.rain, 0)
    if (w.night < 0.22) {
      min = Math.min(min, w.azimuth)
      max = Math.max(max, w.azimuth)
      noon = Math.max(noon, w.elevation)
    }
  }
  assert.ok(min < -0.77 && max > 0.77 && noon > 0.9)
  assert.ok(w.water < 0.03)
})

test('Only low sections of the road fill and they drain as the weather clears', () => {
  const area = (wet: number) => {
    let soaked = 0,
      total = 0
    for (let x = -10; x < 10; x += 0.25)
      for (let z = -296; z < 295; z += 0.5) {
        const depth = waterAt(x, z, wet)
        assert.ok(depth >= 0 && depth <= wet)
        if (depth > 0.42) soaked++
        total++
      }
    return soaked / total
  }
  const storm = area(0.994),
    after = area(0.883)
  assert.ok(storm > 0.18 && storm < 0.38)
  assert.ok(after > 0.09 && after < storm - 0.045)
  assert.ok(area(0.56) < after * 0.4)
  assert.equal(area(0.024), 0)
})
