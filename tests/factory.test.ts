import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three/webgpu'
import { Chase } from '../src/render/camera.ts'
import { crosses } from '../worker/src/room.ts'
import type { Pose } from '../src/net/protocol.ts'
import { Circuit } from '../src/game/circuit.ts'
import { Game } from '../src/game/game.ts'
import { cars } from '../src/game/cars.ts'
import { Car, STEP, neutral } from '../src/game/physics.ts'
import { factory, factoryLanding, feed, inScrap, candyId, scrap } from '../src/game/candy.ts'
import { candyTrack as track } from '../src/game/skyway.ts'
import { attach, skyPilot } from '../src/game/ride.ts'
import { Tour } from '../src/game/tour.ts'
import { bumper, touching } from '../src/game/tag.ts'
import { ProductionFloor, floorField, chaseField } from '../src/game/factory.ts'
import {
  aisleNodes,
  arm,
  bridge,
  coatTime,
  carryReach,
  chutes,
  docked,
  dropAt,
  dispatch,
  domino,
  floorHeight,
  floorNodes,
  liftMouth,
  floorPoint,
  floorY,
  forkReach,
  gapRadius,
  resetAfter,
  shift,
  shuttles,
  stacks,
  tippedAt,
  vats,
  workers,
} from '../src/game/works.ts'
import { clamp, distance, mod } from '../src/game/math.ts'

const close = (a: number, b: number, tolerance = 0.001) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const player = (x: number, z: number) => new Car(cars[0]).place(x, z, -Math.PI / 2)

test('Factory Tag keeps four drivers and all four refill types inside the working hall on every difficulty', () => {
  const game = new Game()
  const counts = [0, 1, 2].map((difficulty) => {
    game.difficulty = difficulty
    game.startTag(false, true)
    assert.ok(game.tag && game.factoryOnly && !game.mallOnly)
    assert.equal(game.drivers.length, 4)
    for (const car of game.drivers) {
      assert.ok(car.onFloor && floorField.clear(car.x, car.z, 1.8))
      close(car.elevation, floorY)
    }
    const items = game.powers.items
    assert.equal(new Set(items.map((p) => p.kind)).size, 4)
    for (const p of items) {
      assert.ok(floorPoint(p.x, p.z) && !p.deck && chaseField.clear(p.x, p.z, 2.1))
      close(p.y, floorHeight(p.x, p.z))
    }
    assert.deepEqual(game.powers.kit.stock, [0, 0, 0, 0])
    return items.length
  })
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2])
  game.plant.topples.push({ id: 0, by: 1, at: 0 })
  game.restart()
  assert.ok(game.factoryOnly && game.player.onFloor)
  assert.deepEqual(game.plant.topples, [])
  game.startTag(true)
  assert.ok(!game.factoryOnly && game.mallOnly && !game.player.onFloor)
})

test('Free Roam has a clear route from every loading aisle and the yard to the lift', () => {
  const g = new Game()
  g.start(false)
  const aisles = new Tour()
  aisles.bind(floorField, floorNodes)
  for (const node of floorNodes) {
    g.player.place(node.x, node.z, 0)
    const path = g.liftPath
    assert.deepEqual(path.at(-1), liftMouth)
    for (let i = 1; i < path.length; i++)
      assert.ok(aisles.clear(path[i - 1], path[i], 0.9), JSON.stringify(path))
  }
})

test('A driver parked on any vat pivot is reachable from the aisles and can be tagged when the arm aligns', () => {
  const aisles = new Tour()
  aisles.bind(chaseField, aisleNodes)
  for (const v of vats) {
    const route = aisles.approach(v)
    for (const node of floorNodes) assert.ok(distance(route(node).at(-1)!, v) < 0.15)
    const g = new Game()
    g.difficulty = 1
    g.startTag(false, true)
    g.tag!.it = 1
    g.countdown = 0
    g.player.place(v.x, v.z, 0)
    const hunter = g.drivers[1]
    hunter.place(v.x + (v.axis ? 0 : v.r + 6), v.z + (v.axis ? v.r + 5 : 0), v.axis ? 0 : -Math.PI / 2)
    g.drivers[2].place(1165, 1200, Math.PI)
    g.drivers[3].place(1153, 1195, Math.PI)
    for (let i = 0; i < 8 / STEP && g.tag!.it === 1; i++) {
      g.tick(neutral())
      assert.equal(hunter.lift, 0, 'Chaser jumped over the runner')
    }
    assert.equal(g.tag!.it, 0)
    assert.equal(hunter.syrup, 0)
  }
})

