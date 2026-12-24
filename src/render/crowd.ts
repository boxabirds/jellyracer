import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  normalView,
  positionGeometry,
  positionLocal,
  positionWorld,
  sampler,
  screenUV,
} from 'three/tsl'
import { smooth } from '../game/math.ts'
import type { Crowd, Person } from '../game/crowd.ts'
import type { Stage } from './stage.ts'
import { DynamicMesh, Batch, sculta, type Palette } from './mesh.ts'
import { District } from './district.ts'
import { ACTORS, material, shader } from './gpu.ts'
import common from './common.wgsl?raw'
import { mallLight } from './mall-light.ts'
import resident from './resident.wgsl?raw'
export const wardrobe = [
  '#08f4df',
  '#ff63a3',
  '#ffc238',
  '#9b69ff',
  '#48d4ff',
  '#ff8044',
  '#abfc67',
  '#ff88ee',
].map((c) => new T.Color(c))
export const cast = ['nori', 'ume', 'soda', 'mizu', 'yoru', 'momo']
const palette: Palette = {
  belly: ['white', 1],
  foot: ['#e5d5f6', 2],
  paw: ['white', 3],
  ink: ['#1d1042', 7],
  eye: ['#230d37', 7],
  iris: ['#7654c3', 0],
  white: ['#fffefa', 6],
  shine: ['#f4fcff', 6],
  blush: ['#fe548a', 0],
  hair: ['#7541bf', 4],
  gold: ['#ffd361', 4],
  band: ['#fb3975', 4],
  tongue: ['#fe98ad', 4],
  cream: ['#fff4cc', 4],
  leaf: ['#48ff9d', 4],
}
const walk = `fn walk(p:vec3f,base:vec3f,dye:vec4f,stride:vec4f,expression:vec4f) -> vec3f {
  let t=stride.z*sign(base.x);
  let foot=dye.w>1.5 && dye.w<2.5;
  let paw=dye.w>2.5 && dye.w<3.5;
  let swing=select(select(0.,-.184,paw),.226,foot);
  let wave=select(0.,expression.y,base.x>0.);
  let lift=select(select(0.,wave+expression.z*.25,paw),max(0.,t)*.156-.032,foot);
  let eye=base.z>.516 && abs(base.x)>.1 && abs(base.x)<.375 && base.y>.526 && base.y<.963 &&
    (dye.w>5.5 || (dye.w<.1 && dye.z>dye.x));
  let blink=select(0.,(.752-base.y-.171*abs(abs(base.x)-.223))*expression.x,eye);
  let tip=smoothstep(1.09,1.61,base.y);
  let bounce=swing*t+tip*expression.w;
  return p+vec3f(bounce*stride.x,lift+blink,bounce*stride.y)*stride.w;
}`
const shadow = `fn softShadow(p:vec3f) -> vec4f {
  return vec4f(.034,.008,.072,.54*(1.-smoothstep(.14,1.,length(p.xz))));
}`
const capacity = 120
type Pose = Pick<
  Person,
  | 'kind'
  | 'tone'
  | 'scale'
  | 'x'
  | 'y'
  | 'z'
  | 'yaw'
  | 'lean'
  | 'phase'
  | 'stride'
  | 'compression'
  | 'cooldown'
>
// Island spectators use the same poses, faces, refraction and batching as
// the main street cast, but stand on elevated platforms outside the course.
export type Visitor = Pose & { ground: number; tilt: number; cheer: boolean; crew?: 'driver' | 'worker' }

function workwear() {
  const d = new District()
  const yellow = 0xffac22
  d.ball(0, 1.314, 0, 0.54, 0.31, 0.51, yellow, 0)
  d.ball(0, 1.32, 0.159, 0.602, 0.055, 0.55, yellow, 0)
  d.box(0, 1.443, 0.448, 0.267, 0.135, 0.041, 0xffedbb, 0)
  for (const s of [-1, 1]) d.ball(0.604 * s, 0.777, 0.035, 0.105, 0.185, 0.177, 0x271e43, 0)
  d.slab(0, 0.304, 0, 1.347, 0.173, 1.31, 0.635, 0.069, yellow, 0)
  return d.geometry()
}

