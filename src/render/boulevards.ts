import * as T from 'three/webgpu'
import {
  cameraPosition,
  cubeTexture,
  positionWorld,
  sampler,
  screenUV,
  texture,
  uniform,
  vec2,
  vec4,
} from 'three/tsl'
import {
  block,
  cabPose,
  circuitLength,
  festivalRows,
  skyLanes,
  type DistrictPlan,
  type Lot,
} from '../game/boulevards.ts'
import { novaPaving, streetHeight } from './underpass.ts'
import { random } from '../game/math.ts'
import { yard } from '../game/railroad.ts'
import { daybreak, skyway, spire, targetZ, cushionBands } from '../game/skyway.ts'
import type { Visitor } from './crowd.ts'
import { District } from './district.ts'
import { DETAILS, GROUND, material, shader } from './gpu.ts'
import { DynamicMesh, type Part } from './mesh.ts'
import type { makeSigns } from './signs.ts'
import { spirePaving } from './spire.ts'
import type { Stage } from './stage.ts'
import common from './common.wgsl?raw'
import streets from './boulevards.wgsl?raw'

export type StreetAssets = { cab: Part[]; visitors: Visitor[] }
type Tiles = ReturnType<typeof makeSigns>['tiles']
const ink = 0x291d51,
  cream = 0xffefcf,
  grape = 0x673bc9,
  berry = 0xff408d,
  melon = 0x44fbd5,
  lemon = 0xffc93d
const sweets = [melon, berry, lemon, 0x89cfff, 0xff9dcf, 0xc295ff, 0xff763b, 0x99ef72]
const shades = [0x343b86, 0x962c79, 0x372166, 0x1b6493, 0x703c9e, 0x4939a1]

function paving(group: T.Group, stage: Stage, { region, origin, platforms }: DistrictPlan) {
  const { light } = stage
  const grain = texture(stage.grain)
  const mirror = texture(stage.reflection.texture)
  const env = cubeTexture(stage.probe.texture)
  const wet = uniform(0)
  const mat = material(
    'Island paving',
    shader(
      streets + common,
      positionWorld,
      cameraPosition,
      screenUV,
      light.weather,
      light.sun,
      light.night,
      vec4(origin.x, origin.z, region === 'nova' ? -1 : 1, block.road),
      vec2(block.x, block.z),
      vec4(targetZ, (festivalRows + 0.5) * block.z, spire.width, spire.reach),
      wet,
      mirror,
      sampler(mirror),
      grain,
      sampler(grain),
      env,
      sampler(env),
      ...stage.sunlight.nodes,
    ),
  )
  const surfaces =
    region === 'junction'
      ? platforms.map(({ x, z, width, depth }) =>
          new T.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(x, 0, z),
        )
      : [region === 'spire' ? spirePaving() : novaPaving()]
  const planes = surfaces.map((geo) => {
    const plane = new T.Mesh(geo, mat)
    plane.name = 'Island paving'
    plane.layers.set(GROUND)
    plane.position.y = streetHeight
    group.add(plane)
    return plane
  })
  return (visible: boolean) => {
    for (const plane of planes) plane.visible = visible
    wet.value = Number(stage.planar && region !== 'junction')
  }
}