test('Solo chasers drive the aisles, tag a runner and keep moving after contact', () => {
  const g = new Game()
  g.startTag(false, true)
  g.player.place(836, feed, Math.PI / 2)
  g.tag!.it = 2
  g.countdown = 0
  const travel = [0, 0, 0, 0]
  const inputs = neutral()
  for (let i = 0; i < 18 / STEP; i++) {
    g.tick(inputs)
    for (const [j, c] of g.drivers.entries()) {
      assert.ok(c.onFloor && floorPoint(c.x, c.z))
      travel[j] += c.groundSpeed * STEP
    }
  }
  assert.ok(g.tag!.tags[2] > 0)
  assert.ok(
    travel.slice(1).every((d) => d > 120),
    travel.join(', '),
  )
})

test('All forklift and worker paths have clearance. A loaded pallet changes hands at each end of every line', () => {
  for (const [i, line] of shuttles.entries()) {
    const at = (phase: number) => (phase - 0.21 - i * 0.317) * line.period
    for (let j = 0; j <= 96; j++) {
      const truck = dispatch(line, i, at(j / 96))
      assert.ok(chaseField.clear(truck.x, truck.z, 1.72), 'truck ' + i)
    }
    for (const j of [0, 1]) {
      const t = at(j ? 0.446 : 0)
      const truck = dispatch(line, i, t + (j ? -1 : 1) * 1e-6)
      const worker = shift(workers[i * 4 + j], i * 4 + j, t + (j ? 1 : -1) * 1e-6)
      assert.ok(truck.loaded && worker.carrying)
      close(truck.x + forkReach * Math.sin(truck.yaw), worker.x + carryReach * Math.sin(worker.yaw))
      close(truck.z + forkReach * Math.cos(truck.yaw), worker.z + carryReach * Math.cos(worker.yaw))
      assert.equal(dispatch(line, i, at(0.74)).loaded, false)
    }
  }
  for (const [i, w] of workers.entries()) {
    for (let j = 0; j <= 100; j++) {
      const p = shift(w, i, j * 0.3)
      assert.ok(chaseField.clear(p.x, p.z, 1.06), 'worker ' + i)
      assert.ok(!stacks.some((s) => distance(p, s) < 2.16), 'worker in crate ' + i)
    }
  }
  for (const p of stacks) assert.ok(chaseField.clear(p.x, p.z, 1.27))
})

test('Direct and glancing hits bounce the worker past the wing and back onto the shift', () => {
  const i = 54,
    time = 9
  const start = shift(workers[i], i, time)
  for (const offset of [-0.81, 0, 0.81]) {
    const plant = new ProductionFloor()
    const car = player(start.x - 2, start.z + offset)
    car.vx = 28
    plant.drive(car, 0, time, STEP)
    const hit = plant.worker(i, time)
    close(distance(start, hit), 0)
    close(hit.y, 0)
    assert.ok(plant.worker(i, time + 0.045).compression < -0.1)
    const bounce = plant.worker(i, time + 0.25)
    assert.ok(bounce.y > 1 && Math.abs(bounce.z - car.z) > 2.65)
    if (offset) assert.equal(Math.sign(bounce.z - start.z), -Math.sign(offset))
    let previous = hit
    for (let f = 1; f <= 204; f++) {
      const crew = plant.worker(i, time + f * STEP)
      assert.ok(chaseField.clear(crew.x, crew.z, 0.85))
      assert.ok(distance(crew, previous) < 0.32 && Math.abs(crew.y - previous.y) < 0.1)
      previous = crew
    }
    close(distance(previous, shift(workers[i], i, time + 204 * STEP)), 0)
    close(previous.compression, 0)
    close(previous.lean, 0)
    close(previous.y, 0)
  }
})

