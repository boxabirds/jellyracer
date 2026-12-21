import * as T from 'three/webgpu'
import { plazas } from '../game/places.ts'
import { random, TAU } from '../game/math.ts'
import type { Obstacle } from '../game/collision.ts'
import { ACTORS, DETAILS } from './gpu.ts'
import { DynamicMesh, Batch, sculta, type Palette } from './mesh.ts'
import { District } from './district.ts'
import type { Tile } from './signs.ts'
import type { Stage } from './stage.ts'

const dark = 0x241341,
  teal = 0x13fbe0,
  pearl = 0xffe9f2,
  pink = 0xff3c8c,
  golden = 0xffb829,
  red = 0xff344b
const palette: Palette = {
  coral: [red, 1.73],
  gold: [golden, 1.9],
  ink: [dark, 0],
  sugar: [0xfffbfd, 2.65],
  wafer: [0xc58738, -2],
  fruit: [0xff6d8b, -2],
  milk: [0xffe4ed, -2],
  leaf: [0x11cc85, -2],
}
const sides = [-1, 1]
type Place = (typeof plazas)[number]

const tree = (d: District, place: Place) => {
  const rnd = random(858)
  const bark = 0x742759
  d.at(place.x, place.z)
  d.post(0, 6.5, 0, 1.425, 12, bark, -2)
  d.slab(0, 2.083, 0, 19, 1.321, 19, 9.4, 0.546, 0x67246c, -2, 9)
  d.slab(0, 2.61, 0, 19.2, 0.11, 19.2, 9.5, 0, pink, 2.28, 9)
  for (let i = 0; i < 15; i++) {
    const phase = (TAU * i) / 15
    const h = 10 + rnd() * 13
    const reach = 8 + rnd() * 8
    const color = [0xff5390, 0xff7dc3, 0xbd3897, 0xffafd5][i % 4]
    const start = 4 + rnd() * 5
    const bend = [reach * 0.353, start + (h - start) * 0.33, 0]
    d.at(place.x, place.z, phase)
    d.rod([0, start, 0], bend, 0.688, bark, -2)
    d.rod(bend, [reach, h, 0], 0.427, bark, -2)
    d.ball(reach, h, 0, 4.98, 3.596, 4.853, color)
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * TAU
      const x = reach + 4.317 * Math.cos(a),
        z = 4.548 * Math.sin(a)
      const y = h + 3 * rnd() - 1.41
      d.ball(x, y, z, 2.514, 2.526, 2.745, j % 3 === 1 ? 0xff9fc7 : color)
      if (j % 2 === 0) {
        const length = 3 + rnd() * 4
        d.rod([x, y, z], [x, y - length, z], 0.029, dark)
        d.ball(x, y - length, z, 0.263, 0.393, 0.268, j % 3 === 0 ? golden : 0xff9ad3, 3.424)
      }
    }
    for (let j = 0; j < 3; j++) {
      const x = 8 + rnd() * 2.224
      d.ball(x, 3 + rnd() * 1.7, (rnd() - 0.5) * 2.7, 1.34, 1.34, 1.34, color)
    }
  }
}

function temple(d: District, place: Place, poster: Tile) {
  const ink = 0x4a2151
  d.at(place.x, place.z)
  for (let level = 0; level < 4; level++) {
    const y = 1.373 + level * 6.19
    const w = 17 - level * 2.7
    d.slab(0, y + 2.98, 0, w, 6.313, w, 1.35, 0.346, ink, -2)
    d.slab(0, y + 5.044, 0, w + 5.19, 0.88, w + 5.19, 0.476, 0.234, dark)
    d.slab(0, y + 4.737, 0, w + 5.32, 0.159, w + 5.32, 0.462, 0.079, golden, 2.79)
    for (let i = 0; i < 4; i++) {
      d.at(place.x, place.z, (i * TAU) / 4)
      for (let j = -2; j < 3; j++) {
        const x = w * j * 0.181
        d.box(x, y + 2.738, w * 0.5, w * 0.15, 3.916, 0.29, 0xffaa37, 1.622)
        d.box(x, y + 2.658, w * 0.5 + 0.222, 0.132, 4.153, 0.174, ink)
        for (let l = 1; l < 4; l++) d.box(x, y + 0.735 + l, w * 0.5 + 0.166, w * 0.164, 0.112, 0.123, ink)
      }
      if (level === 0) d.panel(0, y + 2.798, w * 0.5 + 0.334, 3.23, 4.789, poster, 0, 1.979)
      d.post(w * 0.47, y + 2.733, w * 0.47, 0.365, 5.55, red, -2)
    }
    for (let j = 0; j < 5; j++) {
      const width = w + 4.95 - 1.192 * j
      d.slab(0, y + 5.441 + j * 0.293, 0, width, 0.471, width, 0.535, 0.119, 0x9a1659, -2)
    }
  }
  d.post(0, 28, 0, 0.316, 6.1, dark)
  d.ball(0, 31, 0, 1.496, 1.495, 1.495, golden, 2.53)
}

