import * as T from 'three/webgpu'
import { attribute, texture } from 'three/tsl'
import { random, clamp, mix, smooth } from '../game/math.ts'
import { cloudLife } from '../game/powers.ts'
import type { Game } from '../game/game.ts'
import type { Stage } from './stage.ts'
import { DynamicMesh } from './mesh.ts'
import { POWERS, material, shader } from './gpu.ts'

// Precompute the density and light variation once. Each cloud spins and
// expands independently, without an octave loop per overdrawn pixel.
function densityMap() {
  const side = 128
  const rng = random(743)
  const data = new Uint8Array(side * side * 4)
  const lattice = Float32Array.from({ length: side * side }, () => rng())
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const u = smooth(x - i),
      v = smooth(y - j)
    const s = i + j * side
    return mix(mix(lattice[s], lattice[s + 1], u), mix(lattice[s + side], lattice[s + side + 1], u), v)
  }
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const u = x / side,
        v = y / side,
        i = (x + y * side) * 4
      let n = 0
      for (let k = 1; k <= 16; k *= 2) n += (noise(6 * u * k, 6 * v * k) * 0.52) / k
      const d = 2 * Math.hypot(u - 0.5, v - 0.5)
      data[i] = 255 * smooth((0.89 - d + (n - 0.46) * 0.54) / 0.55) * smooth((1 - d) * 7)
      data[i + 1] = 255 * clamp(n)
      data[i + 3] = 255
    }
  const tex = new T.DataTexture(data, side, side)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

const puff = `fn puff(tex:vec4f, fade:vec2f, night:f32) -> vec4f {
  let level=clamp(tex.g*.83+fade.y*.33+.2*(1.-tex.r),0.,1.);
  let light=mix(vec3f(.035,.018,.085),vec3f(.73,.674,.875),level*level);
  return vec4f(light*(1.-.55*night),tex.r*fade.x);
}`

export function makeExhaust(stage: Stage) {
  const mat = material(
    'Smoke exhaust',
    shader(puff, texture(densityMap()), attribute('vapor', 'vec2'), stage.light.night),
  )
  mat.transparent = true
  mat.depthWrite = false
  const capacity = 384
  const opacity = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
  const quad = new T.PlaneGeometry()
  quad.setAttribute('vapor', opacity)
  const mesh = new DynamicMesh(quad, mat, capacity)
  mesh.layers.set(POWERS)
  mesh.renderOrder = 6
  mesh.name = 'Smoke exhaust'
  stage.scene.add(mesh)
  const pose = new T.Object3D()
  const direction = new T.Vector3(),
    offset = new T.Vector3()
  const facingCamera = new T.Quaternion()
  const add = (size: number, strength: number, shade: number, angle: number) => {
    if (mesh.active >= capacity || strength < 0.002) return
    const i = mesh.active++
    opacity.setXY(i, strength, shade)
    pose.scale.set(size, size * 0.92, 1)
    pose.quaternion.copy(facingCamera)
    pose.rotateZ(angle)
    pose.updateMatrix()
    mesh.setMatrixAt(i, pose.matrix)
  }
  return (game: Game, camera: T.PerspectiveCamera) => {
    mesh.active = 0
    if (!game.racing && game.mode !== 'roam') {
      mesh.visible = false
      return
    }
    facingCamera.copy(camera.quaternion)
    camera.getWorldDirection(direction)
    const car = game.viewCar
    const sin = Math.sin(car.heading),
      cos = Math.cos(car.heading)
    const r = car.ride
    const facing = r ? direction.dot(r.forward) : direction.x * sin - direction.z * cos
    // Keep a continuous jet attached to each pipe even at boost speeds,
    // where discrete stamps can otherwise leave several metres of air.
    if (car.smoke && facing > 0) {
      for (const pipe of car.spec.outlets.x)
        for (let j = 0; j < 11; j++) {
          const t = (game.time * 3 + j / 11) % 1
          const phase = pipe * 43 + j * 2.4
          const back = car.spec.half + 0.04 + t * 2.84
          const high = car.spec.outlets.y + t * (0.54 + 0.17 * Math.sin(phase))
          const u = pipe + t * t * Math.cos(phase) * 0.85
          pose.position.set(
            car.x - (r?.forward.x ?? sin) * back + (r?.up.x ?? 0) * high + (r?.right.x ?? cos) * u,
            car.elevation - (r?.forward.y ?? 0) * back + (r?.up.y ?? 1) * high + (r?.right.y ?? 0) * u,
            car.z - (r?.forward.z ?? -cos) * back + (r?.up.z ?? 0) * high + (r?.right.z ?? sin) * u,
          )
          add(0.37 + 2.6 * t, 0.57 * (1 - t), 0.69 + 0.29 * Math.cos(phase), phase + t * 2.1)
        }
    }
    for (const c of game.powers.clouds) {
      const t = c.age,
        f = t / cloudLife
      const phase = c.phase
      const spread = smooth(t * 1.88)
      pose.position.set(
        c.x + (0.42 + 1.4 * spread) * Math.cos(phase),
        c.y + 0.38 + 1.18 * spread + t * (0.53 + 0.62 * Math.sin(phase * 0.27)),
        c.z + (0.257 + 1.21 * spread) * Math.sin(phase),
      )
      const depth = offset.subVectors(pose.position, camera.position).dot(direction)
      if (depth < 0.9 || depth > 180) continue
      const near = smooth((depth - 0.9) / 3.6)
      const own = c.owner === car && facing > 0
      if (own && depth < 9 && t > 0.4) continue
      const size = (1.69 + 7.8 * (1 - Math.exp(-4.9 * t)) + 3.45 * f) * (1 + 0.12 * Math.sin(phase))
      const life = smooth(t / 0.125) * smooth((1 - f) * 2.64) * near
      // Preserve the emitting driver's chase camera as it passes through
      // its own trail. A pursuing driver sees the dense interior instead.
      const strength = own ? 0.093 : 0.92
      add(size, life * strength, 0.39 + 0.39 * Math.cos(phase * 0.32), phase + t * Math.cos(phase) * 0.9)
    }
    mesh.visible = mesh.active > 0
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = opacity.needsUpdate = true
  }
}
