import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] })
const diagnostics = []
try {
  const p = await browser.newPage()
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) diagnostics.push(m.text().slice(0, 300))
  })
  p.on('pageerror', (e) => diagnostics.push(e.message))
  await p.goto(process.env.URL || 'http://127.0.0.1:5183')
  await p.waitForFunction(() => window.sound)
  // Exercise the usual browser interaction requirement before taking a
  // tap from each channel of the real worklet into a pair of analysers.
  await p.keyboard.press('2')
  await p.keyboard.down('w')
  await p.waitForFunction(() => sound.ready, null, { timeout: 5500 })
  const rate = await p.evaluate(() => {
    sound.worklet.addEventListener('processorerror', (e) => console.error('processor error', e.message))
    const split = sound.ctx.createChannelSplitter(2)
    sound.worklet.connect(split)
    const dest = sound.ctx.createMediaStreamDestination()
    window.meters = [0, 1].map((i) => {
      const analyser = sound.ctx.createAnalyser()
      split.connect(analyser, i)
      analyser.connect(dest)
      return analyser
    })
    return sound.ctx.sampleRate
  })
  const measure = () =>
    p.evaluate(() => {
      const [l, r] = meters.map((m) => {
        const a = new Float32Array(m.fftSize)
        m.getFloatTimeDomainData(a)
        return a
      })
      const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
      const level = [rms(l), rms(r), rms(l.map((x, i) => x - r[i]))]
      return {
        level,
        peak: Math.max(...l.map(Math.abs), ...r.map(Math.abs)),
        rpm: Math.round(car.rpm),
        gear: car.gear,
      }
    })
  const readings = []
  for (let i = 0; i < 10; i++) {
    await p.waitForTimeout(340)
    readings.push(await measure())
  }
  console.log(rate + ' Hz, accelerating Ramune RS, L / R / difference RMS')
  for (const { level, rpm, gear, peak } of readings) {
    console.log(
      rpm + ' rpm, gear ' + gear,
      level.map((v) => v.toFixed(3)).join(' / '),
      'peak',
      peak.toFixed(3),
    )
    assert.ok(level.every((v) => Number.isFinite(v)) && peak <= 0.71)
  }
  assert.ok(readings.some((v) => v.gear >= 2))
  assert.ok(readings.filter((v) => v.level[0] > 0.04 && v.level[1] > 0.04 && v.level[2] > 0.005).length >= 7)
  await p.keyboard.up('w')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(800)
  const paused = await measure()
  assert.ok(paused.peak < 0.002)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(320)
  assert.ok((await measure()).peak > 0.025)
  await p.keyboard.press('m')
  await p.waitForFunction(() => sound.ctx.state === 'suspended')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(290)
  await p.keyboard.press('m')
  await p.waitForFunction(() => sound.ctx.state === 'running')
  await p.waitForTimeout(850)
  const silent = await measure()
  console.log('Paused after unmute', silent.peak)
  assert.ok(silent.peak < 0.002)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(340)
  assert.ok((await measure()).peak > 0.025)
  assert.deepEqual(diagnostics, [])
} finally {
  console.log('Audio diagnostics', diagnostics.slice(0, 3))
  await browser.close()
}
