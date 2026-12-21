import * as T from 'three/webgpu'
import { belts, discharge, factory, feed, inFactory, vatX, vatZ } from '../game/candy.ts'
import { random, TAU } from '../game/math.ts'
import { roadYaw } from '../game/ride.ts'
import { candyTrack as track, onTrack, type Axis } from '../game/skyway.ts'
import { District } from './district.ts'
import { buildFactory } from './factory.ts'
import { mixer, production } from './production.ts'
import { Batch, DynamicMesh, sculta, type Part } from './mesh.ts'
import { ACTORS, CITY, DETAILS } from './gpu.ts'
import type { makeSigns } from './signs.ts'
import type { Stage } from './stage.ts'

const ink = 0x262045,
  blueberry = 0x443398,
  plum = 0x6a2868,
  mint = belts.outside.colour,
  pink = belts.inside.colour,
  cream = 0xffedce,
  orange = 0xff8d38,
  lemon = 0xffea59,
  lavender = 0xb085ff
const flavours = [pink, mint, orange, lavender, lemon]
const sides = [-1, 1]
const ring = new T.TorusGeometry(1, 0.046, 6, 40).rotateX(Math.PI / 2)
const cylinder = new T.CylinderGeometry(1, 1, 1, 48)
const sphere = new T.SphereGeometry(1, 16, 11)
const fork = track.fork!
type Tiles = ReturnType<typeof makeSigns>['tiles']
export type Builder = (d: District, name: string, layer?: number, frame?: T.Matrix4) => void
export type InSight = (x: number, y: number, z: number, radius: number) => boolean
type Vec = [number, number, number]
const point = (p: Axis): Vec => [p.x, p.y, p.z]
const rod = (d: District, points: Vec[], r: number, c: number, k = 0) => {
  for (let i = 1; i < points.length; i++) {
    d.rod(points[i - 1], points[i], r, c, k)
    if (i + 1 < points.length) d.ball(...points[i], r, r, r, c, k)
  }
}

function crown(d: District, x: number, y: number, z: number, r: number, c: number, k = 1.24) {
  d.part(ring, c, k, d.place(x, y, z, r, r, r))
}
function drum(d: District, x: number, y: number, z: number, r: number, h: number, c: number, k = -2) {
  d.part(cylinder, c, k, d.place(x, y, z, r, h, r))
}

function sign(d: District, t: Tiles, n: number, x: number, y: number, w: number, h: number, c: number) {
  d.slab(x, y, 0, w + 0.46, h + 0.45, 1.01, 0.48, 0.19, ink, -2)
  d.slab(x, y, 0.46, w + 0.22, h + 0.25, 0.25, 0.11, 0.09, c, 1.8, 2)
  d.panel(x, y, 0.61, w, h, t.works[n], 0, 1.58)
  for (const side of sides) d.box(x, y + side * (h * 0.5 + 0.33), 0, w * 0.87, 0.073, 0.25, cream, 2.44)
}

