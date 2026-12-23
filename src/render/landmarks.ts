import * as T from 'three/webgpu'
import { lines, trainPosition, carriagePitch, railHeight, railRise } from '../game/rail.ts'
import { LIMIT_X, LIMIT_Z } from '../game/map.ts'
import { arcade } from '../game/mall.ts'
import { approaches } from '../game/world.ts'
import { random, TAU, mod } from '../game/math.ts'
import type { Obstacle } from '../game/collision.ts'
import type { Stage } from './stage.ts'
import { ACTORS } from './gpu.ts'
import { Batch, sculta, type Palette } from './mesh.ts'
import { buildRailroad } from './railroad.ts'
import type { makeSigns } from './signs.ts'
import { District } from './district.ts'

const pearl = 0xdadcf9,
  ink = 0x271650,
  midnight = 0x232554,
  chrome = 0x687cae
const coral = 0xff416f,
  lilac = 0xaf57ff,
  peach = 0xff8d3c,
  aqua = 0x23fff7,
  butter = 0xffed60
const enamel = [coral, aqua, peach, lilac, butter, 0x6d71ff]
const transport: Palette = {
  berry: [coral, -2],
  light: [0xfff8e1, 3.6],
  pearl: [pearl, -2],
  grape: [ink, 0],
  vent: [chrome, 0],
  glass: [aqua, 1.68],
  warm: [0xffbf61, 2.11],
  yellow: [butter, -2],
  neon: [aqua, 2.48],
}

function structure(stage: Stage, d: District, mat: T.Material, animated = false) {
  const mesh = new T.Mesh(d.geometry(), mat)
  mesh.matrixAutoUpdate = animated
  if (animated) mesh.layers.set(ACTORS)
  stage.scene.add(mesh)
  return mesh
}

