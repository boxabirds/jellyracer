import * as T from 'three/webgpu'
import {
  cameraPosition,
  pass,
  positionWorld,
  sampler,
  screenUV,
  texture3D,
  uniform,
  viewportTexture,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import {
  ACTORS,
  CITY,
  DETAILS,
  EXIT,
  FX,
  GROUND,
  GROVES,
  POWERS,
  PROBE,
  Lighting,
  material,
  shader,
} from './gpu.ts'
import { Sunlight } from './sun.ts'
import { cloudNoise, pavement } from './noise.ts'
import { Wake, tiles } from '../game/puddles.ts'
import skyCode from './sky.wgsl?raw'
import gradeCode from './grade.wgsl?raw'
import common from './common.wgsl?raw'
import drops from './drops.wgsl?raw'
import glassCode from './glass.wgsl?raw'

export async function initGPU(canvas: HTMLCanvasElement, fail: (message: string) => void) {
  if (!window.isSecureContext) throw new Error('Open Jellyracer over HTTPS or localhost to enable WebGPU.')
  if (!navigator.gpu) throw new Error('Open Jellyracer in a browser that supports WebGPU.')
  if (!(await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })))
    throw new Error('No WebGPU adapter was found. Check that hardware acceleration is enabled.')
  const renderer = new T.WebGPURenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  // WebGPURenderer in r185 supplies its own fallback factory by default.
  Object.assign(renderer, { _getFallback: null })
  renderer.onDeviceLost = (info) => fail('WebGPU device lost. ' + info.message)
  renderer.onError = (error) => {
    console.error(error)
    const reason = error as unknown as GPUError
    fail(reason.message || String(error))
  }
  await renderer.init()
  if (!('isWebGPUBackend' in renderer.backend && renderer.backend.isWebGPUBackend))
    throw new Error('Jellyracer requires WebGPU.')
  renderer.outputColorSpace = T.SRGBColorSpace
  return renderer
}

const hdr = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true }
export class Stage {
  readonly renderer: T.WebGPURenderer
  readonly behind = screenCopy()
  readonly scene = new T.Scene()
  readonly light = new Lighting()
  readonly sunlight = new Sunlight()
  readonly grain = pavement()
  readonly wake = new Wake()
  readonly puddles = new T.DataTexture(this.wake.data, tiles, tiles, T.RGBAFormat, T.FloatType)
  readonly camera = new T.PerspectiveCamera(44, 1, 0.075, 1250)
  readonly mirror = new T.PerspectiveCamera(44, 1, 0.075, 1250)
  readonly rear = new T.PerspectiveCamera(24, 3.56, 0.08, 1250)
  readonly backfaces = new T.RenderTarget(2, 2, hdr)
  private exitView = new T.PerspectiveCamera()
  readonly reflection = new T.RenderTarget(2, 2, hdr)
  readonly probe = new T.CubeRenderTarget(256, hdr)
  private cube = new T.CubeCamera(0.15, 1250, this.probe)
  private pipeline: T.RenderPipeline
  private readonly sceneTarget: T.RenderTarget
  private face = 0
  private lastProbe = -999
  private temp = new T.Vector3()
  private sky: T.Mesh
  private lastView = new T.Matrix4()
  private inverseClip = uniform(new T.Matrix4())
  private reproject = uniform(new T.Matrix4())
  private lens = uniform(new T.Vector4())
  private lastFrame = -1
  private solarDisc = uniform(new T.Vector3())
  private cachedSun = new T.Vector3()
  private shadowTime = -1
  motionBlur = true
  dirty = true
  scale = 1
  probeHeight = 0
  planar = true
  set panoramic(value: boolean) {
    const far = value ? 4400 : 1250
    if (this.camera.far === far) return
    this.camera.far = far
    this.camera.updateProjectionMatrix()
  }
  constructor(renderer: T.WebGPURenderer) {
    this.renderer = renderer
    this.puddles.needsUpdate = true
    this.camera.layers.enable(ACTORS)
    this.camera.layers.enable(GROUND)
    this.camera.layers.enable(FX)
    this.camera.layers.enable(POWERS)
    this.camera.layers.enable(DETAILS)
    this.camera.layers.enable(GROVES)
    this.mirror.layers.enable(ACTORS)
    this.mirror.layers.enable(DETAILS)
    this.mirror.layers.enable(GROVES)
    this.cube.layers.set(CITY)
    this.cube.layers.enable(PROBE)
    const vol = texture3D(cloudNoise())
    const backdrop = material(
      'Cloud sea',
      shader(
        skyCode,
        positionWorld,
        cameraPosition,
        this.light.sun,
        this.light.weather,
        this.light.night,
        vol,
        sampler(vol),
      ),
    )
    backdrop.side = T.BackSide
    backdrop.depthWrite = false
    this.sky = new T.Mesh(new T.SphereGeometry(1160, 24, 16), backdrop)
    this.sky.frustumCulled = false
    this.sky.renderOrder = 1000
    this.scene.add(this.sky)
    const view = pass(this.scene, this.camera, { samples: 4 })
    this.sceneTarget = view.renderTarget
    const color = view.getTextureNode('output')
    // A bad texel can spread through every bloom mip. Reject negative
    // and non-finite channels before filtering and leave headroom above
    // the sun and brake lamps. The main image keeps its full HDR range.
    const highlights = shader(
      `fn highlights(c:vec4f) -> vec4f {
        let positiveFinite=bitcast<vec4u>(c)<vec4u(0x7f800000u);
        return select(vec4f(0.),min(c,vec4f(32.)),positiveFinite);
      }`,
      color,
    )
    const glow = bloom(highlights as T.Node<'vec4'>, 0.265, 0.39, 0.85)
    glow.setResolutionScale(0.5)
    const grade = shader(
      gradeCode + glassCode + drops + common,
      color,
      sampler(color),
      view.getTextureNode('depth').x,
      glow,
      screenUV,
      this.light.tone,
      this.inverseClip,
      this.reproject,
      this.lens,
      this.light.player,
      this.light.rival,
      this.light.sun,
      this.light.weather,
      this.light.night,
      ...this.sunlight.nodes,
      this.light.wipe,
      this.light.blades,
      this.light.syrup,
      this.light.spill,
      this.solarDisc,
      this.light.heights,
    )
    this.pipeline = new T.RenderPipeline(renderer, grade)
    this.resize()
  }

