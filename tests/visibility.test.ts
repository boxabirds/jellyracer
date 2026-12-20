import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { Groves } from '../src/render/groves.ts'
import { DynamicMesh } from '../src/render/mesh.ts'
import { ACTORS, CABIN, CITY, DETAILS, EXIT, FX, GROUND, GROVES, PROBE, SHADOW } from '../src/render/gpu.ts'

function grove(range = 500) {
  const root = new T.Group()
  const trees = new Groves()
  trees.type(
    'trees',
    [{ id: 'leaves', geo: new T.BoxGeometry() }],
    { leaves: [0x94cc77, 0] },
    new T.MeshBasicMaterial(),
    range,
  )
  const add = (y: number, z: number) => trees.put('trees', 0, y, z, 1, 0)
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 1200)
  camera.coordinateSystem = T.WebGPUCoordinateSystem
  camera.updateProjectionMatrix()
  const count = (layer: number) =>
    root.children.reduce(
      (n, item) =>
        n + (item instanceof DynamicMesh && item.visible && item.layers.isEnabled(layer) ? item.active : 0),
      0,
    )
  return { add, camera, finish: () => trees.finish(root), count }
}

test('the cockpit, cached shadows and probe each have a separate render layer', () => {
  const channels = [CITY, ACTORS, GROUND, FX, DETAILS, EXIT, CABIN, SHADOW, PROBE, GROVES]
  assert.equal(new Set(channels).size, channels.length)
  for (const i of channels) assert.ok(Number.isInteger(i) && i >= 0 && i < 32)
})

test('trees outside the driving view still cast shadows and appear in nearby reflections', () => {
  const { add, camera, finish, count } = grove()
  for (const z of [-12, 22, -350, -720]) add(0, z)
  const update = finish()
  update(camera, true)
  assert.equal(count(SHADOW), 4)
  assert.equal(count(PROBE), 2)
  assert.equal(count(GROVES), 2)
  camera.rotateY(Math.PI)
  update(camera, true)
  assert.equal(count(GROVES), 1)
  assert.equal(count(PROBE), 2)
  camera.position.z = 770
  update(camera, true)
  assert.equal(count(GROVES), 0)
  assert.equal(count(PROBE), 0)
  assert.equal(count(SHADOW), 4)
})

test('the river can reflect a tree above the camera field of view', () => {
  const { add, camera, finish, count } = grove()
  add(18, -30)
  camera.position.y = 10
  camera.lookAt(0, -18, -30)
  const update = finish()
  update(camera, false)
  assert.equal(count(GROVES), 0)
  update(camera, true)
  assert.equal(count(GROVES), 1)
})

test('a dense forest retains the last instance across buffer boundaries', () => {
  const { add, camera, finish, count } = grove()
  for (let i = 0; i < 391; i++) add(0, -5 - i / 2)
  const update = finish()
  update(camera, false)
  for (const layer of [SHADOW, PROBE, GROVES]) assert.equal(count(layer), 391)
})