// The bridges at both southern corners pass through the outer waterfront.
// Keep the city edge, buildings and distant silhouettes clear in both directions.
function skyline(stage: Stage, mat: T.Material, far: District, near: T.Mesh[]) {
  const rnd = random(574)
  const pastels = [0x8f43b3, 0x5b589f, 0x5481cb, 0x425492, 0x9e62ce, 0x37388b, 0xad417e]
  for (let side = 0; side < 4; side++) {
    const d = new District().at(0, 0, Math.PI * 0.5 * side)
    // Side 1 runs north along the east bank, side 3 south along the west bank.
    const lanes =
      side === 1
        ? [-approaches.candy.entry.z, -approaches.candy.exit.z]
        : side === 3
          ? [approaches.railroad.exit.z, approaches.railroad.entry.z]
          : []
    const crosses = (x: number, half: number) => lanes.some((lane) => Math.abs(x - lane) < half + 10)
    const length = side % 2 ? LIMIT_Z : LIMIT_X,
      edge = side % 2 ? LIMIT_X : LIMIT_Z
    far.at(0, 0, Math.PI * 0.5 * side)
    const cut = side % 2 ? 258 : 318
    const w = length + 202 - cut
    for (const sign of [-1, 1]) {
      const x = sign * (cut + w / 2)
      const shift = side === 2 && sign > 0 ? 16 : 0
      d.slab(x, 0.844, edge + 178 + shift, w, 2.6, 103, 4, 1, midnight)
      far.box(x, 0, edge + 178 + shift, w, 4, 106, midnight)
      d.box(x, 2.09, edge + 126.8 + shift, w, 0.35, 0.8, aqua, 1.64)
    }
    for (let row = 0; row < 3; row++) {
      let x = -length - 108
      while (x < length + 158) {
        const width = 14 + rnd() * 26,
          depth = 16 + rnd() * 14
        const h = 10 + row * 14 + rnd() ** 2 * (40 + row * 59)
        const z = edge + 144 + row * 46 + rnd() * 12 + (side === 2 && x > 0 ? 16 : 0)
        const color = pastels[Math.floor(rnd() * pastels.length)]
        const rim = enamel[Math.floor(rnd() * enamel.length)]
        const rad = Math.min(width, depth) * (0.21 + 0.25 * rnd())
        const pier = (side === 1 && x < 0) || (side === 0 && x > 544)
        if (!pier && Math.abs(x) > cut + width / 2) {
          // Draw the same random sequence beyond a skipped tower so the
          // rest of the harbour retains its established skyline.
          const facade = rnd() < 0.5 ? -3 : -4
          const antenna = rnd() < 0.37
          const stripe = !antenna && rnd() < 0.46
          if (!crosses(x, width / 2 + 4)) {
            far.slab(x, h / 2, z, width, h, depth, rad, 0, color, -3, 1)
            far.box(x, h - 1, z, width * 0.86, 1.34, depth * 0.86, rim, 1.86)
            d.slab(x, h * 0.5, z, width, h, depth, rad, 1.6, color, facade, 2)
            d.slab(x, h - 2, z, width + 0.433, 0.52, depth + 0.373, rad, 0, rim, 2.54, 2)
            if (antenna) {
              d.slab(x, h + 4.61, z, width * 0.75, 11, depth * 0.675, rad * 0.63, 1, color, -2, 2)
              d.post(x, h + 14, z, 0.315, 14, midnight)
              d.ball(x, h + 21, z, 0.82, 0.98, 0.82, coral, 5)
            } else if (stripe) {
              d.box(x, h * 0.51, z - depth * 0.5, 0.52, h * 0.864, 0.413, rim, 1.34)
            }
          }
        }
        x += width + 1.8 + rnd() * 12
      }
    }
    // Reflective jelly safety rail at the physical limit of the road.
    // The pier's exterior shop walls replace this stretch of railing.
    const first = side === 3 ? arcade.front : -length - 13.71
    const last = side === 2 ? -arcade.east - 13.17 : length + 13.71
    const span = (last - first) / 2
    const n = Math.ceil(span / 3.55)
    for (let i = 0; i < n; i++) {
      const x = first + ((i + 0.5) * 2 * span) / n
      if (crosses(x, span / n)) continue
      d.slab(
        x,
        0.336,
        edge + 13.63,
        (2 * span) / n - 0.046,
        0.707,
        0.914,
        0.331,
        0.2,
        i % 2 ? coral : pearl,
        -2,
        2,
      )
      d.slab(
        x,
        0.724,
        edge + 13.63,
        (2 * span) / n - 0.047,
        0.093,
        0.531,
        0.221,
        0,
        i % 2 ? peach : aqua,
        1.91,
        2,
      )
      if (i % 4 === 1) {
        d.post(x, 1.07, edge + 13.78, 0.085, 1.66, ink)
        d.post(x, 1.73, edge + 13.78, 0.121, 0.549, butter, 2.66)
      }
    }
    let a = first
    for (const b of [...lanes.map((lane) => lane - 10), last]) {
      d.box((a + b) / 2, 0.01, edge + 12.28, b - a, 0.061, 2.87, midnight)
      d.box((a + b) / 2, 0.04, edge + 10.87, b - a, 0.13, 0.094, coral, 2.4)
      a = b + 20
    }
    const mesh = structure(stage, d, mat)
    mesh.name = ['South', 'East', 'North', 'West'][side] + ' waterfront'
    near.push(mesh)
  }
}

