import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trainAt, yard, yardSound } from '../src/game/railroad.ts'
import { Motor, Soundscape, AirPath, Tunnel, RailSound } from '../src/audio/motor.js'
import { die, lines, presses, shaft } from '../src/game/moulds.ts'

test('tunnel paths arrive after the correct delay, diffuse in stereo and decay', () => {
  for (const rate of [44100, 48000]) {
    const cavern = new Tunnel(rate)
    let onset = 0,
      early = 0,
      late = 0,
      difference = 0
    for (let i = 0; i < rate * 2; i++) {
      cavern.tick(i === 0 ? 1 : 0)
      if (!onset && cavern.left !== 0) onset = i
      const energy = cavern.left ** 2 + cavern.right ** 2
      if (i > rate * 1.5) late += energy
      if (i < rate * 0.3) early += energy
      difference += Math.abs(cavern.left - cavern.right)
    }
    assert.ok(Math.abs(onset - (rate * 15.29) / 343) < 3)
    assert.ok(early > 0.03 && late < early * 0.0001 && late > 0)
    assert.ok(difference > 1)
  }
})

function amplitude(samples, frequency, rate) {
  let real = 0,
    imag = 0
  for (let i = 0; i < samples.length; i++) {
    const a = (2 * Math.PI * frequency * i) / rate
    real += Math.cos(a) * samples[i]
    imag += Math.sin(a) * samples[i]
  }
  return Math.hypot(real, imag) / samples.length
}
// Advance real crossing signals at 60 Hz while the worklet runs at audio rate.
// Sample the same crossing just before and after the front cab passes.
function trainPass(rate, vx = 0) {
  const voice = new RailSound(rate)
  const bells = new RailSound(rate)
  const start = trainAt(0, 0)
  const crossing = (yard.east - start.x - start.half + 2) / start.speed
  const frames = rate / 60
  const horn = new Float32Array(7 * rate),
    bell = new Float32Array(7 * rate)
  let max = 0
  for (let i = 0; i < horn.length; i++) {
    if (i % frames === 0) {
      const t = i / rate - 5
      const train = yardSound(yard.east + vx * t, yard.z - 13, yard.y, Math.PI, crossing + t)
      voice.update(train && { ...train, volume: 0, bell: 0, horns: [train.horns[0]] })
      bells.update(train && { ...train, volume: 0, horns: [] })
    }
    if (!voice.active) continue
    voice.tick(0)
    bells.tick(0)
    horn[i] = (voice.left + voice.right) * 0.5
    bell[i] = (bells.left + bells.right) * 0.5
    max = Math.max(max, Math.abs(voice.left), Math.abs(voice.right))
  }
  return { horn, bell, max }
}

function peak(samples, rate, time, low, high) {
  const sample = samples.subarray(Math.round(time * rate), Math.round((time + 0.36) * rate))
  let strength = 0,
    hz = 0
  for (let i = low; i <= high; i++) {
    const power = amplitude(sample, i, rate)
    if (power > strength) {
      strength = power
      hz = i
    }
  }
  return { strength, hz }
}
test('Crossing bells keep their pitch while the horn rises and falls with the locomotive', () => {
  for (const [rate, speed] of [
    [48000, 0],
    [44100, 16],
  ]) {
    const { horn, bell, max } = trainPass(rate, speed)
    for (const t of [3.36, 5.44]) {
      const ring = peak(bell, rate, t, 890, 950)
      assert.equal(ring.hz, 923)
      assert.ok(ring.strength > 0.008)
    }
    const approach = peak(horn, rate, 3.36, 183, 286)
    const leaving = peak(horn, rate, 5.91, 183, 286)
    assert.ok(approach.hz > 248 && leaving.hz < 222)
    assert.ok(approach.strength > 0.015 && leaving.strength > 0.015)
    assert.ok(max < 0.6)
  }
  const together = trainPass(48000, trainAt(0, 0).speed).horn
  for (const t of [3.36, 5.91]) assert.equal(peak(together, 48000, t, 193, 277).hz, 233)
})

const rpm = 3300
const state = { rpm, load: 0.87, gear: 2, boost: 0.73, speed: 29, slip: 0, volume: 1 }