function arches(add: Builder, t: Tiles) {
  for (const [s, id] of [
    [89, 0],
    [379, 6],
    [882, 0],
    [fork.start - 19, 1],
    [fork.end + 29, 4],
    [2680, 5],
    [4158, 3],
  ]) {
    const f = track.at(s)
    // Bank the gantry with the road. At Taffy Bend an upright frame
    // would put the left brace in the path of the wide chase camera.
    const basis = new T.Matrix4()
      .makeBasis(
        new T.Vector3(...point(f.right)),
        new T.Vector3(...point(f.up)),
        new T.Vector3(...point(f.forward)).negate(),
      )
      .setPosition(...point(f.pos))
    const d = new District()
    const width = id === 1 ? 12.4 : 10.2
    const h = id === 1 ? 10.1 : 9.76
    d.slab(0, -0.975, 0, width * 2 + 1.76, 1.17, 3.35, 0.72, 0.36, ink, -2)
    for (const side of sides) {
      const x = side * width
      const c = id === 1 ? (side < 0 ? mint : pink) : id === 5 ? orange : id === 3 ? mint : pink
      d.slab(x, 0.98, 0, 2.14, 3.44, 3.83, 0.87, 0.31, ink, -2, 2)
      d.slab(x, 2.44, 0, 2.21, 0.22, 3.88, 0.8, 0.091, c, 2, 2)
      d.post(x, h / 2, 0, 0.657, h + 0.5, c, -2)
      for (let k = 0; k < 4; k++) d.post(x, 3.44 + 1.21 * k, 0, 0.666, 0.48, cream, 1.2)
      d.ball(x, h, 0, 1.12, 1.14, 1.12, c, 1.82)
      d.ball(x, h + 1.66, 0, 0.39, 0.39, 0.39, lemon, 2.77)
      d.rod([x, 4.37, 0], [x * 0.72, h, 0], 0.23, lavender, -2)
      for (const h1 of [h - 1.31, h + 1.21]) d.rod([x, h1, 0], [0, h1, 0], 0.21, c, 1.27)
    }
    if (id === 1) {
      sign(d, t, 1, -5.44, h, 10.58, 3.27, mint)
      sign(d, t, 2, 5.44, h, 10.58, 3.27, pink)
    } else sign(d, t, id, 0, h, 14.56, 3.58, id === 6 ? lemon : pink)
    add(d, 'Candyworks gantry', DETAILS, basis)
  }
}

// Truss piers carry the elevated ribbon. Skip columns where a second
// stretch crosses underneath, and span the channel used by the ferries.
function piers(add: Builder) {
  const low = track.points.filter((p, i) => i % 7 === 0 && p.s >= track.entry && p.s <= track.exit)
  const ranges = [
    [132, fork.start, 0],
    [fork.start, fork.end, 0],
    [fork.start, fork.end, 1],
    [fork.end, track.exit - 56, 0],
  ]
  for (const [from, to, outside] of ranges) {
    let d = new District(),
      prev = from
    for (let s = from + 17; s < to; s += 53) {
      const p = track.at(s, !!outside)
      const { x, y, z } = p.pos
      const clear = low.every(
        (q) => Math.abs(q.s - s) < 48 || q.pos.y > y || (q.pos.x - x) ** 2 + (q.pos.z - z) ** 2 > 24 ** 2,
      )
      if (clear && !(x < 462 && z < 543) && !(outside && (s < from + 46 || s > to - 46))) {
        const colour = Math.floor(s / 53) % 2 === 0 ? mint : pink
        d.at(x, z, -roadYaw(p))
        d.post(0, y * 0.44 - 1, 0, 2.116, y * 0.92 + 2, blueberry, -2)
        d.post(0, y * 0.37, 0, 2.19, 0.624, colour, 1.14)
        d.slab(0, 0.41, 0, 8, 3.92, 8, 3.26, 0.89, ink, -2, 2)
        d.post(0, 2.27, 0, 3.44, 0.39, colour, 1.89)
        for (const side of sides) {
          const arm = side * 5.66
          const top = y + arm * p.right.y - 1.45
          d.rod([0, y - 11, 0], [arm * p.up.y, top, 0], 0.933, plum, -2)
          d.rod([0, y - 9.4, 0.882], [arm * p.up.y, top, 0.74], 0.174, colour, 2.07)
        }
      }
      if (d.pos.length && (s - prev > 370 || s + 53 >= to)) {
        add(d, 'Nougat truss', DETAILS)
        d = new District()
        prev = s
      }
    }
  }
  // Street returns are one-way. The open gates at the east seawall
  // carry traffic past the two short foundations before the road lifts.
  const footings = new District()
  for (const returning of [false, true]) {
    const z = returning ? 300 : 420
    footings.at(370, z, -Math.PI / 2)
    for (let i = 0; i < 19; i++) {
      const along = 5.1 + i * 3
      const h = track.at(returning ? track.exit - along : track.entry + along).pos.y
      // The box spans three sloping metres. Keep its high corner below
      // the tyre surface while the top still meets the deck underside.
      footings.box(0, (h - 1.95) * 0.5, -along, 17.22, h + 0.15, 3.01, ink, -2)
    }
    for (const side of sides) {
      const x = side * 9.29,
        c = returning ? pink : mint
      footings.post(x, 1.25, -4, 0.25, 2.99, c, 1.53)
      if (returning) {
        footings.ball(x, 2.61, -4, 0.933, 0.933, 0.24, pink, 1.39)
        footings.box(x, 2.61, -3.75, 1.23, 0.33, 0.067, cream, 2.7)
      } else footings.ball(x, 2.61, -4, 0.64, 0.64, 0.64, lemon, 2.12)
    }
  }
  add(footings, 'Sugar Pier foundations')
}

