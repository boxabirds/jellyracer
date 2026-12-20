import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, PerspectiveCamera, Raycaster } from 'three/webgpu'
import { spireBoulevard } from '../src/render/underpass.ts'
import { Chase } from '../src/render/camera.ts'
import { Car, neutral } from '../src/game/physics.ts'
import { Game } from '../src/game/game.ts'
import { foundations, ObstacleField } from '../src/game/collision.ts'
import { cars } from '../src/game/cars.ts'
import { attach } from '../src/game/ride.ts'
import { exitGateZ, quay, quayIsland, towerId, towerTrack as track } from '../src/game/skyway.ts'

test('The Spire underpass meets the street across both lanes, with no flat asphalt above the open ramp', () => {
  const mesh = new Mesh(spireBoulevard())
  const ray = new Raycaster()
  ray.ray.direction.set(0, -1, 0)
  const height = (x: number, z: number) => {
    ray.ray.origin.set(quay.x + x, 5, z)
    return ray.intersectObject(mesh).map((h) => h.point.y)
  }
  const { half, archZ, portalZ, endZ } = quay
  let last = 0
  for (let z = archZ + 0.077; z < endZ; z += 0.23) {
    const station = track.returnStation(z)
    assert.ok(station > last)
    last = station
    const p = track.at(station).pos
    assert.ok(Math.abs(p.z - z) < 0.0001)
    for (const x of [-half + 0.04, -5, 0, 5, half - 0.04]) {
      const hits = height(x, z)
      assert.ok(hits.length)
      assert.ok(Math.abs(hits.at(-1)! - p.y) < 0.002)
      if (z < portalZ) {
        assert.ok(Math.abs(hits[0]) < 0.00001)
        assert.ok(hits[0] - p.y > 4.7)
      } else assert.ok(Math.abs(hits[0] - p.y) < 0.002)
    }
    assert.ok(Math.abs(height(half + 0.04, z)[0]) < 0.00001)
  }
  assert.ok(Math.abs(height(0, endZ + 0.02)[0]) < 0.00001)
  assert.equal(track.enclosure(track.returnStation(portalZ - 6)), 1)
  assert.equal(track.enclosure(track.returnStation(portalZ + 9)), 0)
})

test('The crossing stays open, city traffic bounces off the exit and returning drivers pass freely', () => {
  const world = new ObstacleField([...foundations, quayIsland])
  const game = new Game()
  game.route(towerId)
  game.start(false)
  game.obstacles = world
  game.tour.bind(world)
  assert.ok(game.tour.clear({ x: 120, z: -420 }, { x: 360, z: -420 }))
  assert.ok(!game.tour.clear({ x: 240, z: -300 }, { x: 240, z: -420 }))
  const lane = game.tour.approach({ x: 240, z: -300 })({ x: 240, z: -420 })
  assert.ok(lane.length >= 3)
  for (let i = 1; i < lane.length; i++) assert.ok(game.tour.clear(lane[i - 1], lane[i]))
  const car = game.player
  for (const speed of [23, 79, 151]) {
    car.place(quay.x, -320, 0)
    car.vz = -speed
    let hit = false
    for (let i = 0; i < 210; i++) {
      game.tick(neutral())
      if (car.vz > 0) hit = true
      assert.ok(car.z > exitGateZ)
    }
    assert.ok(hit)
  }
  car.place(quay.x, quay.endZ, Math.PI)
  attach(car, track.exit - 27, 0, 31, track)
  for (let i = 0; i < 200; i++) {
    game.tick(neutral())
    assert.equal(car.contact.speed, 0)
    assert.ok(car.vz > 0)
  }
  assert.ok(!car.ride && car.z > quay.endZ + 8)
})

test('Both chase views and the cockpit stay clear of the Spire roof and merge without a camera cut', () => {
  for (const aspect of [16 / 9, 9 / 16])
    for (const view of [0, 1, 2]) {
      const cam = new PerspectiveCamera(60, aspect)
      const chase = new Chase(cam)
      chase.view = view
      const car = new Car(cars[3])
      for (const offset of [-6.2, 0, 6.2]) {
        let last = cam.clone()
        for (let i = 0; i <= 330; i++) {
          const s = track.exit - 165 + 0.5 * i
          attach(car, s, offset, 45, track)
          if (i === 330) car.ride = undefined
          chase.step(car, 1 / 90, i === 0)
          if (cam.position.z < quay.portalZ) assert.ok(cam.position.y < -1.05)
          if (i) {
            assert.ok(cam.position.distanceTo(last.position) < 0.75, 'Position at ' + s)
            assert.ok(Math.abs(cam.fov - last.fov) < 0.36, 'Lens at ' + s)
            assert.ok(cam.quaternion.angleTo(last.quaternion) < 0.036, 'Aim at ' + s)
          }
          last.copy(cam)
        }
      }
    }
})