function viaducts(stage: Stage, mat: T.Material, collisions: Obstacle[]) {
  const rails = lines.map((line) => line.z)
  for (const z of rails) {
    const d = new District().at(0, z)
    const step = z === -60 ? 10 : 1150
    for (let x = -575 + step / 2; x < 575; x += step) {
      for (const s of [-1, 1]) {
        const k = z === -60 ? coral : aqua
        d.box(x, 9.162, s * 1.452, step, 0.752, 0.367, midnight)
        d.box(x, 9.176, s * 1.669, step, 0.136, 0.081, k, 2.67)
        d.box(x, 9.46, s * 0.663, step, 0.278, 0.155, chrome)
      }
      d.box(x, 8.969, 0, step, 0.712, 2.69, chrome)
      d.box(x, 8.581, 0, step, 0.238, 1.896, ink)
    }
    for (let x = -510; x <= 510; x += 60) {
      for (const s of [-1, 1]) {
        const road = Math.abs(x) < LIMIT_X
        const reach = road || z === -60 ? 12.754 : 2.8
        d.slab(x, 3.768, s * reach, 1.38, 7.546, 0.98, 0.47, 0.256, 0x7378a2)
        d.slab(x, 0.796, s * reach, 1.83, 1.597, 1.428, 0.67, 0.231, ink)
        d.slab(x, 1.42, s * reach, 1.846, 0.156, 1.44, 0.677, 0.071, aqua, 2.571)
        if (road) collisions.push({ x, z: z + s * reach, hw: 0.913, hd: 0.713, r: 0.666 })
        d.rod([x, 5.838, s * reach], [x, 8.13, s * (reach * 0.55)], 0.442, midnight)
        d.rod([x, 6.25, s * reach], [x, 8.313, s * (reach * 0.55)], 0.217, chrome)
      }
      const w = Math.abs(x) < LIMIT_X || z === -60 ? 26.76 : 6.91
      d.slab(x, 7.814, 0, 1.402, 1.056, w, 0.549, 0.28, 0x8488bb)
      d.box(x, 7.516, 0, 1.426, 0.121, w - 0.83, pearl, 1.34)
      d.box(x, 7.267, 0, 1.177, 0.162, 5.79, pearl, 2.96)
      d.box(x, 8.437, 0, 1.82, 0.491, 2.86, ink)
      if (z === -300 && Math.abs(x) < 320 && x % 90 === 0) {
        for (const s of [-1, 1]) {
          d.slab(x, 9.16, s * 4.149, 46, 1.189, 4.926, 1.794, 0.45, ink)
          d.slab(x, 9.061, s * 4.149, 46.1, 0.219, 5.001, 1.825, 0.09, aqua, 1.58)
          d.slab(x, 13.96, s * 4.149, 47, 0.889, 5.892, 2.439, 0.346, pearl, -2)
          for (let i = -3; i < 4; i++) {
            d.post(x + 6 * i, 11.4, s * 5.56, 0.177, 4.438, midnight)
            d.post(x + 6 * i, 11.52, s * 5.56, 0.19, 1.54, coral, 2.3)
          }
        }
      }
    }
    for (let j = 0; j < d.pos.length; j += 3) {
      const y = d.pos[j + 1]
      if (y > 2) d.pos[j + 1] += railRise(d.pos[j], z)
    }
    structure(stage, d, mat)
  }
  return rails
}

function wheel(stage: Stage, mat: T.Material, cabin: T.BufferGeometry, x: number, z: number) {
  const base = new District().at(x, z)
  const radius = 37,
    height = 46
  const rim = new District()
  const n = 24
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      base.rod([t * 25, 0, s * 8], [0, height, s * 4], 1.113, pearl)
      base.rod([t * 26, 0, s * 8], [1 * t, height, s * 4], 0.274, coral, 2.49)
    }
    const point = (angle: number, r: number) => [Math.cos(angle) * r, Math.sin(angle) * r, s * 2.726]
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n,
        b = ((i + 1) * TAU) / n
      rim.rod(point(a, 0), point(a, radius), 0.164, pearl)
      rim.rod(point(a, radius - 2.942), point(b, radius - 2.942), 0.177, lilac, 1.68)
      rim.rod(point(a, radius), point(b, radius), 0.306, coral, 2.88)
      rim.rod(point(a, radius), point(b, radius - 2.942), 0.119, pearl)
      rim.ball(...(point(a, radius) as [number, number, number]), 0.578, 0.578, 0.578, butter, 4.387)
      if (s === 1) rim.rod(point(a, radius), [...point(a, radius).slice(0, 2), -2.726], 0.216, chrome)
    }
    rim.ball(0, 0, s * 3.7, 5.55, 5.55, 2.9, lilac)
    rim.ball(0, 0, s * 5.81, 3.946, 3.946, 1.51, butter, 2)
  }
  base.slab(0, 1.11, 0, 72, 3.22, 26, 8, 1, ink)
  base.slab(0, 2.34, 0, 72.51, 0.396, 26.43, 8, 0.149, aqua, 3.1)
  for (let i = -4; i <= 4; i++) {
    base.box(7 * i, 4.018, 0, 6.766, 3.647, 11, midnight)
    base.slab(7 * i, 6.012, 0, 6.473, 1.159, 11.21, 2.371, 0.486, enamel[mod(i, 6)], -2)
    base.box(7 * i, 4, -5.54, 4.93, 2.341, 0.219, butter, 1.41)
  }
  structure(stage, base, mat)
  const spin = structure(stage, rim, mat, true)
  spin.position.set(x, height, z)
  const cars = new T.InstancedMesh(cabin, mat, n)
  cars.layers.set(ACTORS)
  cars.boundingSphere = new T.Sphere(new T.Vector3(x, height, z), radius + 6)
  stage.scene.add(cars)
  const matrix = new T.Matrix4()
  return (t: number) => {
    spin.rotation.z = t * 0.112
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n + t * 0.112
      matrix.makeRotationZ(0.038 * Math.sin(a * 4))
      matrix.setPosition(x + radius * Math.cos(a), height + radius * Math.sin(a), z)
      cars.setMatrixAt(i, matrix)
    }
    cars.instanceMatrix.needsUpdate = true
  }
}