function ribbonLights(add: Builder, low: boolean) {
  // Cruise gets a full rail, Sport a low, segmented jelly kerb. On Pro
  // the illuminated chamfer in the road mesh is the only edge.
  for (const [from, to, outside] of [
    [102, fork.start, 0],
    [fork.start, fork.end, 0],
    [fork.start, fork.end, 1],
    [fork.end, track.exit - 32, 0],
  ]) {
    for (let begin = from; begin < to; begin += 229) {
      const d = new District()
      const end = Math.min(begin + 229, to)
      const split = from === fork.start
      for (const side of sides) {
        const c = split ? (outside ? mint : pink) : side < 0 ? mint : pink
        const count = Math.ceil((end - begin) / 6.5)
        let prev: Axis | undefined
        for (let i = 0; i <= count; i++) {
          const s = begin + ((end - begin) * i) / count
          const p = track.at(s, !!outside)
          const edge = (u: number, h: number) => onTrack(p, u * side, h)
          const a = low ? edge(8.66, 0.61) : edge(8.83, 1.27)
          if (split && (outside ? 1 : -1) === side && (s - from < 58 || to - s < 58)) {
            prev = undefined
            continue
          }
          if (prev && low) {
            // The short gaps keep the top of the kerb distinct from a
            // continuous barrier in the distance and in the rear mirror.
            const end = onTrack(track.at(s - 0.66, !!outside), side * 8.66, 0.61)
            d.rod(point(prev), point(end), 0.185, c, 1.65)
            if (i % 3 === 1) d.ball(...point(prev), 0.21, 0.21, 0.21, cream, 1.84)
          } else if (prev) {
            d.rod(point(prev), point(a), 0.105, c, 1.44)
            if (i % 3 === 1) {
              const t = i % 6 === 1 ? 2.98 : 1.52
              d.rod(point(edge(8.84, -0.62)), point(edge(8.84, t)), 0.148, blueberry, -2)
              d.rod(point(edge(8.84, t - 0.8)), point(edge(8.84, t)), 0.136, c, 2.37)
              if (t > 2) {
                d.ball(...point(edge(8.84, t)), 0.39, 0.428, 0.39, c, 1.79)
                d.rod(point(edge(8.84, 1.97)), point(edge(8.84, 2.22)), 0.166, cream, 2.65)
              }
            }
          }
          prev = a
        }
      }
      add(d, low ? 'Sugar kerb' : 'Sugar ribbon lights', DETAILS)
    }
  }
}

// The two lower bowls receive syrup from the packing hall. The runs are
// radial so the pipes cross both conveyors squarely, above the high lip.
const pour = [
  { x: 1116, z: 1252, r: 22, h: 25, c: orange },
  { x: 1171, z: 1370, r: 23, h: 30, c: mint },
]
// Rim heights are measured from sea level. Small kettles occupy the
// gap between the two lines so drivers can see the boiling surface.
const vats = [
  ...pour,
  { ...mixer, c: orange },
  { x: 1037, z: 1271, r: 9, h: 24, c: pink },
  { x: 1097.5, z: 1361, r: 9, h: 31, c: lemon },
  { x: 1166, z: 1446, r: 18, h: 43, c: lavender },
  { x: 862, z: 1398, r: 40, h: 65, c: mint },
  { x: 954, z: 1374, r: 46, h: 86, c: pink },
  { x: 925, z: 1460, r: 31, h: 50, c: orange },
  { x: 851, z: 1299, r: 22, h: 42, c: lemon },
  { x: 1030, z: 1472, r: 27, h: 43, c: lavender },
  { x: 972, z: 1585, r: 36, h: 57, c: mint },
  { x: 1157, z: 1614, r: 19, h: 59, c: pink },
  { x: 651, z: 1114, r: 24, h: 53, c: pink },
  { x: 688, z: 1118, r: 13, h: 41, c: mint },
]

