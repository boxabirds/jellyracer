import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { arcade } from '../src/game/mall.ts'
import { towerTrack as track, onTrack, spire, targetZ } from '../src/game/skyway.ts'
import { District } from '../src/render/district.ts'
import { buildSpirePiers, spirePaving } from '../src/render/spire.ts'

test('Island paving leaves the reflective mall floor and the Spire landing hole open', () => {
  const paving = new T.Mesh(spirePaving())
  const ray = new T.Raycaster()
  const paved = (x, z) => {
    ray.set(new T.Vector3(x, 2, z), new T.Vector3(0, -1, 0))
    return ray.intersectObject(paving, false).length > 0
  }
  for (const x of [arcade.west, arcade.middle, arcade.east]) {
    assert.equal(paved(x, arcade.north - 8), false)
    assert.equal(paved(x, arcade.back - 1), true)
  }
  assert.equal(paved(0, targetZ), false)
  assert.equal(paved(spire.width + 1, targetZ), true)
})

const vec = (p) => new T.Vector3().copy(p)
// Read the axes of the actual transformed cylinders. A brace is grounded
// only if it joins a column which continues below the waterfront.
class Survey extends District {
  supports = []
  beams = []
  part(geometry, colour, mode, matrix) {
    if (geometry.type === 'CylinderGeometry') {
      const a = new T.Vector3(0, -0.5, 0).applyMatrix4(matrix)
      const b = new T.Vector3(0, 0.5, 0).applyMatrix4(matrix)
      if (Math.hypot(a.x - b.x, a.z - b.z) > 0.01) this.beams.push({ a, b })
      else if (a.y < 0) this.supports.push({ a, b })
    }
    return super.part(geometry, colour, mode, matrix)
  }
}
const d = new Survey()
buildSpirePiers(d, track)

test('Every Pearl Bridge, spiral and launch brace connects the deck to a grounded pier', () => {
  assert.equal(d.supports.length, 20)
  const grounded = (p) =>
    d.supports.find(({ a, b }) => Math.hypot(a.x - p.x, a.z - p.z) < 0.01 && p.y >= a.y && p.y <= b.y)
  const arms = d.beams.filter(({ a }) => grounded(a))
  const seats = d.beams.filter(({ a }) => !grounded(a))
  assert.equal(seats.length, 60)
  assert.equal(arms.length, 2 * seats.length)
  const piers = new Set()
  const rows = track.points.filter((p) => p.s >= track.entry && p.s <= track.gap.start)
  for (const { a, b } of seats) {
    const left = arms.find((arm) => arm.b.distanceTo(a) < 0.01)
    const right = arms.find((arm) => arm.b.distanceTo(b) < 0.01)
    assert.ok(left && right && left.a.distanceTo(right.a) < 0.01, 'Free end at ' + a.toArray())
    piers.add(grounded(left.a))
    // The bearing spans the underside across the bank, even on both
    // turns stacked at the same horizontal position.
    const centre = a.clone().lerp(b, 0.5)
    const closest = rows.reduce((best, p) =>
      centre.distanceToSquared(p.pos) < centre.distanceToSquared(best.pos) ? p : best,
    )
    const s = closest.s + centre.clone().sub(closest.pos).dot(closest.forward)
    const frame = track.at(s)
    for (const [point, x] of [
      [a, -6.64],
      [b, 6.64],
    ]) {
      assert.ok(point.distanceTo(onTrack(frame, x, -1.21)) < 0.72, 'Missed underside near ' + s)
    }
  }
  assert.equal(piers.size, d.supports.length)
})

test('The full width of both turns stays clear below the upper deck and the launch straight', () => {
  const g = d.geometry(),
    p = g.getAttribute('position')
  const volume = new T.Box3(new T.Vector3(-8.86, 0, -1.31), new T.Vector3(8.86, 6.5, 1.31))
  const spans = []
  for (let s = track.entry; s < track.gap.start; s += 2.5) {
    const row = track.at(s)
    const frame = new T.Matrix4()
      .makeBasis(vec(row.right), vec(row.up), vec(row.forward))
      .setPosition(vec(row.pos))
    const box = volume.clone().applyMatrix4(frame)
    spans.push({ s, box, inverse: frame.invert() })
  }
  const tri = new T.Triangle(),
    local = new T.Triangle(),
    bounds = new T.Box3()
  for (let i = 0; i < g.index.count; i += 3) {
    tri.setFromAttributeAndIndices(p, g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2))
    bounds.set(tri.a, tri.a).expandByPoint(tri.b).expandByPoint(tri.c)
    for (const span of spans) {
      if (!bounds.intersectsBox(span.box)) continue
      local.a.copy(tri.a).applyMatrix4(span.inverse)
      local.b.copy(tri.b).applyMatrix4(span.inverse)
      local.c.copy(tri.c).applyMatrix4(span.inverse)
      if (volume.intersectsTriangle(local)) assert.fail('Pier enters road at ' + span.s + ' m')
    }
  }
})