export async function landmarks(
  stage: Stage,
  mat: T.Material,
  collisions: Obstacle[],
  far: District,
  near: T.Mesh[],
  tiles: ReturnType<typeof makeSigns>['tiles'],
) {
  const [railcar, ferry, cabin] = await Promise.all(['railcar', 'ferry', 'cabin'].map(sculta))
  const railroad = buildRailroad(stage, mat, tiles, railcar, transport)
  skyline(stage, mat, far, near)
  const lines = viaducts(stage, mat, collisions)
  const cabins = new Batch().model(cabin, transport).geometry()
  const rotate = wheel(stage, mat, cabins, 113, 473)
  const trains = lines.map((z, i) => {
    const palette = { ...transport, berry: [i ? aqua : coral, -2] as [number, number] }
    const mesh = new T.InstancedMesh(new Batch().model(railcar, palette).geometry(), mat, 5)
    mesh.layers.set(ACTORS)
    mesh.boundingSphere = new T.Sphere(new T.Vector3(), 31)
    stage.scene.add(mesh)
    for (let k = 0; k < 5; k++)
      mesh.setMatrixAt(k, new T.Matrix4().makeTranslation((k - 2) * carriagePitch, 0, 0))
    mesh.position.set(0, railHeight, z)
    return mesh
  })
  const hull = new Batch().model(ferry, transport).geometry()
  const boats = Array.from({ length: 8 }, (_, i) => {
    const mesh = new T.Mesh(hull, mat)
    mesh.layers.set(ACTORS)
    mesh.rotation.order = 'YXZ'
    stage.scene.add(mesh)
    const side = i % 4,
      dir = i < 4 ? 1 : -1
    return { mesh, side, dir }
  })
  const wagon = new T.Matrix4()
  return (time: number, railTime: number) => {
    railroad(railTime)
    rotate(time)
    trains.forEach((train, i) => {
      const z = lines[i]
      const x = (train.position.x = trainPosition(i, time))
      if (z !== -60) return
      const h = (train.position.y = railHeight + railRise(x, z))
      for (let k = 0; k < 5; k++) {
        const u = (k - 2) * carriagePitch
        const angle = Math.atan((railRise(x + u + 6, z) - railRise(x + u - 6, z)) / 12)
        train.setMatrixAt(
          k,
          wagon.makeRotationZ(angle).setPosition(u, railHeight + railRise(x + u, z) - h, 0),
        )
      }
      train.instanceMatrix.needsUpdate = true
    })
    for (const { mesh, side, dir } of boats) {
      const start = side === 2 ? arcade.right + 18 : -494
      const along = start + mod(dir * (time * 6.25 + 111 + side * 238 + dir * 51), 494 - start)
      const coast = (side % 2 ? LIMIT_X : LIMIT_Z) + 59 + dir * 22
      const sign = side < 2 ? 1 : -1
      const phase = time * 1.674 + side * 1.424
      mesh.position.set(
        side % 2 ? coast * sign : along,
        0.086 + 0.158 * Math.sin(phase),
        side % 2 ? along : coast * sign,
      )
      mesh.rotation.set(
        0.012 * Math.sin(phase),
        dir < 0 ? -Math.PI / 2 + ((side % 2) * Math.PI) / 2 : Math.PI / 2 + ((side % 2) * Math.PI) / 2,
        0.03 * Math.cos(0.867 * phase),
      )
    }
  }
}