function vat(d: District, r: number, h: number, c: number) {
  drum(d, 0, h * 0.49, 0, r * 0.96, h, ink)
  drum(d, 0, h * 0.57, 0, r, h * 0.59, blueberry)
  for (const y of [0.124, 0.24, 0.46, 0.693, 0.866, 0.972]) {
    crown(d, 0, h * y, 0, r, y > 0.8 ? cream : c, y === 0.693 ? 0.92 : -2)
    drum(d, 0, h * y + 0.052 * r, 0, r * 1.013, 0.027 * r, c, 2.29)
  }
  drum(d, 0, h * 0.574, 0, r * 1.007, h * 0.17, c, 0.86)
  for (let i = 0; i < 18; i++) {
    const a = (TAU * i) / 18,
      x = r * Math.sin(a),
      z = r * Math.cos(a)
    d.post(x, h * 0.55, z, 0.033 * r, h * 0.611, ink)
    d.post(x, h * 0.82, z, 0.034 * r, h * 0.095, cream, 1.16)
    d.ball(x, h * 0.932, z, r * 0.042, r * 0.047, r * 0.042, c, 1.95)
    if (!(i % 3)) {
      d.post(x, h + 1.48, z, 0.211, 3.48, cream)
      d.post(x, h + 3.2, z, 0.28, 1.36, c, 2.6)
    }
  }
  drum(d, 0, h - r * 0.034, 0, r * 0.981, r * 0.084, c, 1.01)
  crown(d, 0, h, 0, r * 1.016, c, 1.68)
  crown(d, 0, h - r * 0.073, 0, r * 1.035, ink, -2)
}

function chimney(d: District, x: number, z: number, h: number, r: number, c: number) {
  drum(d, x, h * 0.48, z, r * 1.011, h * 0.956, ink)
  for (let i = 0; i < 11; i++)
    drum(d, x, ((i + 1.55) * h) / 12, z, r * 1.044, h / 12, i % 2 === 0 ? c : cream, i % 2 === 0 ? -2 : 0)
  for (const y of [0.17, 0.713, 0.956, 1]) crown(d, x, h * y, z, r * 1.116, c, 1.97)
  drum(d, x, h * 0.984, z, r * 1.11, h * 0.041, ink)
  drum(d, x, h + 1, z, r * 0.828, 0.426, c, 2.21)
}

