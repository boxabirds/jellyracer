import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { candyTrack as track } from '../src/game/skyway.ts'
import { discharge, factory as hall, feed, scrap } from '../src/game/candy.ts'
import { fixtures } from '../src/render/plant.ts'
import { buildCandyworks } from '../src/render/candyworks.ts'

// Mount the shipped Sculta models for Three's loader without a web server.
async function factory(t, stage) {
  const material = new T.MeshBasicMaterial()
  if (!globalThis.ProgressEvent) {
    globalThis.ProgressEvent = class extends Event {}
    t.after(() => {
      delete globalThis.ProgressEvent
    })
  }
  T.DefaultLoadingManager.setURLModifier((url) => {
    const file = readFileSync(new URL('../public' + url, import.meta.url))
    return 'data:model/gltf-binary;base64,' + file.toString('base64')
  })
  t.after(() => T.DefaultLoadingManager.setURLModifier(undefined))
  const tiles = { works: Array.from({ length: 8 }, () => [0, 0, 1, 1]) }
  return buildCandyworks(stage, material, material, tiles)
}

// Tile a 16.4 m wide corridor from tyre height to the wide chase camera.
// Overlap neighbouring boxes slightly to cover the gaps around bends.
const volume = new T.Box3(new T.Vector3(-8.2, 0.12, -1.57), new T.Vector3(8.2, 5.9, 1.57))
function road(from, to, outside) {
  const spans = []
  const vec = (p) => new T.Vector3(p.x, p.y, p.z)
  for (let s = from; s < to; s += 3) {
    const p = track.at(s, outside)
    const frame = new T.Matrix4().makeBasis(vec(p.right), vec(p.up), vec(p.forward)).setPosition(vec(p.pos))
    const box = volume.clone().applyMatrix4(frame)
    spans.push({ s, box, inverse: frame.invert(), outside })
  }
  return spans
}

test('The factory, signs, ramp foundations and animated models clear both banked roads', async (t) => {
  const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera() }
  const tick = await factory(t, stage)
  const plant = new T.Group()
  fixtures(plant, new T.MeshBasicMaterial(), new T.Texture())
  const meshes = [...stage.scene.getObjectByName('Candyworks').children, ...plant.children]
  // Cast against the actual solids. A shelter flag or a floating sign
  // over the split must not be enough for this test to pass.
  const roof = stage.scene.getObjectByName('Candyworks roof and production floor')
  const ray = new T.Raycaster()
  ray.ray.direction.set(0, 1, 0)
  const [[entry, exit]] = track.covers
  for (const wide of [false, true]) {
    for (let s = entry + 1; s < exit - 1; s += 2) {
      const { pos: p } = track.at(s, wide)
      ray.ray.origin.copy(p)
      const hit = ray.intersectObject(roof)[0]
      assert.ok(hit && Math.abs(hit.point.y - hall.roof) < 0.01, 'Open ceiling at ' + s)
      ray.ray.direction.y = -1
      const below = ray.intersectObject(roof)[0]
      assert.ok(below && Math.abs(below.point.y - hall.floor) < 0.01, 'Missing floor at ' + s)
      ray.ray.direction.y = 1
    }
  }
  const yardX = (scrap.west + scrap.east) * 0.5
  ray.ray.origin.set(yardX, hall.floor + 3, (scrap.north + scrap.south) * 0.5)
  assert.equal(ray.intersectObject(roof).length, 0, 'Roof over scrap yard')
  ray.ray.origin.z = scrap.south + 3
  assert.ok(ray.intersectObject(roof).length, 'Missing roof over dispatch')
  for (const [wall, door, west] of [
    ['Receiving hall', 'Candyworks goods door', true],
    ['Dispatch hall', 'Dispatch door', false],
  ]) {
    const solids = [wall, door].map((name) => stage.scene.getObjectByName(name))
    ray.ray.direction.set(+west, 0, +!west)
    ray.far = 24
    for (const [offset, y, clear] of [
      [0, 32, true],
      [10, 32, true],
      [-10, 32, true],
      [0, 47, false],
      [0, 21, west],
      [0, 15, false],
      [23, 32, false],
      [-23, 32, false],
    ]) {
      if (west) ray.ray.origin.set(hall.west - 12, y, feed + offset)
      else ray.ray.origin.set(discharge + offset, y, hall.south - 12)
      assert.equal(ray.intersectObjects(solids).length === 0, clear, door + ' at ' + offset + ' ' + y)
    }
  }
  const spans = [...road(0, track.length, false), ...road(track.fork.start, track.fork.end, true)]
  const face = new T.Triangle(),
    bounds = new T.Box3(),
    local = new T.Triangle()
  function check(mesh, world) {
    const g = mesh.geometry,
      pos = g.getAttribute('position')
    if (!g.boundingBox) g.computeBoundingBox()
    const box = g.boundingBox.clone().applyMatrix4(world)
    const nearby = spans.filter((r) => r.box.intersectsBox(box))
    if (!nearby.length) return
    const vertex = (out, i) => out.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i).applyMatrix4(world)
    for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) {
      vertex(face.a, i)
      vertex(face.b, i + 1)
      vertex(face.c, i + 2)
      bounds.set(face.a, face.a).expandByPoint(face.b).expandByPoint(face.c)
      for (const r of nearby) {
        if (!bounds.intersectsBox(r.box)) continue
        local.a.copy(face.a).applyMatrix4(r.inverse)
        local.b.copy(face.b).applyMatrix4(r.inverse)
        local.c.copy(face.c).applyMatrix4(r.inverse)
        if (volume.intersectsTriangle(local))
          assert.fail(
            mesh.name +
              ' intersects the ' +
              (r.outside ? 'mint' : 'main') +
              ' road at ' +
              Math.round(r.s) +
              ' m',
          )
      }
    }
  }
  // Move the camera to populate each group of nearby, moving instances.
  const matrix = new T.Matrix4()
  const cameras = [
    [590, 700],
    [805, 1470],
    [922, 1326],
    [805, 1230],
    [915, 1300],
    [1088, 1300],
    [1100, 1440],
    [1120, 1564],
  ]
  for (const [i, [x, z]] of cameras.entries()) {
    stage.camera.position.set(x, 32, z)
    tick(7 + x / 350, true)
    stage.scene.updateMatrixWorld(true)
    for (const mesh of meshes) {
      if (mesh.isInstancedMesh) {
        for (let j = 0; j < (mesh.active ?? mesh.count); j++) {
          mesh.getMatrixAt(j, matrix)
          check(mesh, matrix.premultiply(mesh.matrixWorld))
        }
      } else if (i === 0 || mesh.matrixAutoUpdate) check(mesh, mesh.matrixWorld)
    }
  }
})
