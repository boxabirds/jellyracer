import { limiter } from '../src/audio/mix.ts'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

// The GPU capture runs at a different speed to the speakers. Use the real
// station's song changes and fader positions on the video's 48 kHz clock.
export async function captureMix(page, audio, cues, rate, folder) {
  assert.ok(cues.length > 0, 'The radio did not start')
  const result = await page.evaluate(
    async ({ engine, rate, cues, limiter }) => {
      const pcm = new Float32Array(Uint8Array.fromBase64(engine).buffer)
      const frames = pcm.length / 2
      const music = new OfflineAudioContext(2, frames, rate)
      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i]
        const next = cues[i + 1]
        const response = await fetch(cue.url)
        if (!response.ok) throw Error('Music missing from recording: ' + cue.title)
        const source = music.createBufferSource()
        source.buffer = await music.decodeAudioData(await response.arrayBuffer())
        source.loop = cue.loop
        const fader = music.createGain()
        source.connect(fader).connect(music.destination)
        const level = cue.trim * cue.level
        fader.gain.setValueAtTime(cue.offset ? level : 0, cue.time)
        fader.gain.linearRampToValueAtTime(level, cue.time + cue.fade)
        if (next) {
          fader.gain.setValueAtTime(level, next.time)
          fader.gain.linearRampToValueAtTime(0, next.time + next.fade)
        }
        source.start(cue.time, cue.offset)
        if (next) source.stop(next.time + next.fade)
      }
      const station = await music.startRendering()
      const studio = new OfflineAudioContext(2, frames, rate)
      const master = new DynamicsCompressorNode(studio, limiter)
      master.connect(studio.destination)
      const motor = studio.createBuffer(2, frames, rate)
      for (const channel of [0, 1]) {
        const data = motor.getChannelData(channel)
        for (let j = 0; j < frames; j++) data[j] = pcm[j * 2 + channel]
      }
      for (const buffer of [motor, station]) {
        const input = studio.createBufferSource()
        input.buffer = buffer
        input.connect(master)
        input.start()
      }
      const stereo = (buffer) => {
        const samples = new Float32Array(frames * 2)
        const left = buffer.getChannelData(0)
        const right = buffer.getChannelData(1)
        for (let j = 0; j < frames; j++) {
          samples[j * 2] = left[j]
          samples[j * 2 + 1] = right[j]
        }
        return new Uint8Array(samples.buffer).toBase64()
      }
      return { mix: stereo(await studio.startRendering()), radio: stereo(station) }
    },
    { engine: Buffer.from(audio.buffer).toString('base64'), cues, rate, limiter },
  )
  for (const [part, samples] of Object.entries(result)) {
    const bytes = Buffer.from(samples, 'base64')
    const signal = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    assert.equal(bytes.length, audio.byteLength)
    const peak = signal.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
    const rms = Math.sqrt(signal.reduce((a, b) => a + b * b, 0) / signal.length)
    console.log(part, { peak, rms })
    assert.ok(peak < 1 && rms > 0.006)
    writeFileSync(folder + '/' + part + '.f32le', bytes)
  }
  writeFileSync(folder + '/radio.json', JSON.stringify(cues, null, 2))
}