test('Candyworks press sounds follow the moving moulds, reach the nearer ear and fade after the doors', () => {
  const { x, z } = lines[0].at(die),
    y = lines[0].y + 4
  const turn = 1 / shaft(1, 0)
  const t = turn * 0.5 + 17 / 343
  const mix = presses(x, y, z + 17, Math.PI / 2, t, 1)
  assert.ok(mix.left > mix.right * 4)
  assert.ok(mix.left > presses(x, y, z + 17, Math.PI / 2, t - 0.06, 1).left * 4)
  const back = presses(x, y, z + 17, -Math.PI / 2, t, 1)
  assert.ok(Math.abs(back.right - mix.left) < 0.00001)
  assert.deepEqual(presses(x, y, z + 17, Math.PI / 2, t, 0), { left: 0, right: 0, cover: 0 })
  const rate = 48000
  const room = new Soundscape(rate),
    dry = new Soundscape(rate)
  const gains = { player: { ...state, cylinders: 4, outlets: 1 }, rain: 0, wet: 0, gain: 0.74 }
  const [a, b, c, d] = Array.from({ length: 4 }, () => new Float32Array(128))
  let left = 0,
    right = 0,
    tail = 0
  dry.update(gains)
  for (let i = 0; i < 500; i++) {
    room.update(i < 60 ? { ...gains, factory: mix } : gains)
    room.render(a, b)
    dry.render(c, d)
    for (let j = 0; j < a.length; j++) {
      if (i < 60) {
        left += (a[j] - c[j]) ** 2
        right += (b[j] - d[j]) ** 2
      }
      if (i >= 480) tail += (a[j] - c[j]) ** 2 + (b[j] - d[j]) ** 2
    }
  }
  assert.ok(left > 0.04 && left > right * 2)
  assert.ok(tail < 0.000001)
})

test('Boba Jet and Ramune fire at the same frequency with distinct exhaust pressure waves', () => {
  const rate = 48000
  const scene = new Soundscape(rate)
  scene.update({
    gain: 0.88,
    wet: 0,
    rain: 0,
    player: { ...state, cylinders: 4, outlets: 3 },
    other: { ...state, cylinders: 4, outlets: 1 },
  })
  const samples = new Float32Array(rate / 2)
  let difference = 0
  for (let i = 0; i < rate; i++) {
    scene.local.tick()
    scene.nearby.tick()
    if (i < samples.length) continue
    samples[i - samples.length] = scene.local.left
    difference += (scene.local.left - scene.nearby.left) ** 2
  }
  const f = (4 * rpm) / 120
  assert.ok(amplitude(samples, f, rate) > 8 * amplitude(samples, 1.25 * f, rate))
  assert.ok(Math.sqrt(difference / samples.length) > 0.01)
})

for (const [cylinders, outlets, pressure] of [
  [6, 2, 1],
  [4, 3, Math.sqrt(1.5)],
])
  test(outlets + ' exhausts add audible nitro rush, then release without clipping', () => {
    const rate = 48000
    const boosted = new Soundscape(rate)
    const reference = new Soundscape(rate)
    const channels = Array.from({ length: 4 }, () => new Float32Array(128))
    const [a, b, c, d] = channels
    const energy = [0, 0, 0, 0]
    let peak = 0
    for (let i = 0; i < 750; i++) {
      const active = i >= 64 && i < 288
      for (const scene of [reference, boosted]) {
        scene.update({
          gain: 0.88,
          wet: 0,
          rain: 0,
          player: {
            ...state,
            cylinders,
            outlets,
            speed: 62,
            nitro: active && scene === boosted ? pressure : 0,
          },
        })
      }
      boosted.render(a, b)
      reference.render(c, d)
      const period = i < 64 ? 0 : i < 96 ? 1 : i < 288 ? 2 : 3
      for (let j = 0; j < a.length; j++) {
        peak = Math.max(peak, Math.abs(a[j]), Math.abs(b[j]))
        if (i < 288 || i >= 680) energy[period] += (a[j] - c[j]) ** 2 + (b[j] - d[j]) ** 2
      }
    }
    assert.equal(energy[0], 0)
    assert.ok(energy[1] > 0.1 && energy[2] > 0.1)
    assert.ok(energy[3] < energy[2] * 0.001)
    assert.ok(peak > 0.2 && peak < 0.88)
  })

test('A driver lifting the throttle opens the turbo bypass at any frame rate', () => {
  for (const hz of [30, 60, 120])
    for (const n of [4, 6, 10]) {
      const rate = 48000,
        motor = new Motor(rate, n)
      let when = 0,
        peak = 0,
        pops = 0
      for (let frame = 0; frame < hz * 2; frame++) {
        const t = frame / hz - 0.5
        // The car smooths a released accelerator with a 1/15 second time constant.
        const load = Math.exp(-15 * Math.max(0, t))
        motor.update({ ...state, load, boost: n === 10 ? 0 : Math.exp(-6.6 * Math.max(0, t)), rpm: 5340 })
        if (!when && motor.bursts > 0) when = t
        peak = Math.max(peak, motor.blowoff)
        for (let sample = 0; sample < rate / hz; sample++) {
          const old = motor.bang
          motor.tick()
          if (motor.bang - old > 0.05) pops++
        }
      }
      assert.ok(when > 0.016 && when < 0.093)
      assert.equal(peak > 0.55, n !== 10)
      assert.ok(pops > 0 && pops < 10)
      assert.ok(motor.blowoff < 0.01 && motor.bursts <= 0)
    }
})

