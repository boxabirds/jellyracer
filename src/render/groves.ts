import * as T from 'three/webgpu'
import { GROVES, PROBE, SHADOW } from './gpu.ts'
import { Batch, DynamicMesh, type Palette, type Part } from './mesh.ts'

// Keep the array size fixed so every species shares one instance layout.
// 192 matrices fit within a 16 KiB uniform buffer.
const capacity = 192
type Species = {
  geo: T.BufferGeometry
  mat: T.Material
  poses: T.Matrix4[]
  range: number
}

function batch(root: T.Group, key: string, species: Species, layer: number) {
  const mesh = new DynamicMesh(species.geo, species.mat, capacity)
  mesh.layers.set(layer)
  mesh.name = key
  mesh.matrixAutoUpdate = false
  root.add(mesh)
  return mesh
}

export class Groves {
  private types = new Map<string, Species>()

  type(key: string, parts: Part[], colors: Palette, mat: T.Material, range = Infinity) {
    this.types.set(key, { geo: new Batch().model(parts, colors).geometry(), mat, poses: [], range })
  }

  put(key: string, x: number, y: number, z: number, scale: number, angle: number, h = 1) {
    this.types.get(key)!.poses.push(
      new T.Matrix4()
        .makeRotationY(angle)
        .scale(new T.Vector3(scale, scale * h, scale))
        .setPosition(x, y, z),
    )
  }

  finish(root: T.Group) {
    const groups: {
      scene: DynamicMesh
      probe: DynamicMesh
      items: { pose: T.Matrix4; bounds: T.Sphere; reflected: T.Sphere }[]
      radius2: number
    }[] = []
    for (const [key, species] of this.types) {
      for (let i = 0; i < species.poses.length; i += capacity) {
        const shadow = batch(root, key, species, SHADOW)
        const scene = batch(root, key, species, GROVES)
        const probe = batch(root, key, species, PROBE)
        const items = species.poses.slice(i, i + capacity).map((pose, j) => {
          shadow.setMatrixAt(j, pose)
          const bounds = species.geo.boundingSphere!.clone().applyMatrix4(pose)
          bounds.radius += 1 // wind and grazing motion
          const reflected = bounds.clone()
          reflected.center.y *= -1
          return { pose, bounds, reflected }
        })
        shadow.active = items.length
        groups.push({ scene, probe, items, radius2: species.range ** 2 })
      }
    }

    // The cached sunlight always sees the whole landscape. The road and
    // river share a draw list, including objects only visible below the
    // horizon in the reflection. The car's cube probe sees all directions.
    const frustum = new T.Frustum(),
      clip = new T.Matrix4()
    return (camera: T.PerspectiveCamera, planar: boolean) => {
      camera.updateMatrixWorld()
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(clip, camera.coordinateSystem)
      for (const { scene, probe, items, radius2 } of groups) {
        let visible = 0,
          nearby = 0
        for (const { pose, bounds, reflected } of items) {
          const d = (bounds.center.x - camera.position.x) ** 2 + (bounds.center.z - camera.position.z) ** 2
          if (d > radius2) continue
          if (d < 208 ** 2) probe.setMatrixAt(nearby++, pose)
          if (frustum.intersectsSphere(bounds) || (planar && frustum.intersectsSphere(reflected)))
            scene.setMatrixAt(visible++, pose)
        }
        scene.visible = visible > 0
        scene.active = visible
        scene.instanceMatrix.needsUpdate = visible > 0
        probe.visible = nearby > 0
        probe.active = nearby
        probe.instanceMatrix.needsUpdate = nearby > 0
      }
    }
  }
}
