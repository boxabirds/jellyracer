import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, renameSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { shots, size, fps, frames } from './cuts.mjs'
import { mix } from './mix.mjs'
const root = process.env.ROOT || 'captures/showreel'
const v = process.env.PORTRAIT === '1',
  version = v ? 'portrait' : 'landscape'
const dir = root + '/plates-' + version
const master = root + '/masters/Jellyracer-' + version
const out = root + '/Jellyracer-' + version
const ff = (args, level = 'error') =>
  execFileSync('ffmpeg', ['-loglevel', level, '-hide_banner', '-nostdin', '-y', ...args], {
    stdio: 'inherit',
  })
const probe = (path) =>
  JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', path], {
      encoding: 'utf8',
    }),
  )
const verify = (path, count, split = false, finished = false) => {
  const info = probe(path)
  const video = info.streams[0],
    audio = info.streams[1]
  const { width, height } = size(v, 1, split)
  assert.equal(video.codec_name, 'h264')
  assert.equal(video.width, width)
  assert.equal(video.height, height)
  assert.equal(video.color_space, 'bt709')
  assert.equal(video.pix_fmt, 'yuv420p')
  assert.equal(video.avg_frame_rate, '60/1')
  assert.equal(+video.nb_frames, count, path + ' frame count')
  assert.ok(Math.abs(+video.duration - count / fps) < 0.001, path + ' duration')
  if (finished) {
    assert.equal(audio.codec_name, 'aac')
    assert.equal(audio.channels, 2)
    assert.equal(+audio.sample_rate, 48000)
    assert.ok(Math.abs(+video.duration - +audio.duration) < 0.002)
    ff(['-xerror', '-i', path, '-map', '0:v', '-map', '0:a', '-f', 'null', '-'])
    console.log(
      path,
      video.width + 'x' + video.height,
      video.nb_frames + ' frames at 60 fps',
      audio.channels + ' ch',
      audio.sample_rate,
      (statSync(path).size / 1e6).toFixed(2) + ' MB',
    )
  }
}
const colors = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']
const base = [
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-threads',
  '5',
  '-g',
  '60',
  '-preset',
  'veryfast',
  ...colors,
]
const metadata = [
  '-metadata',
  'title=Jellyracer',
  '-metadata',
  'comment=Jelly FM • Solaar Power | https://jellyracer.away.software/',
  '-movflags',
  '+faststart',
]
mkdirSync(root + '/masters', { recursive: true })
const paths = []
for (const shot of shots) {
  const file = dir + '/' + shot.id
  if (shot.split) {
    verify(file + '0.mp4', shot.frames, true)
    verify(file + '1.mp4', shot.frames, true)
    ff([
      '-i',
      file + '0.mp4',
      '-i',
      file + '1.mp4',
      '-filter_complex',
      '[0:v][1:v]' + (v ? 'vstack' : 'hstack') + '=inputs=2',
      '-an',
      ...base,
      '-crf',
      '12',
      file + '.mp4',
    ])
  }
  verify(file + '.mp4', shot.frames)
  paths.push("file '" + resolve(file + '.mp4').replaceAll("'", "'\\''") + "'")
}
writeFileSync(master + '.txt', paths.join('\n') + '\n')
mix(dir, master)
const sources = [
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  master + '.txt',
  '-f',
  'f32le',
  '-ar',
  '48000',
  '-ac',
  '2',
  '-i',
  master + '.f32le',
  '-map',
  '0:v:0',
  '-map',
  '1:a:0',
]
ff([...sources, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', ...metadata, master + '.mp4'])
verify(master + '.mp4', frames, false, true)
if (process.env.MASTER_ONLY) process.exit()
const settings = [
  '-i',
  master + '.mp4',
  '-c:v',
  'libx264',
  '-threads',
  process.env.THREADS || '5',
  '-profile:v',
  'high',
  '-level:v',
  '4.2',
  '-preset',
  process.env.PRESET || 'medium',
  '-pix_fmt',
  'yuv420p',
  '-maxrate',
  '22900k',
  '-bufsize',
  '33500k',
  '-b:v',
  '16700k',
  '-g',
  '120',
  '-keyint_min',
  '22',
  '-bf',
  '3',
  '-passlogfile',
  master + '-h264',
  ...colors,
]
ff([...settings, '-pass', '1', '-an', '-f', 'null', '-'])
ff([...settings, '-pass', '2', '-c:a', 'copy', ...metadata, out + '.tmp.mp4'])
verify(out + '.tmp.mp4', frames, false, true)
renameSync(out + '.tmp.mp4', out + '.mp4')
ff([
  '-ss',
  v ? '0.667' : '1.033',
  '-i',
  out + '.mp4',
  '-frames:v',
  '1',
  '-q:v',
  '1',
  '-vf',
  'scale=in_color_matrix=bt709:out_color_matrix=bt601:out_range=full',
  out + '-cover.jpg',
])
const header = readFileSync(out + '.mp4').subarray(0, 1800)
assert.ok(header.includes('moov'))
console.log('Fast start and end-to-end audio and video decode passed for', version)