function plant(add: Builder, t: Tiles, indoor: Builder) {
  const d = new District().at(936, 1428)
  d.slab(0, 1, 0, 312, 5, 357, 67, 1.68, ink, -2, 9)
  d.slab(0, 3.2, 0, 314, 0.84, 358, 68, 0.218, cream, 1.04, 9)
  d.slab(0, 6, 0, 302, 6, 342, 65, 2.04, blueberry, -2, 9)
  for (const [x, z, w, l, h] of [
    [859, 1360, 102, 180, 21],
    [934, 1422, 229, 167, 26],
    [933, 1540, 193, 98, 20],
    [1005, 1407, 78, 117, 33],
  ]) {
    d.at(x, z)
    d.slab(0, h / 2, 0, w, h, l, 19, 2.6, plum, -3, 6)
    d.slab(0, h, 0, w + 0.815, 1.355, l + 0.84, 19, 0.42, pink, 1.7, 6)
    d.slab(0, h + 1, 0, w + 1.443, 1.168, l + 1.367, 20, 0.44, cream, -2, 6)
    for (const side of sides)
      for (let k = -4; k <= 4; k++) {
        d.slab(
          k * w * 0.082,
          h + 1.84,
          side * (l * 0.5 - 1.31),
          w * 0.073,
          1.925,
          2.499,
          0.82,
          0.92,
          k % 2 ? orange : pink,
          -2,
          2,
        )
      }
  }
  for (const [x, z, h, r, c] of [
    [797, 1331, 84, 7, pink],
    [814, 1327, 71, 6.4, mint],
    [799, 1357, 104, 8, orange],
    [1038, 1415, 115, 10, pink],
    [1010, 1430, 99, 9, lavender],
    [871, 1531, 90, 9, lemon],
    [894, 1525, 83, 9, pink],
  ]) {
    d.at(x, z)
    chimney(d, 0, 0, h, r, c)
  }
  d.at(0, 0)
  // Curved transfer pipes run from the kettles to the packing hall.
  for (let i = 0; i < 4; i++) {
    const x = i * 7.1
    const c = flavours[i]
    rod(
      d,
      [
        [854 + x, 19, 1542],
        [854 + x, 38, 1542],
        [854 + x, 44, 1540],
        [854 + x, 46, 1534],
        [854 + x, 46, 1488],
        [854 + x, 46, 1447],
        [854 + x, 41, 1442],
        [854 + x, 18, 1442],
      ],
      2.86,
      c,
      -2,
    )
    for (let k = 0; k < 8; k++)
      d.rod([854 + x, 46, 1451 + k * 10], [854 + x, 46, 1452 + k * 10], 3.07, cream, 1.8)
  }
  for (const [x, z, y, yaw] of [
    [918, 1297, 44, Math.PI],
    [1065, 1471, 33, Math.PI * 0.5],
    [924, 1592, 33, 0],
    [814, 1433, 35, -Math.PI * 0.5],
  ]) {
    d.at(x, z, yaw)
    for (const s of sides) d.post(s * 20, y * 0.5, 0, 1.43, y, ink)
    sign(d, t, 0, 0, y, 50, 13, pink)
  }
  add(d, 'Candyworks packing hall')
  for (const { x, z, c } of pour) {
    const pipe = new District().at(x, z, Math.atan2(vatX - x, vatZ - z))
    const y = 51
    rod(
      pipe,
      [
        [0, 11, 132],
        [0, y - 9, 132],
        [0, y - 3, 130],
        [0, y, 124],
        [0, y, 9],
        [0, y - 2, 3],
        [0, y - 7, 0],
        [0, y - 10, 0],
      ],
      2.18,
      c,
      -2,
    )
    for (let k = 11; k < 125; k += 12) {
      pipe.rod([0, y, k], [0, y, k + 1.6], 2.32, ink, -2)
      pipe.rod([0, y, k + 1.6], [0, y, k + 2.04], 2.34, cream, 1.7)
    }
    drum(pipe, 0, y - 10, 0, 3.31, 2, ink)
    crown(pipe, 0, y - 11, 0, 3.27, c, 2.36)
    indoor(pipe, 'Syrup pipe')
  }
  for (const { x, z, r, h, c } of vats) {
    const tank = new District().at(x, z)
    vat(tank, r, h, c)
    const place = inFactory({ x, y: h + 1, z }) ? indoor : add
    place(tank, 'Fruit syrup kettle')
  }
}

