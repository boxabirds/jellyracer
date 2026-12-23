import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { railroadTrack, railRace, stationEntry, stationExit } from '../src/game/skyway.ts'
import { yard } from '../src/game/railroad.ts'
import { trestles, railwayRails } from '../src/render/railroad.ts'
import { closures } from '../src/render/access.ts'

test('Trestle caps, columns and braces clear the full banked road on both bridges and the waterfront', () => {
  const root = new T.Group()
  trestles(root, new T.MeshBasicMaterial())
  const volume = new T.Box3(new T.Vector3(-8.7, -0.15, -1.6), new T.Vector3(8.7, 6, 1.6))
  const cells = new Map()
  const key = (x, z) => Math.floor(x / 32) * 1000 + Math.floor(z / 32)
  const f = railroadTrack.fork
  for (const [track, from, to, wide] of [
    [stationEntry, 0, stationEntry.exit, false],
    [stationExit, 0, stationExit.exit, false],
    [railroadTrack, 0, f.start, false],
    [railroadTrack, f.end, railroadTrack.exit, false],
    [railroadTrack, f.start, f.end, true],
  ]) {
    for (let s = from; s <= to; s += 3 * (wide ? f.rail.ratio : 1)) {
      const p = track.at(s, wide)
      const mat = new T.Matrix4().makeBasis(p.right, p.up, p.forward).setPosition(p.pos.x, p.pos.y, p.pos.z)
      const r = { name: p.section.name, s, box: volume.clone().applyMatrix4(mat), inverse: mat.invert() }
      // Each beam is less than 16 m across. Bin nearby road sections
      // around its centre to keep the triangle test cheap.
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const k = key(p.pos.x + dx * 32, p.pos.z + dz * 32)
          if (!cells.has(k)) cells.set(k, [])
          cells.get(k).push(r)
        }
    }
  }
  const face = new T.Triangle(),
    local = new T.Triangle()
  const bounds = new T.Box3(),
    centre = new T.Vector3()
  assert.equal(root.children.length, 4)
  for (const { geometry: g } of root.children) {
    const p = g.getAttribute('position')
    assert.ok(p.count > 0)
    const read = (v, i) => v.fromBufferAttribute(p, g.index ? g.index.getX(i) : i)
    for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
      read(face.a, i)
      read(face.b, i + 1)
      read(face.c, i + 2)
      bounds.set(face.a, face.a).expandByPoint(face.b).expandByPoint(face.c)
      bounds.getCenter(centre)
      for (const r of cells.get(key(centre.x, centre.z)) ?? []) {
        if (!bounds.intersectsBox(r.box)) continue
        local.a.copy(face.a).applyMatrix4(r.inverse)
        local.b.copy(face.b).applyMatrix4(r.inverse)
        local.c.copy(face.c).applyMatrix4(r.inverse)
        assert.ok(!volume.intersectsTriangle(local), r.name + ' at ' + Math.round(r.s) + ' m')
      }
    }
  }
})

test('Railway barriers follow difficulty, leave the trains clear and mark the race-only closure', () => {
  const root = new T.Scene()
  const mat = new T.MeshBasicMaterial()
  const barriers = railwayRails(root, mat)
  const signs = closures(root, mat)
  const wall = root.getObjectByName('Station guardrails')
  const kerb = root.getObjectByName('Station kerbs')
  const eye = new T.Vector3(yard.east, yard.y, yard.z)
  for (const level of [0, 1, 2]) {
    barriers(eye, level)
    assert.equal(wall.visible, level === 0)
    assert.equal(kerb.visible, level === 1)
  }
  for (const group of [wall, kerb]) {
    assert.ok(group.children.some((p) => p.visible))
    for (const m of group.children) {
      const v = m.geometry.getAttribute('position')
      for (let i = 0; i < v.count; i++) {
        if (v.getX(i) < yard.mouthW || v.getX(i) > yard.mouthE) continue
        assert.ok(Math.abs(v.getZ(i) - yard.z) > 4.6)
      }
    }
  }
  for (const road of [undefined, stationEntry, railroadTrack, railRace]) {
    signs(road)
    assert.equal(root.getObjectByName('City street ends').visible, !road)
    assert.equal(root.getObjectByName('Station loop closed for racing').visible, road === railRace)
    assert.equal(root.getObjectByName('Train only').visible, !!road)
  }
})
