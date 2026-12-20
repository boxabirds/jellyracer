// Re-run the very same AudioWorklet pressure model with the captured input
// packets. No sampled car sounds, and no dependence on the screen recorder.
import { Soundscape } from '../../src/audio/motor.js'
import { fps, frames, music, offset, shots } from './cuts.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const rate = 48000,
  chunk = rate / fps
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(x, hi))
const rms = (a) => Math.sqrt(a.reduce((s, n) => s + n * n, 0) / a.length)
const db = (a) => (20 * Math.log10(a)).toFixed(2)
const song = () => {
  const audio = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', music, '-vn', '-ar', String(rate), '-ac', '2', '-f', 'f32le', 'pipe:1'],
    { maxBuffer: 42e6 },
  )
  return new Float32Array(audio.buffer, audio.byteOffset, audio.length / 4)
}
function motor(data, id) {
  const engine = new Soundscape(rate)
  const samples = new Float32Array(2 * chunk * data.length)
  const a = new Float32Array(chunk),
    b = new Float32Array(chunk)
  // Let the half shafts, manifolds and room filters reach the load at the
  // camera cut. One-shot impacts are only sent at the frame they happened.
  const first = data[0].packets.find((p) => p.player)
  engine.update(first)
  for (let i = 0; i < 23; i++) engine.render(a, b)
  if (['sakura', 'ramune', 'yuzu'].includes(id)) engine.update({ pop: 0.94 })
  for (const [frame, { packets }] of data.entries()) {
    for (const p of packets) engine.update(p)
    engine.render(a, b)
    for (let j = 0; j < chunk; j++) {
      const k = (chunk * frame + j) * 2
      samples[k] = a[j]
      samples[k + 1] = b[j]
    }
  }
  assert.ok(samples.every(Number.isFinite))
  return samples
}
function limiter(buf) {
  // Feed-forward stereo peak envelope. The short lookahead and slow release
  // preserve the kick and give the AAC encoder some headroom.
  const required = new Float32Array(buf.length >> 1)
  const edge = 0.814
  let level = 1
  for (let i = required.length - 1; i >= 0; i--) {
    const amp = Math.max(Math.abs(buf[i * 2]), Math.abs(buf[i * 2 + 1]))
    level = Math.min(1, level + 1 / (rate * 0.009), edge / amp)
    required[i] = level
  }
  level = 1
  for (let i = 0; i < required.length; i++) {
    level = Math.min(required[i], level + (1 - level) / (rate * 0.084))
    buf[i * 2] *= level
    buf[i * 2 + 1] *= level
  }
}
export function mix(dir, filename, limit = frames, timeline = shots) {
  const source = song()
  const outro = timeline.find((s) => s.id === 'end').start / fps
  const complete = limit === timeline.at(-1).start + timeline.at(-1).frames
  const count = 2 * chunk * limit
  const result = new Float32Array(count)
  const levels = {
    flight: 0.086,
    neon: 0.077,
    sakura: 0.064,
    ramune: 0.067,
    yuzu: 0.081,
    drift: 0.079,
    walkers: 0.082,
    downpour: 0.085,
    wipers: 0.114,
    versus: 0.069,
    duel: 0.083,
    squash: 0.09,
    hotel: 0.078,
    metro: 0.112,
    barrel: 0.096,
    drop: 0.073,
    bounce: 0.096,
    loop: 0.096,
    rush: 0.106,
    end: 0.05,
  }
  const bed = {
    drift: 0.481,
    downpour: 0.497,
    wipers: 0.387,
    metro: 0.42,
    drop: 0.55,
    bounce: 0.54,
    loop: 0.61,
    rush: 0.61,
    end: 0.69,
  }
  let background = 0.554
  const scores = []
  for (const shot of timeline) {
    if (shot.start >= limit) break
    const read = (suffix) => {
      const data = JSON.parse(readFileSync(dir + '/' + shot.id + suffix + '.json'))
      assert.equal(data.length, shot.sourceFrames ?? shot.frames)
      for (const item of data) assert.equal(item.state.radio, 'Solaar Power')
      return motor(data.slice(0, shot.frames), shot.id)
    }
    let fx = read(shot.split ? '0' : '')
    if (shot.split) {
      const guest = read('1')
      for (let i = 0; i < fx.length; i += 2) {
        const l = fx[i] * 0.75 + guest[i] * 0.25
        const r = fx[i + 1] * 0.25 + guest[i + 1] * 0.75
        fx[i] = l
        fx[i + 1] = r
      }
    }
    const level = rms(fx)
    const gain = clamp(levels[shot.id] / level, 0.24, 2.15)
    const start = shot.start * chunk
    const n = shot.frames * chunk
    const target = bed[shot.id] ?? 0.554
    for (let i = 0; i < n; i++) {
      const pos = i + start
      if (pos * 2 >= count) break
      const fade = clamp(i / (rate * 0.018)) * clamp((n - i) / (rate * 0.027))
      const end = clamp((limit * chunk - pos) / (rate * (complete ? 0.51 : 0.17)))
      const t = pos / rate
      const q = t >= outro ? pos + Math.round((82 + 2 / 3 - outro) * rate) : pos + Math.round(offset * rate)
      const ramp = clamp((t - outro) * 70)
      const opening = clamp(pos / (0.004 * rate))
      background += (target - background) / (rate * 0.065)
      // Land the last bar on the recording's own echoed ending.
      const take = Math.round(offset * rate) + pos
      for (let channel = 0; channel < 2; channel++) {
        const m = source[take * 2 + channel] * (1 - ramp) + source[q * 2 + channel] * ramp
        result[pos * 2 + channel] = opening * end * (fx[2 * i + channel] * gain * fade + m * background)
      }
    }
    scores.push([
      shot.id,
      db(level),
      db(gain),
      db(rms(result.subarray(start * 2, Math.min(count, (start + n) * 2)))),
    ])
  }
  const masterGain = Number(process.env.MASTER || 1)
  for (let i = 0; i < result.length; i++) result[i] *= masterGain
  limiter(result)
  const peak = result.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
  console.log('Stereo mix · dBFS RMS', db(rms(result)), 'peak', db(peak))
  assert.ok(result.every(Number.isFinite) && peak < 0.9 && rms(result) > 0.074)
  writeFileSync(filename + '.f32le', Buffer.from(result.buffer))
  writeFileSync(
    filename + '.mix.json',
    JSON.stringify({ song: music, rate, limit, offset, scores, peak }, null, 2),
  )
}