for (const cylinders of [4, 6, 10])
  test(cylinders + ' cylinder pressure pulses stay locked to four-stroke firing frequency', () => {
    const rate = 48000,
      engine = new Motor(rate, cylinders)
    engine.update(state)
    const samples = new Float32Array(rate / 2)
    for (let i = 0; i < rate; i++) {
      engine.tick()
      if (i >= samples.length) samples[i - samples.length] = engine.left
    }
    const f = (cylinders * rpm) / 120
    const pulse = amplitude(samples, f, rate)
    const offset = amplitude(samples, f * 1.25, rate)
    assert.ok(pulse > 0.052 && pulse > offset * 8)
    engine.update({ ...state, load: 0, gear: 3 })
    assert.ok(engine.bang > 0 && engine.bursts > 0)
    for (let i = 0; i < rate; i++) engine.tick()
    assert.ok(engine.bang < 0.01 && engine.blowoff < 0.01)
  })

for (const rate of [44100, 48000, 96000])
  test('Stereo worklet at ' + rate + ' Hz stays finite during revs, echoes and events', () => {
    const scene = new Soundscape(rate)
    const left = new Float32Array(128),
      right = new Float32Array(128)
    let peak = 0,
      stereo = 0,
      energy = 0
    for (let frame = 0; frame < Math.ceil(rate / 128); frame++) {
      const progress = (frame * 128) / rate
      scene.update({
        gain: 0.69,
        wet: 0.95,
        rain: progress,
        left: 3 + 36 * progress,
        right: progress > 0.6 ? 44 : 12,
        player: { ...state, slip: 0.23, rpm: 875 + progress * 8100, cylinders: 10 },
        other: { ...state, cylinders: 4, pan: 0.84, volume: 0.44 },
      })
      if (frame === 21) scene.update({ crash: 0.85 })
      if (frame === 164) scene.update({ pop: 0.92 })
      if (frame === 177) scene.update({ bleep: 935 })
      scene.render(left, right)
      for (let i = 0; i < left.length; i++) {
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
        energy += left[i] ** 2
        stereo += (left[i] - right[i]) ** 2
      }
    }
    assert.ok(peak > 0.2 && peak < 0.7)
    assert.ok(Math.sqrt(energy / rate) > 0.066)
    assert.ok(Math.sqrt(stereo / rate) > 0.01)
  })

test('Rival propagation delays the pressure wave by distance and reaches the nearer ear first', () => {
  const rate = 48000
  const channel = new AirPath(rate)
  channel.set(34.3, 1)
  const l = [],
    r = []
  for (let n = 0; n < 5000; n++) {
    channel.tick(n === 0 ? 1 : 0)
    l.push(channel.left)
    r.push(channel.right)
  }
  const tL = l.indexOf(Math.max(...l)),
    tR = r.indexOf(Math.max(...r))
  assert.ok(Math.abs((tL + tR) / 2 - rate * 0.1) < 1)
  assert.ok(Math.abs(tL - tR - (rate * 0.18) / 343) < 1)
  assert.ok(r[tR] > l[tL] * 2)
  channel.set(90, 0)
  channel.tick(0)
  assert.equal(channel.left, 0)
})

test('Moving the rival pressure source changes the entire signal pitch by Doppler shift', () => {
  const rate = 48000
  for (const speed of [-34.3, 34.3]) {
    const channel = new AirPath(rate)
    const samples = new Float32Array(rate / 2)
    for (let i = 0; i < rate; i++) {
      if (i % 800 === 0) channel.set(48 + (speed * i) / rate, 0)
      channel.tick(Math.sin((i * 2 * Math.PI * 440) / rate))
      if (i >= samples.length) samples[i - samples.length] = channel.left
    }
    const shifted = amplitude(samples, 440 * (1 - speed / 343), rate)
    assert.ok(shifted > 0.39 && shifted > 10 * amplitude(samples, 440, rate))
  }
})