export async function residents(stage: Stage, visitors: Visitor[]) {
  const { probe, light } = stage
  const env = cubeTexture(probe.texture)
  const tint = attribute('pigment', 'vec4')
  const mat = material(
    'Gummy neighbours',
    shader(
      resident + common + mallLight,
      positionWorld,
      cameraPosition,
      normalWorld,
      normalView,
      tint,
      attribute('syrup', 'vec4'),
      light.sun,
      light.weather,
      light.night,
      screenUV,
      stage.behind,
      sampler(stage.behind),
      env,
      sampler(env),
      light.player,
      light.rival,
    ),
  )
  mat.transparent = true
  mat.positionNode = shader(
    walk,
    positionLocal,
    positionGeometry,
    tint,
    attribute('stride', 'vec4'),
    attribute('expression', 'vec4'),
  )
  const groups = await Promise.all(
    [...cast, 'workwear'].map(async (id) => {
      const geo = id === 'workwear' ? workwear() : new Batch().model(await sculta(id), palette).geometry()
      const stride = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      const expression = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      const syrup = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      geo.setAttribute('stride', stride)
      geo.setAttribute('expression', expression)
      geo.setAttribute('syrup', syrup)
      const mesh = new DynamicMesh(geo, mat, capacity)
      if (id === 'workwear') mesh.name = 'Crew helmets'
      mesh.frustumCulled = false
      mesh.layers.set(ACTORS)
      stage.scene.add(mesh)
      return { mesh, stride, syrup, expression }
    }),
  )
  const shade = material('Soft footprints', shader(shadow, positionGeometry))
  shade.transparent = true
  shade.depthWrite = false
  const shadows = new DynamicMesh(
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    shade,
    capacity * cast.length,
  )
  shadows.frustumCulled = false
  shadows.layers.set(2)
  shadows.renderOrder = -14
  stage.scene.add(shadows)
  const pose = new T.Object3D()
  const forward = new T.Vector3()
  return (crowd: Crowd, garage: boolean) => {
    for (const { mesh } of groups) {
      mesh.active = 0
      mesh.visible = false
    }
    shadows.active = 0
    shadows.visible = false
    // The residents are instanced per species. Cull before batching so
    // characters down side aisles don't enter either camera's draw list.
    const camera = stage.camera
    if (!crowd.active.length && !visitors.length) return
    function draw(p: Pose, ground?: number, tilt = 0, waveToDriver = false, crew?: Visitor['crew']) {
      const g = groups[p.kind]
      const index = g.mesh.active
      if (index >= capacity) return
      const tone = wardrobe[p.tone],
        scale = p.scale
      const h = 1 + p.compression + 0.029 * Math.sin(p.stride * 2)
      const bulge = 1 / Math.sqrt(h)
      pose.position.set(p.x, p.y, p.z)
      pose.rotation.set(-tilt, p.yaw, p.lean, 'YXZ')
      pose.scale.set(scale * bulge, scale * h, scale * bulge)
      pose.updateMatrix()
      g.mesh.setMatrixAt(g.mesh.active++, pose.matrix)
      const eye = stage.camera.position
      const separation = Math.hypot(eye.x - p.x, eye.z - p.z, eye.y - p.y - 0.8 * scale)
      const opacity =
        crew === 'worker'
          ? smooth((separation - 0.84) / 1.2)
          : crew === 'driver'
            ? smooth((separation - 1.18) / 3.8)
            : smooth((separation - 2.45) / 1.61)
      g.syrup.setXYZW(index, tone.r, tone.g, tone.b, opacity)
      g.stride.setXYZW(index, Math.sin(p.yaw), Math.cos(p.yaw), Math.sin(p.stride), scale)
      const surprise = smooth((p.cooldown - 0.424) / 0.158)
      const wink = Math.abs(((crowd.time + p.phase) % (2.86 + p.scale * 0.9)) - 0.33)
      const blink = Math.max(surprise, smooth(1 - wink / 0.109))
      const wave =
        waveToDriver || (garage && separation < 30)
          ? smooth(0.21 + Math.sin(crowd.time * 1.627 + p.phase)) *
            (0.26 + 0.118 * Math.sin(crowd.time * 10.7))
          : 0
      g.expression.setXYZW(
        index,
        blink * h * 0.914,
        wave,
        surprise,
        0.063 * Math.sin(p.stride * 2 + 0.72) + 0.323 * p.compression,
      )
      // Use the exact same squash, tip motion and near-lens fade for
      // workwear, including while a crew member is tumbling in mid-air.
      if (crew) {
        const kit = groups[cast.length]
        const k = kit.mesh.active++
        kit.mesh.setMatrixAt(k, pose.matrix)
        kit.stride.copyAt(k, g.stride, index)
        kit.expression.copyAt(k, g.expression, index)
        kit.syrup.copyAt(k, g.syrup, index)
      }
      if (ground === undefined) return
      const size = 0.91 * scale * (1 + Math.min(1, (p.y - ground) * 0.13))
      pose.matrix.makeScale(size, 1, size).setPosition(p.x, ground, p.z)
      shadows.setMatrixAt(shadows.active++, pose.matrix)
    }
    camera.getWorldDirection(forward)
    const horizontal = Math.hypot(forward.x, forward.z)
    const cosHalf = Math.cos(Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.16)
    if (camera.position.y <= 155)
      for (const p of crowd.active) {
        if (!garage && horizontal > 0.91 && !camera.view?.enabled) {
          const dx = p.x - camera.position.x,
            dz = p.z - camera.position.z
          const along = (dx * forward.x + dz * forward.z) / horizontal
          if (along + 5 < cosHalf * Math.hypot(dx, dz)) continue
        }
        draw(p, p.carrier && !p.bouncing ? undefined : p.y < 0.113 ? 0.026 : 0.134)
      }
    for (const p of visitors) draw(p, p.ground, p.tilt, p.cheer, p.crew)
    for (const { mesh, stride, syrup, expression } of groups) {
      if (!mesh.active) continue
      // Composite near-lens crew over the car as they pass the boom.
      mesh.renderOrder = groups[cast.length].mesh.active ? -9 : -12
      mesh.visible = true
      mesh.instanceMatrix.needsUpdate = true
      expression.needsUpdate = stride.needsUpdate = syrup.needsUpdate = true
    }
    if (shadows.active) shadows.visible = shadows.instanceMatrix.needsUpdate = true
  }
}
