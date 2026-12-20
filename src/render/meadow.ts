import * as T from 'three/webgpu'
import { cameraPosition, normalWorld, positionWorld, sampler, texture } from 'three/tsl'
import { fieldSize as size, fieldSamples, waterLine, type Hills } from './hills.ts'
import type { Stage } from './stage.ts'
import { material, shader } from './gpu.ts'
import meadow from './meadow.wgsl?raw'
import common from './common.wgsl?raw'

export function terrain(root: T.Group, stage: Stage, hills: Hills) {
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
  for (let row = 0; row < 8; row++)
    for (let col = -5; col < 6; col++) {
      const g = new T.PlaneGeometry(size, size, fieldSamples, fieldSamples).rotateX(-Math.PI / 2)
      const xyz = g.attributes.position,
        n = g.attributes.normal
      const dir = new T.Vector3()
      for (let i = 0; i < xyz.count; i++) {
        const x = xyz.getX(i) + size * (col + 0.5),
          z = xyz.getZ(i) + waterLine - size * (row + 0.5)
        xyz.setXYZ(i, x, hills.at(x, z), z)
        dir
          .set(hills.at(x - 1, z) - hills.at(x + 1, z), 2, hills.at(x, z - 1) - hills.at(x, z + 1))
          .normalize()
        n.setXYZ(i, dir.x, dir.y, dir.z)
      }
      const tile = new T.Mesh(g, grass)
      tile.name = 'Sundew fields'
      root.add(tile)
    }
}