  // The shader cache key includes HDR format and multisampling. Use
  // the main pass target to prepare effects while the menu is open.
  precompile(group: T.Group) {
    const previous = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(this.sceneTarget)
    const ready = this.renderer.compileAsync(group, this.camera, this.scene)
    this.renderer.setRenderTarget(previous)
    return ready
  }
  private localSky() {
    this.sky.position.copy(this.camera.position)
    this.sky.scale.setScalar(1)
  }

  // Aim both lenses before the street scene is culled for this frame.
  aimRear(inside: boolean) {
    const { camera, rear } = this
    rear.visible = inside
    if (!inside) return
    // The rear pass runs before render(). The previous sky can be too
    // far after a camera cut or still sized for the Alpine panorama.
    this.localSky()
    rear.position.copy(camera.position)
    rear.quaternion.copy(camera.quaternion)
    rear.rotateY(Math.PI)
    rear.rotateX(-0.091)
    rear.updateMatrixWorld()
  }

  bake() {
    this.cachedSun.copy(this.light.sun.value)
    this.shadowTime = this.light.weather.value.x
    this.sky.visible = false
    this.sunlight.bake(this.renderer, this.scene, this.light.sun.value)
    this.sky.visible = true
  }

  resize(scale = this.scale) {
    const c = this.renderer.domElement
    const w = Math.max(1, c.clientWidth),
      h = Math.max(1, c.clientHeight)
    this.scale = scale
    this.dirty = true
    const dpr = Math.min(2, window.devicePixelRatio, Math.sqrt(2_300_000 / (w * h))) * scale
    this.renderer.setDrawingBufferSize(w, h, dpr)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.backfaces.setSize(Math.ceil(w * dpr * 0.76), Math.ceil(h * dpr * 0.76))
    this.reflection.setSize(Math.ceil(w * dpr * 0.55), Math.ceil(h * dpr * 0.55))
  }

