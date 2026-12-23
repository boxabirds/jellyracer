import test from 'node:test'
import assert from 'node:assert/strict'
import { cars } from '../src/game/cars.ts'
import { Car, STEP, neutral, type Controls } from '../src/game/physics.ts'
import { Bend, ObstacleField, hitCars, hitCity } from '../src/game/collision.ts'
import { Crowd, touch } from '../src/game/crowd.ts'
import { surface } from '../src/game/map.ts'
import { waterAt } from '../src/game/puddles.ts'

function run(car: Car, time: number, partial: Partial<Controls> = {}, wet = 0) {
  const input = { ...neutral(), ...partial }
  for (let j = 0; j < Math.round(time / STEP); j++) car.step(input, wet)
}
function strain(car: Car) {
  return Math.max(...car.gel.points.map(Math.abs))
}

for (const spec of cars) {
  test(spec.name + ' clutch, upshifts, limiter, turbo and reverse', () => {
    const car = new Car(spec).place(0, 0, 0)
    run(car, 1)
    assert.equal(car.speed, 0)
    assert.ok(car.rpm > 850 && car.rpm < 1200)
    run(car, 4, { gas: 1 })
    assert.ok(car.speed > 25)
    assert.ok(car.gear >= 2)
    assert.equal(car.engine.boost > 0.25, spec.cylinders !== 10)
    run(car, 22, { gas: 1 })
    assert.equal(car.gear, 6)
    assert.ok(car.rpm <= spec.redline * 1.02)
    assert.ok(car.speed * 3.6 > spec.top * 0.94)
    run(car, 11, { brake: 1 })
    assert.equal(car.gear, -1)
    assert.ok(car.speed < -5 && car.speed >= -14.15)
    run(car, 3, { gas: 1 })
    assert.ok(car.gear > 0)
    assert.ok(car.speed > 2)
  })
  test(spec.name + ' sustains a handbrake slide and catches it on release', () => {
    const car = new Car(spec).place(0, 0, 0)
    run(car, 3, { gas: 1 }, 0.82)
    run(car, 1, { gas: 1, turn: 1, drift: true }, 0.82)
    assert.ok(car.slip > 0.72 && car.heading > 0.46)
    assert.ok(car.lateral < -4)
    assert.ok(Math.abs(car.roll) > 0.005)
    run(car, 2, { gas: 0.45 }, 0.82)
    assert.ok(car.slip < 0.1 && Math.abs(car.lateral) < 1)
    assert.ok(car.speed > 10)
  })
}

test('Lifting holds the race gear and downshifts match revs while the car keeps slowing', () => {
  const car = new Car(cars[1]).place(-2, 0, 0)
  for (let i = 0; i < 1200 && car.speed * 3.6 < 129; i++) car.step({ ...neutral(), gas: 1 }, 0.95)
  assert.equal(car.gear, 4)
  run(car, 0.48, {}, 0.95)
  assert.equal(car.gear, 4)
  const changes: number[] = []
  for (let n = 0; n < 480 && car.speed * 3.6 > 52; n++) {
    const last: number = car.gear
    const rpm = car.rpm
    const speed = car.speed
    car.step({ ...neutral(), brake: 0.71 }, 0.95)
    if (car.gear !== last) {
      assert.equal(car.gear, last - 1)
      assert.ok(!car.engine.cut && car.engine.blip > 0.63 && car.engine.load > 0.42)
      run(car, 0.076, { brake: 0.71 }, 0.95)
      assert.ok(car.rpm > rpm + 500)
      assert.ok(car.speed < speed - 0.2)
      changes.push(car.gear)
    }
  }
  assert.deepEqual(changes, [3, 2])
})

test('Driven wheels spin up on a wet launch, then return to rolling after lift', () => {
  const turns: number[] = []
  for (const spec of cars) {
    const car = new Car(spec).place(0, 0, 0)
    run(car, 1.35, { gas: 1 }, 0.99)
    const front = -car.spin[0] * 0.368,
      rear = -car.spin[2] * 0.368
    turns.push(rear + car.z)
    if (spec.drive === 0) {
      assert.ok(rear > front + 2.5)
      assert.ok(car.tyres.rear.spin > 0.8 && car.tyres.front.spin === 0)
      // With the clutch locked, a spinning tyre turns the crank faster
      // than the straight-line road speed predicts.
      const rollingRPM = ((car.speed * 3.6) / spec.top / 0.253) * spec.redline
      assert.ok(car.rpm > rollingRPM + 610)
    } else assert.ok(front > -car.z && rear > -car.z)
    run(car, 0.82, {}, 0.99)
    assert.ok(car.tyres.spin < 0.01 && Math.abs(car.tyres.shaftSlip) < 0.44)
  }
  assert.ok(turns[2] > turns[0] && turns[0] > turns[1])
})

