import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export type RGB = string | number | T.Color
export type Surface = [RGB, number]
export type Palette = Record<string, Surface>
export type Part = { id: string; geo: T.BufferGeometry }

const loader = new GLTFLoader()
export async function sculta(id: string): Promise<Part[]> {
  const { scene } = await loader.loadAsync('/models/' + id + '.glb')
  const parts: Part[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((child) => {
    if (child instanceof T.Mesh) {
      const name = child.name.split('_')[0]
      const geo = child.geometry.clone().applyMatrix4(child.matrixWorld)
      parts.push({ id: name, geo })
    }
  })
  return parts
}

// Batch different shapes and material IDs into one indexed draw. The RGB
// attribute is linear light and W selects the surface response in WGSL.
export class Batch {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  rgba: number[] = []
  indices: number[] = []
  private color = new T.Color()
  private v = new T.Vector3()
  private n = new T.Matrix3()
  part(geo: T.BufferGeometry, rgb: RGB, mode = 0, matrix?: T.Matrix4) {
    const pos = geo.getAttribute('position'),
      norm = geo.getAttribute('normal'),
      uv = geo.getAttribute('uv')
    const v = this.v,
      c = this.color.set(rgb),
      start = this.pos.length / 3
    if (matrix) this.n.getNormalMatrix(matrix)
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      if (matrix) v.applyMatrix4(matrix)
      this.pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(norm, i)
      if (matrix) v.applyNormalMatrix(this.n)
      this.norm.push(v.x, v.y, v.z)
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0)
      this.rgba.push(c.r, c.g, c.b, mode)
    }
    const index = geo.getIndex()
    if (index) for (let i = 0; i < index.count; i++) this.indices.push(start + index.getX(i))
    else for (let i = 0; i < pos.count; i++) this.indices.push(start + i)
    return this
  }
  model(parts: Part[], palette: Palette, matrix?: T.Matrix4) {
    for (const { id, geo } of parts) {
      const paint = palette[id]
      if (!paint) throw new Error('Unknown finish ' + id)
      this.part(geo, paint[0], paint[1], matrix)
    }
    return this
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('pigment', new T.Float32BufferAttribute(this.rgba, 4))
    g.setIndex(this.indices)
    g.computeBoundingSphere()
    return g
  }
}

// Three r185 uses mesh.count at shader construction to size the matrix
// buffer. Geometry.instanceCount controls draw length independently, so a
// group can start empty at the garage and fill up anywhere in the city.
export class DynamicMesh extends T.InstancedMesh<T.InstancedBufferGeometry> {
  constructor(source: T.BufferGeometry, material: T.Material, capacity: number) {
    const geometry = new T.InstancedBufferGeometry()
    geometry.setIndex(source.index)
    for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, attr)
    geometry.boundingSphere = source.boundingSphere
    geometry.instanceCount = capacity
    super(geometry, material, capacity)
    this.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.frustumCulled = false
  }
  get active() {
    return this.geometry.instanceCount
  }
  set active(n: number) {
    this.geometry.instanceCount = n
  }
}