// Steam, domes and bubbles share one instanced draw per flavour. The top
// rises, sheds pearls, then settles back into its glowing metal bezel.
function simmer(root: T.Group, jelly: T.Material) {
  const rnd = random(389)
  const bubbles = Array.from({ length: 18 }, () => ({
    a: rnd() * TAU,
    k: Math.sqrt(rnd()) * 0.8,
    size: 0.046 + rnd() * 0.164,
    rise: 0.28 + rnd() * 0.57,
    phase: rnd(),
  }))
  const matrix = new T.Matrix4()
  const groups = flavours.map((c) => {
    const tanks = vats.filter((v) => v.c === c)
    const body = new Batch().part(sphere, c, 4).geometry()
    const mesh = new DynamicMesh(body, jelly, tanks.length * (1 + bubbles.length) + 8)
    mesh.name = 'Boiling jelly'
    mesh.layers.set(ACTORS)
    root.add(mesh)
    return { tanks, mesh }
  })
  return (time: number, eye: T.Vector3, inside: boolean, open: boolean, see: InSight) => {
    for (const { tanks, mesh } of groups) {
      let n = 0
      for (const tank of tanks) {
        const { x, z, h, r } = tank
        const dist = (eye.x - x) ** 2 + (eye.z - z) ** 2
        if (dist > 521 ** 2 || !see(x, h + r * 0.4, z, r * 1.51 + 7)) continue
        const under = inFactory({ x, y: h + 1, z })
        if ((under && !open) || (inside && !under && h > factory.roof)) continue
        const b = time * 1.96 + x
        const height = r * (0.303 + 0.062 * Math.cos(b) + 0.021 * Math.cos(b * 2.18))
        mesh.setMatrixAt(n++, matrix.makeScale(0.983 * r, height, 0.983 * r).setPosition(x, h + 0.56, z))
        if (pour.includes(tank)) {
          for (let i = 0; i < 8; i++) {
            const t = (time * 1.29 + i * 0.125) % 1
            const y = 40.6 - t * t * (40.6 - h)
            const w = 1.96 + 0.28 * Math.cos(t * 7 + time * 12)
            mesh.setMatrixAt(n++, matrix.makeScale(w, 2.5 + t, w).setPosition(x, y, z))
          }
        }
        for (const q of bubbles) {
          if (dist > 180 ** 2 && q.size < 0.124) continue
          const t = (time * q.rise + q.phase + x * 0.113) % 1
          const a = q.a + 0.125 * time
          const u = Math.cos(a) * r * q.k,
            v = Math.sin(a) * r * q.k
          const bounce = Math.sin(t * Math.PI)
          const rad = q.size * r * (0.3 + 0.72 * bounce)
          const y = h + Math.sqrt(1 - q.k ** 2) * height + (1.03 * t - 0.19) * r * q.rise * 1.95
          const s = Math.max(0.02, Math.min(1, (1 - t) * 5, under ? (factory.roof - y) / rad : 1))
          if (under && y > factory.roof) continue
          mesh.setMatrixAt(
            n++,
            matrix
              .makeScale(rad * s, rad * s * (1.151 + 0.124 * Math.cos(b + t * 9)), rad * s)
              .setPosition(x + u, y, z + v),
          )
        }
      }
      mesh.active = n
      mesh.visible = n > 0
      if (n) mesh.instanceMatrix.needsUpdate = true
    }
  }
}

