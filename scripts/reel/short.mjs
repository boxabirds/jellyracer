// Cut from the 60 Hz plates before social compression. Both views keep the
// same sample clock, but use their own cameras and two-player compositions.
import { execFileSync } from 'node:child_process'
import { renameSync, statSync } from 'node:fs'
import { quick, quickFrames, fps } from './cuts.mjs'
import { mix } from './mix.mjs'

const root = process.env.ROOT || 'captures/showreel'
const audio = root + '/masters/Jellyracer-short'
mix(root + '/plates-landscape', audio, quickFrames, quick)
if (process.argv.includes('--audio')) process.exit()

const encode = (args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { stdio: 'inherit' })
for (const view of ['portrait', 'landscape']) {
  const plates = root + '/plates-' + view
  const target = root + '/Jellyracer-' + view + '-short'
  const sources = quick.flatMap((s) => ['-threads', '2', '-i', plates + '/' + s.id + '.mp4'])
  const trims = quick.map(
    ({ frames }, i) => '[' + i + ':v]trim=end_frame=' + frames + ',setpts=PTS-STARTPTS[p' + i + '];',
  )
  const sequence =
    quick.map((s, i) => '[p' + i + ']').join('') +
    'concat=n=' +
    quick.length +
    ':v=1:a=0,setpts=N/(' +
    fps +
    '*TB)[edit]'
  const common = [
    ...sources,
    '-f',
    'f32le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    audio + '.f32le',
    '-filter_complex',
    trims.join('') + sequence,
    '-map',
    '[edit]',
    '-r',
    String(fps),
    '-c:v',
    'libx264',
    '-threads',
    '5',
    '-preset',
    'medium',
    '-profile:v',
    'high',
    '-level:v',
    '4.2',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-b:v',
    '7700k',
    '-maxrate',
    '12500k',
    '-bufsize',
    '20000k',
    '-g',
    '120',
    '-passlogfile',
    audio + '-' + view + '-h264',
  ]
  encode([...common, '-pass', '1', '-an', '-f', 'null', '-'])
  encode([
    ...common,
    '-map',
    quick.length + ':a:0',
    '-pass',
    '2',
    '-c:a',
    'aac',
    '-b:a',
    '224k',
    '-movflags',
    '+faststart',
    '-metadata',
    'title=Jellyracer • Highlights',
    '-metadata',
    'comment=Jelly FM • Solaar Power | https://jellyracer.away.software/',
    target + '.tmp.mp4',
  ])
  renameSync(target + '.tmp.mp4', target + '.mp4')
  console.log(view, quickFrames + ' frames', (statSync(target + '.mp4').size / 1e6).toFixed(2) + ' MB')
}
execFileSync(process.execPath, ['scripts/reel/verify.mjs', '--short'], { stdio: 'inherit' })
