import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { shots, size, fps, raceDirectory } from './cuts.mjs'
import { prepare } from './drive.mjs'
import { graphics } from './titles.mjs'
const { URL: site = 'http://127.0.0.1:8787/', PORTRAIT, SHOT, BOARD, SCALE, OUT, RESUME } = process.env
const v = PORTRAIT === '1'
const board = BOARD === '1'
const root =
  OUT ||
  (process.env.ROOT || 'captures/showreel') +
    '/' +
    (board ? 'board-' : 'plates-') +
    (v ? 'portrait' : 'landscape')
const scale = Number(SCALE || (board ? 0.5 : 1))
const names = SHOT ? SHOT.split(',') : shots.map((q) => q.id)
const order = names.map((n) => shots.find((q) => q.id === n))
if (order.some((a) => !a)) throw Error('Unknown cut in ' + SHOT)
mkdirSync(root, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--disable-renderer-backgrounding'],
})
const logo = readFileSync('src/ui/brand.svg', 'utf8')
async function take(shot, slot) {
  const id = shot.id + (shot.split ? slot : '')
  const file = root + '/' + id
  if (RESUME && existsSync(file + (board ? '-4.jpg' : '.mp4')) && existsSync(file + '.json')) return
  const time = Date.now()
  const errors = []
  const viewport = size(v, scale, shot.split)
  const p = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
  p.setDefaultTimeout(46000)
  const cdp = await p.context().newCDPSession(p)
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && errors.length < 5) {
      errors.push(m.text().slice(0, 402))
      console.log(errors.at(-1))
    }
  })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('page error', e.message)
  })
  await p.addInitScript(
    (view) =>
      localStorage.setItem(
        'jellyracer.v1.preferences',
        JSON.stringify({
          view,
          quality: 2,
          volume: 0.76,
          music: true,
          musicVolume: 0.64,
          monitor: false,
          motion: true,
        }),
      ),
    shot.inside ? 2 : 0,
  )
  let encoder, done
  const data = []
  try {
    const replay = shot.trace ? JSON.parse(readFileSync(raceDirectory + '/driver-' + slot + '.json')) : null
    await p.goto(site, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => window.game && document.getElementById('boot').hidden)
    await p.keyboard.press('e')
    await p.waitForFunction(() => sound.ready)
    await p.evaluate(graphics, { shot, vertical: v, slot, logo })
    const status = await p.evaluate(prepare, { shot, vertical: v, slot, take: replay })
    assert.equal(status.radio, 'Solaar Power')
    assert.deepEqual(status.canvas, [viewport.width, viewport.height])
    if (!board) {
      encoder = spawn(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-framerate',
          String(fps),
          '-f',
          'image2pipe',
          '-c:v',
          'mjpeg',
          '-i',
          'pipe:0',
          '-an',
          '-c:v',
          'libx264',
          '-threads',
          '5',
          '-preset',
          'veryfast',
          '-crf',
          '12',
          '-vf',
          'scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-colorspace',
          'bt709',
          '-g',
          '60',
          file + '.tmp.mp4',
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      )
      done = once(encoder, 'close')
    }
    const steps = board
      ? [0, 0.25, 0.5, 0.75, 1].map((n) => Math.round((shot.frames - 1) * n))
      : Array.from({ length: shot.frames }, (_, i) => i)
    let previous
    for (const [index, f] of steps.entries()) {
      const result = await p.evaluate((f) => window.renderTake(f), f)
      assert.ok(
        result.packets.some((q) => q.player),
        'Missing audio port on ' + id,
      )
      data.push(result)
      if (errors.length) throw Error(errors.join('\n'))
      const { data: jpeg } = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: board ? 93 : 98,
        fromSurface: true,
        optimizeForSpeed: true,
      })
      const packet = Buffer.from(jpeg, 'base64')
      if (previous?.equals(packet)) throw Error('Repeated image at ' + id + ' frame ' + f)
      previous = packet
      if (board) writeFileSync(file + '-' + index + '.jpg', packet)
      else if (!encoder.stdin.write(packet)) await once(encoder.stdin, 'drain')
      if (index % 120 === 119) console.log(id, index + 1, '/', shot.frames)
    }
  } finally {
    encoder?.stdin.end()
    await p.close()
  }
  if (encoder) assert.equal((await done)[0], 0)
  assert.deepEqual(errors, [])
  const sum = (k) => Math.max(...data.map((q) => q.state[k]))
  const stats = data.map((q) => [q.state.f, Math.round(q.state.s), Math.round(q.state.v * 3.6)])
  console.log(
    id,
    Math.round((Date.now() - time) / 100) / 10 + 's',
    stats[0].join('/'),
    'to',
    stats.at(-1).join('/'),
    'drift',
    Math.round(sum('drift')),
    'bump',
    sum('bumps'),
    'flex',
    sum('shake').toFixed(2),
    'sweep',
    sum('wiper').toFixed(2),
  )
  writeFileSync(file + '.json', JSON.stringify(data))
  if (encoder) renameSync(file + '.tmp.mp4', file + '.mp4')
}
try {
  for (const shot of order) for (const slot of shot.split ? [0, 1] : [0]) await take(shot, slot)
} finally {
  await browser.close()
}