test('Tyres throw more water noise on the side that enters a puddle', () => {
  for (const side of [0, 1]) {
    const scene = new Soundscape(48000)
    const l = new Float32Array(48000),
      r = new Float32Array(48000)
    scene.update({
      gain: 0.69,
      rain: 0,
      wet: 0,
      player: {
        ...state,
        volume: 0,
        cylinders: 4,
        speed: 60,
        leftWater: 1 - side,
        rightWater: side,
      },
    })
    scene.render(l, r)
    const power = [l, r].map((channel) => channel.reduce((sum, v) => sum + v * v, 0))
    assert.ok(power[side] > 1.32 * power[1 - side])
  }
})

test('Tyres are audible when the powered axle spins even at low road speed', () => {
  const energy = (spin, wet) => {
    const scene = new Soundscape(48000)
    scene.update({ gain: 0.69, rain: 0, wet, player: { ...state, speed: 2, spin, cylinders: 6, volume: 0 } })
    const l = new Float32Array(12000),
      r = new Float32Array(12000)
    scene.render(l, r)
    return l.reduce((sum, v) => sum + v * v, 0)
  }
  for (const wet of [0, 1]) assert.ok(energy(1, wet) > energy(0, wet) * 4)
})

test('The Meadow Run verge rumbles on the side that leaves the tarmac and falls silent at rest', () => {
  function energy(speed, leftGrass, rightGrass) {
    const scene = new Soundscape(48000)
    scene.update({
      gain: 0.69,
      rain: 0,
      wet: 0,
      player: { ...state, speed, leftGrass, rightGrass, cylinders: 6, volume: 0 },
    })
    const channels = [new Float32Array(24000), new Float32Array(24000)]
    scene.render(...channels)
    return channels.map((samples) => samples.reduce((sum, v) => sum + v * v, 0))
  }
  const [left, right] = energy(50, 1, 0)
  assert.ok(left > right * 1.6)
  const [l, r] = energy(50, 0, 1)
  assert.ok(r > l * 1.6)
  assert.ok(r > energy(25, 0, 1)[1] * 2)
  assert.deepEqual(energy(0, 1, 1), energy(0, 0, 0))
})

test('The elevated train passes from one ear to the other at the rendered position', async () => {
  const { nearbyTrain, trainPosition } = await import('../src/game/rail.ts')
  assert.equal(trainPosition(0, 1), 6)
  assert.equal(trainPosition(1, 1), 217)
  assert.equal(nearbyTrain(0, 210, 0, 1), undefined)
  const scene = new Soundscape(48000)
  const power = []
  const l = new Float32Array(800),
    r = new Float32Array(800)
  for (let tick = 0; tick < 480; tick++) {
    scene.update({
      gain: 0.69,
      rain: 0,
      wet: 0,
      player: { ...state, volume: 0, cylinders: 4, speed: 0 },
      rail: nearbyTrain(6, -60, 0, tick / 60 - 3),
    })
    scene.render(l, r)
    if (tick === 48 || tick === 240 || tick === 432)
      power.push([l, r].map((data) => Math.sqrt(data.reduce((s, v) => s + v * v, 0) / 800)))
  }
  assert.ok(power[0][0] > power[0][1] * 2)
  assert.ok(power[2][1] > power[2][0] * 2)
  assert.ok(power[1][0] > 0.002 && power[1][0] < 0.065)
})

test('sea impact has a stereo wash, a quieter return and no residual sound after recovery', () => {
  for (const rate of [44100, 48000]) {
    const sea = new Soundscape(rate),
      dry = new Soundscape(rate)
    const tune = {
      player: { ...state, cylinders: 6, outlets: 2, speed: 0, load: 0.03, rpm: 1600 },
      rain: 0,
      wet: 0,
      gain: 0.8,
    }
    const [l, r, a, b] = Array.from({ length: 4 }, () => new Float32Array(128))
    dry.update(tune)
    sea.update(tune)
    function play(seconds) {
      let left = 0,
        right = 0
      const blocks = Math.round((seconds * rate) / 128)
      for (let i = 0; i < blocks; i++) {
        sea.render(l, r)
        dry.render(a, b)
        for (let j = 0; j < 128; j++) {
          left += (l[j] - a[j]) ** 2
          right += (r[j] - b[j]) ** 2
        }
      }
      return [left, right].map((power) => Math.sqrt(power / (blocks * 128)))
    }
    assert.deepEqual(play(0.15), [0, 0])
    sea.update({ splash: 0.85, pan: 0.83 })
    const [left, right] = play(0.2)
    assert.ok(left > 0.018 && right > left * 2)
    play(0.66)
    const [tailL, tailR] = play(0.47)
    assert.ok(tailL > 0.004 && tailR > tailL * 2 && tailR < right * 0.5)
    play(1.2)
    assert.deepEqual(play(0.1), [0, 0])
  }
})
