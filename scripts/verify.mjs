import { preview } from 'vite'
import { cars } from '../src/game/cars.ts'
import { courses } from '../src/game/circuit.ts'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const modes = ['browser', 'traffic', 'races', 'performance']
const requested = process.argv[2] || 'browser'
if (requested !== 'all' && !modes.includes(requested))
  throw new Error('Choose browser, traffic, races, performance or all')
mkdirSync('captures', { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true, open: false } })
const url = 'http://127.0.0.1:' + server.httpServer.address().port

const run = (script, settings = {}) =>
  new Promise((resolve, reject) => {
    console.log('Running', script, settings)
    const child = spawn(process.execPath, ['scripts/' + script + '.mjs'], {
      env: { ...process.env, URL: url, ...settings },
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(script + ' failed with exit code ' + code)),
    )
  })

try {
  if (requested === 'browser' || requested === 'all') {
    await run('platform')
    await run('adaptive')
    await run('showroom')
    await run('startup')
    await run('carousel')
    await run('cursor')
    await run('nitro')
    await run('powers')
    await run('ice')
    await run('railroad')
    await run('mirror')
    await run('puddles')
    await run('rejoin')
    await run('rounds')
    await run('solo-grid')
    await run('grid-camera')
    await run('atlas')
    await run('mall')
    await run('candyworks')
    await run('candyworks', {
      DIFFICULTY: 'Sport',
      TOUCH: '1',
      ONLY: 'choice,belt,merge',
      OUT: 'captures/candy-touch',
    })
    await run('candyworks', {
      DIFFICULTY: 'Pro',
      RAIN: '2',
      ONLY: 'bank,belt,taffy,vista',
      OUT: 'captures/candy-pro',
    })
    await run('shared-city')
    await run('play', { TOUCH: '' })
    await run('play', { TOUCH: '1' })
    for (const name of ['pad', 'listen', 'radio', 'photo', 'street', 'tour', 'records', 'weather', 'skyline'])
      await run(name)
    await run('skyline', { FALL: 1, SERIES: '-recovery' })
    await run('skyline', { COURSE: 5, LIGHT: 3, CAR: 3 })
    await run('skyline', { COURSE: 5, FALL: 1, SERIES: '-recovery' })
    await run('skyline', { COURSE: 6, LIGHT: 4, RAIN: 3, CAR: 3 })
    await run('skyline', { COURSE: 6, LIGHT: 1, RAIN: 2, COCKPIT: 1, SERIES: '-night' })
    await run('alpine')
  }
  if (requested === 'traffic' || requested === 'all') {
    await run('lap')
    await run('keys')
    await run('competition')
    for (const delay of [0, 6, 12, 25]) await run('meet', { DELAY: delay, OUT: 'captures/meet-' + delay })
    for (const [pace, difficulty] of [
      [0.88, 1],
      [0.965, 0],
      [0.965, 1],
      [0.965, 2],
    ]) {
      await run('traffic', {
        FLEET: '1',
        DELAYS: '.3,1,6',
        PACE: pace,
        DIFFICULTY: difficulty,
        OUT: 'captures/traffic-' + difficulty + '-' + pace,
      })
    }
    for (const index of cars.keys()) {
      await run('traffic', {
        CAR: index + 1,
        COURSE: 6,
        PACE: 0.965,
        DIFFICULTY: 1,
        DELAYS: '.3,1,6',
        OUT: 'captures/country-fleet',
      })
      await run('traffic', {
        CAR: index + 1,
        COURSE: 3,
        PACE: 0.965,
        DIFFICULTY: 1,
        DELAYS: '.3,1,6,12',
        OUT: 'captures/skyline-fleet',
      })
    }
  }
  if (requested === 'races' || requested === 'all') {
    for (const course of courses.keys()) {
      await run('race', {
        COURSE: course,
        CAR: (course % cars.length) + 1,
        NAME: 'final-' + course,
        LIGHTING: course % 5,
      })
    }
  }
  // Run benchmarks separately so other concurrent browser jobs can finish.
  if (requested === 'performance') {
    const scenarios = [
      ['street', 0, 0, 1],
      ['skyline', 3, 0, 1],
      ['cockpit', 3, 1, 1],
      ['candyworks', 2, 0, 1],
      ['uncapped', 3, 0, 0],
    ]
    for (const [name, COURSE, COCKPIT, VSYNC] of scenarios)
      await run('throughput', {
        COURSE,
        COCKPIT,
        VSYNC,
        SECONDS_TO_RUN: 25,
        OUT: 'captures/night-' + name + '.json',
      })
  }
} finally {
  await server.close()
}