// Repeat the main city's two-layer shop interiors, awnings and enamel
// signs in whole block instances. The individual shops have real depth
// behind their windows, even when viewed from the sides of the ramps.
function arcade(tiles: Tiles, index: number) {
  const d = new District()
  const hue = sweets[index]
  d.slab(0, 0.18, 0, block.x - block.road, 0.28, block.z - block.road, 4.1, 0, 0xac96b9, 0, 3)
  d.slab(0, 3.32, 0, 40, 6.3, 40, 2.35, 0, shades[index], -2, 2)
  d.slab(0, 6.28, 0, 41.36, 0.48, 41.36, 2.76, 0, ink, 0, 2)
  d.slab(0, 6.29, 0, 41.42, 0.16, 41.42, 2.76, 0, hue, 1.38, 2)
  for (let k = 0; k < 4; k++) {
    d.at(0, 0, (k * Math.PI) / 2)
    for (let shop = -1; shop <= 1; shop++) {
      const x = shop * 11.93
      const brand = (5 * index + 3 * k + shop + 1) % 16
      d.panel(x, 2.25, 20.04, 11.52, 3.748, tiles.shop[brand], 0, 1.91, true)
      d.panel(x, 5.15, 20.06, 10.2, 1.82, tiles.banner[brand], 0, 1.56)
      d.box(x, 4.15, 20.71, 11.88, 0.19, 1.67, shop === 0 ? hue : ink)
      d.box(x, 4.08, 21.55, 11.77, 0.18, 0.12, shop === 0 ? cream : sweets[brand % 8], 1.02)
      d.box(x + 5.87, 2.19, 20.16, 0.34, 3.78, 0.39, ink)
    }
    // Double-sided blade signs and striped bakery canopies project
    // over the footpaths, away from the moving lane and the tree wells.
    const brand = (index * 5 + k * 3 + 1) % 16
    const high = sweets[brand % 8]
    d.box(5.9, 7.45, 21.27, 0.39, 7.43, 2.84, ink)
    for (const side of [-1, 1])
      d.panel(5.9 + 0.207 * side, 7.45, 21.27, 2.56, 7.01, tiles.blade[brand], side * Math.PI * 0.5, 1.47)
    d.box(5.9, 7.45, 22.71, 0.42, 7.38, 0.13, high, 1.27)
    if ((k + index) % 2 === 0)
      for (let m = -5; m <= 5; m++) {
        d.box(1.04 * m, 4.11, 20.95, 1.04, 0.32, 1.96, m % 2 ? hue : cream)
        d.box(1.04 * m, 3.96, 21.94, 1.039, 0.37, 0.17, m % 2 ? hue : cream)
      }
    // A warm street lamp and a fruit tree in opposite corners.
    d.box(21.75, 3.52, 21.65, 0.28, 6.46, 0.28, ink)
    d.box(21.75, 6.68, 21.65, 1.31, 0.42, 1.31, lemon, 1.88)
    d.box(21.75, 6.35, 21.65, 0.81, 0.22, 0.81, cream, 2.05)
    d.post(-18.65, 0.61, 21.79, 1.23, 0.58, ink)
    d.post(-18.65, 2.23, 21.79, 0.25, 3.22, grape)
    d.ball(-18.65, 4.35, 21.79, 2.08, 2.53, 1.98, sweets[(index + k * 2) % 8])
  }
  return d
}
function taxi(cab: Part[], color: number, hover = false) {
  const d = new District()
  if (hover) {
    // The same Sculta cab flies over Nova, with a pair of rabbit ears
    // and two lift pods in place of the wheels.
    cab = cab.filter((part) => part.id !== 'tyre' && part.id !== 'sign')
    d.slab(0, 0.27, 0, 3.99, 0.39, 1.97, 0.66, 0.17, ink, -2, 2)
    for (const side of [-1, 1]) {
      d.ball(-0.46, 2.16, side * 0.35, 0.27, 0.66, 0.191, cream, -2)
      d.ball(-0.253, 2.22, side * 0.35, 0.084, 0.443, 0.13, berry, 0.45)
      d.slab(-0.13, 0.42, side * 1.08, 2.68, 0.41, 0.62, 0.294, 0.17, cream, -2, 2)
      d.slab(-0.13, 0.217, side * 1.08, 2.46, 0.1, 0.48, 0.23, 0.034, melon, 1.84, 2)
    }
  } else d.slab(0, 0.014, 0, 4.58, 0.014, 2.28, 0.65, 0, 0x180e2f, 0, 1)
  d.model(cab, {
    body: [color, -2],
    glass: [0x271652, -2],
    tyre: [0x28183e, 0],
    trim: [cream, 0.17],
    sign: [lemon, 1.27],
    head: [cream, 3.5],
    brake: [0xff2245, 2.71],
  })
  return d
}

