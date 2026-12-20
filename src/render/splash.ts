import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  normalWorld,
  normalView,
  positionWorld,
  sampler,
  screenUV,
} from 'three/tsl'
import type { Stage } from './stage.ts'
import type { Car } from '../game/physics.ts'
import { surface } from '../game/map.ts'
import { clamp, random } from '../game/math.ts'
import { ACTORS, material, shader } from './gpu.ts'
import { DynamicMesh } from './mesh.ts'

const glisten = `fn drop(p:vec3f,eye:vec3f,normal:vec3f,vn:vec3f,dye:vec4f,
  screen:vec2f,behind:texture_2d<f32>,s:sampler)->vec4f{
  let n=normalize(normal);
  let v=normalize(eye-p);
  let r=reflect(-v,n);
  let nv=max(0.,dot(n,v));
  let rim=pow(1.-nv,2.);
  let path=nv*2.*dye.w/max(1.,distance(p,eye));
  let offset=vn.xy*vec2f(-.57,.87)*path;
  let bg=textureSampleLevel(behind,s,screen+offset,0.).rgb;
  let spot=pow(max(0.,dot(r,normalize(vec3f(-.638,.79,.46)))),13.);
  let color=dye.rgb*(.69+.29*n.y)+bg*sqrt(dye.rgb)*.56;
  return vec4f(color+sqrt(dye.rgb)*rim*.87+vec3f(spot*2.+rim*.27),.974);
}`

type Bead = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  size: number
  life: number
  dye: T.Color
}
const capacity = 120
const up = new T.Vector3(0, 1, 0)
export class Splash {
  private drops: Bead[] = []
  private tint = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  private beads: DynamicMesh
  private pose = new T.Object3D()
  private direction = new T.Vector3()
  private rng = random(2902)
  constructor(stage: Stage) {
    const geo = new T.SphereGeometry(1, 12, 8)
    geo.setAttribute('syrup', this.tint)
    const mat = material(
      'Splash',
      shader(
        glisten,
        positionWorld,
        cameraPosition,
        normalWorld,
        normalView,
        attribute('syrup', 'vec4'),
        screenUV,
        stage.behind,
        sampler(stage.behind),
      ),
    )
    mat.transparent = true
    this.beads = new DynamicMesh(geo, mat, capacity)
    this.beads.active = 0
    this.beads.layers.set(ACTORS)
    this.beads.renderOrder = -8
    stage.scene.add(this.beads)
  }
  splash(car: Car, tone?: T.Color) {
    const { x, z, nx, nz, speed } = car.contact
    const paint = new T.Color(car.spec.paint)
    const intensity = clamp(speed / 19, 0.44, 1.32)
    for (let i = 0; i < Math.floor(13 + intensity * 14); i++) {
      const fraction = this.rng()
      const size = 0.027 + 0.113 * fraction * fraction
      const side = (this.rng() - 0.5) * (6.33 + 6.2 * intensity)
      const away = (this.rng() * 5.31 - 1.29) * intensity
      const carry = 0.14 + this.rng() * 0.22
      this.drops.push({
        x: x - nz * side * 0.058,
        z: z + nx * side * 0.058,
        y: car.elevation + 0.56 + this.rng() * 0.34,
        size,
        vx: car.vx * carry + nx * away - nz * side,
        vy: 1.79 + this.rng() * (3.6 + 2.3 * intensity),
        vz: car.vz * carry + nz * away + nx * side,
        life: 0.71 + this.rng() * 0.66,
        dye: tone && i % 3 !== 0 ? tone : paint,
      })
    }
    if (this.drops.length > capacity) this.drops.splice(0, this.drops.length - capacity)
  }
  clear() {
    this.drops.length = 0
  }
  update(dt: number) {
    this.beads.active = 0
    const { pose, direction } = this
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]
      d.life -= dt
      if (d.life < 0) {
        this.drops.splice(i, 1)
        continue
      }
      const size = d.size * clamp(d.life / 0.428)
      d.vy -= 16.3 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.z += d.vz * dt
      const floor = surface(d.x, d.z) + size
      if (d.y < floor) {
        d.y = floor
        d.vy *= -0.571
        d.vx *= 0.826
        d.vz *= 0.826
      }
      const f = 1 + clamp(direction.set(d.vx, d.vy, d.vz).length() * 0.062)
      pose.position.set(d.x, d.y, d.z)
      pose.quaternion.setFromUnitVectors(up, direction.normalize())
      pose.scale.set(size / Math.sqrt(f), size * f, size / Math.sqrt(f))
      pose.updateMatrix()
      const j = this.beads.active++
      this.beads.setMatrixAt(j, pose.matrix)
      this.tint.setXYZW(j, d.dye.r, d.dye.g, d.dye.b, size)
    }
    if (this.beads.active) this.beads.instanceMatrix.needsUpdate = this.tint.needsUpdate = true
  }
}