test('The chase camera follows the rolling aisles and low conveyors without height steps', () => {
  for (const [x, z, endX, endZ, minRise] of [
    [796, 1340, 796, 1439, 1.5],
    [891, 1192, 1021, 1192, 1.3],
    [1170, 1322, 1079, 1322, 0.48],
    [846, 1499, 906, 1499, 0.5],
  ]) {
    const car = player(x, z)
    car.heading = Math.atan2(endX - x, z - endZ)
    car.vx = Math.sin(car.heading) * 28
    car.vz = -Math.cos(car.heading) * 28
    car.speed = 28
    const cam = new PerspectiveCamera(58, 1.66, 0.085, 1300)
    const chase = new Chase(cam)
    let prev = 0,
      dy = 0,
      peak = 0,
      low = Infinity
    for (let f = 0; f <= (Math.hypot(endX - x, endZ - z) * 60) / 28; f++) {
      car.x = x + (car.vx * f) / 60
      car.z = z + (car.vz * f) / 60
      chase.step(car, 1 / 60, f === 0)
      const next = cam.position.y - prev
      if (f > 0) assert.ok(Math.abs(next) < 0.13, 'camera jump at ' + car.x)
      if (f > 1) assert.ok(Math.abs(next - dy) < 0.025, 'camera jolt at ' + car.x)
      dy = next
      prev = cam.position.y
      peak = Math.max(peak, car.elevation - floorY)
      low = Math.min(low, prev - car.elevation)
    }
    assert.ok(peak > minRise)
    if (x === 1170) assert.ok(low < 2.5 && low >= 1.69)
  }
})

test('Reversing over a rise into a narrow aisle retracts the camera continuously', () => {
  for (const [x, z, heading, speed, seconds] of [
    [900, 1499, 0, -5, 5.3],
    [885, 1491, 0, -3, 9.4],
    [944, 1190, Math.PI / 2, -12, 4.31],
    [1145, 1348, -Math.PI / 2, -4, 6.3],
    [1151, 1326, -Math.PI / 2, -3, 6.75],
    [946, 1491, 0.51, -3, 2.5],
  ]) {
    const car = player(x, z)
    car.heading = heading
    car.vx = Math.sin(heading) * speed
    car.vz = -Math.cos(heading) * speed
    car.speed = speed
    const cam = new PerspectiveCamera(58, 1.66, 0.085, 1300)
    const chase = new Chase(cam)
    let last = 0
    for (let f = 0; f < seconds * 60; f++) {
      car.x = x + (car.vx * f) / 60
      car.z = z + (car.vz * f) / 60
      if (!floorField.clear(car.x, car.z, 1.47)) break
      chase.step(car, 1 / 60, f === 0)
      assert.ok(floorField.clear(cam.position.x, cam.position.z, 0.26))
      if (f > 0) assert.ok(Math.abs(cam.position.y - last) < Math.abs(speed) * 0.007)
      last = cam.position.y
    }
  }
})

test('Each span can be ridden across or rotate a stopped car about its pivot', () => {
  for (const v of vats) {
    const phase = (t: number) => (mod(t - v.dye * 0.34, 1) * Math.PI) / Math.abs(v.rate)
    const start = phase(0.07)
    assert.ok(docked(v, start))
    for (let i = -v.r + 1; i < v.r; i++) {
      const p = { x: v.x + i * Math.cos(v.axis), z: v.z + i * Math.sin(v.axis) }
      assert.equal(bridge(v, p, start), Math.abs(i) < gapRadius ? 'arm' : 'apron')
    }
    const moving = phase(0.68)
    assert.ok(!docked(v, moving))
    assert.equal(
      bridge(v, { x: v.x + 10 * Math.cos(v.axis), z: v.z + 10 * Math.sin(v.axis) }, moving),
      'syrup',
    )
    const car = player(v.x + 6 * Math.cos(arm(v, moving)), v.z + 6 * Math.sin(arm(v, moving)))
    const plant = new ProductionFloor()
    const initialHeading = car.heading
    for (let i = 1; i <= 30; i++) plant.drive(car, 0, moving + i * STEP, STEP)
    close(distance(car, v), 6)
    close(car.heading - initialHeading, arm(v, moving + 30 * STEP) - arm(v, moving))
    assert.ok(!car.lift && !car.syrup)
  }
})

