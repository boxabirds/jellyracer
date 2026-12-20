// Launch and stop on the same stretch of asphalt for every car.
// Keep the clutch, tyre speeds, suspension and turbo live between phases.
import { strict as assert } from 'node:assert'
import { cars } from '../src/game/cars.ts'
import { grid } from '../src/game/circuit.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
const rows = []
for (const spec of cars) {
  for (const wet of [0, 1]) {
    const car = new Car(spec).place(-2.18, grid.z, 0)
    for (let i = 0; i < 120; i++) car.step(neutral(), wet)
    const target = 100 / 3.6
    let ticks = 0,
      peak = 0
    while (-car.vz < target && ticks < 10 / STEP) {
      car.step({ ...neutral(), gas: 1 }, wet)
      peak = Math.max(peak, car.tyres.rear.slip)
      ticks++
    }
    assert.ok(-car.vz >= target)
    const speed = -car.vz
    const gear = car.gear
    const z = car.z
    let stop = 0
    // At walking speed the shared brake pedal switches into reverse.
    while (-car.vz > 0.35 && stop++ < 6 / STEP) car.step({ ...neutral(), brake: 1 }, wet)
    assert.ok(Math.abs(car.vz) < 0.36)
    rows.push({
      car: spec.name,
      water: wet,
      '0–100 km/h (s)': +(ticks * STEP).toFixed(3),
      'peak rear slip (m/s)': +peak.toFixed(2),
      gear,
      'start of braking (km/h)': +(speed * 3.6).toFixed(2),
      'braking distance (m)': +(z - car.z).toFixed(2),
    })
  }
}
console.table(rows)
