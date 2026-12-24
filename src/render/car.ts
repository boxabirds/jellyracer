import * as T from 'three/webgpu'
import { align } from './aerial.ts'
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  modelWorldMatrix,
  cubeTexture,
  normalWorld,
  normalView,
  positionGeometry,
  positionWorld,
  sampler,
  screenUV,
  texture,
  uniform,
} from 'three/tsl'
import { coatTime, flavours } from '../game/works.ts'
import { hullRadius } from '../game/harbour.ts'
import { cars, type CarSpec } from '../game/cars.ts'
import { random, smooth, TAU } from '../game/math.ts'
import { ACTORS, EXIT, artTexture, canvas2d, material, shader } from './gpu.ts'
import { Batch, sculta, type Palette, type Part } from './mesh.ts'
import type { Stage } from './stage.ts'
import frost from './frost.wgsl?raw'
import common from './common.wgsl?raw'
import { mallLight } from './mall-light.ts'
import elastic from './elastic.wgsl?raw'
import drops from './drops.wgsl?raw'
import gelCode from './gel.wgsl?raw'
import carCode from './car.wgsl?raw'
import jetCode from './nitro.wgsl?raw'

export const syrupColours = flavours.map((c) => new T.Color(c))
const exhaustVolume = new T.BoxGeometry(0.64, 0.64, 2.24).translate(0, 0, 1.12)

function livery(spec: CarSpec) {
  const c = canvas2d(1024, 1024)
  c.save()
  c.scale(2, 2)
  c.beginPath()
  c.rect(0, 80, 512, 306)
  c.clip()
  const band = (y: number, h: number, slope: number, col: string) => {
    c.fillStyle = col
    c.beginPath()
    c.moveTo(0, y)
    c.lineTo(512, y + slope)
    c.lineTo(512, y + slope + h)
    c.lineTo(0, y + h)
    c.fill()
  }
  band(106, 46, 52, '#221436')
  band(157, 5, 52, spec.trim)
  band(168, 2, 52, spec.trim)
  if (spec.id === 'sakura') {
    const rnd = random(321)
    for (let i = 0; i < 30; i++) {
      const x = rnd() * 512,
        y = rnd() * 120 + 138 + x * 0.112,
        r = rnd() * 12 + 3
      c.fillStyle = i % 2 ? '#ffd5ee' : '#ff9db8'
      c.save()
      c.translate(x, y)
      c.rotate(r * 2)
      for (let j = 0; j < 5; j++) {
        c.beginPath()
        c.ellipse(0, r * 0.61, r * 0.33, r * 0.64, 0, 0, TAU)
        c.fill()
        c.rotate(TAU / 5)
      }
      c.restore()
    }
  } else if (spec.id === 'boba') {
    const rnd = random(408)
    for (let i = 0; i < 28; i++) {
      const x = rnd() * 512,
        y = 126 + rnd() * 76 + x * 0.104,
        r = 4 + rnd() * 13
      c.beginPath()
      c.arc(x, y, r, 0, TAU)
      c.fillStyle = i % 3 ? '#513687' : spec.trim
      c.fill()
      c.beginPath()
      c.arc(x - r * 0.35, y + r * 0.4, r * 0.23, 0, TAU)
      c.fillStyle = '#fff5fd'
      c.fill()
    }
  } else {
    for (let i = 0; i < 11; i++) {
      c.save()
      c.translate(i * 49 + 5, 172 + i * 4)
      c.transform(1, 0, 0.48, 1, 0, 0)
      c.fillStyle = spec.trim
      c.fillRect(0, 0, 21, 55)
      c.restore()
    }
  }
  c.save()
  c.translate(249, 245)
  c.scale(1, -1)
  c.transform(1, 0, -0.16, 1, 0, 0)
  c.fillStyle = '#1d1339'
  c.beginPath()
  c.roundRect(-43, -44, 86, 88, 9)
  c.fill()
  c.strokeStyle = 'white'
  c.lineWidth = 2
  c.stroke()
  c.fillStyle = 'white'
  c.textAlign = 'center'
  c.font = '900 57px Arial Black, sans-serif'
  c.fillText('0' + (cars.indexOf(spec) + 1), 0, 14, 76)
  c.font = '900 9px Arial, sans-serif'
  c.fillText('JELLYRACER', 0, 32, 75)
  c.restore()
  c.restore()
  c.translate(512, 918)
  c.scale(1, -1)
  c.fillStyle = '#15172f'
  c.fillRect(-512, -106, 1024, 212)
  c.strokeStyle = '#ffefc3'
  c.lineWidth = 9
  c.beginPath()
  c.roundRect(-506, -97, 1012, 194, 13)
  c.stroke()
  c.font = '1000 176px Arial Black, sans-serif'
  c.fillStyle = '#fffbea'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText('J E L L Y', 0, 14, 788)
  for (const x of [-461, 461]) {
    c.beginPath()
    c.arc(x, 0, 13, 0, TAU)
    c.fill()
  }
  const map = artTexture(c)
  map.flipY = false
  return map
}
function finishes(spec: CarSpec): Palette {
  return {
    paint: [spec.paint, 1],
    glass: ['#4338b6', 2],
    gel: [spec.paint, 12],
    clear: [new T.Color(spec.paint).lerp(new T.Color(0xffffff), 0.229), 12],
    jam: [new T.Color(spec.paint).multiplyScalar(0.45), 13],
    canopy: [spec.paint, 12],
    pearl: ['#ffecd9', 11],
    chrome: ['#cfdeff', 3],
    titanium: ['#94baff', 3],
    carbon: ['#602368', 4],
    ruby: ['#ae053a', 4],
    black: ['#461a59', 0],
    rubber: ['#240f37', 5],
    red: ['#ff0022', 6],
    hot: ['#ff8532', 7],
    white: ['white', 8],
    amber: ['#ff851b', 11],
    plate: ['#fff', 9],
    ember: ['#471344', 10],
    accent: [spec.trim, 11],
    rim: [spec.rim, 11],
    rotor: ['#656579', 0],
  }
}