test('Ramune RS leads dry and wet launches and the 30–80 km/h sprint', () => {
  for (const wet of [0, 1]) {
    const times = cars.map((spec) => {
      const car = new Car(spec).place(-2.18, 12, 0)
      run(car, 1, {}, wet)
      const input = { ...neutral(), gas: 1 }
      let t = 0,
        firstSecond = 0,
        at30 = 0,
        at80 = 0
      while (car.groundSpeed * 3.6 < 100 && t < 10) {
        car.step(input, wet)
        t += STEP
        if (!firstSecond && t >= 1 - 1e-9) firstSecond = car.groundSpeed * 3.6
        if (!at30 && car.groundSpeed * 3.6 >= 30) at30 = t
        if (!at80 && car.groundSpeed * 3.6 >= 80) at80 = t
      }
      // Repeat the sprint after a hard stop down to cornering speed.
      // Leave the downshift, turbo and suspension where braking put them.
      const brake = { ...neutral(), brake: 1 }
      let braking = 0,
        exit = 0
      while (car.groundSpeed * 3.6 > 30 && braking < 5) {
        car.step(brake, wet)
        braking += STEP
      }
      assert.ok(braking < 5)
      while (car.groundSpeed * 3.6 < 80 && exit < 5) {
        car.step(input, wet)
        exit += STEP
      }
      return { firstSecond, launch: t, sprint: at80 - at30, exit }
    })
    assert.ok(times[1].firstSecond > 51)
    assert.ok(times[1].launch < 2.1)
    assert.ok(times[1].sprint < 1)
    assert.ok(times[1].exit < 1.1)
    for (const i of [0, 2, 3]) {
      assert.ok(times[1].launch + 0.85 < times[i].launch)
      assert.ok(times[1].sprint < times[i].sprint)
      assert.ok(times[1].exit < times[i].exit)
    }
  }
})

test('Wet tyres need more braking distance', () => {
  const distance = (wet: number) => {
    const car = new Car(cars[0])
    car.vz = -38
    let n = 0
    while (-car.vz > 0.7 && n++ < 1200) run(car, STEP, { brake: 1 }, wet)
    assert.ok(n < 1200)
    return -car.z
  }
  assert.ok(distance(0.99) > distance(0.05) + 2)
})

test('Four springs follow a kerb independently and settle under gravity', () => {
  const car = new Car(cars[1]).place(10.59, 0, 0)
  run(car, 1.6)
  assert.ok(car.wheelY[1] - car.wheelY[0] > 0.113)
  assert.ok(car.roll > 0.046)
  assert.ok(Math.abs(car.heaveV) < 0.01)
  const supported = car.loads.reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(supported - car.spec.mass * 9.81) < 10)
  car.place(13.3, 0, 0)
  assert.equal(car.height, surface(13.3, 0))
})

test('Contact transfers momentum, compresses both gelatin shells, and rings down', () => {
  const a = new Car(cars[0]).place(-1, 0, Math.PI / 2)
  const b = new Car(cars[1]).place(3, 0, -Math.PI / 2)
  a.vx = 18
  b.vx = -9
  const momentum = () => a.vx * a.spec.mass + b.vx * b.spec.mass
  const before = momentum()
  assert.ok(hitCars(a, b) > 24)
  assert.ok(Math.abs(momentum() - before) < 0.001)
  assert.ok(a.vx > b.vx, 'contact builds smoothly')
  const gap = b.x - a.x
  let compression = 0
  for (let tick = 0; tick < 11; tick++) {
    a.step(neutral(), 0.5)
    b.step(neutral(), 0.5)
    const p = momentum()
    assert.equal(hitCars(a, b), 0, 'one audible impact per contact')
    assert.ok(Math.abs(momentum() - p) < 0.001, 'equal and opposite contact forces')
    compression = Math.max(compression, gap - (b.x - a.x))
  }
  assert.ok(compression > 0.2 && compression < 0.6)
  assert.ok(b.vx > a.vx)
  assert.ok(b.x - a.x > gap)
  for (const car of [a, b]) {
    assert.ok(strain(car) > 0.22)
    car.vx = car.vz = 0
    run(car, 2)
    assert.ok(strain(car) < 0.01)
  }
})

