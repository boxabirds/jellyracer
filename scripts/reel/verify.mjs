import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { fps, frames as fullFrames, size, shots, quick, quickFrames } from './cuts.mjs'

const short = process.argv.includes('--short')
const frames = short ? quickFrames : fullFrames
const root = process.env.ROOT || 'captures/showreel'
const versions = process.env.PORTRAIT !== undefined ? [process.env.PORTRAIT === '1'] : [false, true]
let previousAudio
for (const vertical of versions) {
  const kind = vertical ? 'portrait' : 'landscape'
  const dir = root + '/plates-' + kind
  const out = root + '/Jellyracer-' + kind
  const states = {}
  for (const shot of short ? quick : shots) {
    for (const id of shot.split ? ['duel0', 'duel1'] : [shot.id]) {
      const data = JSON.parse(readFileSync(dir + '/' + id + '.json'))
      assert.equal(data.length, shot.sourceFrames ?? shot.frames)
      states[id] = data.slice(0, shot.frames).map(({ state, packets }, index) => {
        assert.equal(state.f, index)
        if (index && !shot.display) {
          const elapsed = state.t - data[index - 1].state.t
          assert.ok(Math.abs(elapsed - (shot.rate ?? 1) / fps) < 0.00001, id + ' time step ' + index)
        }
        assert.equal(state.radio, 'Solaar Power')
        const audio = packets.find((p) => p.player)
        assert.ok(audio, id + ' engine controls')
        return { ...state, audio }
      })
    }
  }
  if (!short) {
    assert.ok(states.drift.some((f) => f.drift > 15))
    assert.ok(states.walkers.some((f) => f.bumps > 0))
    assert.ok(states.squash.some((f) => f.shake > 0.3))
    for (const area of ['hotel', 'metro']) assert.ok(states[area].some((f) => f.audio.tunnel > 0.95))
    assert.ok(states.metro.some((f) => f.y < -10 && f.audio.cabin))
    assert.ok(states.barrel.some((f) => f.up < -0.99))
    const fall = [...states.drop, ...states.bounce]
    assert.equal(fall[0].bounces, 0, 'See the fall before the first impact')
    assert.ok(fall.at(-1).bounces >= 1, 'Finish on the rebound')
    for (let i = 1; i < fall.length; i++) {
      const a = fall[i - 1],
        b = fall[i]
      assert.ok(Math.abs(b.t - a.t - 1 / fps) < 0.00001, 'Continuous drop and rebound')
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 1, 'End before the car resets')
    }
  }
  assert.ok(states.wipers.every((f) => f.audio.cabin && f.audio.rain > 0.9))
  const wipes = states.wipers.filter((s, i, a) => i > 0 && s.wiper < a[i - 1].wiper).length
  assert.ok(wipes >= 4, 'Complete wiper sweeps')
  assert.ok(states.duel0.every((f, i) => f.t === states.duel1[i].t && f.x !== states.duel1[i].x))
  assert.ok(states.loop.some((f) => f.up < -0.99))
  assert.ok(states.loop[0].up > 0.9 && states.loop.at(-1).up > 0.9)
  assert.ok(states.loop.every((f, i, a) => !i || f.s > a[i - 1].s))
  console.log(
    kind,
    'Both drivers synchronised,',
    wipes,
    short
      ? 'sweeps and a full vertical loop verified.'
      : 'sweeps, jelly impacts, tower, tunnel, roll, rebound and full vertical loop verified.',
  )
  if (process.argv.includes('--shots-only')) continue

  const file = out + (short ? '-short.mp4' : '.mp4')
  const probe = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_streams',
        '-select_streams',
        'v:0',
        '-show_entries',
        'frame=best_effort_timestamp_time',
        '-of',
        'json',
        file,
      ],
      { maxBuffer: 4e6 },
    ),
  )
  const [video] = probe.streams
  const { width, height } = size(vertical)
  assert.equal(video.width, width)
  assert.equal(video.height, height)
  assert.equal(video.pix_fmt, 'yuv420p')
  assert.equal(video.color_space, 'bt709')
  assert.equal(video.codec_name, 'h264')
  assert.equal(video.avg_frame_rate, fps + '/1')
  assert.equal(probe.frames.length, frames)
  for (const [n, f] of probe.frames.entries())
    assert.ok(
      Math.abs(Number(f.best_effort_timestamp_time) - n / fps) < 0.00001,
      'Frame ' + n + ' at ' + f.best_effort_timestamp_time,
    )
  const sound = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-select_streams', 'a:0', '-of', 'json', file]),
  ).streams[0]
  assert.equal(sound.codec_name, 'aac')
  assert.equal(sound.channels, 2)
  assert.equal(+sound.sample_rate, 48000)
  assert.ok(Math.abs(+sound.duration - frames / fps) < 0.002)
  assert.ok(statSync(file).size < (short ? 15e6 : 100e6))
  const header = readFileSync(file).subarray(0, 1600)
  assert.ok(header.includes('moov'))
  const cover = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out + '-cover.jpg']),
  ).streams[0]
  assert.equal(cover.width, width)
  assert.equal(cover.height, height)
  const hash = createHash('sha256')
    .update(
      execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-c:a', 'copy', '-f', 'adts', 'pipe:1'], {
        maxBuffer: 4e6,
      }),
    )
    .digest('hex')
  if (previousAudio) assert.equal(hash, previousAudio, 'Identical stereo mix for both edits')
  previousAudio = hash
  const result = spawnSync(
    'ffmpeg',
    [
      '-nostats',
      '-nostdin',
      '-hide_banner',
      '-xerror',
      '-i',
      file,
      '-vf',
      'blackdetect=d=0.016:pix_th=0.06,freezedetect=n=-55dB:d=0.024',
      '-af',
      'ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' },
  )
  // ffmpeg writes diagnostics to stderr. Scan the whole decoded timeline.
  const report = result.stderr
  assert.equal(result.status, 0, report.slice(-900))
  assert.doesNotMatch(report, /black_start|freeze_start/)
  const loudness = Number(report.match(/I:\s*(-?[\d.]+) LUFS/)?.[1])
  const peak = Number(report.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1])
  assert.ok(loudness > -16 && loudness < -13 && peak <= -1)
  console.log(
    kind,
    frames,
    'frames, no gaps, freezes or black frames,',
    loudness,
    'LUFS,',
    peak,
    'dBTP, stereo',
    hash.slice(0, 12),
  )
}
