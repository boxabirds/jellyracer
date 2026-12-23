// Fixed-rate gameplay capture. Call the real frame loop at 60 Hz and record
// its worklet messages and Jelly FM cue changes for sample-accurate audio.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { Soundscape } from '../src/audio/motor.js'
import { captureMix } from './capture-mix.mjs'

const fps = 60,
  rate = 48000,
  samples = rate / fps
const sliding = process.env.DRIFT === '1'
const detour = process.env.DETOUR === '1'
const duration = Number(process.env.DURATION || (sliding ? 8 : detour ? 22.6 : 15))
const count = Math.round(duration * fps)
const name = sliding ? 'drift' : detour ? 'detour' : 'rally'
const song = process.env.TRACK || (detour ? 'Lounge' : 'Limelight')
const folder = process.env.OUT || 'captures/' + name
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const soundscape = new Soundscape(rate)
const audio = new Float32Array(count * samples * 2)
const left = new Float32Array(samples),
  right = new Float32Array(samples)
const diagnostics = []
const log = []
const cues = []
const encoder = spawn(
  'ffmpeg',
  [
    '-v',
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
    '-c:v',
    'libx264',
    '-crf',
    sliding ? '19' : '17',
    '-preset',
    'fast',
    '-threads',
    '5',
    '-vf',
    'scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709',
    '-pix_fmt',
    'yuv420p',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    folder + '/video.mp4',
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const closed = once(encoder, 'close')
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: detour ? 1.5 : 1,
  })
  const cdp = await page.context().newCDPSession(page)
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) diagnostics.push(m.text().slice(0, 220))
  })
  page.on('pageerror', (e) => diagnostics.push(e.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5183')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  if (!sliding) {
    // Pick the opening song for this take and set the in-game faders.
    // The normal Jelly FM transition still happens at the green light.
    await page.evaluate((title) => {
      const { radio } = sound
      const first = radio.rotation.songs.find((s) => s.title === title)
      if (!first) throw Error('Unknown Jelly FM track ' + title)
      radio.rotation.queue = [first]
      radio.setVolume(0.96)
      sound.volume = 0.37
    }, song)
  }
  for (const code of sliding ? ['1'] : detour ? ['2'] : ['2', 't', 't', 'l', 'l', 'Space'])
    await page.keyboard.press(code)
  await page.waitForFunction(() => sound.ready && sound.radio.playing && game.countdown < 1.54)
  if (detour) {
    await page.evaluate(() => {
      const quality = document.getElementById('quality')
      quality.selectedIndex = 3
      quality.dispatchEvent(new Event('change'))
      game.weather.preset = 1
      game.weather.water = 0.883
      game.difficulty = 2
      sound.volume = 0.48
      sound.radio.setVolume(0.85)
    })
    await page.waitForTimeout(810)
  }
  await page.evaluate(
    ({ sliding, detour }) =>
      new Promise((resolve) =>
        requestAnimationFrame(async (t) => {
          const renderer = stage.renderer
          const frame = renderer.getAnimationLoop()
          await renderer.setAnimationLoop(null)
          // The decks have already been unlocked by the first key. Camera
          // and wiper inputs must not resume a deck paused for offline
          // mixing, or a short song will finish on the encoder's clock.
          sound.radio.unlock = () => {}
          if (sliding) {
            // Fix the walkers' starting phase so that two are crossing at
            // the apex. Both cars use the live input and physics code.
            game.time = game.crowd.time = 20
            frame(t)
          } else if (detour) {
            const tick = game.tick.bind(game)
            const idle = { gas: 0, brake: 0, turn: 0, drift: false }
            let pilot
            // Brake on approach but go straight past the turn. Use the
            // regular recover command to return and attempt it again.
            game.tick = (input) => {
              if (game.mode === 'garage') return tick(input)
              if (game.mode === 'countdown') return tick({ ...idle, gas: game.countdown > 0.6 ? 0.31 : 0.09 })
              pilot ??= new game.pilot.constructor(game.circuit)
              if (!window.recovered && car.z < -94)
                return tick({
                  ...idle,
                  turn: Math.max(-0.6, Math.min(0.6, -car.heading * 2.3 - car.x * 0.043 - car.yaw * 0.36)),
                  brake: car.z < -156 && car.speed > 14 ? 0.6 : 0,
                })
              tick(pilot.drive(car, game.rival, game.weather.water, 0.975))
            }
          } else {
            const pilot = new game.pilot.constructor(game.circuit)
            const idle = { gas: 0, brake: 0, turn: 0, drift: false }
            const tick = game.tick.bind(game)
            game.countdown = 1.42
            game.time = 59.9
            game.tick = () =>
              tick(
                game.mode === 'countdown'
                  ? { ...idle, gas: game.countdown > 0.55 ? 0.34 : 0.07 }
                  : game.timer < 0.65
                    ? idle
                    : pilot.drive(car, game.rival, game.weather.water, 0.956),
              )
          }
          const packets = []
          let song
          const transitions = new WeakMap()
          sound.worklet.port.postMessage = (data) => packets.push(data)
          window.nextFrame = async (n) => {
            renderer.info.reset()
            renderer._nodes.nodeFrame.update()
            frame(t + (1000 * n) / 60)
            await renderer.backend.device.queue.onSubmittedWorkDone()
            const radio = sound.radio
            let cue
            if (song !== radio.current) {
              song = radio.current
              const audio = radio.active.audio
              await audio.play()
              // The media clock must not run ahead while the video encoder
              // works. The offline mixer below plays this exact selection.
              audio.pause()
              cue = {
                ...song,
                url: audio.currentSrc,
                offset: game.mode === 'countdown' ? Math.max(0, 3.21 - game.countdown) : 0,
                level: radio.level,
                fade: radio.fadeSeconds,
                loop: audio.loop,
              }
            }
            for (const anim of document.querySelector('.signal').getAnimations({ subtree: true })) {
              anim.pause()
              anim.currentTime = (1000 * n) / 60
            }
            if (detour) {
              for (const anim of document.querySelector('#courseWindow').getAnimations({ subtree: true })) {
                if (!transitions.has(anim)) {
                  transitions.set(anim, n)
                  anim.pause()
                }
                anim.currentTime = ((n - transitions.get(anim)) * 1000) / 60
              }
            }
            return {
              cue,
              packets: packets.splice(0),
              state: [
                +game.timer.toFixed(3),
                +car.x.toFixed(2),
                +car.z.toFixed(2),
                Math.round(car.speed * 3.6),
                car.gear,
                Math.round(car.rpm),
                game.lap.next,
                game.playerBumps,
                ...(detour
                  ? [
                      Math.max(...car.film),
                      game.wipers.active,
                      game.rejoin.cause,
                      game.lap.offerRecovery,
                      sound.cabin,
                    ]
                  : []),
                ...(sliding
                  ? [+game.driftBest.toFixed(2), +car.slip.toFixed(3), +car.heading.toFixed(3)]
                  : []),
              ],
            }
          }
          resolve()
        }),
      ),
    { sliding, detour },
  )
  // These are keyboard events handled by the normal input manager. Start
  // in free roam, brake, turn right with a brief handbrake pull and exit.
  if (sliding) await page.keyboard.press('f')
  for (let i = 0; i < count; i++) {
    // On the rally run use the game's camera control to show the radio
    // in the dash and the wipers on the wet approach to the first corner.
    if (detour) {
      if (i === 7) await page.keyboard.down('e')
      if (i === 37) await page.keyboard.up('e')
      if (i === 72) {
        await page.click('#race')
        await page.evaluate(() =>
          Promise.all(Array.from(document.querySelectorAll('.coursePoster img'), (img) => img.decode())),
        )
      }
      if (i === 123) await page.keyboard.press('ArrowLeft')
      if (i === 188) await page.keyboard.press('ArrowRight')
      if (i === 253) {
        await page.keyboard.press('Enter')
        await page.evaluate(() => {
          game.countdown = 1.44
          game.time = game.crowd.time = 59.9
        })
      }
      if (i === 552) await page.keyboard.press('t')
      if (i === 604 || i === 793) await page.keyboard.press('Tab')
      if (i === 684) await page.keyboard.press('e')
      if (i === 994) {
        await page.keyboard.press('r')
        await page.evaluate(() => {
          window.recovered = true
        })
      }
    } else if (!sliding && duration >= 12) {
      if (i === fps * 5) {
        await page.keyboard.press('c')
        await page.keyboard.press('c')
      }
      if (i === fps * 9) await page.keyboard.press('c')
    }
    if (sliding) {
      if (i === 0) await page.keyboard.down('w')
      if (i === 162) {
        await page.keyboard.up('w')
        await page.keyboard.down('s')
      }
      if (i === 172) {
        await page.keyboard.up('s')
        await page.keyboard.down('d')
        await page.keyboard.down('ShiftLeft')
      }
      if (i === 200) await page.keyboard.up('ShiftLeft')
      if (i === 310) {
        await page.keyboard.up('d')
        await page.keyboard.down('w')
      }
    }
    const { packets, state, cue } = await page.evaluate((n) => window.nextFrame(n), i + 1)
    if (cue) {
      cues.push({ ...cue, time: i / fps })
      console.log('Jelly FM', i / fps, cue.title)
    }
    if (!detour || i < 72 || i >= 253) assert.ok(packets.some((p) => p.player))
    if (!sliding && !detour && duration >= 12 && i === fps * 6) {
      assert.ok(packets.some((p) => p.cabin && p.rain > 0.9))
      assert.ok(await page.evaluate(() => game.wipers.active))
    }
    for (const packet of packets) soundscape.update(packet)
    soundscape.render(left, right)
    for (let j = 0; j < samples; j++) {
      const k = 2 * (i * samples + j)
      audio[k] = left[j]
      audio[k + 1] = right[j]
    }
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: detour ? 98 : 96,
      fromSurface: true,
      clip: detour ? { x: 0, y: 0, width: 1280, height: 720, scale: 1.5 } : undefined,
    })
    const bytes = Buffer.from(data, 'base64')
    if (!encoder.stdin.write(bytes)) await once(encoder.stdin, 'drain')
    if (i % 60 === 0 || i === count - 1 || (sliding && i >= 180 && i <= 330 && i % 15 === 0)) {
      console.log(i, state.join(' '))
      writeFileSync(folder + '/at-' + i + '.jpg', bytes)
    }
    log.push(state)
  }
  if (sliding && count === 480) {
    const end = log.at(-1)
    assert.ok(end[7] > 0 && end[8] > 18 && end[9] < 0.15, 'Expected a bump and a controlled slide')
    assert.ok(end[1] > 65 && Math.abs(end[2] + 60) < 5 && end[3] > 100, 'Missed the exit')
  }
  assert.ok(audio.every((x) => Number.isFinite(x) && Math.abs(x) < 0.7))
  if (detour) {
    assert.deepEqual(
      cues.map((c) => c.title),
      ['Garage', 'Starting line', song],
    )
    assert.ok(log.slice(407, 551).some((s) => s[8] > 0.55 && s[3] > 60))
    assert.ok(log[655][12] && !log[655][9] && log[731][12] && log[731][9])
    assert.ok(log[987][10] && log[987][11] && !log[1002][10])
    assert.equal(log.at(-1)[6], 1)
  } else if (!sliding && duration >= 3) {
    assert.ok(cues.length >= 2 && cues[0].title === 'Starting line')
    assert.equal(cues[1].title, song)
  }
  await captureMix(page, audio, cues, rate, folder)
  assert.deepEqual(diagnostics, [])
} finally {
  encoder.stdin.end()
  await browser.close()
}
assert.equal((await closed)[0], 0)
writeFileSync(folder + '/telemetry.json', JSON.stringify(log))
writeFileSync(folder + '/motor.f32le', Buffer.from(audio.buffer))
execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-i',
  folder + '/video.mp4',
  '-f',
  'f32le',
  '-ar',
  String(rate),
  '-ac',
  '2',
  '-i',
  folder + '/mix.f32le',
  '-c:v',
  'copy',
  '-c:a',
  'aac',
  '-b:a',
  '224k',
  '-af',
  (detour ? 'volume=-1.8dB,' : '') + 'afade=t=in:d=0.08,afade=t=out:st=' + (duration - 0.38) + ':d=0.38',
  '-movflags',
  '+faststart',
  folder + '/' + name + '.mp4',
])