test('Approaching an open vat at speed clears it. Slow cars get covered and bounce back to the edge', () => {
  const v = vats[0]
  const t = (Math.PI * 0.68) / v.rate
  for (const speed of [18, 31, 58, 118, 167]) {
    const plant = new ProductionFloor()
    const car = player(v.x + gapRadius + 3, v.z)
    car.vx = -speed
    plant.drive(car, 0, t, STEP)
    assert.ok(car.liftSpeed > 0 && car.syrup === 0)
    let peak = 0
    for (let i = 1; i <= 260 && car.lift > 0; i++) {
      car.x += car.vx * STEP
      plant.drive(car, 0, t + i * STEP, STEP)
      peak = Math.max(peak, car.lift)
      if (Math.abs(car.x - v.x) < gapRadius - 0.3) assert.ok(car.lift > 0)
    }
    assert.equal(car.syrup, 0)
    assert.ok(peak > 0.21 && peak < 8)
    assert.ok(car.x <= v.x - gapRadius && car.x > v.x - v.r, 'touchdown ' + car.x + ' at ' + speed)
  }
  const car = player(v.x + 11, v.z)
  car.vx = -4
  const plant = new ProductionFloor()
  plant.drive(car, 0, t, STEP)
  assert.equal(car.dye, v.dye)
  assert.equal(car.syrup, coatTime)
  assert.ok(car.vx > 0 && car.liftSpeed > 0)
  for (let i = 1; i <= 160; i++) {
    car.x += car.vx * STEP
    plant.drive(car, 0, t + i * STEP, STEP)
  }
  assert.ok(distance(car, v) > v.r && car.lift === 0)
})

test('A toppled stack blocks a pursuer, shares a single strike time and resets for the next chase', () => {
  const p = stacks[0],
    plant = new ProductionFloor()
  const car = player(p.x, p.z)
  car.vx = 24
  plant.drive(car, 0, 4, STEP)
  assert.deepEqual(plant.topples, [{ id: p.id, by: 0, at: 4 }])
  assert.ok(car.syrup && car.dye === p.dye)
  const second = new ProductionFloor()
  second.sync(plant.topples, 4.34)
  const age = tippedAt(second.topples, p.id, 5.2)
  const box = domino(p, 3, age)
  assert.ok(distance(p, box) > 6)
  const follower = player(box.x + 4, box.z)
  follower.vx = -26
  for (let i = 0; i < 30; i++) {
    follower.x += follower.vx * STEP
    second.drive(follower, 2, 5.2 + i * STEP, STEP)
  }
  assert.ok(follower.x > box.x && follower.vx > -5)
  assert.equal(tippedAt(second.topples, p.id, 4 + resetAfter), -1)
  second.sync(plant.topples, 5 + resetAfter)
  assert.deepEqual(second.topples, [])
})

test('Cargo warns before releasing. A syrup hit expires, and only cars at the same height can tag', () => {
  for (const p of chutes) {
    const drop = (Math.ceil((p.x * 0.063) / p.period) + 1) * p.period - p.x * 0.063
    assert.ok(dropAt(p, drop - 0.7).warning)
    const first = player(p.x, p.z),
      second = player(p.x, p.z)
    const plant = new ProductionFloor()
    plant.drive(first, 0, drop - 0.7, STEP)
    assert.equal(first.syrup, 0)
    plant.drive(first, 0, drop + 1.03, STEP)
    assert.equal(first.syrup, coatTime)
    assert.equal(first.dye, p.dye)
    assert.ok(touching(bumper(first), bumper(second)))
    second.lift = 3
    assert.ok(!touching(bumper(first), bumper(second)))
  }
  const g = new Game()
  g.startTag(false, true)
  g.countdown = 0
  g.tick(neutral())
  const p = stacks[0]
  g.player.place(p.x, p.z, Math.PI / 2).vx = 21
  g.tick(neutral())
  assert.ok(g.player.syrup > 0)
  g.player.x = 731
  g.player.z = 1498
  g.player.vx = g.player.vz = 0
  for (let i = 0; i < 2 / STEP; i++) g.tick(neutral())
  close(g.player.syrup, coatTime - 2)
  for (let i = 0; i <= (coatTime - 2) / STEP; i++) g.tick(neutral())
  assert.equal(g.player.syrup, 0)
})

test('Wipers clear only the local car and a second open crate cannot immediately lock the camera again', () => {
  const g = new Game()
  g.startTag(false, true)
  g.countdown = 0
  g.tick(neutral())
  const p = stacks[0]
  g.player.place(p.x, p.z, Math.PI / 2).vx = 23
  g.tick(neutral())
  close(g.player.syrup, coatTime)
  const first = g.player.syrupAt
  g.player.x = 731
  g.player.z = 1498
  g.player.vx = g.player.vz = 0
  g.rival.syrup = coatTime
  g.wipers.toggle()
  let ticks = 0
  while (g.player.syrup && ticks < coatTime / STEP) {
    g.tick(neutral())
    ticks++
  }
  const elapsed = ticks * STEP
  assert.ok(elapsed > 1.5 && elapsed < 2.2)
  close(g.rival.syrup, coatTime - elapsed)
  assert.ok(g.wipers.syrupTurns > 1)
  g.tick(neutral())
  close(g.wipers.syrupTurns, 0)
  const strike = (id: number, at: number) => {
    g.player.x = stacks[id].x
    g.player.z = stacks[id].z
    g.player.vx = 23
    g.plant.drive(g.player, 0, at, STEP)
    assert.ok(g.plant.topples.some((t) => t.id === id))
  }
  strike(3, g.railTime)
  assert.equal(g.player.syrup, 0)
  assert.equal(g.player.syrupAt, first)
  strike(6, g.railTime + coatTime)
  assert.equal(g.player.syrup, coatTime)
})