test('Spatial index preserves grazing contacts and perimeter rebound', () => {
  const objects = [{ x: 24.4, z: -24.15, hw: 0.34, hd: 0.34, r: 0.34 }]
  const field = new ObstacleField(objects)
  const first = new Car(cars[0]).place(23.3, -24.15, 0)
  first.vx = 11
  assert.ok(hitCity(first, field) > 10 && first.vx > 0)
  for (let i = 0; i < 14; i++) {
    first.step(neutral(), 0.5)
    assert.equal(hitCity(first, field), 0)
  }
  assert.ok(first.vx < 0)
  const edge = new Car(cars[0]).place(371.2, 0, Math.PI / 2)
  edge.vx = 13
  assert.ok(hitCity(edge, field) > 12 && edge.vx > 0)
  for (let i = 0; i < 14; i++) {
    edge.step(neutral(), 0.5)
    hitCity(edge, field)
    assert.ok(edge.x < 371.18)
  }
  assert.ok(edge.vx < -4)
  assert.ok(edge.x < 371)
})

test('Street fixtures bend in the contact direction and relax at any frame rate', () => {
  const flex = new Bend(8.5)
  const pole = { x: 2.1, z: 0, hw: 0.175, hd: 0.175, r: 0.175, flex }
  const car = new Car(cars[0]).place(0, 0, Math.PI / 2)
  car.vx = 16
  assert.ok(hitCity(car, [pole]) > 15)
  assert.ok(flex.vx > 0 && car.vx > 0)
  for (let i = 0; i < 11; i++) {
    car.step(neutral(), 0.5)
    assert.equal(hitCity(car, [pole]), 0)
  }
  assert.ok(car.vx < -5)
  const reference = new Bend(8.5)
  reference.kick(-1, 0, 16)
  reference.step(0.15)
  for (let n = 0; n < 18; n++) flex.step(STEP)
  assert.ok(flex.x > 0.19 && Math.abs(flex.x - reference.x) < 0.00001)
  flex.step(0.33)
  assert.ok(flex.x < 0)
  flex.step(7)
  assert.equal(flex.x, 0)
  assert.equal(flex.z, 0)
})

test('A pedestrian squash, bounce and return stays bounded and has a cooldown', () => {
  const car = new Car(cars[0]).place(0, 0, 0)
  const rival = new Car(cars[1]).place(0, -100, 0)
  car.vz = -15
  const crowd = new Crowd()
  const p = crowd.all.at(-1)!
  p.x = 0
  p.y = 0
  p.z = -2.4
  assert.equal(touch(p, car), true)
  assert.ok(p.cooldown > 0 && p.vy > 6 && car.vz > -15)
  let apex = 0,
    crush = 0
  for (let i = 0; i < 900; i++) {
    crowd.tick(STEP, car, rival, false, () => {})
    apex = Math.max(apex, p.y)
    crush = Math.min(crush, p.compression)
  }
  assert.ok(apex > 1.4 && apex < 6)
  assert.ok(crush < -0.32)
  assert.equal(p.bouncing, 0)
  assert.equal(p.cooldown, 0)
})

test('Walkers make room for a parked car, pass it and return without triggering a bump', () => {
  const car = new Car(cars[0]).place(0, 0, 0.49)
  const rival = new Car(cars[1]).place(50, 0, 0)
  const crowd = new Crowd()
  const p = crowd.all[0]
  crowd.all = [p]
  Object.assign(p, {
    originX: -9,
    originZ: 0,
    dirX: 1,
    dirZ: 0,
    scale: 1,
    phase: 0,
    pace: 1.35,
    distance: 18,
  })
  let bumps = 0,
    clearance = Infinity
  for (let j = 0; j < 13 / STEP; j++) {
    crowd.tick(STEP, car, rival, true, () => bumps++)
    clearance = Math.min(clearance, Math.hypot(p.x, p.z))
  }
  assert.ok(clearance > 2.2)
  assert.equal(bumps, 0)
  assert.equal(car.contact.speed, 0)
  assert.ok(p.x > 8 && Math.abs(p.z) < 0.2)
})

test('A flying resident rebounds from a street fixture, bends it and settles', () => {
  const car = new Car(cars[0]).place(0, 0, 0)
  const rival = new Car(cars[1]).place(10, 10, 0)
  const crowd = new Crowd()
  const p = crowd.all[0]
  crowd.all = [p]
  Object.assign(p, {
    x: 0,
    z: -2.4,
    originX: -4,
    originZ: -2.4,
    dirX: 1,
    dirZ: 0,
    scale: 1,
    phase: 4,
    pace: 0.97,
    distance: 13,
  })
  const flex = new Bend(7.5)
  const field = new ObstacleField([{ x: 0, z: -4, hw: 0.3, hd: 0.3, r: 0.3, flex }])
  car.vz = -18
  assert.ok(touch(p, car))
  let bounced = false
  for (let j = 0; j < 7 / STEP; j++) {
    crowd.tick(STEP, car, rival, false, () => {}, field)
    if (j < 60) {
      bounced ||= p.vz > 2
      assert.ok(p.z >= -4 + 0.3 + 0.525 - 0.001)
    }
  }
  assert.ok(bounced && flex.vz < 0)
  assert.equal(p.bouncing, 0)
  assert.equal(p.cooldown, 0)
})