// The stages are on top of buildings, clear of the carriageways.
// Angled fascia panels face the jump so the artwork stays legible
// from above, with the same atlas and lettering as the main streets.
function rooftop(d: District, lot: Lot, tiles: Tiles, id: number) {
  const { x, z, terrace } = lot
  const hue = sweets[id % 8],
    body = shades[id % 6]
  const height = terrace?.height ?? Math.min(lot.limit - 4, 10.7 + (id % 4) * 4.3)
  const half = 17.8
  d.at(x, z)
  d.slab(0, height * 0.5, 0, half * 2, height, half * 2, 5.81, 1.64, body, -3, 2)
  d.slab(0, height - 0.73, 0, 36.25, 0.42, 36.25, 5.88, 0, hue, 1.83, 2)
  for (let i = 0; i < 4; i++) {
    d.at(x, z, (i * Math.PI) / 2)
    if (height > 13)
      d.panel(0, height - 3.72, half + 0.19, 21.5, 4.34, tiles.banner[(id + 3 * i) % 16], 0, 1.84)
    if (height > 35) d.panel(0, height * 0.46, half + 0.18, 13.74, 22.56, tiles.poster[(id + i) % 8], 0, 1.4)
  }
  d.at(x, z, terrace?.yaw ?? 0)
  if (terrace) {
    d.post(0, height + 0.34, 0, 13.48, 1.05, ink)
    d.post(0, height + 1.03, 0, 12.66, 0.43, hue, 1.42)
    d.post(0, height + 1.4, 0, 11.9, 0.52, body, -2)
    for (const s of [-1, 1]) {
      d.post(s * 11.5, height + 4.38, -6, 0.39, 9.22, ink)
      d.ball(s * 11.5, height + 9.38, -6, 1.44, 2.17, 1.44, cream, 1.45)
    }
  } else {
    d.slab(-6, height + 0.77, -3, 15, 1.66, 22, 2.63, 0.64, ink, -2, 2)
    d.panel(-6, height + 1.64, -3, 13.25, 19.6, tiles.poster[id % 8], 0, 1.28, false, Math.PI * 0.5)
    for (const s of [-1, 1]) {
      d.post(8.4, height + 0.7, s * 7, 5.29, 1.5, ink)
      d.post(8.4, height + 1.47, s * 7, 5.35, 0.26, hue, 1.29)
      d.ball(8.4, height + 1.6, s * 7, 4.68, 2.29, 4.68, s > 0 ? melon : berry)
    }
  }
}

function festival(d: District, lot: Lot, tiles: Tiles, id: number) {
  const { x, z, i, j } = lot
  const hue = sweets[id % 8],
    body = shades[id % 6]
  const h = 8.8 + ((j + (i < 0 ? 0 : 1)) % 3) * 3.55
  const side = Math.sign(i)
  d.at(x, z)
  d.slab(0, h / 2, 0, 39.3, h, 39.3, 5.74, 1.4, body, -4, 3)
  d.slab(0, h - 0.67, 0, 40.14, 0.77, 40.14, 6, 0.25, hue, 1.24)
  d.slab(0, h + 0.07, 0, 38.69, 0.56, 38.69, 5, 0.21, ink)
  // The big jelly sits on a lit drum. A second row of fans waves from
  // the balcony below. Leave a generous empty space around the shaft.
  d.post(-side * 6.7, h + 0.7, 0, 10.92, 1.22, body, -2)
  d.post(-side * 6.7, h + 1.3, 0, 11.12, 0.4, cream, 1.29)
  d.post(-side * 6.7, h + 1.57, 0, 10.3, 0.27, body, -2)
  d.slab(-side * 22.7, 2.98, 0, 7.73, 5.82, 34.72, 3.39, 0.64, body, -3, 2)
  d.slab(-side * 22.7, 5.97, 0, 8.33, 0.54, 35.82, 3.13, 0.22, hue, 1.56, 2)
  d.slab(-side * 22.7, 6.26, 0, 8.25, 0.37, 35.4, 3.12, 0.13, ink, -2, 2)
  d.box(-side * 26.32, 7.46, 0, 0.22, 0.18, 28.82, cream, 1.54)
  for (let k = -3; k <= 3; k++) d.post(-side * 26.32, 6.99, 4.76 * k, 0.098, 1.18, ink)
  for (const end of [-1, 1]) {
    d.box(-side * 6.4, h + 0.66, end * 15.36, 18.49, 0.52, 0.54, hue, 1.32)
    for (let k = -1; k <= 1; k++) {
      d.post(-side * 6.4 + 6.3 * k, h + 1.94, end * 15.36, 0.162, 3.18, ink)
      d.ball(-side * 6.4 + 6.3 * k, h + 3.37, end * 15.36, 1.56, 1.98, 1.56, k ? lemon : berry, 0.98)
    }
  }
  d.slab(side * 10.34, h + 1.24, 0, 13.32, 2.1, 28.3, 1.72, 0.32, body, -2, 2)
  d.panel(side * 10.34, h + 2.32, 0, 12.21, 19.44, tiles.poster[id % 8], 0, 1.63, false, Math.PI * 0.5)
  for (const s of [-1, 1]) {
    d.panel(
      side * 10.34,
      h + 2.32,
      11.57 * s,
      11.93,
      2.49,
      tiles.banner[(id + 3) % 16],
      0,
      1.41,
      false,
      Math.PI * 0.5,
    )
  }
  d.at(x, z, -side * Math.PI * 0.5)
  d.panel(0, h + 0.09, 19.86, 29.18, 5.31, tiles.banner[id % 16], 0, 1.69, false, 0.87)
  return h
}

