import * as T from 'three/webgpu'
import { positionGeometry, positionLocal } from 'three/tsl'
import { Batch, sculta, type Palette } from './mesh.ts'
import { Groves } from './groves.ts'
import { District } from './district.ts'
import { ACTORS, CITY, DETAILS, SHADOW, material, shader } from './gpu.ts'
import { ruralTerrain, type Hills } from '../game/terrain.ts'
import { terrain } from './meadow.ts'
import { bridges } from './bridges.ts'
import { random, TAU } from '../game/math.ts'
import { onTrack, type Skyway } from '../game/skyway.ts'
import { roadYaw } from '../game/ride.ts'
import { crossingMills, sailAngle } from '../game/windmills.ts'
import { bankZ } from '../game/valley.ts'
import type { Game } from '../game/game.ts'
import type { Stage } from './stage.ts'
import type { makeSigns } from './signs.ts'

export async function loadValley() {
  const [fir, orchard, cottage, windmill, sails, lamb, blossoms, bunny, spruce, gondola, snowpal] =
    await Promise.all(
      [
        'fir',
        'orchard',
        'cottage',
        'windmill',
        'sails',
        'lamb',
        'blossoms',
        'bunny',
        'spruce',
        'gondola',
        'snowpal',
      ].map(sculta),
    )
  return { fir, orchard, cottage, windmill, sails, lamb, blossoms, bunny, spruce, gondola, snowpal }
}
export type ValleyModels = Awaited<ReturnType<typeof loadValley>>
type Tiles = ReturnType<typeof makeSigns>['tiles']
const gold = 0xffbb40,
  jam = 0xd44b57,
  sugar = 0xffedc5,
  ink = 0x392050
export const farm: Palette = {
  cream: [sugar, 0],
  brick: [0x9c5861, 0],
  roof: [0xf35732, -2],
  jam: [jam, -2],
  plum: [ink, 0],
  sugar: [0xfff6d3, -2],
  gold: [gold, -2],
  window: [0xffb047, 1.58],
  bark: [0x7d3e41, 0],
  hoof: [0x693b61, 0],
  face: [0xff94bc, -2],
  fleece: [0xffe6ef, -2],
}
function tree(shade: number, leaf: number, tip: number, fruit = 0xf5762b): Palette {
  return { bark: [0x833d48, 0], shade: [shade, -2], leaf: [leaf, -2], tip: [tip, -2], fruit: [fruit, 1.44] }
}
const forest = [
  tree(0x126549, 0x1c925d, 0x8dd16c),
  tree(0x1c5d67, 0x249c97, 0x42eeac),
  tree(0x8e3a68, 0xff679c, 0xffb5c9, gold),
  tree(0xde5618, 0xff9d27, 0xffdd63, jam),
  tree(0x459d3d, 0xaada49, 0xe0fb85, 0xff4b37),
  tree(0x7337a9, 0xb87dff, 0xff94ea, 0xff84bb),
]
const breeze = `fn breeze(p:vec3f,local:vec3f,weather:vec4f) -> vec3f {
 let phase=p.z*.21+p.x*.14+weather.x*1.45;
 let amplitude=(.014+.034*weather.y)*pow(max(0.,local.y),1.66);
 return p+amplitude*vec3f(sin(phase),.184*sin(phase*.91),.48*cos(phase*.79));
}`
const grazing = `fn graze(p:vec3f,local:vec3f,weather:vec4f) -> vec3f {
 let phase=p.z*.38+p.x*.45+weather.x*2.6;
 let nibble=pow(.5+.5*cos(phase*.55),4.)*smoothstep(.68,1.54,local.z);
 return p+vec3f(.048*sin(phase)*local.y,local.y*(.034*sin(phase)-.52*nibble),0.);
}`

