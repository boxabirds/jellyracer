import * as T from 'three/webgpu'
import { uniform, wgslFn } from 'three/tsl'

// Scene layers are shared by the main camera, mirrored view and six probe faces.
export const CITY = 0,
  ACTORS = 1,
  GROUND = 2,
  FX = 3,
  DETAILS = 4,
  EXIT = 5,
  CABIN = 6,
  SHADOW = 7,
  PROBE = 8,
  GROVES = 9,
  POWERS = 10
export class Lighting {
  // seconds, rain rate, road wetness, amount of cloud cover
  readonly weather = uniform(new T.Vector4(0, 0.06, 0.93, 0.08))
  readonly night = uniform(0)
  readonly sun = uniform(new T.Vector3(-0.078, 0.235, -1).normalize())
  readonly player = uniform(new T.Vector4())
  readonly rival = uniform(new T.Vector4(500, 500, 0, 0))
  readonly playerPaint = uniform(new T.Color())
  readonly rivalPaint = uniform(new T.Color())
  readonly extra = Array.from({ length: 2 }, () => ({
    pose: uniform(new T.Vector4(9999, 0, 0, 0)),
    paint: uniform(new T.Color()),
  }))
  readonly motion = uniform(new T.Vector4())
  readonly heights = uniform(new T.Vector2())
  readonly syrup = uniform(new T.Vector4(0, 0, 0, 0))
  readonly spill = uniform(new T.Vector3())
  readonly wipe = uniform(new T.Vector4(-1, 0, 0, 0))
  readonly blades = uniform(new T.Vector4())
  readonly tone = uniform(new T.Vector3(1, 1, 1))
}

// A native WGSL function may include file-local helper definitions after it.
// Only the first signature is linked into the Three node graph.
export function shader(source: string, ...args: T.Node[]) {
  return wgslFn<T.Node[]>(source)(...args)
}
export function material(name: string, fragment: T.Node) {
  const mat = new T.MeshBasicNodeMaterial()
  mat.name = name
  mat.fragmentNode = fragment
  return mat
}
export function canvas2d(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')!
}
export function artTexture(ctx: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