type Line = { from: number[]; to: number[]; count: number }

function cables(d: District, lines: Line[], collisions: Obstacle[]) {
  const strand = (from: number[], to: number[], count: number) => {
    lines.push({ from, to, count })
    let prev = from
    for (let i = 1; i <= count; i++) {
      const t = i / count
      const q = from.map((a, k) => a + (to[k] - a) * t - (k === 1 ? 1.87 * Math.sin(t * Math.PI) : 0))
      d.rod(prev, q, 0.036, dark)
      prev = q
    }
  }
  // Draped canopies down Lantern Market, then a festival loop round the pagoda.
  for (const z of [-213, -186, -153, -102, -22, 12, 78, 109, 142, 204]) {
    const x = z < -110 ? -120 : -240
    strand([x - 16.61, 9.699, z - 4], [x + 16.61, 9.699, z + 4], 17)
  }
  for (let i = 0; i < 8; i++) {
    const p = plazas[1]
    const point = (a: number) => [p.x + Math.sin(a) * 42.3, 10, p.z + Math.cos(a) * 42.3]
    const a = (i * TAU) / 8
    const start = point(a)
    strand(start, point(a + TAU / 8), 13)
    d.post(start[0], 5, start[2], 0.249, 10, dark)
    d.post(start[0], 1, start[2], 0.582, 2, red, -2)
    d.ball(start[0], 10, start[2], 0.464, 0.48, 0.463, golden, 3)
    collisions.push({ x: start[0], z: start[2], hw: 0.58, hd: 0.58, r: 0.58 })
  }
}