// A pair of observation balconies straddles the subway exit. The
// inset signs are recessed under the two raised Cloud Roll catch pads.
type Seat = (x: number, y: number, z: number, scale: number, yaw: number, tilt: number, id: number) => void
function daybreakBalconies(d: District, tiles: Tiles, fan: Seat) {
  const roll = skyway.sections.find((s) => s.name === 'Cloud roll')!
  const [upper] = cushionBands(skyway, roll)
  const h = upper.y
  const edge = -upper.x - upper.width / 2
  d.at(0, -daybreak.z)
  for (const side of [-1, 1]) {
    const hue = side > 0 ? melon : berry
    const z = side * (daybreak.half + 9)
    for (let k = 0; k < 6; k++) {
      const x = edge + 4 + 15 * k
      d.box(x, h - 3.27, z + side * 10, 0.83, 0.71, 36.35, ink)
      d.box(x, h - 3.66, z + side * 10, 0.37, 0.082, 36.22, hue, 1.33)
      d.box(x + 7.5, h - 3.16, z + side * 8, 12, 0.21, 31, grape, -2)
      d.panel(
        x + 7.5,
        h - 3.31,
        z + side * 8,
        29.63,
        9.5,
        tiles.banner[(k + 4 + side) % 16],
        -Math.PI / 2,
        1.32,
        false,
        -Math.PI * 0.5,
      )
    }
    const x = side > 0 ? 36 : 65
    d.post(x, h + 0.27, z, 7.38, 0.66, ink)
    d.post(x, h + 0.72, z, 7.09, 0.41, hue, 1.44)
    d.post(x, h + 1, z, 6.56, 0.32, grape, -2)
    fan(x, h + 1.17, -daybreak.z + z, 7.5, -Math.PI * 0.5 - side * 0.59, -0.14, side > 0 ? 11 : 6)
  }
}

// Low garden islands flank the ramps wherever the tunnel breaks ground.
// The plantings stay outside the full radius of the bore.
function garden(d: District, lot: Lot, tiles: Tiles, id: number) {
  const z = -skyway.at(lot.z < -1300 ? skyway.covers[1][0] : skyway.covers[1][1]).pos.z
  const side = Math.sign(lot.z - z)
  const offset = Math.max(0, 21 - Math.abs(z - lot.z))
  d.at(lot.x, lot.z + side * offset)
  d.slab(0, 0.31, 0, 46, 0.56, 13.92, 6.6, 0.21, ink, -2, 3)
  d.slab(0, 0.72, 0, 45, 0.38, 13.23, 6.42, 0.14, sweets[id % 8], 1.32, 2)
  d.slab(0, 0.91, 0, 44.85, 0.18, 13, 6.4, 0, 0x279d88, -2, 2)
  for (const s of [-1, 1]) {
    const x = s * 14
    d.post(x, 3.16, 0, 0.52, 4.97, grape)
    d.ball(x, 6.41, 0, 4.04, 4.53, 3.67, sweets[(id + 1 + s) % 8])
    d.ball(x + s * 2.4, 5, 1.3, 2.32, 2.44, 2.46, sweets[(id + 4 + s) % 8])
    d.ball(x - s * 2.4, 4.65, -0.92, 2.81, 2.61, 2.71, sweets[(id + 4 + s) % 8])
  }
  d.box(0, 3.35, 0, 14.81, 4.98, 0.61, ink)
  for (const s of [-1, 1])
    d.panel(0, 3.47, s * 0.32, 14.37, 3.14, tiles.banner[id % 16], s < 0 ? Math.PI : 0, 1.47)
}