function backdrop(root: T.Group, city: T.Material, hills: Hills) {
  const rng = random(9256),
    summits = new District()
  const tones = [0x4879b4, 0x7a62c4, 0x308a84, 0x7f5ca8, 0xb376c4]
  // Staggered mountains in the distance, with smaller foothills in front.
  for (let i = 0; i < 79; i++) {
    const a = i * 2.39996
    const far = i % 3 === 0
    const r = (far ? 1.24 : 1) * (0.91 + rng() * 0.22)
    const oldX = Math.sin(a) * r * 796 + 35,
      z = -1095 + Math.cos(a) * r * 756
    if (z > -775) continue
    const h = (far ? 187 : 71) + rng() * (far ? 177 : 133),
      w = 109 + rng() * 106
    // The southern peaks now sit beyond the new station. Leave a clear
    // view from the orchard viaduct right through the level crossings.
    const x = oldX - w < -550 ? Math.min(-2220 - w, oldX - 1640) : oldX
    const ground = hills.at(x, z) - 32
    summits.ball(x, ground, z, w, h, w * 0.872, tones[i % tones.length], 0)
    if (h > 164) {
      summits.ball(x, ground + h * 0.867, z, w * 0.459, h * 0.151, w * 0.388, 0xffcade, -2)
      for (let j = 0; j < 5; j++) {
        const q = (j * TAU) / 5
        summits.ball(
          x + Math.cos(q) * w * 0.325,
          ground + h * 0.848,
          z + Math.sin(q) * w * 0.297,
          w * 0.136,
          h * 0.085,
          w * 0.127,
          0xffdae7,
          -2,
        )
      }
    }
  }
  const peaks = new T.Mesh(summits.geometry(), city)
  peaks.name = 'Marshmallow Alps'
  root.add(peaks)
}

export function floatingFestival(
  root: T.Group,
  city: T.Material,
  track: Skyway,
  models: ValleyModels,
  hills: Hills,
) {
  const fabric = [0xff799f, 0x69f0c7, 0xffc437].map((paint, i) =>
    new Batch()
      .model(models.bunny, {
        shell: [paint, -2],
        trim: [i === 1 ? 0xff667f : 0x7648ed, -2],
        cream: [0xfff5cf, -2],
        inner: [0xff557b, -2],
        nose: [0xc62866, -2],
        eye: [0x211432, -2],
        glint: [0xffffff, 1.18],
        basket: [0xae5537, 0],
        glow: [0xff9738, 3.52],
        rig: [ink, 0],
      })
      .geometry(),
  )
  const skies = [
    [771, -45, 26, 1.87],
    [1010, 101, 48, 2.38],
    [1534, 36, 40, 2.66],
    [2008, -21, 34.8, 2.38],
    [2296, 126, 49, 2.72],
    [2647, -58, 24, 1.7],
    [2930, 29, 31, 2.04],
  ].map(([s, u, h, scale], i) => {
    const { x, z } = onTrack(track.at(s), u)
    const from = track.at(s - 108).pos
    const basket = new T.Mesh(fabric[i % fabric.length], city)
    basket.name = 'Sundew sky parade'
    basket.scale.setScalar(scale)
    basket.rotation.order = 'YXZ'
    basket.layers.set(ACTORS)
    root.add(basket)
    return { basket, x, z, height: hills.at(x, z) + h, angle: Math.atan2(from.x - x, from.z - z) }
  })
  return (t: number, rain: number) => {
    for (const [i, { basket, x, z, height, angle }] of skies.entries()) {
      const phase = t * 0.158 + i * 4.376
      basket.position.set(
        x + 8.9 * Math.sin(phase * 0.57),
        height + 3.2 * Math.cos(phase),
        z + 6.83 * Math.cos(0.64 * phase),
      )
      basket.rotation.y = angle + Math.sin(0.72 * phase) * 0.436
      basket.rotation.z = (0.069 + rain * 0.087) * Math.cos(phase * 1.928)
    }
  }
}

