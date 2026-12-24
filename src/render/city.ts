import { mallRoof } from '../game/mall.ts'
import { rampIslands } from '../game/skyway.ts'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  normalWorld,
  normalView,
  positionLocal,
  positionGeometry,
  positionWorld,
  sampler,
  screenUV,
  texture,
  uv,
} from 'three/tsl'
import { Bend, blocks, foundations, ObstacleField, type Obstacle } from '../game/collision.ts'
import { random, smooth, TAU } from '../game/math.ts'
import { DETAILS, material, shader } from './gpu.ts'
import { DynamicMesh, Batch, sculta, type Palette } from './mesh.ts'
import { buildPlazas } from './plazas.ts'
import { landmarks } from './landmarks.ts'
import { District } from './district.ts'
import { makeSigns } from './signs.ts'
import type { Stage } from './stage.ts'
import cityCode from './city.wgsl?raw'
import orchard from './orchard.wgsl?raw'
import common from './common.wgsl?raw'
import { mallLight } from './mall-light.ts'

const navy = 0x181738,
  chrome = 0x6782b1,
  edge = 0x8851b7,
  pearl = 0xcbefff
const ice = 0x2beafa,
  pink = 0xff3174,
  apricot = 0xff9b43
const tints = [0xb342fa, 0x593ab9, 0x137997, 0xf94787, 0x189acb, 0x335ac3, 0x6744d8, 0xc72d75]
const neon = [0xff3783, 0x22eefa, 0xffb433, 0xd461ff, 0x8374fe, 0xff5335, 0x36fbbd, 0xfb73c5]

const street: Palette = {
  pole: [0x646993, 0],
  ink: [navy, 0],
  glow: [pink, 2.4],
  lamp: [pearl, 4.9],
  trim: [chrome, 0],
  shell: [0xf03563, -2],
  fruit: [apricot, 1.3],
  soda: [ice, 1.21],
  trunk: [0x6f3270, 0],
  pale: [0xff9cda, 2],
  candy: [0xff4e9d, 1],
  peach: [0xff8241, 3],
  pearl: [0xfffba1, 3],
}

type Prop = { model: number; x: number; z: number; matrix: T.Matrix4; flex: Bend; flavor: T.Color }
const sway = `fn sway(p:vec3f,local:vec3f,bend:vec4f,wx:vec4f) -> vec3f {
  let y=max(0.,p.y-.34);
  let time=wx.x;
  let wind=(.026+.064*wx.y)*sin(time*2.14+bend.z)*bend.w;
  let shift=bend.xy*(.68+.36*smoothstep(0.,3.,y))+vec2f(wind,.38*wind)*smoothstep(1.,5.,y);
  let wobble=length(shift)*local.y*(.13*local.z-.064);
  let sag=y*(1.-inverseSqrt(1.+dot(shift,shift)));
  return p+vec3f(shift.x*y,wobble-sag,shift.y*y);
}`

const flavors = [
  [0xff2f81, 0xff6999, 0xfe457b, 0xe579ff],
  [0x19edbd, 0x26d5fa, 0x86fc81, 0x66fff5],
  [0xb363ff, 0x6e98ff, 0xf696fa, 0x51e8fd],
  [0xff8147, 0xff5383, 0xfa276e, 0xffaa48],
  [0xffb027, 0xff7641, 0xfeac77, 0xff7086],
].map((row) => row.map((hex) => new T.Color(hex)))

