import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Raycaster } from 'three/webgpu'
import {
  block,
  boulevards,
  cabPose,
  circuitLength,
  festivalRows,
  skyLanes,
  stationStreets,
} from '../src/game/boulevards.ts'
import { islands } from '../src/game/harbour.ts'
import { arcade } from '../src/game/mall.ts'
import { cars } from '../src/game/cars.ts'
import { Car, STEP } from '../src/game/physics.ts'
import { yard } from '../src/game/railroad.ts'
import { attach } from '../src/game/ride.ts'
import {
  candyTrack,
  cloudLanding,
  cushionBands,
  daybreak,
  deckHalfWidth,
  onTrack,
  skyway,
  railroadTrack,
  stationEntry,
  stationExit,
  spire,
  targetZ,
  towerTrack,
} from '../src/game/skyway.ts'
import { novaPaving, spireBoulevard, streetHeight } from '../src/render/underpass.ts'

test('Market frontages and traffic lanes stay on their own islands and off the Spire approach', () => {
  for (const track of [skyway, towerTrack]) {
    const { region, origin, lots } = boulevards(track)
    const north = region === 'spire'
    const bounds = north ? islands.spire : islands.nova
    assert.equal(new Set(lots.map((l) => [l.x, l.z].join())).size, lots.length)
    assert.ok(lots.some((l) => l.traffic))
    assert.ok(lots.some((l) => l.terrace))
    for (const lot of lots) {
      assert.equal(lot.x, origin.x + block.x * lot.i)
      assert.equal(lot.z, origin.z - block.z * lot.j)
      const { x, z } = track.approach.point(lot.x, lot.z)
      const margin = lot.traffic ? 30 : 25
      assert.ok(x >= bounds.west + margin && x <= bounds.east - margin)
      assert.ok(z >= bounds.north + margin && z <= bounds.south - margin)
      if (lot.traffic) assert.equal(lot.limit, Infinity)
      if (lot.terrace) assert.ok(lot.terrace.height + 23 <= lot.limit)
      if (!north) continue
      assert.ok(x + margin < arcade.left || x - margin > arcade.right || z + margin < arcade.back)
      assert.ok(Math.abs(x) > spire.width + margin || Math.abs(z - targetZ) > spire.reach + margin)
    }
    const stands = lots.filter((l) => l.use === 'festival')
    if (north) {
      assert.equal(stands.length, 2 * (festivalRows * 2 + 1))
      for (const l of stands) {
        assert.equal(Math.abs(l.x), block.x)
        assert.ok(!l.traffic)
      }
    } else assert.equal(stands.length, 0)
  }
})

test('Station streets keep both crossings, train sight lines, the long route and both spurs clear', () => {
  const { lots, frontage, platforms } = stationStreets()
  assert.ok(frontage.length > 0)
  assert.ok(lots.some((l) => l.traffic))
  const f = railroadTrack.fork!
  const lanes = [...railroadTrack.points, ...stationEntry.points, ...stationExit.points].map((p) => p.pos)
  for (let s = f.start; s <= f.end; s += 0.18) lanes.push(railroadTrack.at(s, true).pos)
  function open(x: number, z: number, r: number) {
    return !lanes.some((p) => Math.abs(p.x - x) < r && Math.abs(p.z - z) < r)
  }
  for (const l of lots) {
    assert.ok(Math.abs(l.z - yard.z) > 100)
    assert.ok(open(l.x, l.z, l.traffic ? 44 : 38))
    const side = l.traffic ? 30 : 25
    assert.ok(
      platforms.some(
        (p) => Math.abs(l.x - p.x) + side <= p.width / 2 && Math.abs(l.z - p.z) + side <= p.depth / 2,
      ),
    )
  }
  for (const l of frontage) assert.ok(open(l.x, l.z, 42))
})

test('Nova hover traffic clears the Orbit Hotel, high rises, race decks and both loops', () => {
  const plan = boulevards(skyway)
  const lanes = skyLanes(plan)
  assert.ok(lanes.length > 0)
  for (const lane of lanes) {
    assert.ok(Math.abs(lane.z + 918) > 42 + 5)
    for (const lot of plan.lots) assert.ok(Math.abs(lot.z - lane.z) > 25 + 4)
    for (const track of [skyway, candyTrack]) {
      for (const { pos } of track.points) {
        if (Math.abs(pos.x) > 720 || Math.abs(pos.z + lane.z) > 19) continue
        assert.ok(lane.y - pos.y > 21)
      }
    }
  }
})