// The retaining quays are broken into gumdrop warehouses, hotels and
// illuminated terraces all the way down to the harbour. Keep them in
// small batches so the view along the rails can discard whole facades.
function waterfront(plan: DistrictPlan, tiles: Tiles, roofs: Map<number, District>) {
  const rng = random(8426)
  for (const [i, { x, z, yaw }] of plan.frontage.entries()) {
    const key = 1000 + Math.floor(i / 6)
    const d = roofs.get(key) ?? new District()
    roofs.set(key, d)
    const width = 40 + 13 * rng(),
      depth = 35 + 8 * rng()
    const top = -20 + 38 * rng()
    const h = top + 105
    const body = shades[i % 6],
      neon = sweets[(i * 5) % 8]
    d.at(x, z, yaw)
    d.slab(0, top - h / 2, 0, width, h, depth, 7.2, 2.6, body, i % 2 ? -1 : -4, 3)
    d.slab(0, top - 2, 0, width + 0.82, 1.17, depth + 0.86, 7.51, 0.29, neon, 1.2, 2)
    d.slab(0, top + 1.51, 0, width * 0.66, 4.24, depth * 0.61, 5.22, 1.3, ink, -3, 2)
    d.slab(0, top + 3.31, 0, width * 0.67, 0.55, depth * 0.62, 5.26, 0.24, cream, 1.19, 2)
    d.panel(0, top - 6.68, depth / 2 + 0.12, 24.24, 5.03, tiles.banner[i % 16], 0, 1.36)
    if (i % 3 !== 0) d.panel(0, top - 25, depth / 2 + 0.09, 16.66, 26.29, tiles.poster[i % 8], 0, 1.54)
    for (const side of [-1, 1]) {
      d.box(side * (width * 0.5 - 9), top - 29, depth * 0.5 + 0.15, 0.58, 50, 0.38, neon, 0.87)
      if (i % 3 === 0) d.post(side * 7, top + 6, 0, 4.11, 5.84, body, -2)
      else d.ball(side * 7, top + 4.58, 0, 4.21, 3.96, 4.21, side > 0 ? melon : berry)
    }
  }
  // Lower the pier structure below the paving and tie every outboard
  // building into a full-height set of reinforced supports.
  for (const [i, p] of plan.platforms.slice(1).entries()) {
    const d = new District().at(p.x, p.z)
    roofs.set(1100 + i, d)
    d.slab(0, -3.46, 0, p.width + 1, 7, p.depth + 1, 4.14, 1.32, ink, -2)
    d.slab(0, -2.78, 0, p.width + 1.56, 0.99, p.depth + 1.56, 4.14, 0.46, melon, 1.32)
    for (const k of [-1, 0, 1])
      for (const side of [-1, 1]) {
        d.slab(k * block.x, -54, side * 31, 44, 98, 45, 7.2, 2.43, shades[i + 3], -3, 2)
        d.slab(k * block.x, -13, side * 31, 46, 1.12, 47, 7.2, 0.44, berry, 1.43, 2)
      }
  }
}