export async function metropolis(stage: Stage) {
  const { light, scene } = stage
  const models = await Promise.all(['vending', 'streetlight', 'candyTree', 'pearTree'].map(sculta))
  const { map, tiles } = makeSigns()
  const sheet = texture(map)
  const mat = material(
    'Jelly district',
    shader(
      cityCode + common + mallLight,
      positionWorld,
      cameraPosition,
      normalWorld,
      attribute('pigment', 'vec4'),
      uv(),
      light.sun,
      light.weather,
      light.night,
      sheet,
      sampler(sheet),
      ...stage.sunlight.nodes,
      light.player,
      light.rival,
      light.heights,
    ),
  )
  const rnd = random(5178)
  const plant = random(7441)
  const choose = (n: number) => Math.floor(rnd() * n)
  const props: Prop[] = []
  const collisions: Obstacle[] = [...foundations]
  const details: { mesh: T.Mesh; b: Obstacle }[] = []
  const blocksInTown: T.Mesh[] = []
  const skyline = new District()
  const obstacle = (d: District, x: number, z: number, w: number, l: number, r: number, flex?: Bend) => {
    collisions.push({
      x: d.worldX(x, z),
      z: d.worldZ(x, z),
      hw: (Math.abs(d.cos) * w + Math.abs(d.sin) * l) * 0.5,
      hd: (Math.abs(d.cos) * l + Math.abs(d.sin) * w) * 0.5,
      r,
      flex,
    })
  }
  const addProp = (d: District, indoor: boolean, model: number, x: number, z: number, s = 1) => {
    const wx = d.worldX(x, z),
      wz = d.worldZ(x, z)
    const area = wz < -208 ? 1 : wz > 208 ? 2 : wx < -146 ? 3 : wx > 146 ? 4 : 0
    const tree = model === 2
    if (tree && plant() < (area === 1 || area === 2 ? 0.62 : 0.24)) model = 3
    const rotation = tree ? plant() * TAU : 0
    const flavor = flavors[area][Math.floor(plant() * 4)]
    if (indoor) return
    const matrix = d.place(x, 0.134, z, s, s, s, rotation).clone()
    const flex = new Bend(model === 0 ? 16 : model === 1 ? 11 : 8.5)
    props.push({ model, matrix, x: wx, z: wz, flex, flavor })
    if (model === 0) obstacle(d, x, z, 1.16, 0.71, 0.115, flex)
    if (model === 1) obstacle(d, x, z, 0.35, 0.35, 0.175, flex)
    if (tree) obstacle(d, x, z, 2.446, 1.39, 0.59, flex)
  }

  function tower(
    d: District,
    x: number,
    z: number,
    h: number,
    w: number,
    style: number,
    color: number,
    hue: number,
  ) {
    const radius = w * (0.108 + rnd() * 0.201)
    const bevel = 1.81 + rnd() * 1.62
    const k = [-1, -4, -3, -1, -3][style]
    const top = h + 4.6
    // Keep every tower in its real footprint at mountain distance.
    // Only the silhouette, facade and lit roofline span multiple pixels.
    skyline.at(d.worldX(x, z), d.worldZ(x, z))
    skyline.slab(0, top * 0.5, 0, w, top, w, radius, 0, color, k, 1)
    skyline.box(0, top, 0, w * 0.88, 0.98, w * 0.88, hue, 1.41)
    if (style === 1 || style === 4) skyline.box(0, top + 2.21, 0, w * 0.675, 4.86, w * 0.675, color, -2)
    d.slab(x, 4.6 + h * 0.5, z, w, h, w, radius, bevel, color, k)
    if (style === 0 || style === 2) {
      const levels = Math.floor(h / 10)
      for (let j = 1; j <= levels; j++) {
        const y = 6 + ((h - 4) * j) / (levels + 1)
        d.slab(x, y, z, w + 0.4, 0.476, w + 0.4, radius, 0.124, navy, 0, 2)
        if (j % 2 === 0) d.slab(x, y + 0.297, z, w + 0.421, 0.181, w + 0.421, radius, 0, hue, 1.9, 2)
      }
    }
    if (style === 1 || style === 4) {
      const crown = w * 0.716
      d.slab(x, top, z, crown, 7.96, crown, crown * 0.39, 2, color, -2)
      d.slab(x, top + 2, z, crown + 0.4, 0.37, crown + 0.4, crown * 0.401, 0, hue, 2.1)
      if (style === 1) {
        d.post(x, top + 6, z, 0.293, 7.4, navy)
        d.ball(x, top + 10, z, 0.684, 0.851, 0.684, pink, 3.5)
      }
    }
    d.slab(x, top - 2.78, z, w + 0.103, 0.31, w + 0.103, radius, 0.097, hue, 1.74)
    if (style === 3) {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          const X = x + i * w * 0.405,
            Z = z + j * w * 0.433
          d.post(X, top * 0.5, Z, 0.614, h + 1, color, -2)
          d.post(X, top * 0.58, Z, 0.338, h * 0.71, hue, 0.82)
        }
    }
  }

  function boulevard(d: District, detail: District, b: Obstacle, side: number, district: number) {
    const theta = (side * TAU) / 4
    d.at(b.x, b.z, theta)
    detail.at(b.x, b.z, theta)
    // Test each street face separately. Sample the same seed values for the
    // indoor faces, so the rest of the city keeps its buildings and props.
    const indoor = mallRoof(d.worldX(0, 60), d.worldZ(0, 60)) > 0
    const downtown = Math.abs(b.x) < 100 && Math.abs(b.z) < 130
    const index = (choose(16) + side * 5) % 16
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 11.66
      const brand = (index + i * 3 + (district % 3)) % 16,
        col = neon[brand % 8]
      const tall = 5.17 + rnd() * 0.76
      const canopy = rnd() < 0.38
      const bladeY = i % 2 ? 10.81 + rnd() * 5.17 : 0
      const bladeHeight = i % 2 ? 7.5 + rnd() * 4.92 : 0
      if ((i + side) % 3 === 0) addProp(detail, indoor, 0, x - 4.06, 45.891)
      if (indoor) continue
      d.box(x, 2.69, 44.337, 11.66, 5.37, 0.79, navy)
      d.panel(x, 2.002, 44.786, 11.52, 3.748, tiles.shop[brand], 0, 1.42, true)
      const door = x + (((brand + side) % 3) - 1) * 2.24
      for (const side of [-1, 1]) {
        detail.box(door + side * 1.21, 1.991, 44.873, 0.111, 3.67, 0.174, navy)
        detail.box(door + side * 0.145, 1.415, 44.995, 0.046, 0.697, 0.15, pearl)
        detail.box(x + side * 4.1, 1.993, 44.851, 0.074, 3.69, 0.114, chrome)
      }
      detail.box(door, 3.015, 44.94, 2.53, 0.126, 0.214, navy)
      detail.box(door, 2.955, 44.94, 2.411, 0.046, 0.219, col, 1.87)
      detail.box(door, 1.58, 44.871, 0.047, 2.76, 0.051, chrome)
      d.box(x, tall - 0.34, 44.971, 11.59, 1.62, 0.841, col, -2)
      d.panel(x, tall - 0.34, 45.433, 11.44, 1.563, tiles.banner[brand], 0, 1.954)
      detail.box(x, 3.894, 45.53, 11.64, 0.144, 1.62, chrome)
      detail.box(x, 3.831, 46.241, 11.64, 0.11, 0.156, col, 2.82)
      detail.box(x - 5.65, 2.71, 45.049, 0.24, 5.422, 0.39, edge)
      detail.box(x - 5.65, 2.471, 45.255, 0.041, 4.531, 0.055, col, 2.24)
      detail.box(x, 0.186, 45.316, 11.493, 0.12, 1.267, chrome)
      if (canopy) {
        // Canopy stripe rolls
        for (let j = 0; j < 15; j++) {
          const dx = x + (j - 7) * 0.749
          detail.box(dx, 3.803, 45.769, 0.758, 0.248, 1.524, j % 2 ? col : pearl)
          detail.box(dx, 3.667, 46.48, 0.762, 0.291, 0.16, j % 2 ? col : pearl)
        }
      }
      if (bladeHeight) {
        // A perpendicular, double-sided sign hung out over the footpath.
        const y = bladeY
        const h = bladeHeight
        detail.box(x, y, 45.68, 0.552, h + 0.25, 3.24, navy)
        for (const sign of [-1, 1]) {
          detail.panel(x + sign * 0.294, y, 45.68, 3.132, h, tiles.blade[brand], (sign * TAU) / 4, 2.23)
          detail.box(x, y + sign * h * 0.507, 45.68, 0.644, 0.16, 3.39, col, 3.32)
        }
        detail.box(x, y, 47.284, 0.637, h, 0.151, col, 3.7)
      }
    }
    for (const i of [-1, 0, 1]) {
      const x = i * 29.14 + 2 * (rnd() - 0.5)
      const id = (choose(8) + district) % 8
      const h = 8.132 + 3 * rnd()
      const poster = rnd() < 0.604 || downtown
      if (indoor) continue
      if (poster) {
        d.box(x, h * 0.5 + 6.78, 44.471, 9.1, h + 0.45, 1.021, navy)
        d.panel(x, h * 0.5 + 6.78, 45.016, 8.904, h, tiles.poster[id], 0, 1.548)
        d.box(x, h + 7.005, 44.91, 9.23, 0.325, 0.334, neon[id], 3.7)
        for (const sign of [-1, 1])
          d.box(x + sign * 4.495, h * 0.5 + 6.78, 44.956, 0.217, h, 0.266, neon[id], 2.254)
      } else {
        d.box(x, 7.43, 44.641, 18.17, 1.837, 0.812, navy)
        d.panel(x, 7.43, 45.094, 18.1, 1.823, tiles.banner[id + 8], 0, 1.441)
      }
    }
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 2; j++) {
        const x = sign * (12.7 + j * 24.49)
        addProp(detail, indoor, 1, x, 48.697)
        addProp(detail, indoor, 2, x + sign * 4.5, 48.19, 1.04 + rnd() * 0.311)
        if (indoor) continue
        detail.slab(x + sign * 4.5, 0.403, 48.19, 2.44, 0.53, 1.39, 0.59, 0.084, navy, 0, 2)
        detail.slab(x + sign * 4.5, 0.621, 48.19, 2.455, 0.079, 1.402, 0.59, 0, ice, 1.89, 2)
        obstacle(detail, x - sign * 5, 48.945, 5.54, 0.132, 0.066)
        detail.box(x - sign * 5, 0.637, 48.945, 5.57, 0.117, 0.116, chrome)
        for (let k = -1; k <= 1; k++)
          detail.box(x - sign * 5 + k * 2.722, 0.44, 48.945, 0.098, 0.67, 0.098, chrome)
      }
      // Junction pillars and pedestrian signals
      if (indoor) continue
      obstacle(detail, sign * 45.44, 47.52, 0.19, 0.19, 0.095)
      detail.post(sign * 45.44, 2.981, 47.52, 0.095, 5.744, navy)
      detail.box(sign * 45.44, 5.613, 49.64, 0.152, 0.146, 4.37, chrome)
      detail.slab(sign * 45.44, 5.335, 51.48, 0.473, 0.652, 1.563, 0.149, 0.136, navy, -2, 2)
      for (let j = 0; j < 3; j++) {
        // Signal lenses 20–22 and 23–25 run on opposite junction phases.
        detail.ball(
          sign * 45.694,
          5.33,
          51.96 - 0.487 * j,
          0.116,
          0.176,
          0.176,
          [0x17ff9d, 0xffae12, 0xff204c][j],
          20 + (side % 2) * 3 + j,
        )
      }
    }
  }

  for (const b of blocks) {
    const d = new District(),
      detail = new District()
    const district = Math.floor((Math.abs(b.x) + b.z + 480) / 120)
    d.at(b.x, b.z)
    // Broad curved street corners make room to cut across the inside line.
    d.slab(0, 0, 0, 98.8, 0.267, 98.8, 4.22, 0.057, 0x726586, -7, 4)
    d.slab(0, 3.045, 0, 88.6, 6.092, 88.6, 4.71, 0.722, 0x59488e, -2, 4)
    d.slab(0, 6.016, 0, 89.56, 0.337, 89.56, 4.8, 0.13, navy, 0, 4)
    d.slab(0, 6.181, 0, 89.726, 0.108, 89.726, 4.88, 0, neon[choose(8)], 2.46, 4)
    for (let x = -1; x <= 1; x++)
      for (let z = -1; z <= 1; z++) {
        let h = 13 + Math.pow(rnd(), 1.617) * 62
        const layout = choose(5)
        if (x === 0 && z === 0) h = 61 + rnd() * 104
        if (b.z === 0 && Math.abs(b.x) === 60 && z === -1) h = b.x < 0 ? 23 : 33
        const design = choose(8)
        const w = 26 + rnd() * 3.32
        tower(d, x * 29.378, z * 29.378, h, w, layout, tints[design], neon[(design + 2) % 8])
      }
    for (let i = 0; i < 4; i++) boulevard(d, detail, b, i, district)
    const mesh = new T.Mesh(d.geometry(), mat)
    blocksInTown.push(mesh)
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
    const extra = new T.Mesh(detail.geometry(), mat)
    extra.layers.set(DETAILS)
    extra.matrixAutoUpdate = false
    details.push({ mesh: extra, b })
    scene.add(extra)
  }
  const env = cubeTexture(stage.probe.texture)
  const treeMat = material(
    'Glacé fruit',
    shader(
      orchard + common,
      positionWorld,
      cameraPosition,
      normalWorld,
      normalView,
      attribute('pigment', 'vec4'),
      attribute('flavor', 'vec4'),
      light.sun,
      light.weather,
      light.night,
      screenUV,
      stage.behind,
      sampler(stage.behind),
      env,
      sampler(env),
    ),
  )
  treeMat.transparent = true
  const propMat = material('Elastic street fixtures', mat.fragmentNode!)
  propMat.positionNode = treeMat.positionNode = shader(
    sway,
    positionLocal,
    positionGeometry,
    attribute('bend', 'vec4'),
    light.weather,
  )
  const instances = models.map((parts, i) => {
    // The first light pass needs the whole city before view culling begins.
    const all = props.filter((prop) => prop.model === i)
    const mesh = new DynamicMesh(
      new Batch().model(parts, street).geometry(),
      i >= 2 ? treeMat : propMat,
      all.length,
    )
    const bend = new T.InstancedBufferAttribute(new Float32Array(all.length * 4), 4)
    const flavor = new T.InstancedBufferAttribute(new Float32Array(all.length * 4), 4)
    mesh.geometry.setAttribute('bend', bend)
    if (i >= 2) {
      mesh.geometry.setAttribute('flavor', flavor)
      mesh.renderOrder = -15
    }
    all.forEach(({ matrix }, j) => mesh.setMatrixAt(j, matrix))
    mesh.frustumCulled = false
    mesh.layers.set(DETAILS)
    scene.add(mesh)
    return { mesh, bend, flavor }
  })
  const [animate, festival] = await Promise.all([
    landmarks(stage, mat, collisions, skyline, blocksInTown, tiles),
    buildPlazas(stage, mat, tiles, collisions),
  ])
  let previous = 0
  const distant = new T.Mesh(skyline.geometry(), mat)
  distant.name = 'City panorama'
  distant.layers.set(DETAILS)
  distant.visible = false
  scene.add(distant)
  function update(time: number, railTime: number) {
    const dt = time - previous
    previous = time
    animate(time, railTime)
    festival(time)
    const eye = stage.camera.position
    // Keep one distant outline of Sakura on approaches from any district.
    // Street signs and individual rail segments are sub-pixel at this range.
    const high = Math.abs(eye.x) > 840 || Math.abs(eye.z) > 895
    distant.visible = high
    for (const b of blocksInTown) b.visible = !high
    for (const { b, mesh } of details) mesh.visible = Math.hypot(b.x - eye.x, b.z - eye.z) < 236
    for (const group of instances) group.mesh.active = 0
    for (const prop of props) {
      prop.flex.step(dt)
      const dx = prop.x - eye.x,
        dz = prop.z - eye.z
      const range = prop.model === 0 ? 80 : 139
      if (dx * dx + dz * dz > range * range) continue
      const { mesh, bend, flavor } = instances[prop.model]
      const i = mesh.active++
      mesh.setMatrixAt(i, prop.matrix)
      bend.setXYZW(i, prop.flex.x, prop.flex.z, prop.x * 0.117 + prop.z * 0.091, prop.model >= 2 ? 1 : 0)
      if (prop.model >= 2) {
        const dye = prop.flavor
        const dist = Math.sqrt(dx * dx + dz * dz)
        flavor.setXYZW(i, dye.r, dye.g, dye.b, smooth((dist - 1.65) / 1.48) * smooth((range - dist) / 26))
      }
    }
    for (const { mesh, bend, flavor } of instances) {
      mesh.visible = mesh.active > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = bend.needsUpdate = flavor.needsUpdate = true
    }
  }
  function arcade(walls: Obstacle[]) {
    return new ObstacleField([...collisions, ...walls, ...rampIslands])
  }
  return { update, arcade, mat, tiles }
}
