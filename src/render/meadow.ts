import * as T from 'three/webgpu'
import { cameraPosition, normalWorld, positionWorld, sampler, texture } from 'three/tsl'
import { fieldSize as size, fieldSamples, waterLine, terrainTiles, type Hills } from './hills.ts'
import type { Stage } from './stage.ts'
import { DETAILS, material, shader } from './gpu.ts'
import meadow from './meadow.wgsl?raw'
import common from './common.wgsl?raw'

// Distant tiles share a coarser index buffer, leaving every boundary
// vertex in place. No skirts or cracks where two resolutions meet.
function levels() {
  const ranges: { start: number; count: number }[] = []
  const indices: number[] = []
  const n = fieldSamples,
    stride = n + 1
  for (const step of [1, 4, 8]) {
    const start = indices.length
    for (let y = 0; y < n; y += step)
      for (let x = 0; x < n; x += step) {
        const a = y * stride + x,
          b = a + step * stride,
          c = b + step,
          d = a + step
        if (step === 1 || (x > 0 && y > 0 && x + step < n && y + step < n)) {
          indices.push(a, b, d, b, c, d)
          continue
        }
        const centre = (a + c) / 2
        const edge = (from: number, to: number, seam: boolean) => {
          const parts = seam ? step : 1
          for (let i = 0; i < parts; i++)
            indices.push(centre, from + ((to - from) * i) / parts, from + ((to - from) * (i + 1)) / parts)
        }
        edge(a, b, x === 0)
        edge(b, c, y + step === n)
        edge(c, d, x + step === n)
        edge(d, a, y === 0)
      }
    ranges.push({ start, count: indices.length - start })
  }
  return { index: new T.Uint16BufferAttribute(indices, 1), ranges }
}
const meshLevels = levels()
export function detail(geo: T.BufferGeometry, d2: number) {
  const r = meshLevels.ranges[d2 < 395 ** 2 ? 0 : d2 < 994 ** 2 ? 1 : 2]
  geo.setDrawRange(r.start, r.count)
}

export function terrain(root: T.Group, stage: Stage, hills: Hills, alpine = false) {
  const { light, sunlight } = stage
  const grain = texture(stage.grain)
  const grass = material(
    'Orchards and meadows',
    shader(
      meadow + common,
      positionWorld,
      normalWorld,
      cameraPosition,
      light.weather,
      light.night,
      light.sun,
      ...sunlight.nodes,
      grain,
      sampler(grain),
    ),
  )
  // Matching edge samples and central differences keep seams invisible.
  // One distant silhouette, sampled from the same heightfield as the road cuttings.
  const width = alpine ? 3900 : 1890,
    depth = alpine ? 2690 : 1440
  const backdrop = new T.PlaneGeometry(width, depth, 75, 47)
    .rotateX(-Math.PI / 2)
    .translate(90, 0, waterLine - depth / 2)
  const attr = backdrop.attributes.position
  for (let i = 0; i < attr.count; i++) attr.setY(i, hills.at(attr.getX(i), attr.getZ(i)))
  backdrop.computeVertexNormals()
  const distant = new T.Mesh(backdrop, grass)
  distant.layers.set(DETAILS)
  distant.name = 'Far hills'
  root.add(distant)
  const tiles = terrainTiles(alpine)
  for (let row = 0; row < tiles.rows; row++)
    for (let col = tiles.left; col < tiles.right; col++) {
      const g = new T.PlaneGeometry(size, size, fieldSamples, fieldSamples).rotateX(-Math.PI / 2)
      const xyz = g.attributes.position,
        n = g.attributes.normal
      const dir = new T.Vector3()
      for (let i = 0; i < xyz.count; i++) {
        const x = xyz.getX(i) + size * (col + 0.5),
          z = xyz.getZ(i) + waterLine - size * (row + 0.5)
        xyz.setXYZ(i, x, hills.at(x, z), z)
        if (
          !alpine ||
          !(i % (fieldSamples + 1)) ||
          i % (fieldSamples + 1) === fieldSamples ||
          i < fieldSamples + 1 ||
          i >= xyz.count - fieldSamples - 1
        ) {
          dir
            .set(hills.at(x - 1, z) - hills.at(x + 1, z), 2, hills.at(x, z - 1) - hills.at(x, z + 1))
            .normalize()
          n.setXYZ(i, dir.x, dir.y, dir.z)
        }
      }
      if (alpine) {
        g.setIndex(meshLevels.index)
        detail(g, 0)
        const step = fieldSamples + 1
        for (let i = step + 1; i < xyz.count - step; i++)
          if (i % step && i % step !== fieldSamples) {
            dir
              .set(
                xyz.getY(i - 1) - xyz.getY(i + 1),
                (2 * size) / fieldSamples,
                xyz.getY(i - step) - xyz.getY(i + step),
              )
              .normalize()
            n.setXYZ(i, dir.x, dir.y, dir.z)
          }
      }
      const tile = new T.Mesh(g, grass)
      tile.name = alpine ? 'Glacier slopes' : 'Sundew fields'
      root.add(tile)
    }
}