// Steam pipes, little batch boilers and a running packaging line across
// the road. The wrappers have a pleated Sculta loft at each end.
function packingLine(add: Builder, root: T.Group, jelly: T.Material, parts: Part[]) {
  const lines = [
    [590, 704, 42, 0, orange, 88],
    [590, 1038, 44, 0, mint, 86],
    [966, 1227, 47, Math.PI / 2, pink, 123],
    [discharge, 1487, 43.2, 0, lemon, 110],
    [760, 1680, 62, Math.PI / 2, lavender, 87],
  ]
  const matrix = new T.Matrix4(),
    rotation = new T.Quaternion(),
    angle = new T.Euler(),
    scale = new T.Vector3(2, 2, 2),
    pos = new T.Vector3()
  const runs = lines.map(([x, z, y, yaw, c, w], i) => {
    const frame = new District().at(x, z, yaw)
    for (const side of sides) {
      const u = side * w * 0.5
      frame.slab(u, y * 0.5, 0, 14, y, 20, 5, 1.69, blueberry, -3, 4)
      frame.slab(u, y - 4.58, 0, 15, 1.31, 20.6, 5, 0.34, c, 1.81)
      frame.slab(u, y + 1.91, 0, 17, 6.34, 22, 5, 1.73, c, -2)
      frame.slab(u, y + 5, 0, 17.3, 0.438, 22.2, 5, 0.19, cream, 1.8)
      chimney(frame, u, 0, y + 24, 4.6, c)
      for (const h of [0, -2.79]) {
        frame.box(0, y + h, side * 3, w, 0.378, 0.399, c, 1.484)
      }
      for (let k = -8; k < 8; k++) {
        const u = (w * k) / 16
        frame.rod(
          [u, y - (k % 2 ? 2.79 : 0), side * 3],
          [u + w / 16, y - (k % 2 ? 0 : 2.79), side * 3],
          0.178,
          cream,
          -2,
        )
      }
    }
    frame.slab(0, y - 1.65, 0, w, 1.89, 5.74, 0.745, 0.47, ink, -2)
    frame.box(0, y - 0.272, 0, w, 0.485, 4.83, c, -2)
    add(frame, 'Bonbon conveyor')
    const geo = new Batch()
      .model(parts, { candy: [c, 4], tie: [lemon, 6], cream: [cream, 6], foil: [c, 1] })
      .geometry()
    const n = Math.floor(w / 12)
    const mesh = new T.InstancedMesh(geo, jelly, n)
    mesh.layers.set(ACTORS)
    mesh.name = 'Twisted bonbons'
    // The occupied interval is fixed, even when sweets wrap at an end.
    mesh.boundingSphere = new T.Sphere(new T.Vector3(x, y + 2, z), w * 0.5 + 5)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
    const enclosed = inFactory({ x, y, z })
    return (time: number, eye: T.Vector3, open: boolean) => {
      mesh.visible = (!enclosed || open) && (eye.x - x) ** 2 + (eye.z - z) ** 2 < 276 ** 2
      if (!mesh.visible) return
      for (let k = 0; k < n; k++) {
        const u = (((k / n + (time * 8) / w) % 1) - 0.5) * w * (i % 2 ? -1 : 1)
        rotation.setFromEuler(angle.set(0.17 * Math.sin(k * 41 + time * 3.5), yaw, 0.04, 'YXZ'))
        pos.set(frame.worldX(u, 0), y + 1.98, frame.worldZ(u, 0))
        mesh.setMatrixAt(k, matrix.compose(pos, rotation, scale))
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  })
  return (time: number, eye: T.Vector3, open: boolean) => {
    for (const draw of runs) draw(time, eye, open)
  }
}

function crew(root: T.Group, add: Builder, t: Tiles, jelly: T.Material, parts: Part[]) {
  const actors: { mascot: T.Mesh; yaw: number; size: number }[] = []
  for (const [x, z, yaw, size, height, c] of [
    [497, 377, -Math.PI * 0.44, 9, 19, pink],
    [605, 1265, -Math.PI * 0.9, 13, 27, mint],
    [864, 1178, -Math.PI * 0.241, 8.32, 27, lemon],
    [1068, 1188, -Math.PI * 0.58, 7.6, 30, pink],
    [1109, 1653, Math.PI, 13, 31, lavender],
    [714, 1608, 0.6, 11, 30, orange],
  ]) {
    const d = new District().at(x, z, yaw)
    drum(d, 0, height * 0.5 - 1, 0, size * 1.59, height + 1, blueberry)
    for (const h of [0.26, 0.53, 0.76, 0.943]) crown(d, 0, height * h, 0, size * 1.648, c)
    drum(d, 0, height - 0.42, 0, size * 1.77, 1.32, cream)
    d.at(x + Math.sin(yaw) * 1.71 * size, z + Math.cos(yaw) * 1.71 * size, yaw)
    sign(d, t, 0, 0, height * 0.733, size * 2.92, size * 0.69, c)
    add(d, 'Confectioner stand')
    const model = new Batch()
      .model(parts, {
        jelly: [c, 4],
        icing: [0xfff6ed, 5],
        band: [0xf2436f, 4],
        glint: [0xfff8dd, 6],
        gold: [lemon, 6],
        blush: [0xff5088, 5],
        ink: [0x260e36, 7],
      })
      .geometry()
    const mascot = new T.Mesh(model, jelly)
    mascot.name = 'Jelly confectioner'
    mascot.position.set(x, height, z)
    mascot.rotation.order = 'YXZ'
    mascot.layers.set(ACTORS)
    actors.push({ mascot, yaw, size })
    root.add(mascot)
  }
  return (time: number) => {
    for (const { mascot, yaw, size } of actors) {
      const t = time * 2.355 + mascot.position.x
      const rise = 1 + 0.057 * Math.sin(t * 2)
      mascot.rotation.set(0, yaw + 0.163 * Math.cos(t * 0.437), 0.087 * Math.sin(t), 'YXZ')
      mascot.scale.set(size / Math.sqrt(rise), size * rise, size / Math.sqrt(rise))
    }
  }
}

export async function buildCandyworks(stage: Stage, city: T.Material, jelly: T.Material, tiles: Tiles) {
  const [bonbon, chef, gummy] = await Promise.all(['bonbon', 'confectioner', 'gummy'].map(sculta))
  const root = new T.Group()
  root.name = 'Candyworks'
  const scenery: { mesh: T.Mesh; bounds: T.Sphere; interior: boolean; level?: number }[] = []
  const batch =
    (interior: boolean, level?: number): Builder =>
    (d, name, layer = CITY, frame) => {
      const geometry = d.geometry()
      if (frame) geometry.applyMatrix4(frame)
      const mesh = new T.Mesh(geometry, city)
      mesh.matrixAutoUpdate = false
      mesh.name = name
      mesh.layers.set(layer)
      root.add(mesh)
      scenery.push({ mesh, bounds: mesh.geometry.boundingSphere!, interior, level })
    }
  const add = batch(false),
    indoor = batch(true)
  arches(add, tiles)
  piers(add)
  ribbonLights(batch(false, 0), false)
  ribbonLights(batch(false, 1), true)
  plant(add, tiles, indoor)
  buildFactory(add, tiles.works, indoor)
  const mould = production(indoor, root, city, jelly, gummy)
  const boil = simmer(root, jelly)
  const wrap = packingLine(add, root, jelly, bonbon)
  const greet = crew(root, add, tiles, jelly, chef)
  const clip = new T.Frustum(),
    view = new T.Matrix4(),
    bound = new T.Sphere()
  const see: InSight = (x, y, z, radius) => {
    bound.center.set(x, y, z)
    bound.radius = radius
    return clip.intersectsSphere(bound)
  }
  const all = () => true
  stage.scene.add(root)
  return (time: number, mirror = false, difficulty = 0) => {
    const eye = stage.camera.position
    root.visible = eye.x > -380 && eye.z > -380
    if (!root.visible) return
    // Only the transparent actors lack automatic per-object culling.
    // In the cockpit they may also appear in the rear-facing camera.
    const visible = mirror ? all : see
    if (!mirror) {
      stage.camera.updateMatrixWorld()
      view.multiplyMatrices(stage.camera.projectionMatrix, stage.camera.matrixWorldInverse)
      clip.setFromProjectionMatrix(view, stage.camera.coordinateSystem)
    }
    // Allow for the entire sight line through both open shutters, but
    // hide the contents of the building when driving over the roof.
    const inside = inFactory(eye)
    const open =
      inside ||
      (eye.y < factory.roof &&
        ((eye.x <= factory.west && (eye.x - factory.west) ** 2 + (eye.z - feed) ** 2 < 206 ** 2) ||
          (eye.z >= factory.south && (eye.x - discharge) ** 2 + (eye.z - factory.south) ** 2 < 206 ** 2)))
    for (const { mesh, bounds, interior, level } of scenery) {
      const range = (mesh.layers.isEnabled(CITY) ? 549 : 321) + bounds.radius
      mesh.visible =
        (level === undefined || difficulty === level) &&
        (!interior || open) &&
        eye.distanceToSquared(bounds.center) < range * range
    }
    boil(time, eye, inside, open, visible)
    mould(time, eye, open, visible)
    wrap(time, eye, open)
    greet(time)
  }
}
