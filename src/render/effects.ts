import { DynamicMesh } from './mesh.ts'
import * as T from 'three/webgpu'
import { attribute, cameraPosition, positionGeometry, positionWorld, uniform, uv } from 'three/tsl'
import type { Stage } from './stage.ts'
import type { Game } from '../game/game.ts'
import { FX, material, shader } from './gpu.ts'
import { random, clamp, smooth } from '../game/math.ts'
import rain from './rain.wgsl?raw'
import { Splash } from './splash.ts'
import { TyreSplash } from './tyre-splash.ts'
import { Splashdowns } from './splashdown.ts'
import { snowLine } from '../game/snow.ts'
import { onTrack } from '../game/skyway.ts'
import { chamfer, roadYaw } from '../game/ride.ts'

const streak = `fn streak(p:vec3f,eye:vec3f,tex:vec2f,w:vec4f,snow:f32)->vec4f{
  let a=sin(tex.y*3.14159)*(.14+.23*w.y);
  let flake=.78*(1.-smoothstep(.14,.49,length(tex-.5)));
  return vec4f(.723+snow*.42,.835+snow*.43,1.29,mix(a,flake,snow)*smoothstep(.9,3.5,distance(p,eye)));
}`
const vapor = `fn mistParticle(tex:vec2f,rgba:vec4f)->vec4f{
  let q=tex-.5;
  let alpha=(1.-smoothstep(.0,.247,dot(q,q)))*(.84+.16*sin(tex.x*23.)*cos(tex.y*19.));
  return vec4f(rgba.rgb,alpha*rgba.a);
}`
const tire = `fn mark(tex:vec2f,fade:f32,p:vec3f)->vec4f{
  if(fade<0.) {
    let clod=sin(31.*p.x+12.*p.z)*cos(17.*p.x-29.*p.z);
    let edge=1.-smoothstep(.26,.49,abs(tex.x-.5)+clod*.084);
    return vec4f(vec3f(.104,.038,.012)*(.84+.32*clod),edge*(-fade)*(.82+.18*clod));
  }
  let a=(1.-smoothstep(.311,.5,abs(tex.x-.5)))*fade;
  return vec4f(.006,.004,.016,a*(.81+.19*sin(tex.x*37.)));
}`

