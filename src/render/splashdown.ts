import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  positionWorld,
  sampler,
  screenUV,
  texture,
} from 'three/tsl'
import { gravity, openWater, type WaterEntry } from '../game/harbour.ts'
import { clamp, smooth, TAU } from '../game/math.ts'
import { centre, parcelLimit, samples, Seawater, spacing, wakeDuration } from '../game/seawater.ts'
import type { Game } from '../game/game.ts'
import { MAX_DRIVERS } from '../net/protocol.ts'
import { FX, material, shader } from './gpu.ts'
import { DynamicMesh } from './mesh.ts'
import type { Stage } from './stage.ts'
import swell from './bay.wgsl?raw'
import breaker from './breaker.wgsl?raw'

const beads = `
fn bead(p:vec3f,n:vec3f,eye:vec3f,sun:vec3f,night:f32,sky:texture_cube<f32>,ss:sampler)->vec4f{
  let v=normalize(eye-p);
  let ray=reflect(-v,n);
  let env=min(textureSampleLevel(sky,ss,vec3f(-ray.x,ray.yz),0.).rgb,vec3f(2.));
  let edge=1.-clamp(dot(v,n),0.,1.);
  let sunspot=pow(clamp(dot(ray,sun),0.,1.),17.);
  let shine=.45*env+vec3f(.28,.78,1.13)*(.75+edge-.19*night)+vec3f(2.4,2.16,1.8)*sunspot;
  return vec4f(shine,.56+.38*edge);
}`
function materials(stage: Stage) {
  const { sun, weather, night } = stage.light
  const noise = texture(stage.grain),
    mirror = texture(stage.reflection.texture),
    sky = cubeTexture(stage.probe.texture)
  const state = attribute('spray', 'vec4')
  const surface = material(
    'Harbour waves',
    shader(
      swell,
      positionWorld,
      cameraPosition,
      state,
      screenUV,
      sun,
      weather,
      night,
      noise,
      sampler(noise),
      mirror,
      sampler(mirror),
      sky,
      sampler(sky),
    ),
  )
  const wall = material(
    'Breaking splash',
    shader(
      breaker,
      positionWorld,
      cameraPosition,
      state,
      sun,
      weather,
      night,
      noise,
      sampler(noise),
      sky,
      sampler(sky),
    ),
  )
  const drops = material(
    'Sea spray',
    shader(beads, positionWorld, normalWorld, cameraPosition, sun, night, sky, sampler(sky)),
  )
  for (const m of [surface, wall, drops]) {
    m.transparent = true
    m.depthWrite = false
    m.forceSinglePass = true
  }
  surface.side = wall.side = T.DoubleSide
  return { surface, wall, drops }
}

const up = new T.Vector3(0, 1, 0),
  point = new T.Vector3(),
  v = new T.Vector3(),
  size = new T.Vector3()
const matrix = new T.Matrix4(),
  rotation = new T.Quaternion()
const segments = 112,
  rows = 10,
  span = spacing * (samples - 1)
function sheet(mat: T.Material, columns: number, rows: number) {
  const geom = new T.PlaneGeometry(span, span, columns, rows).rotateX(-Math.PI / 2)
  const pos = geom.getAttribute('position') as T.BufferAttribute
  const data = new T.BufferAttribute(new Float32Array(4 * pos.count), 4)
  pos.setUsage(T.DynamicDrawUsage)
  geom.setAttribute('spray', data.setUsage(T.DynamicDrawUsage))
  return { mesh: new T.Mesh(geom, mat), pos, data }
}