export function buildStreets(
  group: T.Group,
  stage: Stage,
  city: T.Material,
  tiles: Tiles,
  plan: DistrictPlan,
  assets: StreetAssets,
) {
  const surface = paving(group, stage, plan)
  const { region, base } = plan
  const rng = random(region === 'spire' ? 641 : 1114)
  const sign = region === 'nova' ? -1 : 1
  const neighbourhood = new T.Group()
  neighbourhood.name = 'Island markets'
  group.add(neighbourhood)
  const instance = (d: District, name: string) => {
    const mesh = new DynamicMesh(d.geometry(), city, plan.lots.length)
    mesh.name = name
    mesh.layers.set(DETAILS)
    mesh.visible = false
    neighbourhood.add(mesh)
    return mesh
  }
  const markets = shades.map((_, i) => instance(arcade(tiles, i), 'Market arcades'))
  const cabs = [lemon, melon, berry].map((c) => instance(taxi(assets.cab, c), 'Citrus cabs'))
  const lanes = skyLanes(plan)
  const air = lanes.length ? instance(taxi(assets.cab, 0xff9444, true), 'Nova hover cabs') : undefined
  const pod = new T.Object3D()
  pod.scale.setScalar(1.96)
  const all = markets.concat(cabs)
  if (air) all.push(air)
  const roofs = new Map<number, District>()
  const spectators: Visitor[] = []
  function fan(x: number, y: number, z: number, scale: number, yaw: number, tilt: number, id: number) {
    const v: Visitor = {
      x: sign * x,
      y: y + base,
      z: sign * z,
      kind: id % 6,
      tone: (id + Math.floor(id / 6)) % 8,
      scale,
      yaw: yaw + (sign < 0 ? Math.PI : 0),
      ground: y + base + 0.027,
      lean: 0,
      tilt,
      cheer: true,
      phase: rng() * 12,
      stride: 0,
      compression: 0,
      cooldown: 0,
    }
    spectators.push(v)
  }
  if (region === 'junction') {
    waterfront(plan, tiles, roofs)
    for (const side of [-1, 1])
      for (let k = -7; k <= 7; k++) {
        fan(
          plan.origin.x + k * 19.6 + 2.3,
          yard.y + 0.353 - base,
          yard.z + side * 15.86,
          1.63 + (k % 3) * 0.21,
          side < 0 ? 0 : Math.PI,
          0.03,
          16 + k + side * 4,
        )
      }
  }
  if (region === 'nova') {
    const platform = new District()
    daybreakBalconies(platform, tiles, fan)
    roofs.set(-1, platform)
  }
  const blocks = plan.lots.map((lot, id) => {
    const { x, z, j, i, terrace, use } = lot
    const brand = Math.floor(rng() * 16)
    if (use !== 'tower') {
      const k = Math.floor((i + 12) / 4) + 10 * Math.floor(j / 4)
      const d = roofs.get(k) ?? new District()
      roofs.set(k, d)
      if (use === 'garden') garden(d, lot, tiles, brand)
      else if (use === 'festival') {
        const h = festival(d, lot, tiles, brand)
        const side = Math.sign(x)
        fan(x - side * 6.7, h + 1.73, z, 9.7, -side * 0.53, 0.68, j * 5 + (side > 0 ? 9 : 1))
        for (let n = -2; n <= 2; n++)
          fan(x - side * 23, 6.46, z + n * 5.8, 2.65, -side * 1.02, 0.57, id + 3 + n)
      } else {
        rooftop(d, lot, tiles, brand)
        if (terrace) {
          fan(x, terrace.height + 1.67, z, 11.1, terrace.yaw, 0.072, id)
          for (const s of [-1, 1]) {
            const dx = s * 9.17 * Math.cos(terrace.yaw) + 5.13 * Math.sin(terrace.yaw)
            const dz = -s * 9.17 * Math.sin(terrace.yaw) + 5.13 * Math.cos(terrace.yaw)
            fan(x + dx, terrace.height + 1.67, z + dz, 3.11, terrace.yaw, 0.16, id + 3 + s)
          }
        }
      }
    }
    const booth = markets[brand % markets.length]
    const pose = new T.Matrix4().setPosition(x, 0, z)
    const bounds = new T.Sphere(new T.Vector3(sign * x, base + 4, sign * z), 42)
    return {
      lot,
      booth,
      pose,
      bounds,
      car: cabs[id % 3],
      offset: rng() * circuitLength,
      pace: 7.62 + rng() * 6.12,
      id,
    }
  })
  for (const district of roofs.values()) {
    const mesh = new T.Mesh(district.geometry(), city)
    mesh.name = 'Festival terraces'
    mesh.layers.set(DETAILS)
    neighbourhood.add(mesh)
  }
  const { camera, rear } = stage
  const clip = new T.Matrix4(),
    front = new T.Frustum(),
    back = new T.Frustum()
  const reflection = new T.Sphere()
  function visible(bounds: T.Sphere) {
    if (front.intersectsSphere(bounds) || (rear.visible && back.intersectsSphere(bounds))) return true
    if (!stage.planar) return false
    reflection.copy(bounds)
    reflection.center.y *= -1
    return front.intersectsSphere(reflection)
  }
  const matrix = new T.Matrix4()
  const bounds = new T.Sphere()
  return (eye: T.Vector3, time: number, above: boolean) => {
    surface(above)
    neighbourhood.visible =
      above && (region === 'junction' ? eye.x < -245 && eye.z > 305 : eye.z < -62 && Math.abs(eye.x) < 1010)
    if (!neighbourhood.visible) return
    camera.updateMatrixWorld()
    if (rear.visible)
      back.setFromProjectionMatrix(
        clip.multiplyMatrices(rear.projectionMatrix, rear.matrixWorldInverse),
        rear.coordinateSystem,
      )
    front.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    )
    for (const mesh of all) mesh.active = 0
    if (air) {
      bounds.radius = 7
      for (const [i, lane] of lanes.entries()) {
        for (let j = 0; j < 6; j++) {
          const phase = time + i * 4.2 + j * 2.13
          const x = lane.direction * (((time * lane.speed + i * 89 + j * 235) % 1410) - 705)
          const y = lane.y + 1.46 * Math.sin(phase)
          bounds.center.set(-x, y, -lane.z)
          if (bounds.center.distanceToSquared(camera.position) > 365 ** 2 || !visible(bounds)) continue
          pod.position.set(x, y, lane.z)
          pod.rotation.set(0, lane.direction > 0 ? 0 : Math.PI, 0.042 * Math.cos(phase))
          pod.updateMatrix()
          air.setMatrixAt(air.active++, pod.matrix)
        }
      }
    }
    for (const v of spectators) {
      bounds.center.set(v.x, v.ground + v.scale * 0.9, v.z)
      bounds.radius = v.scale * 1.57
      if (bounds.center.distanceToSquared(camera.position) > (100 + v.scale * 36) ** 2 || !visible(bounds))
        continue
      v.stride = time * 2.86 + v.phase
      v.lean = 0.063 * Math.sin(v.stride)
      v.y = v.ground - 0.027 + 0.042 * v.scale * Math.max(0, Math.cos(v.stride * 2))
      assets.visitors.push(v)
    }
    for (const { lot, booth, pose, bounds, car, offset, pace, id } of blocks) {
      if (lot.use === 'garden') continue
      const distance = bounds.center.distanceToSquared(camera.position)
      if (distance > 345 ** 2 || !visible(bounds)) continue
      booth.setMatrixAt(booth.active++, pose)
      if (lot.traffic && distance < 268 ** 2) {
        const { x, z, yaw } = cabPose(lot, offset + time * pace)
        matrix.makeRotationY(yaw).setPosition(x, streetHeight, z)
        car.setMatrixAt(car.active++, matrix)
      }
      if (distance > 118 ** 2) continue
      for (let side = 0; side < 4; side++) {
        if (lot.use === 'festival' && side === (lot.x > 0 ? 3 : 1)) continue
        const yaw = (side * Math.PI) / 2
        const phase = offset + side * 7.89
        const s = (phase + time * pace * 0.136) % 56
        const lane = Math.abs(s - 28) - 14
        const x = lot.x + lane * Math.cos(yaw) + 22.87 * Math.sin(yaw)
        const z = lot.z - lane * Math.sin(yaw) + 22.87 * Math.cos(yaw)
        assets.visitors.push({
          x: sign * x,
          y: base + block.pavement,
          z: sign * z,
          scale: 1.28 + 0.12 * side,
          ground: base + block.pavement + 0.026,
          kind: (id + side) % 6,
          tone: (id * 3 + side) % 8,
          yaw: yaw + (sign < 0 ? Math.PI : 0) + (s > 28 ? 1 : -1) * Math.PI * 0.5,
          stride: time * pace * 0.7 + phase,
          phase,
          lean: 0,
          tilt: 0,
          cheer: false,
          compression: 0,
          cooldown: 0,
        })
      }
    }
    for (const mesh of all) {
      mesh.visible = mesh.active > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    }
  }
}
