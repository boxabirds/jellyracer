import test from 'node:test'
import assert from 'node:assert/strict'
import { atlas, centerAt, frame } from '../src/game/atlas.ts'
import { Circuit, courses } from '../src/game/circuit.ts'
import { ObstacleField } from '../src/game/collision.ts'
import { Game } from '../src/game/game.ts'
import { Car, neutral, STEP } from '../src/game/physics.ts'
import { cars } from '../src/game/cars.ts'
import { arcade, mallId } from '../src/game/mall.ts'
import { angle, distance } from '../src/game/math.ts'
import { junctions, lanesX, lanesZ } from '../src/game/map.ts'
import { attach, roadYaw, skyContact } from '../src/game/ride.ts'
import {
  alpineTrack,
  countryTrack,
  candyTrack,
  railRace,
  stationEntry,
  stationExit,
  highways,
  rampIslands,
  skyway,
  trackId,
  towerTrack,
} from '../src/game/skyway.ts'
import { railHeight, railRise } from '../src/game/rail.ts'
import { gridLanes } from '../src/net/protocol.ts'
import { Chase } from '../src/render/camera.ts'
import { PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three/webgpu'

test('The countdown frames all occupied lanes from every seat before settling behind the driver', () => {
  for (const id of courses.keys()) {
    const circuit = new Circuit(id)
    const start = circuit.points[0]
    for (const count of [2, 3, 4]) {
      const field = gridLanes.slice(0, count).map((lane, i) => circuit.place(new Car(cars[i]), lane))
      for (const driver of field)
        for (const aspect of [390 / 844, 4 / 3, 844 / 390]) {
          const cam = new PerspectiveCamera(58, aspect, 0.1, 2000)
          cam.coordinateSystem = WebGPUCoordinateSystem
          const chase = new Chase(cam)
          chase.step(driver, 0, true)
          const pose = (remaining: number) => {
            chase.step(driver, 1 / 60)
            chase.grid(start, field, remaining)
            cam.updateMatrixWorld()
          }
          pose(3.21)
          for (const car of field)
            for (const side of [-1.22, 1.22])
              for (const along of [-2.45, 2.45]) {
                const s = Math.sin(start.heading),
                  c = Math.cos(start.heading)
                const p = new Vector3(
                  car.x + c * side + s * along,
                  car.elevation + 0.86,
                  car.z + s * side - c * along,
                ).project(cam)
                assert.ok(
                  Math.abs(p.x) < 0.995 && Math.abs(p.y) < 0.96 && p.z > 0 && p.z < 1,
                  circuit.name + ' ' + count + ' ' + aspect + ' ' + p.toArray(),
                )
              }
          for (let i = 32; i >= 0; i--) {
            pose(i / 10)
            const p = new Vector3(driver.x, driver.elevation + 0.86, driver.z).project(cam)
            assert.ok(Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.96 && p.z > 0 && p.z < 1)
            if (i <= 1) assert.ok(Math.abs(p.x) < 0.001)
          }
        }
    }
  }
})

test('The six outer circuits have separate entrances, returns and aligned grids', () => {
  const joints = new Set<string>()
  const expected = new Map([
    [railRace, [-190, 420, -370, 420, -370, 300]],
    [towerTrack, [0, 12, 0, -348, 240, -348]],
    [candyTrack, [300, 420, 370, 420, 370, 300]],
    [skyway, [0, -12, 0, 348, -240, 348]],
    [alpineTrack, [-72, -60, 288, -60, 288, 180]],
    [countryTrack, [72, 180, -288, 180, -288, -60]],
  ])
  for (const track of highways) {
    const circuit = new Circuit(trackId(track))
    const { entry, exit } = track.approach
    const grid = circuit.sample(0)
    assert.deepEqual([grid.x, grid.z, entry.x, entry.z, exit.x, exit.z], expected.get(track))
    assert.ok(Math.abs(angle(grid.heading - (track.closed ? Math.PI : entry.heading))) < 1e-6)
    assert.ok(distance(grid, track.at(track.length).pos) < 0.001)
    for (const [s, location] of [
      [track.entry, entry],
      [track.exit, exit],
    ] as const) {
      const p = track.closed ? (s === 0 ? stationEntry.at(0) : stationExit.at(stationExit.exit)) : track.at(s)
      assert.ok(distance(location, p.pos) < 0.001 && Math.abs(p.pos.y) < 0.001)
      assert.ok(Math.abs(angle(roadYaw(p) - location.heading)) < 0.005)
      assert.ok(lanesX.includes(location.x) || lanesZ.includes(location.z))
      joints.add(location.x + ',' + location.z)
    }
    for (const { s, pos } of track.points) {
      if (s < track.entry || s > track.exit || Math.abs(pos.z + 60) > 4 || Math.abs(pos.x) > 573) continue
      assert.ok(railHeight + railRise(pos.x, -60) - pos.y > 5, track.variant + ' rail clearance at ' + s)
    }
  }
  assert.equal(joints.size, 12)
})

function enter(g: Game, track: typeof skyway, offset = -2.4) {
  const { approach } = track
  const { x, z } = approach.point(offset, -347.94)
  const c = g.player.place(x, z, approach.heading)
  c.vx = approach.sin * 38
  c.vz = -approach.cos * 38
  g.tick({ ...neutral(), gas: 1 })
  assert.equal(c.ride?.track.variant, track.variant)
  return c.ride!
}

test('One free roam session enters and leaves all six districts without a course reload', () => {
  const g = new Game()
  g.start(false)
  const car = g.player,
    crowd = g.crowd,
    grid = g.circuit
  assert.equal(g.course, 0)
  assert.equal(g.roof(car.place(0, -140, 0)), 0)
  assert.equal(g.roof(car.place(arcade.west, arcade.cross, 0)), 1)
  for (const track of highways) {
    const r = enter(g, track)
    assert.ok(r.v > 37.5 && Math.abs(r.u + 2.4) < 0.03)
    assert.equal(g.circuit === grid && g.crowd === crowd, true)
    assert.ok(g.powers.items.some((item) => item.road === trackId(r.track)))
    const exit = track.railroad ? stationExit : track
    attach(car, exit.exit - 0.036, 1.75, 33, exit)
    g.tick(neutral())
    assert.equal(!!car.ride, false)
    assert.ok(distance(track.approach.exit, car) < 2)
    assert.ok(car.speed > 30)
    assert.ok(Math.abs(angle(car.heading - track.approach.exit.heading)) < 0.02)
  }
  assert.ok(g.roamingDistance > 1.9)
  assert.equal(g.mode, 'roam')
  assert.equal(g.lap.passed, 0)
})

test('Every bridge has a solid base, an open cross street and room to join the deck', () => {
  const field = new ObstacleField(rampIslands)
  const g = new Game()
  g.obstacles = field
  g.start(false)
  for (const road of highways) {
    for (const x of [0, road.approach.returnLane]) {
      const clear = (z: number) => {
        const p = road.approach.point(x, z)
        return field.clear(p.x, p.z, 2.5)
      }
      assert.ok(clear(-348) && !clear(-364) && clear(-420), road.variant)
    }
    enter(g, road)
    for (let i = 0; i < 83; i++) g.tick({ ...neutral(), gas: 1 })
    assert.ok(g.player.ride && g.player.ride.s > g.player.ride.track.entry + 24)
    const exit = road.closed ? stationExit : road
    attach(g.player, exit.exit - 0.04, 0, 34, exit)
    for (let i = 0; i < 31; i++) g.tick(neutral())
    assert.ok(!g.player.ride)
    assert.ok(g.player.speed > 30)
  }
})

test('A brief rendering stall preserves road distance without one giant physics step', () => {
  const stalled = new Game(),
    steady = new Game()
  const input = { ...neutral(), gas: 1 }
  for (const g of [stalled, steady]) g.start(false)
  stalled.frame(input, 0.2)
  assert.ok(stalled.timer <= 8 * STEP + 1e-7)
  for (let i = 0; i < 6; i++) stalled.frame(input, 1 / 60)
  for (let i = 0; i < 18; i++) steady.frame(input, 1 / 60)
  assert.equal(stalled.timer, steady.timer)
  assert.equal(stalled.player.z, steady.player.z)
})

test('A street car beneath a raised checkpoint cannot earn that gate', () => {
  for (const road of highways) {
    const g = new Game()
    g.route(trackId(road))
    g.lap.next = 1
    const gate = g.lap.goal
    const p = g.player.place(gate.x, gate.z, gate.heading)
    p.vx = 42 * Math.sin(gate.heading)
    p.vz = -42 * Math.cos(gate.heading)
    assert.equal(g.lap.update(p, 45), false)
    assert.equal(g.lap.next, 1)
  }
})

test('An unrelated highway grants no gates. Recovery returns to the selected course', () => {
  for (const id of courses.keys()) {
    const g = new Game()
    g.route(id)
    g.start(true)
    g.mode = 'race'
    const wrong = g.circuit.track === alpineTrack ? countryTrack : alpineTrack
    const r = enter(g, wrong)
    assert.equal(g.lap.detour, 'off')
    assert.equal(g.lap.offerRecovery, true)
    assert.ok(!g.onCourse(g.player, g.lap))
    assert.equal(r.track.variant, wrong.variant)
    g.recover()
    assert.equal(!!g.player.ride, !!g.circuit.track?.closed)
    assert.equal(g.lap.passed, 0)
    assert.ok(distance(g.player, g.circuit.sample(0)) < 4)
  }
})

test('Equal stations on different decks cannot exchange hits, oil or pickups', () => {
  const g = new Game()
  g.route(trackId(alpineTrack))
  g.start(true)
  const item = g.powers.items.find((p) => p.deck)!
  const car = g.player,
    other = new Car(cars[1])
  attach(car, item.s, item.u, 30, countryTrack)
  attach(other, item.s, item.u, 21, alpineTrack)
  assert.equal(skyContact(car, other), 0)
  assert.equal(g.powers.pickup(car, false), undefined)
  assert.equal(g.powers.pickup(other, false) === item, true)
  g.powers.apply(other, 1)
  const spill = g.powers.slicks[0]
  assert.equal(spill.road, trackId(alpineTrack))
  attach(car, spill.s!, spill.u!, 31, countryTrack)
  g.powers.tick([car, other], STEP, car)
  assert.equal(car.oil, 0)
  attach(car, spill.s!, spill.u!, 31, alpineTrack)
  g.powers.tick([car, other], STEP, car)
  assert.ok(car.oil > 0)
})

test('Free roam directions lead to each entrance, including the arcade, on an open street', () => {
  const g = new Game()
  g.start(false)
  const destinations = new Set<string>()
  for (const id of courses.keys()) {
    const c = new Circuit(id)
    g.tour.driveTo(id, c)
    g.tour.tick(g.player, ++g.time)
    assert.equal(g.tour.course, id)
    const goal = g.tour.destination!
    destinations.add(goal.x + ',' + goal.z)
    assert.ok(
      distance(
        goal,
        c.track?.approach.entry ?? (id === mallId ? { x: arcade.west, z: arcade.front - 20 } : c.gates[0]),
      ) < 0.01,
    )
    for (const { x, z } of junctions) {
      g.tour.tick({ x, z }, ++g.time)
      const points = g.tour.path
      assert.ok(points.length > 1, c.name + ' at ' + x + ',' + z)
      assert.equal(points.at(-1) === goal, true)
      for (let i = 1; i < points.length; i++) assert.ok(g.tour.clear(points[i - 1], points[i], 1.3))
    }
    g.tour.tick(goal, ++g.time)
    assert.equal(g.tour.course, -1)
  }
  assert.equal(destinations.size, courses.length)
})

test('Course browser fits every real gate in landscape and portrait and keeps zoom anchored', () => {
  const { routes, bounds } = atlas()
  assert.equal(routes.length, courses.length)
  for (const [w, h] of [
    [1440, 800],
    [320, 180],
    [390, 421],
    [800, 268],
  ]) {
    for (const route of routes) {
      const c = new Circuit(route.id)
      assert.ok(Math.abs(route.length - c.length) < 0.01)
      assert.ok(distance(route.grid, c.sample(0)) < 0.01)
      for (const f of [bounds, route.bounds]) {
        const v = frame(f, w, h, 15)
        for (const p of [...c.gates, ...route.points, ...(route.belts?.outside ?? [])]) {
          assert.ok(Math.abs(p.x - v.x) * v.scale <= w / 2 - 14.99)
          assert.ok(Math.abs(p.z - v.z) * v.scale <= h / 2 - 14.99)
        }
        const target = c.gates[2]
        const x = (target.x - v.x) * v.scale,
          y = (target.z - v.z) * v.scale
        centerAt(v, x, y, v.scale * 3)
        assert.ok(Math.abs((target.x - v.x) * v.scale - x) < 1e-6)
        assert.ok(Math.abs((target.z - v.z) * v.scale - y) < 1e-6)
      }
    }
  }
})
