import { Car, STEP } from '../src/game/physics.ts'
import { Circuit, Pilot, Progress } from '../src/game/circuit.ts'
import { hitCity } from '../src/game/collision.ts'
import { cars } from '../src/game/cars.ts'
for (const i of [0, 1, 2])
  for (const spec of cars) {
    const track = new Circuit(i)
    const car = new Car(spec).place(2.35, 12, 0)
    const driver = new Pilot(track),
      lap = new Progress(track)
    let hits = 0,
      max = 0,
      peak = 0
    for (let t = 0; t < 160; t += STEP) {
      const input = driver.drive(car, null, 0.73, +process.env.PACE || 1)
      car.step(input, 0.73)
      if (hitCity(car) > 2) hits++
      if (lap.update(car, t) && process.env.DEBUG) console.log(lap.next, car.x, car.z, t)
      if (lap.finish) break
      max = Math.max(max, lap.off)
      peak = Math.max(peak, car.speed)
    }
    console.log(
      i,
      spec.id,
      lap.finish.toFixed(2),
      lap.next,
      max.toFixed(1),
      hits,
      Math.round(peak * 3.6),
      car.x.toFixed(1),
      car.z.toFixed(1),
    )
    if (!lap.finish || hits) process.exitCode = 1
  }