export async function loadGarage() {
  const models = await Promise.all([...cars.map((spec) => sculta(spec.id)), sculta('wheel')])
  return cars.map((spec, i) => ({ spec, body: models[i], wheel: models[cars.length] }))
}
type VehicleModel = { spec: CarSpec; body: Part[]; wheel: Part[] }

export class Vehicle {
  root = new T.Group()
  body = new T.Group()
  wheels: T.Mesh[] = []
  state = uniform(new T.Vector4())
  film = uniform(new T.Vector4())
  syrup = uniform(new T.Vector4(0, 0, 0, 0))
  flow = uniform(0)
  ice = uniform(0)
  tagGlow = uniform(0)
  jets: { mesh: T.Mesh; x: number; y: number }[] = []
  cage = new T.DataTexture(new Float32Array(3 * 5 * 4), 3, 5, T.RGBAFormat, T.FloatType)
  spec: CarSpec
  constructor(stage: Stage, model: VehicleModel) {
    const { light, probe } = stage
    const { spec } = model
    this.spec = spec
    const env = cubeTexture(probe.texture),
      sticker = texture(livery(spec))
    const args = [
      light.sun,
      light.weather,
      light.night,
      this.state,
      this.ice,
      this.tagGlow,
      env,
      sampler(env),
      sticker,
      sampler(sticker),
    ]
    const tint = attribute('pigment', 'vec4')
    const solid = material(
      spec.name + ' trim',
      shader(
        carCode + frost + common,
        positionWorld,
        cameraPosition,
        positionGeometry,
        normalWorld,
        tint,
        ...args,
      ),
    )
    const exits = texture(stage.backfaces.texture)
    const gel = material(
      spec.name + ' jelly',
      shader(
        gelCode + drops + frost + common + mallLight,
        positionWorld,
        cameraPosition,
        positionGeometry,
        normalWorld,
        normalView,
        tint,
        ...args,
        screenUV,
        stage.behind,
        sampler(stage.behind),
        exits,
        sampler(exits),
        cameraViewMatrix,
        modelWorldMatrix,
        ...stage.sunlight.nodes,
        this.film,
        this.syrup,
      ),
    )
    gel.transparent = true
    gel.depthWrite = true
    this.cage.needsUpdate = true
    const wobble = shader(elastic, positionGeometry, texture(this.cage), light.weather)
    solid.positionNode = wobble
    gel.positionNode = wobble
    const palette = finishes(spec)
    const isSoft = (p: Part) => [1, 2, 12, 13].includes(palette[p.id][1])
    this.body.add(
      new T.Mesh(
        new Batch()
          .model(
            model.body.filter((p) => !isSoft(p)),
            palette,
          )
          .geometry(),
        solid,
      ),
    )
    const chassis = new T.Mesh(new Batch().model(model.body.filter(isSoft), palette).geometry(), gel)
    chassis.renderOrder = -10
    this.body.add(chassis)
    const mat = material(
      spec.name + ' tyres',
      shader(
        carCode + frost + common,
        positionWorld,
        cameraPosition,
        positionGeometry,
        normalWorld,
        tint,
        ...args,
      ),
    )
    this.root.add(this.body)
    const jet = material(
      'Nitro exhaust',
      shader(jetCode, positionGeometry, cameraPosition, modelWorldMatrix, light.weather, this.flow),
    )
    jet.transparent = true
    jet.depthWrite = false
    jet.blending = T.AdditiveBlending
    // Mirror the exhaust tips in models/vehicles.mjs.
    const { x: outlets, y } = spec.outlets
    for (const x of outlets) {
      const mesh = new T.Mesh(exhaustVolume, jet)
      mesh.renderOrder = 2
      this.jets.push({ mesh, x, y })
      this.body.add(mesh)
    }
    this.state.value.y = spec.tail - 0.198
    const wheel = new Batch().model(model.wheel, palette).geometry()
    for (let i = 0; i < 4; i++) {
      const obj = new T.Mesh(wheel, mat)
      const side = i % 2 ? 1 : -1
      obj.position.set(spec.track[i >> 1] * side, 0.368, i < 2 ? -spec.axle : spec.axle)
      obj.rotation.set(0, side === 1 ? 0 : Math.PI, 0, 'YXZ')
      this.wheels.push(obj)
      this.root.add(obj)
    }
    this.root.traverse((o) => o.layers.set(ACTORS))
    const depth = material(
      spec.name + ' exit surface',
      shader(
        `
      fn exitDepth(p:vec3f,eye:vec3f,vn:vec3f)->vec4f {
        return vec4f(normalize(vn),distance(p,eye));
      }`,
        positionWorld,
        cameraPosition,
        normalView,
      ),
    )
    depth.side = T.BackSide
    depth.blending = T.NoBlending
    depth.positionNode = wobble
    const back = new T.Mesh(chassis.geometry, depth)
    back.layers.set(EXIT)
    this.body.add(back)
    stage.scene.add(this.root)
  }
}