test('A loaded lane change under brakes stays controllable without a handbrake', () => {
  for (const spec of cars) {
    const car = new Car(spec).place(0, 0, 0)
    run(car, 5, { gas: 1 }, 0.83)
    // Allow the lower-powered Jet to load up to the same entry speed.
    for (let n = 0; car.speed <= 32 && n < 2 / STEP; n++) car.step({ ...neutral(), gas: 1 }, 0.83)
    assert.ok(car.speed > 32)
    run(car, 0.28, { turn: -0.3, brake: 0.52 }, 0.83)
    run(car, 0.58, { turn: 0.24, brake: 0.52 }, 0.83)
    run(car, 1, { brake: 0.42 }, 0.83)
    assert.ok(Math.abs(car.heading) < 0.35, spec.name + ' direction ' + car.heading.toFixed(2))
    assert.ok(Math.abs(car.lateral) < 1 && Math.abs(car.yaw) < 0.12)
  }
})

test('Jelly contact has finite travel, restitution and no tunnelling through thin fixtures', () => {
  const rail = { x: 0, z: -86, hw: 5, hd: 0.071, r: 0.071 }
  for (const spec of cars)
    for (const speed of [4, 15, 39, 62, spec.top / 3.6]) {
      const car = new Car(spec).place(0, rail.z + spec.half + 1.3, 0)
      car.vz = -speed
      let impact = 0,
        hits = 0,
        depth = 0,
        frames = 0
      for (let i = 0; i < 0.8 / STEP; i++) {
        car.step(neutral(), 0.71)
        const hit = hitCity(car, [rail])
        if (hit > 0) {
          impact = hit
          hits++
        }
        depth = Math.max(depth, rail.z + rail.hd + spec.half + 0.03 - car.z)
        if (hits) frames++
        if (hits && car.z > rail.z + spec.half + 0.11 && car.vz > 0) break
      }
      assert.equal(hits, 1)
      assert.ok(depth > 0.026 && depth <= 0.462, 'bounded compression at ' + speed)
      assert.ok(
        car.vz / impact > 0.2 && car.vz / impact < 0.84,
        spec.name + ' at ' + speed + ' returned ' + car.vz / impact,
      )
      assert.ok(frames >= 3 && frames < 25)
    }
})

test('Individual tyre patches follow the water stored in the shared asphalt atlas', () => {
  const spec = cars[0],
    wet = 0.821
  // Straddle the edge of a pool in the left starting lane.
  const car = new Car(spec).place(-2.18, -100 - spec.axle, 0)
  run(car, 1, {}, wet)
  for (let i = 0; i < 4; i++) {
    const x = car.x + (i % 2 ? 1 : -1) * spec.track[i >> 1],
      z = car.z + (i < 2 ? -spec.axle : spec.axle)
    assert.ok(Math.abs(car.film[i] - waterAt(x, z, wet)) < 1e-5)
    assert.ok(car.film[i] <= wet)
  }
  assert.ok(car.film[2] - car.film[3] > 0.65)
  run(car, 1)
  assert.ok(car.film.every((depth) => depth < 0.0001))
})

test('Axle spring loads react to the recessed cover on the approach to a junction', () => {
  const x = -4.77,
    z = 26
  const wave = 0.007 * Math.sin(x * 2 + z * 0.19) * Math.cos(z * 0.88) + 0.004 * Math.sin(z * 3.81 + x * 0.39)
  assert.ok(Math.abs(surface(x, z) - wave + 0.012) < 0.0001)
  const spec = cars[0]
  const car = new Car(spec).place(x + spec.track[0], z + spec.axle, 0)
  run(car, 0.8)
  assert.ok(car.wheelY[0] < wave - 0.011)
  assert.ok(Math.abs(car.loads[0] - car.loads[1]) > 1)
})

test('Two lines on the same wet straight produce different braking and cornering forces', () => {
  const pass = (x: number, turn = 0) => {
    const car = new Car(cars[0]).place(x, -10.3, 0)
    car.speed = 33
    car.vz = -33
    run(car, 16 * STEP, { turn, brake: 1 - turn }, 0.883)
    return car
  }
  const left = pass(-2.18),
    right = pass(2),
    centre = pass(0)
  assert.ok(left.film[2] > 0.75 && left.film[3] < 0.12)
  assert.ok(centre.film.every((h) => h < 0.04))
  assert.ok(left.speed > centre.speed + 0.04)
  assert.ok(left.yaw < -0.006 && right.yaw > 0.006 && Math.abs(centre.yaw) < 0.0001)
  assert.ok(pass(-2.18, 1).ay < pass(0, 1).ay * 0.9)
})