// Keep the full road edge and hills in the static sun map even when
// distant sections are outside both the driving view and the cube probe.
function visibility(root: T.Group) {
  const crops = root.children.flatMap((mesh) => {
    if (!(mesh instanceof T.Mesh) || !mesh.layers.isEnabled(CITY)) return []
    const range =
      mesh.name === 'Fences and bend markers' ? 252 : mesh.name === 'Sundew fields' ? 795 : Infinity
    if (!Number.isFinite(range)) return []
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    const { center, radius } = mesh.geometry.boundingSphere as T.Sphere
    return [{ mesh, x: center.x, z: center.z, near: (radius + 168) ** 2, far: (radius + range) ** 2 }]
  })
  return (x: number, z: number) => {
    for (const field of crops) {
      const d = (field.x - x) ** 2 + (field.z - z) ** 2
      field.mesh.layers.set(d > field.far ? SHADOW : d > field.near ? DETAILS : CITY)
    }
  }
}

export function buildValley(
  root: T.Group,
  stage: Stage,
  city: T.Material,
  tiles: Tiles,
  track: Skyway,
  models: ValleyModels,
) {
  const hills = ruralTerrain(false).hills,
    rng = random(31017)
  bridges(root, city, tiles, track)
  terrain(root, stage, hills)
  backdrop(root, city, hills)
  const balloons = floatingFestival(root, city, track, models, hills)
  const leafy = material('Orchard syrup', (city as T.MeshBasicNodeMaterial).fragmentNode!)
  leafy.positionNode = shader(breeze, positionLocal, positionGeometry, stage.light.weather)
  const flock = material('Grazing lambs', (city as T.MeshBasicNodeMaterial).fragmentNode!)
  flock.positionNode = shader(grazing, positionLocal, positionGeometry, stage.light.weather)
  const groves = new Groves()
  for (const [i, palette] of forest.entries())
    groves.type('tree' + i, i < 2 ? models.fir : models.orchard, palette, leafy, 548)
  groves.type('lamb', models.lamb, farm, flock, 264)
  groves.type('windmill', models.windmill, farm, city)
  const roofs = [0xd54355, 0x137f89, 0x9590f4, 0xff8734]
  for (const [i, roof] of roofs.entries())
    groves.type('home' + i, models.cottage, { ...farm, roof: [roof, -2] }, city, 648)
  const occupied: { x: number; z: number; r: number }[] = []
  const open = (x: number, z: number, r: number) => {
    if (z > bankZ(x) - 47 || hills.clearance(x, z) < 10.95 + r) return false
    for (const p of occupied) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (r + p.r) ** 2) return false
    return true
  }
  const blade = new Batch().model(models.sails, farm).geometry()
  const mills: T.Mesh[] = []
  const mill = (s: number, offset: number, scale: number, angle: number) => {
    const p = track.at(s),
      { x, z } = onTrack(p, offset)
    const y = hills.at(x, z) - 0.56
    const yaw = -roadYaw(p) + angle
    groves.put('windmill', x, y, z, scale, yaw)
    occupied.push({ x, z, r: 13 * scale })
    const mesh = new T.Mesh(blade, city)
    mesh.name = 'Apricot mill sails'
    mesh.position.set(x + Math.sin(yaw) * scale * 5.48, y + 13.03 * scale, z + Math.cos(yaw) * scale * 5.48)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = yaw
    mesh.scale.setScalar(scale)
    mesh.layers.set(ACTORS)
    root.add(mesh)
    mills.push(mesh)
  }
  mill(728, 65, 1.59, -0.31)

  mill(1938, 45, 1.81, -0.68)
  mill(2072, -68, 2.07, 0.42)
  mill(2312, -93, 1.7, 0.19)
  mill(2663, 42, 1.47, -0.83)
  // The two tall orchard mills reach over the railway bridges. Fit a
  // masonry tower under each cap without stretching the original model.
  const bases = new District()
  const sails = new Batch()
    .model(models.sails, { ...farm, gold: [gold, 1.65], jam: [jam, 0.95], sugar: [sugar, 0.85] })
    .geometry()
  const rotors = crossingMills.map((m) => {
    const { x, z } = track.approach.toLocal(m.tower)
    const ground = hills.at(x, z) - 2
    const yaw = track.approach.heading - roadYaw(m.frame)
    const top = m.hub.y - 13.03 * 1.58
    groves.put('windmill', x, top, z, 1.15, yaw, 1.58 / 1.15)
    occupied.push({ x, z, r: 12 })
    bases.at(x, z, yaw)
    bases.post(0, (ground + top) / 2, 0, 5.36, top - ground, sugar)
    bases.post(0, ground + 2, 0, 6.28, 5.2, ink)
    bases.post(0, ground + 4.78, 0, 6, 0.64, gold, 1.3)
    for (let h = top; h > ground + 5; h -= 7) {
      bases.post(0, h, 0, 5.71, 1.33, jam, -2)
      bases.post(0, h - 0.78, 0, 5.64, 0.23, gold, 1.29)
      for (let i = 0; i < 10; i++) {
        const a = (TAU * (i + 0.5)) / 10
        bases.ball(5.07 * Math.sin(a), h - 3.7, 5.07 * Math.cos(a), 0.89, 1.56, 0.89, ink)
        bases.ball(5.34 * Math.sin(a), h - 3.7, 5.34 * Math.cos(a), 0.72, 1.32, 0.72, gold, 1.55)
      }
    }
    bases.rod([0, m.hub.y, 0], [0, m.hub.y, 5.48 * m.scale], 1.24, ink)
    const hub = track.approach.toLocal(m.hub)
    const rotor = new T.Mesh(sails, city)
    rotor.name = m.frame.section.name + ' sails'
    rotor.position.set(hub.x, m.hub.y, hub.z)
    rotor.scale.setScalar(m.scale)
    rotor.rotation.set(0, yaw, 0, 'YXZ')
    rotor.layers.set(ACTORS)
    root.add(rotor)
    return { rotor, mill: m, bank: Math.asin(m.frame.right.y) }
  })
  const towers = new T.Mesh(bases.geometry(), city)
  towers.name = 'Orchard mill towers'
  root.add(towers)

  const house = (s: number, offset: number, scale: number) => {
    const p = track.at(s),
      { x, z } = onTrack(p, offset)
    if (!open(x, z, 8.1 * scale)) return
    const angle = -roadYaw(p) - Math.sign(offset) * (1.76 - rng() * 0.66)
    groves.put('home' + Math.floor(rng() * 4), x, hills.at(x, z) - 0.35, z, scale, angle)
    occupied.push({ x, z, r: 8.35 * scale })
  }
  for (const [start, end, side] of [
    [793, 971, -1],
    [963, 1080, 1],
    [1936, 2076, -1],
    [2212, 2391, 1],
    [2643, 2904, -1],
    [2720, 2920, 1],
  ]) {
    for (let s = start; s < end; s += 22 + rng() * 14) {
      house(s, side * (23 + rng() * 11), 0.87 + rng() * 0.47)
      if (rng() > 0.32) house(s + 14, side * (54 + rng() * 22), 0.83 + rng() * 0.84)
    }
  }
  const plant = (index: number, x: number, z: number, scale: number, sy: number) => {
    const r = scale * (index < 2 ? 1.1 : 1.54)
    if (!open(x, z, r)) return
    groves.put('tree' + index, x, hills.at(x, z) - 0.38, z, scale, TAU * rng(), sy)
    occupied.push({ x, z, r })
  }
  // A cherry avenue gives way to a fruit orchard, then dense blue firs
  // around the higher bends. Leave broad views open across the valley.
  for (let s = 666; s < 3107; s += 6.7 + rng() * 4.9) {
    for (const side of [-1, 1]) {
      const pine = s > 1026 && s < 1722
      const blossom = s < 836 || s > 2650
      const view = (s > 1540 && s < 2480 && side > 0) || (s > 1740 && s < 2220)
      if (rng() < (view ? 0.87 : pine ? 0.08 : 0.22)) continue
      const species = pine
        ? Math.floor(rng() * 2)
        : blossom
          ? rng() > 0.8
            ? 5
            : 2
          : 3 + Math.floor(rng() * 2)
      const p = onTrack(track.at(s), side * (13.2 + 1.4 * rng() ** 2 + (blossom ? 0 : 9 * rng())))
      plant(species, p.x, p.z, 1.3 + rng() * 0.891, pine ? 1.07 + rng() * 0.6 : 0.83 + rng() * 0.27)
      if (pine)
        for (let j = 0; j < 4; j++) {
          const v = onTrack(track.at(s + rng() * 11), side * (23 + rng() * 52))
          plant(rng() > 0.37 ? 0 : 1, v.x, v.z, 1.24 + rng() * 1.67, 1.06 + rng() * 0.68)
        }
    }
  }
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 15; j++) {
      const p = onTrack(track.at(834 + j * 9.7), 22 + i * 8.41)
      plant((i % 2) + 3, p.x, p.z, 1.32 + rng() * 0.42, 0.94)
    }
  for (let i = 0; i < 105; i++) {
    const cx = -493 + 1158 * rng(),
      cz = -713 - 956 * rng(),
      type = rng() > 0.27 ? 0 : 2 + Math.floor(rng() * 3)
    for (let j = 0; j < 7; j++) {
      const x = cx + 67 * (rng() - 0.5),
        z = cz + 58 * (rng() - 0.5)
      if (hills.clearance(x, z) < 31) continue
      plant(type, x, z, 1.12 + rng() * 2.01, type < 2 ? 1.4 : 0.9)
    }
  }
  for (const [start, side] of [
    [761, -1],
    [1367, 1],
    [1800, 1],
    [2040, 1],
    [2287, -1],
    [2484, 1],
    [2916, 1],
  ]) {
    for (let j = 0; j < 15; j++) {
      const p = onTrack(track.at(start + rng() * 72), side * (15 + rng() * 30))
      if (!open(p.x, p.z, 1.64)) continue
      const size = 0.76 + rng() * 0.86
      groves.put('lamb', p.x, hills.at(p.x, p.z) - 0.068, p.z, size, rng() * TAU)
      occupied.push({ x: p.x, z: p.z, r: 1.36 * size })
    }
  }
  // Along the village lanes hedges run parallel to the fence. Further
  // uphill, short groups of wildflowers follow the curve of the verge.
  const colours = [0xff5084, 0xffd970, 0xfff2ca, 0xb678ff]
  for (const [i, color] of colours.entries()) {
    groves.type(
      'bloom' + i,
      models.blossoms,
      {
        shadow: [0x125951, -2],
        leaf: [0x279645, -2],
        tip: [0x82c146, -2],
        bloom: [color, -2],
        pollen: [i === 1 ? 0xc4472a : 0xffbd36, 1.15],
      },
      leafy,
      158,
    )
  }
  for (const side of [-1, 1]) {
    for (let start = 660; start < 3130;) {
      const village = (start > 772 && start < 1001) || (start > 2667 && start < 2945)
      const colour = Math.floor(rng() * colours.length)
      const u = (village ? 11.83 : 10.61 + 4.9 * rng()) * side
      const end = start + (village ? 16 : 7) + rng() * 19
      for (let s = start; s < end; s += village ? 2.16 : 2.17 + rng() * 2.67) {
        const p = track.at(s)
        const { x, z } = onTrack(p, u + (village ? 0 : (rng() - 0.5) * 1.46))
        if (z > bankZ(x) - 43 || hills.clearance(x, z) < 9.64) continue
        const scale = village ? 1.24 : 0.7 + rng() * 0.85
        groves.put(
          'bloom' + colour,
          x,
          hills.at(x, z) - 0.114,
          z,
          scale,
          -roadYaw(p) - side * 1.57 + (rng() - 0.5) * 0.65,
        )
      }
      start = end + 4 + rng() * (village ? 10 : 22)
    }
  }
  const grovesInView = groves.finish(root)
  const cull = visibility(root)
  return (g: Game, camera: T.PerspectiveCamera) => {
    grovesInView(camera, stage.planar)
    cull(camera.position.x, camera.position.z)
    balloons(g.time, g.weather.rain)
    for (const { rotor, mill, bank } of rotors) rotor.rotation.z = bank + sailAngle(mill, g.railTime)
    for (const [i, mesh] of mills.entries())
      mesh.rotation.z = i * 0.734 - g.time * (0.315 + 0.039 * (i % 3) + 0.067 * g.weather.rain)
  }
}
