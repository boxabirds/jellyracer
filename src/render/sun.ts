import { approaches } from '../game/world.ts'
import * as T from 'three/webgpu'
import { positionWorld, texture, uniform } from 'three/tsl'
import { CITY, DETAILS, SHADOW, material, shader } from './gpu.ts'

// Cache orthographic depth between changes in sun angle. Include the
// elevated rail and lamp posts in each capture. Dynamic local
// contact shadows are evaluated separately in the pavement shaders.
export class Sunlight {
  valley = false
  alpine = false
  readonly map = new T.RenderTarget(3584, 1856, {
    type: T.FloatType,
    format: T.RedFormat,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthBuffer: true,
  })
  readonly matrix = uniform(new T.Matrix4())
  readonly nodes = [this.matrix, texture(this.map.texture)]
  private caster: T.MeshBasicNodeMaterial
  private camera = new T.OrthographicCamera(-471, 471, 229, -229, 10, 2180)
  constructor() {
    const caster = material(
      'Sun depth',
      shader(
        `fn caster(p:vec3f,light:mat4x4f)->vec4f {
      return vec4f((light*vec4f(p,1.)).z,0.,0.,1.);
    }`,
        positionWorld,
        this.matrix,
      ),
    )
    caster.side = T.DoubleSide
    caster.blending = T.NoBlending
    this.caster = caster
  }
  bake(renderer: T.WebGPURenderer, scene: T.Scene, sun: T.Vector3) {
    const camera = this.camera
    camera.top = this.valley ? 169 + 724 * sun.y : 121 + 467 * sun.y
    camera.bottom = -camera.top
    camera.right = this.valley ? 784 : 474 + 117 * Math.abs(sun.x)
    if (this.alpine) {
      camera.top = 578 + 1130 * sun.y
      camera.bottom = -camera.top
      camera.right = 1780
    }
    camera.far = this.alpine ? 4550 : 2180
    camera.left = -camera.right
    camera.layers.set(CITY)
    camera.layers.enable(DETAILS)
    camera.layers.enable(SHADOW)
    const center = this.alpine
      ? approaches.alpine.point(120, -1390)
      : this.valley
        ? approaches.country.point(46, -1060)
        : { x: 0, z: 0 }
    const focus = new T.Vector3(center.x, this.alpine ? 228 : this.valley ? 54 : 64, center.z)
    camera.position.copy(focus).addScaledVector(sun, this.alpine ? 2300 : 1100)
    camera.lookAt(focus)
    camera.coordinateSystem = T.WebGPUCoordinateSystem
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    this.matrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const caster = this.caster
    const prev = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha()
    const original = scene.overrideMaterial
    const target = renderer.getRenderTarget()
    scene.overrideMaterial = caster
    renderer.setClearColor(0xffffff, 1)
    renderer.setRenderTarget(this.map)
    renderer.render(scene, camera)
    renderer.setRenderTarget(target)
    renderer.setClearColor(prev, alpha)
    scene.overrideMaterial = original
  }
}