class Patch {
  readonly root = new T.Group()
  readonly sea = new Seawater()
  private readonly shore = new Float32Array(samples * samples)
  private readonly waves: ReturnType<typeof sheet>
  private readonly crown: ReturnType<typeof sheet>
  private readonly spray: DynamicMesh
  born = 0
  constructor(mat: ReturnType<typeof materials>) {
    this.waves = sheet(mat.surface, samples - 1, samples - 1)
    this.crown = sheet(mat.wall, segments, rows)
    this.spray = new DynamicMesh(new T.SphereGeometry(1, 6, 4), mat.drops, parcelLimit)
    // FX is excluded from the reflection and cube probes sampled here.
    for (const [i, mesh] of [this.waves.mesh, this.crown.mesh, this.spray].entries()) {
      mesh.frustumCulled = false
      mesh.layers.set(FX)
      mesh.renderOrder = i + 2
      this.root.add(mesh)
    }
  }
  start(hit: WaterEntry, time: number) {
    this.sea.start(hit)
    this.born = time - hit.elapsed
    this.root.position.set(hit.x, 0, hit.z)
    this.root.visible = true
    for (let i = 0; i < this.shore.length; i++) {
      const x = hit.x + ((i % samples) - centre) * spacing,
        z = hit.z + (Math.floor(i / samples) - centre) * spacing
      this.shore[i] = +openWater(x, z)
    }
  }
  private ripple(age: number) {
    const { height: h, foam } = this.sea
    const { pos, data } = this.waves
    const fade = smooth((wakeDuration - age) / 0.94)
    for (let i = samples + 1; i < h.length - samples - 1; i++) {
      pos.setY(i, 0.022 + Math.max(0, h[i]))
      data.setXYZW(
        i,
        (h[i - 1] - h[i + 1]) / (spacing * 2),
        (h[i - samples] - h[i + samples]) / (spacing * 2),
        foam[i],
        fade * this.shore[i],
      )
    }
    pos.needsUpdate = data.needsUpdate = true
  }
  private crest(age: number) {
    const { mesh, pos, data } = this.crown
    const fade = smooth((1.22 - age) / 0.73) * smooth(age / 0.045)
    mesh.visible = fade > 0
    if (!mesh.visible) return
    // Follow the leading jets under gravity and drag. The base spreads
    // more slowly as the thin upper part of the sheet rolls outwards.
    const drag = 2.6,
      flight = (1 - Math.exp(-drag * age)) / drag
    for (let i = 0; i <= segments; i++) {
      const theta = (TAU * i) / segments
      const jet = this.sea.jet(theta)
      const y = Math.max(0, (jet.vy + gravity / drag) * flight - (gravity * age) / drag)
      for (let j = 0; j <= rows; j++) {
        const k = j * (segments + 1) + i
        const t = j / rows
        const spread = flight * (0.46 + 0.54 * t * t)
        pos.setXYZ(k, jet.x + jet.vx * spread, 0.035 + y * t, jet.z + jet.vz * spread)
        data.setXYZW(k, theta, t, age, fade * smooth(y / 0.48))
      }
    }
    pos.needsUpdate = data.needsUpdate = true
  }
  private droplets() {
    let i = 0
    for (const d of this.sea.drops) {
      point.set(d.x, d.y, d.z)
      v.set(d.vx, d.vy, d.vz)
      size.set(d.r, d.r * (1 + clamp(v.length() * 0.119, 0, 2.6)), d.r)
      rotation.setFromUnitVectors(up, v.normalize())
      this.spray.setMatrixAt(i++, matrix.compose(point, rotation, size))
    }
    this.spray.visible = i > 0
    this.spray.active = i
    this.spray.instanceMatrix.needsUpdate = true
  }
  update(time: number) {
    const age = time - this.born
    if (age < 0 || age >= wakeDuration) {
      this.root.visible = false
      return
    }
    this.sea.advance(age)
    this.ripple(age)
    this.crest(age)
    this.droplets()
  }
}

// One reusable patch per simultaneous entry. Ordinary driving needs
// neither a continuously running harbour simulation nor a water draw.
export class Splashdowns {
  private readonly patches: Patch[] = []
  private readonly scene: T.Scene
  private readonly mat: ReturnType<typeof materials>
  constructor(stage: Stage) {
    this.scene = stage.scene
    this.mat = materials(stage)
  }
  private allocate() {
    const patch = new Patch(this.mat)
    this.patches.push(patch)
    this.scene.add(patch.root)
    return patch
  }
  prepare(stage: Stage) {
    const patch = this.allocate()
    const ready = stage.precompile(patch.root)
    patch.root.visible = false
    return ready
  }
  splash(hit: WaterEntry, time: number) {
    let patch = this.patches.find((p) => !p.root.visible)
    // A hidden tab keeps advancing online physics between redraws.
    // Never allocate an unbounded backlog of expired splashes.
    if (!patch && this.patches.length >= MAX_DRIVERS)
      patch = this.patches.reduce((a, b) => (a.born < b.born ? a : b))
    const active = patch ?? this.allocate()
    active.start(hit, time)
  }
  clear() {
    for (const p of this.patches) p.root.visible = false
  }
  update(game: Game) {
    let available = 0
    for (const p of this.patches) {
      if (p.root.visible) p.update(game.time)
      if (!p.root.visible) available++
    }
    // For simultaneous falls, build at most one extra mesh per frame
    // on the way down, before the water needs all four buffers.
    if (this.patches.length < MAX_DRIVERS && available < game.drivers.length) {
      let falling = 0
      for (const car of game.drivers) {
        const air = car.ride?.air
        if (air && !air.water && air.floor < 0 && !air.bounces) falling++
      }
      if (falling > available) this.allocate().root.visible = false
    }
  }
}
