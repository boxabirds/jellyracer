// Project each car through the real WebGPU camera before the lights
// change. A world-space camera aimed north misses the other three grids.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { launchBrowser } from './browser.mjs'
import { courses } from '../src/game/circuit.ts'

const browser = await launchBrowser()
const folder = process.env.OUT || 'captures/grid-camera'
mkdirSync(folder, { recursive: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/')
  await page.waitForFunction(() => window.game && document.getElementById('boot').hidden)
  await page.evaluate(() => {
    game.frame = () => {}
    game.weather.lighting = 3
  })
  for (const [width, height] of [
    [1360, 800],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    for (const seats of [4, 3, 2])
      for (const [i, course] of courses.entries()) {
        for (const count of [3.21, 1.82, 0.72, 0]) {
          const sample = await page.evaluate(
            async ([i, count, seats]) => {
              if (count === 3.21) {
                game.park()
                game.route(i)
                game.start(true)
                // Keep the same lane order used for a room of this size.
                game.soloRivals.length = seats - 1
                game.syncGrid()
              }
              game.countdown = count
              // Sample the very first rendered pose. Waiting for a fixed
              // number of refreshes could hide a bad cut from the garage.
              await new Promise((resolve) => {
                const draw = stage.render
                stage.render = function (...args) {
                  stage.render = draw
                  draw.apply(this, args)
                  resolve()
                }
              })
              const camera = stage.camera
              const projection = game.drivers.map((c) => {
                const p = camera.position
                  .clone()
                  .set(c.x, c.elevation + 0.88, c.z)
                  .project(camera)
                return [p.x, p.y, p.z]
              })
              return {
                projection,
                tags: [...document.querySelectorAll('.driverTag:not([hidden]) span')].map(
                  (e) => e.textContent,
                ),
              }
            },
            [i, count, seats],
          )
          const message = course.name + ' ' + width + ' ' + count + ' ' + seats + ' ' + JSON.stringify(sample)
          if (count === 3.21 && (seats === 4 ? width > 1000 || i >= 3 : i === 7))
            await page.screenshot({
              path: folder + '/' + width + '-' + i + (seats === 4 ? '' : '-' + seats) + '.jpg',
              quality: 87,
            })
          assert.equal(sample.projection.length, seats, message)
          for (const [x, y, z] of count > 1.5 ? sample.projection : sample.projection.slice(0, 1)) {
            assert.ok(Math.abs(x) < 0.96 && Math.abs(y) < 0.96 && z > 0 && z < 1, message)
          }
          if (count > 1.5) assert.equal(sample.tags.length, seats, message)
          if (count === 0) assert.ok(Math.abs(sample.projection[0][0]) < 0.02, message)
        }
      }
    console.log(
      'All eight grids at',
      width,
      '×',
      height,
      'show 2, 3 or 4 cars immediately and centre the driver at green',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