import type { Car } from '../game/physics.ts'
export function syncCar(visual: Vehicle, car: Car, beads: number, tagGlow = 0) {
  visual.root.position.set(car.x, car.elevation, car.z)
  if (car.ride) {
    const r = car.ride
    align(visual.root, r)
    visual.root.rotateY(-r.yaw)
    visual.root.rotateX(r.pitch)
    visual.root.rotateZ(r.roll)
    if (r.air) {
      // The root is between the tyre contact patches. When tumbling,
      // support the rounded body on its side, roof or nose instead.
      const { x, y, z, w } = visual.root.quaternion
      const side = 2 * (x * y + w * z),
        up = 1 - 2 * (x * x + z * z),
        along = 2 * (y * z - w * x)
      const extent = Math.hypot(side * 1.04, along * car.spec.half, up * hullRadius) - up * hullRadius
      if (r.air.water) {
        // From first contact at a nose, flank or tyre, sink towards the
        // centre of buoyancy. There is no solid floor under the wheels.
        const dip = smooth(r.air.water.elapsed / 0.19)
        visual.root.position.y = r.height + extent * (1 - dip) + hullRadius * (1 - up) * dip
      } else visual.root.position.y = Math.max(r.height, r.air.floor + extent)
    }
  } else visual.root.rotation.set(0, -car.heading, 0)
  visual.body.position.y = car.height
  visual.body.rotation.set(car.pitch, 0, car.roll)
  ;(visual.cage.image.data as Float32Array).set(car.gel.points)
  visual.cage.needsUpdate = true
  visual.state.value.set(car.brake, car.spec.tail - 0.198, car.shift > 0.08 ? 1 : 0, car.heading)
  visual.film.value.set(beads, car.speed, car.travelled, coatTime - car.syrup)
  const tint = syrupColours[car.dye]
  visual.syrup.value.set(tint.r, tint.g, tint.b, car.syrup / coatTime)
  visual.tagGlow.value = tagGlow
  visual.ice.value = smooth(car.frozen / 0.35)
  visual.flow.value = car.ride?.air || car.frozen ? 0 : car.nitro * Math.min(1, Math.max(0, car.speed) / 42)
  for (const { mesh, x, y } of visual.jets) {
    mesh.visible = visual.flow.value > 0.001
    if (!mesh.visible) continue
    const z = car.spec.half + 0.266
    const scale = 0.71 + 0.463 * y
    mesh.position.set(
      x + car.gel.at(x, z, 0) * scale,
      y + car.gel.at(x, z, 1) * scale + car.gel.at(x, z, 3) * y,
      z + car.gel.at(x, z, 2) * scale,
    )
  }
  for (let i = 0; i < 4; i++) {
    const mesh = visual.wheels[i],
      right = i % 2 === 1
    mesh.rotation.y = (right ? 0 : Math.PI) - (i < 2 ? car.wheelAngle : 0)
    mesh.rotation.x = car.spin[i] * (right ? 1 : -1)
    const x = car.spec.track[i >> 1] * (right ? 1 : -1)
    const z = i < 2 ? -car.spec.axle : car.spec.axle
    const dx = car.gel.at(x, z, 0),
      dz = car.gel.at(x, z, 2)
    const radius = 1 - Math.min(0.092, Math.hypot(dx, dz) * 0.234)
    mesh.scale.set(1 / (radius * radius), radius, radius)
    mesh.position.set(x + 0.88 * dx, 0.368 * radius + car.wheelY[i], z + 0.88 * dz)
  }
}