  // Draw one cube face at a time while driving, all six on a cut. The probe
  // lives on a separate layer from materials which sample it.
  private updateProbe(time: number, force: boolean) {
    const { cube, renderer, light, scene } = this
    const { x, y: z } = light.player.value
    if (force || this.lastProbe < 0 || Math.hypot(x - cube.position.x, z - cube.position.z) > 18) {
      cube.position.set(x, this.probeHeight + 1.13, z)
      cube.update(renderer, scene)
      this.lastProbe = time
      this.face = 0
      return
    }
    if (this.face === 0) {
      if (
        Math.hypot(x - cube.position.x, z - cube.position.z, this.probeHeight + 1.13 - cube.position.y) <
          0.78 &&
        time - this.lastProbe < 1.3
      )
        return
      this.lastProbe = time
      cube.position.set(x, this.probeHeight + 1.13, z)
      cube.updateMatrixWorld()
    }
    renderer.setRenderTarget(this.probe, this.face)
    renderer.render(scene, cube.children[this.face] as T.PerspectiveCamera)
    this.face = (this.face + 1) % 6
  }

  render(force = false) {
    if (this.wake.dirty) {
      this.puddles.needsUpdate = true
      this.wake.dirty = false
    }
    const { camera, renderer } = this
    camera.coordinateSystem = T.WebGPUCoordinateSystem
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const time = this.light.weather.value.x,
      dt = time - this.lastFrame
    const sun = this.light.sun.value
    if (
      (time - this.shadowTime > 0.119 || force || time < this.shadowTime) &&
      sun.distanceToSquared(this.cachedSun) > 0.000018
    )
      this.bake()
    const solar = this.solarDisc.value.copy(sun).multiplyScalar(700).add(camera.position)
    solar.applyMatrix4(camera.matrixWorldInverse)
    if (solar.z > -1) solar.set(0, 0, 0)
    else {
      solar.applyMatrix4(camera.projectionMatrix)
      const fade = Math.max(Math.abs(solar.x), Math.abs(solar.y))
      solar.set(0.5 + 0.5 * solar.x, 0.5 - 0.5 * solar.y, Math.min(1, Math.max(0, (1.01 - fade) * 12)))
    }
    const inverse = this.inverseClip.value
    inverse.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    this.reproject.value.multiplyMatrices(this.lastView, inverse)
    this.lastView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const exposure =
      this.motionBlur && this.lastFrame >= 0 && dt > 0 && dt < 0.076 && !force
        ? Math.min(0.74, 0.0071 / dt) *
          Math.min(1, Math.max(0, (Math.abs(this.light.motion.value.w) - 12) / 19))
        : 0
    this.lens.value.set(camera.position.x, camera.position.y, camera.position.z, exposure)
    this.lastFrame = time
    this.localSky()
    this.updateProbe(this.light.weather.value.x, force)
    // Back depth and exit normals of the deformed shell, including the
    // view offset used for the finish camera. No road, tyres or trim.
    this.exitView.copy(camera, false)
    this.exitView.layers.set(EXIT)
    renderer.setRenderTarget(this.backfaces)
    renderer.render(this.scene, this.exitView)
    if (this.planar) this.reflect()
    this.sky.scale.setScalar(camera.far > 1250 ? 3.7 : 1)
    renderer.setRenderTarget(null)
    this.pipeline.render()
    this.dirty = false
  }
  private reflect() {
    const { camera, mirror, renderer, reflection } = this
    // Reflect eye, direction and roll about y=0. Raising the reflected up
    // vector restores handedness. Pavement projection undoes the Y flip.
    mirror.position.copy(camera.position)
    mirror.position.y *= -1
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(-1)
    mirror.up.y *= -1
    camera.getWorldDirection(this.temp)
    this.temp.y *= -1
    mirror.lookAt(this.temp.add(mirror.position))
    mirror.aspect = camera.aspect
    mirror.fov = camera.fov
    if (camera.view?.enabled) {
      const { fullWidth, fullHeight, offsetX, offsetY, width, height } = camera.view
      mirror.setViewOffset(fullWidth, fullHeight, offsetX, -offsetY, width, height)
    } else if (mirror.view?.enabled) mirror.clearViewOffset()
    else mirror.updateProjectionMatrix()
    renderer.setRenderTarget(reflection)
    renderer.render(this.scene, mirror)
  }
}

// Independent framebuffer storage for the reflected and main view, even after
// resizes. Three's default clone shares the size data between render targets.
function screenCopy() {
  const node = viewportTexture()
  const targets = new WeakMap<object, T.FramebufferTexture>()
  node.getTextureForReference = function (ref) {
    const key = ref || node
    let tex = targets.get(key)
    if (!tex) {
      tex = new T.FramebufferTexture(1, 1)
      tex.minFilter = tex.magFilter = T.LinearFilter
      targets.set(key, tex)
    }
    return tex
  }
  return node
}