type Puff = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  max: number
  size: number
  kind: number
}
type TreadMark = { matrix: T.Matrix4; age: number; opacity: number }
const capacity = 1584
export class Effects {
  jelly: Splash
  readonly sea: Splashdowns
  private sheets: TyreSplash
  rain: T.Mesh
  private snow = uniform(0)
  spray: DynamicMesh
  skids: DynamicMesh
  private color = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  private fade = new T.InstancedBufferAttribute(new Float32Array(660), 1)
  private puffs: Puff[] = []
  private marks: TreadMark[] = []
  private pose = new T.Object3D()
  private rng = random(1902)
  private last = 0
  constructor(stage: Stage) {
    this.jelly = new Splash(stage)
    this.sea = new Splashdowns(stage)
    this.sheets = new TyreSplash(stage)
    const { light } = stage
    const m = material(
      'Rain and snow',
      shader(streak, positionWorld, cameraPosition, uv(), light.weather, this.snow),
    )
    m.positionNode = shader(
      rain,
      positionGeometry,
      cameraPosition,
      light.weather,
      light.player,
      light.motion,
      attribute('seed', 'vec4'),
      uv(),
      this.snow,
    )
    m.transparent = true
    m.depthWrite = false
    m.forceSinglePass = true
    m.side = T.DoubleSide
    const g = new T.BufferGeometry(),
      count = 13800
    const pos = new Float32Array(12 * count),
      tex = new Float32Array(count * 8),
      seeds = new Float32Array(16 * count)
    const index = new Uint16Array(6 * count)
    for (let i = 0; i < count; i++) {
      const seed = [this.rng(), this.rng(), this.rng(), i / count]
      for (let j = 0; j < 4; j++) seeds.set(seed, i * 16 + 4 * j)
      tex.set([0, 0, 0, 1, 1, 1, 1, 0], 8 * i)
      const p = i * 4
      index.set([p, p + 1, p + 2, p, p + 2, p + 3], 6 * i)
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('seed', new T.BufferAttribute(seeds, 4))
    g.setAttribute('uv', new T.BufferAttribute(tex, 2))
    g.setIndex(new T.BufferAttribute(index, 1))
    this.rain = new T.Mesh(g, m)
    this.rain.frustumCulled = false
    this.rain.renderOrder = 12
    this.rain.layers.set(FX)
    stage.scene.add(this.rain)
    const mist = material('Wheel mist', shader(vapor, uv(), attribute('cloud', 'vec4')))
    mist.transparent = true
    mist.depthWrite = false
    const quad = new T.PlaneGeometry(1, 1)
    quad.setAttribute('cloud', this.color)
    this.spray = new DynamicMesh(quad, mist, capacity)
    this.spray.frustumCulled = false
    this.spray.layers.set(FX)
    this.spray.renderOrder = 2
    stage.scene.add(this.spray)
    const rubber = material(
      'Rubber trails',
      shader(tire, uv(), attribute('opacityTrack', 'float'), positionWorld),
    )
    rubber.transparent = true
    rubber.depthWrite = false
    const tread = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    tread.setAttribute('opacityTrack', this.fade)
    this.skids = new DynamicMesh(tread, rubber, 660)
    this.skids.frustumCulled = false
    this.skids.layers.set(FX)
    this.skids.renderOrder = -18
    stage.scene.add(this.skids)
  }
  burst(x: number, z: number, amount: number) {
    for (let i = 0; i < amount; i++) {
      const life = 0.24 + this.rng() * 0.52
      this.puffs.push({
        x,
        z,
        y: 0.7,
        vx: this.rng() * 12 - 6,
        vy: this.rng() * 6 + 2,
        vz: this.rng() * 12 - 6,
        life,
        max: life,
        size: 0.2 + this.rng() * 0.24,
        kind: 2,
      })
    }
  }
  clear() {
    this.marks = []
    this.puffs = []
    this.jelly.clear()
    this.sea.clear()
    this.sheets.clear()
  }
  update(stage: Stage, game: Game) {
    const { weather, viewCar: player } = game
    stage.light.motion.value.set(player.vx, player.vz, player.slip, player.speed)
    const snow = (this.snow.value = player.ride?.track.alpine ? snowLine(player.elevation) : 0)
    const flakes = weather.enabled && weather.climate === 0 ? 0.162 : 0
    const rate = Math.max(flakes * snow, weather.rain * (1 - 0.42 * snow))
    this.rain.visible = rate > 0.004 && game.roof(player) < 0.45
    this.rain.geometry.setDrawRange(0, 6 * Math.ceil(rate * 13800))
    const dt = clamp(game.time - this.last, 0, 0.06)
    this.jelly.update(dt)
    this.sea.update(game)
    stage.wake.tick(dt)
    this.last = game.time
    const pose = this.pose
    if (dt > 0)
      for (const [i, car] of game.drivers.entries()) {
        const ride = car.ride
        if (ride && (ride.air || ride.jump || ride.up.y < 0.68 || ride.tube > 0.8)) continue
        const s = Math.sin(car.heading),
          c = Math.cos(car.heading),
          speed = Math.abs(car.speed)
        if (
          (speed < 5 && car.tyres.spin < 0.03) ||
          Math.abs(car.x - player.x) > 119 ||
          Math.abs(car.z - player.z) > 119
        )
          continue
        for (let axle = 0; axle < 2; axle++) {
          const wheels = axle === 0 ? car.tyres.front : car.tyres.rear
          if (!axle && wheels.spin < 0.02 && weather.water < 0.36 && !ride?.track.rural) continue
          const scrub = Math.max(axle ? car.slip : 0, wheels.spin * 0.54)
          const longitudinal = (axle ? -1 : 1) * car.spec.axle
          for (const side of [-1, 1]) {
            const corner = axle * 2 + (side < 0 ? 0 : 1)
            const x = car.x + side * car.spec.track[axle] * c + s * longitudinal
            const z = car.z + side * car.spec.track[axle] * s - c * longitudinal
            const patch = ride || game.roof(car) > 0.5 ? 0 : stage.wake.disturb(x, z, weather.water, speed)
            const tread = smooth((car.film[corner] - 0.083) / 0.788)
            const pool = Math.max(patch * 0.91, tread)
            const loose = ride?.track.rural ? ride.loose(car, corner) : 0
            if (!axle && wheels.spin < 0.02 && pool <= 0 && loose <= 0) continue
            const surge = pool * clamp((speed - 2) / 20)
            const spray =
              tread * clamp((speed - 3) / 26 + wheels.spin * 0.51) * (axle ? 1 : 0.58) + surge * 0.72
            // The tyre patch moves a noticeable distance between two frames.
            // Distribute emission along that segment for a continuous rooster tail.
            const drops = Math.floor(spray * dt * 682 + this.rng())
            const ground =
              0.046 +
              (ride
                ? ride.height + ride.forward.y * longitudinal + ride.right.y * side * car.spec.track[axle]
                : car.wheelY[corner])
            if (loose > 0.03) {
              const snow = ride!.track.alpine
              const strength = loose * clamp((speed - 3) / 30) * (axle ? 1 : 0.48)
              const count = Math.floor(strength * dt * (snow ? 205 : 182) + this.rng())
              for (let j = 0; j < count; j++) {
                const ago = dt * this.rng(),
                  life = 0.26 + this.rng() * 0.48
                const outward = side * (1 + this.rng() * 3.9)
                const chunk = this.rng() < 0.56
                const carry = this.rng() * 0.21
                this.puffs.push({
                  x: x - car.vx * ago,
                  z: z - car.vz * ago,
                  y: ground + 0.13 - ride!.vy * ago,
                  vx: carry * car.vx + c * outward - 3 * s,
                  vz: carry * car.vz + s * outward + 3 * c,
                  vy: 1.15 + this.rng() * (2.4 + strength * 2.1) + ride!.vy * carry,
                  life,
                  max: life,
                  size: chunk ? 0.054 + this.rng() * 0.152 : 0.455 + this.rng() * 0.72,
                  kind: snow ? (chunk ? 7 : 8) : chunk ? 5 : 6,
                })
              }
            }
            this.sheets.emit(
              corner + i * 4,
              car,
              game.time,
              dt,
              x,
              ground,
              z,
              c * side,
              s * side,
              surge * (axle ? 1 : 0.84),
            )
            for (let j = 0; j < drops; j++) {
              const ago = dt * this.rng()
              const foam = surge > 0.13 && this.rng() < 0.32
              const throwSpeed = foam ? 0.4 + this.rng() * 0.52 : this.rng()
              const w = side * (throwSpeed * (3.1 + 6.2 * surge) + 0.34 + 1.45 * surge)
              const life = foam ? 0.168 + this.rng() * 0.178 : 0.183 + this.rng() * 0.26
              const velocity = 0.29 + this.rng() * 0.24
              this.puffs.push({
                x: x - car.vx * ago - s * 0.242,
                z: z - car.vz * ago + c * 0.242,
                y: ground - (ride?.vy ?? 0) * ago,
                vx: car.vx * velocity + c * w - s * wheels.slip,
                vy:
                  0.64 +
                  this.rng() * (1.17 + spray * 1.76) +
                  throwSpeed * surge * 2.48 +
                  (ride?.vy ?? 0) * velocity,
                vz: car.vz * velocity + s * w + c * wheels.slip,
                life,
                max: life,
                size: foam ? 0.08 + this.rng() * 0.22 : 0.013 + this.rng() * (0.019 + 0.034 * surge),
                kind: foam ? 4 : 3,
              })
            }
            const num = Math.floor((spray * 1.21 + scrub * 3.54) * dt * 55 + this.rng())
            for (let j = 0; j < num; j++) {
              const life = 0.275 + this.rng() * 0.318
              const w = this.rng() * 3.61 + 0.391
              const ago = dt * this.rng()
              this.puffs.push({
                x: x - car.vx * ago,
                z: z - car.vz * ago,
                y: ground + 0.071,
                vx: car.vx * 0.29 + c * side * w,
                vy: this.rng() * 2.74 + 1.26,
                vz: car.vz * 0.29 + s * side * w,
                life,
                max: life,
                size: 0.377 + this.rng() * 0.683,
                kind: scrub > 0.39 && this.rng() > 0.263 + car.film[corner] * 0.694 ? 1 : 0,
              })
            }
            if (!ride && scrub > 0.26 && car.height < 0.079) {
              const size = Math.hypot(car.vx, car.vz) * dt + 0.06
              pose.rotation.set(0, Math.atan2(-car.vx, -car.vz), 0)
              pose.position.set(x - car.vx * dt * 0.5, 0.023, z - car.vz * dt * 0.5)
              pose.scale.set(0.316, 1, size)
              pose.updateMatrix()
              this.marks.push({ matrix: pose.matrix.clone(), age: 0, opacity: 0.594 })
            } else if (ride?.track.country && axle && loose > 0.04 && speed > 2) {
              // Reuse the skid pass. The raised lip and the gradient are
              // high enough to hide a horizontal mark in the verge.
              const half = side * car.spec.track[axle]
              const u =
                ride.u + half * Math.cos(ride.yaw) + longitudinal * Math.sin(ride.yaw) - ride.du * dt * 0.5
              const span = (ride.v * dt) / clamp(1 - ride.u * ride.point.sideBend, 0.87, 1.13)
              const p = ride.track.at(
                ride.s + longitudinal * Math.cos(ride.yaw) - half * Math.sin(ride.yaw) - span * 0.5,
              )
              const grade = Math.atan((chamfer(u + 0.15) - chamfer(u - 0.15)) / 0.3)
              pose.position.copy(onTrack(p, u, 0.078 + chamfer(u)))
              pose.rotation.set(
                Math.asin(p.forward.y),
                -roadYaw(p) - Math.atan(ride.du / ride.v),
                Math.asin(p.right.y) + grade,
                'YXZ',
              )
              pose.scale.set(0.41, 1, Math.hypot(ride.v, ride.du) * dt + 0.115)
              pose.updateMatrix()
              this.marks.push({ matrix: pose.matrix.clone(), age: 0, opacity: -0.93 * loose })
            }
          }
        }
      }
    this.sheets.draw(game.time)
    if (this.puffs.length > capacity) this.puffs.splice(0, this.puffs.length - capacity)
    if (this.marks.length > 660) this.marks.splice(0, this.marks.length - 660)
    this.spray.active = 0
    for (let j = this.puffs.length - 1; j >= 0; j--) {
      const p = this.puffs[j]
      p.life -= dt
      if (p.life <= 0) {
        this.puffs.splice(j, 1)
        continue
      }
      p.x += p.vx * dt
      p.z += p.vz * dt
      p.y += p.vy * dt
      p.vy -= dt * (p.kind >= 3 ? 9.81 : p.kind === 2 ? 14 : 4)
      const f = p.life / p.max
      const s =
        p.size * (p.kind === 3 || p.kind === 5 || p.kind === 7 ? 1 : p.kind === 2 ? f : 0.67 + 2.1 * (1 - f))
      pose.position.set(p.x, p.y, p.z)
      pose.quaternion.copy(stage.camera.quaternion)
      pose.scale.set(s, p.kind === 3 ? s * 1.61 : s, s)
      pose.updateMatrix()
      const i = this.spray.active++
      this.spray.setMatrixAt(i, pose.matrix)
      if (p.kind === 8) this.color.setXYZW(i, 0.73, 0.85, 1.23, f * 0.39)
      else if (p.kind === 7) this.color.setXYZW(i, 0.98, 1.13, 1.43, Math.sqrt(f))
      else if (p.kind === 6) this.color.setXYZW(i, 0.38, 0.174, 0.053, f * 0.47)
      else if (p.kind === 5) this.color.setXYZW(i, 0.094, 0.041, 0.037, Math.sqrt(f))
      else if (p.kind === 4) this.color.setXYZW(i, 0.86, 1.08, 1.45, f * 0.24)
      else if (p.kind === 3) this.color.setXYZW(i, 1.017, 1.332, 1.86, Math.sqrt(f) * 0.82)
      else if (p.kind === 2) this.color.setXYZW(i, 3.1, 1.284, 1.213, f)
      else if (p.kind === 1) this.color.setXYZW(i, 0.663, 0.503, 0.777, f * 0.151)
      else this.color.setXYZW(i, 0.397, 0.437, 0.676, f * 0.173)
    }
    this.spray.instanceMatrix.needsUpdate = true
    this.color.needsUpdate = true
    this.skids.active = 0
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mark = this.marks[i]
      mark.age += dt
      if (mark.age > 12) {
        this.marks.splice(i, 1)
        continue
      }
      this.fade.setX(this.skids.active, mark.opacity * (1 - mark.age / 12))
      this.skids.setMatrixAt(this.skids.active++, mark.matrix)
    }
    this.skids.instanceMatrix.needsUpdate = true
    this.fade.needsUpdate = true
  }
}