test('The race detaches at the goods door and rejoins the lift only after crossing the production gates', () => {
  const game = new Game()
  game.route(candyId)
  game.start(true)
  game.mode = 'race'
  const { enter, lift, exit } = track.production!
  const car = game.player
  attach(car, enter - 0.1, 0, 24, track)
  game.tick(neutral())
  assert.ok(car.onFloor)
  close(car.elevation, floorY)
  const p = track.at(exit + 2)
  car.place(p.pos.x, p.pos.z, -Math.PI / 2).vx = -26
  game.tick(neutral())
  assert.ok(car.onFloor)
  game.lap.next = track.gates.findIndex((s) => s >= lift)
  game.tick(neutral())
  assert.equal(car.ride?.track, track)
  close(car.ride!.height, floorY)
  assert.ok(car.ride!.v > 20)
})

test('All four cars can unwind the Sugar Lift and choose either belt in Pro', () => {
  const f = track.fork!
  for (const [i, model] of cars.entries())
    for (const side of [-1, 1]) {
      const car = new Car(model)
      const r = attach(car, track.production!.lift - 11, 0, 27, track)
      const pace = 0.99 - i * 0.054
      let chosen = false
      for (let tick = 0; tick < 4800 && r.s < f.end + 10; tick++) {
        const controls = skyPilot(car, null, pace)
        // Wind off the right-hand lock, then choose the lane using the
        // same steering inputs as a human in a four-player room.
        if (r.s > f.start - 95 && r.s < f.start + 10) {
          controls.turn =
            r.s > f.start - 12 ? side * 0.6 : clamp((side * 3.44 - r.u) * 0.23 - r.du * 0.15, -1, 1)
        }
        r.drive(car, controls, 0, 2, STEP)
        assert.ok(!r.air, model.name + ' fell off near ' + Math.round(r.s))
        if (r.s > f.belt + 20 && r.s < f.coast - 20) {
          assert.equal(r.outside, side < 0)
          chosen = true
        }
      }
      assert.ok(chosen && r.s >= f.end)
    }
})

test('The room accepts ground crossings only at production floor gates inside Candyworks', () => {
  const route = new Circuit(candyId)
  let floorGates = 0
  for (const [i, g] of route.gates.entries()) {
    if (g.s <= track.entry || g.s >= track.exit) continue
    const p: Pose = [
      g.x,
      g.z,
      g.heading,
      29 * Math.sin(g.heading),
      -29 * Math.cos(g.heading),
      0,
      4400,
      3,
      1,
      0,
      0,
      0,
      i + 1,
      g.s,
    ]
    assert.equal(crosses(route, i, p, 100), track.onFloor(g.s))
    if (track.onFloor(g.s)) {
      floorGates++
      p[3] *= -1
      p[4] *= -1
      assert.equal(crosses(route, i, p, 100), false)
    }
  }
  assert.ok(floorGates >= 2)
})

test('The returns yard is open to weather and the sky. Adjacent roof panels still catch a falling car', () => {
  const from = { x: (scrap.east + scrap.west) / 2, z: (scrap.south + scrap.north) / 2, y: factory.roof + 4 }
  const velocity = { x: 0, y: -6, z: 0 }
  const to = { ...from, y: factory.roof - 1 }
  assert.ok(inScrap(to))
  assert.equal(factoryLanding(from, to, velocity), factory.floor)
  assert.equal(
    factoryLanding(from, { ...to, z: scrap.south + 1 }, velocity),
    factory.roof + factory.roofThickness,
  )
  const game = new Game()
  game.startTag(false, true)
  game.player.place(to.x, to.z, 0)
  assert.equal(game.roof(game.player), 0)
  game.player.place(to.x, scrap.south + 2, 0)
  assert.equal(game.roof(game.player), 1)
})