test('Cab wheels follow the kerb around all four bends and the nose follows the tangent', () => {
  const lot = boulevards(skyway).lots.find((l) => l.traffic)!
  const halfX = (block.x - block.road) / 2
  const halfZ = (block.z - block.road) / 2
  const step = circuitLength / 1000
  for (let i = 0; i <= 1000; i++) {
    const p = cabPose(lot, i * step)
    const q = cabPose(lot, (i + 1) * step)
    const dx = q.x - p.x,
      dz = q.z - p.z
    assert.ok(Math.abs(Math.hypot(dx, dz) - step) < 0.0001)
    assert.ok((dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / step > 0.999)
    const x = Math.abs(lot.x - p.x),
      z = Math.abs(lot.z - p.z)
    assert.ok(x < block.x / 2 - 1.1 && z < block.z / 2 - 1.1)
    assert.ok(Math.hypot(Math.max(0, x - halfX), Math.max(0, z - halfZ)) > 1.1)
  }
  assert.deepEqual(cabPose(lot, 0), cabPose(lot, circuitLength))
})

test('Both subway portals have true openings through the island and the harbour surface', () => {
  const roads = new Mesh(novaPaving())
  roads.rotation.y = Math.PI
  roads.position.y = streetHeight
  roads.updateMatrixWorld()
  const bay = new Mesh(spireBoulevard())
  const ray = new Raycaster()
  ray.ray.direction.set(0, -1, 0)
  const covered = (mesh: Mesh, x: number, z: number) => {
    ray.ray.origin.set(x, 4, z)
    return ray.intersectObject(mesh, false).length > 0
  }
  let apertures = 0
  for (const section of skyway.sections.filter((s) => s.name === 'Subway dive' || s.name === 'Daybreak')) {
    const descending = skyway.at(section.start).pos.y > skyway.at(section.end).pos.y
    for (const x of [-7, -3, 0, 3, 7])
      for (const h of [1.1, 2.55, 4.1]) {
        let left = section.start,
          right = section.end
        while (right - left > 0.001) {
          const s = (left + right) * 0.5
          const p = onTrack(skyway.at(s), x, h)
          if (p.y > streetHeight === descending) left = s
          else right = s
        }
        const p = onTrack(skyway.at(left), x, h)
        assert.ok(Math.abs(p.y - streetHeight) < 0.002)
        assert.ok(!covered(roads, p.x, p.z))
        assert.ok(!covered(bay, p.x, p.z))
        assert.ok(covered(roads, p.x, p.z + 21))
      }
    apertures++
  }
  assert.equal(apertures, 2)
  assert.ok(!covered(bay, 0, targetZ))
  assert.ok(covered(bay, arcade.middle, arcade.back + 0.01))
  assert.ok(covered(bay, 0, islands.nova.north - 0.01))
})

test('A fall from Cloud Roll hits the ramp, lower bed or upper pad at the visible height', () => {
  const roll = skyway.sections.find((s) => s.name === 'Cloud roll')!
  const apex = (roll.start + roll.end) / 2
  for (const offset of [9, 22, 34]) {
    const car = new Car(cars[0])
    const ride = attach(car, apex + offset, 0, 0)
    const surface =
      offset === 9
        ? cloudLanding(ride.pos)!
        : offset === 22
          ? daybreak.bed
          : skyway.at(roll.start).pos.y - 5.3
    ride.leave(car, 'edge')
    for (let i = 0; i < 5 / STEP && !ride.air!.bounces; i++) ride.fall(car, STEP)
    assert.equal(ride.air!.bounces, 1)
    assert.ok(Math.abs(ride.pos.y - surface) < 0.02)
    assert.ok(ride.air!.velocity.y > 0)
  }
})

test('Cloud Roll pads and rooftops leave Daybreak open', () => {
  const roll = skyway.sections.find((s) => s.name === 'Cloud roll')!
  const climb = skyway.sections.find((s) => s.name === 'Daybreak')!
  const pads = cushionBands(skyway, roll)
  assert.equal(pads.length, 3)
  let samples = 0
  for (let s = climb.start; s < climb.end; s += 0.25) {
    const { pos } = skyway.at(s)
    for (const pad of pads) {
      if (
        Math.abs(pos.x - pad.x) > pad.width / 2 + 1 ||
        Math.abs(pos.z - pad.z) > pad.depth / 2 + deckHalfWidth + 3
      )
        continue
      assert.ok(pos.y > pad.y + 8)
      assert.ok(Math.abs(cloudLanding(pos)! - pos.y) < 0.02)
      assert.equal(cloudLanding({ ...pos, z: pos.z + 11 }), daybreak.bed)
      samples++
    }
  }
  assert.ok(samples > 260)
  assert.equal(cloudLanding({ x: 0, y: 0, z: daybreak.z + 25 }), undefined)
  const { lots } = boulevards(skyway)
  for (const section of skyway.sections.filter((s) => s.kind === 'loop' || s.kind === 'roll')) {
    for (const pad of cushionBands(skyway, section))
      for (const l of lots) {
        const p = skyway.approach.point(l.x, l.z)
        if (Math.abs(p.x - pad.x) > pad.width / 2 + 20 || Math.abs(p.z - pad.z) > pad.depth / 2 + 20) continue
        assert.ok(l.limit <= pad.y - 6)
      }
  }
})