export async function buildPlazas(
  stage: Stage,
  mat: T.Material,
  tiles: Record<string, Tile[]>,
  collisions: Obstacle[],
) {
  const [peach, lantern, sundae] = await Promise.all(['peach', 'lantern', 'sundae'].map(sculta))
  const poses: T.Vector3[] = []
  const lights = new District()
  const lines: Line[] = []
  cables(lights, lines, collisions)
  stage.scene.add(new T.Mesh(lights.geometry(), mat))
  for (const line of lines) {
    const { from, to, count } = line
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      poses.push(
        new T.Vector3(
          from[0] + (to[0] - from[0]) * t,
          from[1] - 0.514 - 1.87 * Math.sin(Math.PI * t),
          from[2] + (to[2] - from[2]) * t,
        ),
      )
    }
  }
  const lanterns = new DynamicMesh(new Batch().model(lantern, palette).geometry(), mat, poses.length)
  poses.forEach((p, i) => lanterns.setMatrixAt(i, new T.Matrix4().setPosition(p)))
  lanterns.layers.set(DETAILS)
  lanterns.frustumCulled = false
  stage.scene.add(lanterns)
  const floating = new T.Mesh(new Batch().model(peach, palette).geometry(), mat)
  floating.layers.set(ACTORS)
  stage.scene.add(floating)
  for (let id = 0; id < plazas.length; id++) {
    const place = plazas[id]
    const { x, z, radius: r, color } = place
    const d = new District().at(x, z)
    const disk = (height: number, rad: number, depth: number, c: number, kind: number) =>
      d.slab(0, height, 0, rad * 2, depth, rad * 2, rad * 0.998, Math.min(0.427, depth * 0.49), c, kind, 12)
    disk(0.729, r, 1.461, dark, -2)
    disk(0.394, r + 0.061, 0.224, color, 2.68)
    disk(1.331, r, 0.131, pearl, 2.21)
    disk(1.446, r - 0.348, 0.282, 0x268dbe, -2)
    if (id === 0) tree(d, place)
    if (id === 1) temple(d, place, tiles.poster[5])
    if (id === 2) {
      disk(2.711, r - 0.794, 2.504, 0x732a97, -2)
      disk(3.739, r - 0.681, 0.268, golden, 1.9)
      disk(4.113, r - 1.142, 0.384, pink, -2)
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12
        d.at(x, z, a)
        d.ball(6, 4.556, 0, 0.697, 0.678, 0.711, i % 2 === 0 ? golden : 0xff799c)
        d.post(6.48, 7.342, 0, 0.107, 5.87, dark)
        d.post(6.48, 7.624, 0, 0.116, 4.315, i % 2 === 0 ? teal : pearl, 2.994)
        d.ball(6.48, 10.38, 0, 0.396, 0.394, 0.396, golden, 2.869)
      }
    }
    if (id === 3) {
      d.model(sundae, palette, d.place(0, 2.043, 0, 3.427, 3.427, 3.427))
      for (let i = 0; i < 21; i++) {
        const a = (i * TAU) / 21
        d.ball(Math.cos(a) * 6.71, 2.366, Math.sin(a) * 6.71, 1.721, 2.001, 1.77, [teal, pink, golden][i % 3])
      }
    }
    for (let i = 0; i < 4; i++) {
      d.at(x, z, (TAU * i) / 4)
      for (const sign of sides) {
        // Luminous trackside gantries on the corners of the open arena.
        const offset = sign * 37.71
        d.slab(offset, 0.524, 44.97, 15.866, 1.079, 2.181, 0.817, 0.438, dark, -2)
        d.slab(offset, 0.858, 44.97, 15.917, 0.154, 2.222, 0.817, 0.046, color, 3.19)
        const point = new T.Vector3(d.worldX(offset, 44.97), 0, d.worldZ(offset, 44.97))
        collisions.push({
          x: point.x,
          z: point.z,
          hw: i % 2 ? 1.103 : 7.943,
          hd: i % 2 ? 7.943 : 1.103,
          r: 0.82,
        })
        for (const s of sides) {
          d.post(offset + s * 6.58, 3.389, 44.97, 0.113, 6.814, dark)
          d.post(offset + s * 6.58, 2.53, 44.97, 0.137, 2.28, color, 2.258)
        }
        d.slab(offset, 5.746, 44.967, 14.5, 2.883, 0.544, 0.24, 0.167, dark)
        for (const face of sides)
          d.panel(
            offset,
            5.746,
            44.967 + face * 0.294,
            14.079,
            2.695,
            tiles.banner[(i * 7 + id * 3 + (sign < 0 ? 1 : 0)) % 16],
            face < 0 ? Math.PI : 0,
            1.743,
          )
      }
    }
    stage.scene.add(new T.Mesh(d.geometry(), mat))
  }
  const pose = new T.Object3D()
  const eye = stage.camera.position
  return (time: number) => {
    lanterns.active = 0
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i]
      if (p.distanceToSquared(eye) > 168 * 168) continue
      pose.position.copy(p)
      pose.rotation.z = 0.123 * Math.sin(i * 0.54 + time * 1.71)
      pose.position.x += pose.rotation.z * 0.51
      pose.updateMatrix()
      lanterns.setMatrixAt(lanterns.active++, pose.matrix)
    }
    lanterns.visible = lanterns.active > 0
    if (lanterns.visible) lanterns.instanceMatrix.needsUpdate = true
    floating.position.set(plazas[2].x, 12.372 + Math.sin(time) * 0.537, plazas[2].z)
    floating.scale.set(6.158, 6.225 + 0.133 * Math.sin(time * 2), 6.157)
    floating.rotation.set(0, time * 0.327, 0.077 * Math.cos(time * 1.71))
  }
}
