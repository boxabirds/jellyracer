import * as T from 'three/webgpu'
import { factory, feed, liftX, scrap } from '../game/candy.ts'
import { noEntry } from './access.ts'
import { candyTrack, onTrack } from '../game/skyway.ts'
import {
  armWidth,
  carryReach,
  workers,
  chutes,
  floorObstacles,
  flavours,
  floorY as y,
  gapRadius,
  islands,
  rollHeight,
  vats,
  type Kettle,
} from '../game/works.ts'
import { distance, random, TAU } from '../game/math.ts'
import { clearanceAbove } from './headroom.ts'
import { District } from './district.ts'
import { artTexture, canvas2d, DETAILS } from './gpu.ts'

const black = 0x201c37,
  steel = 0x53486a,
  copper = 0xd65834,
  yellow = 0xffb524,
  cream = 0xffedd0,
  mint = 0x44ffda
const sides = [-1, 1]
const turn = Math.PI / 2

// An epoxy floor cast as one continuous surface. Compression humps in the
// outer aisles use the same height function as the wheel contacts.
function tiles() {
  const geo = new T.PlaneGeometry(factory.east - factory.west, factory.south - factory.north, 240, 192)
  geo.rotateX(-Math.PI / 2).translate(960, y - 0.012, (factory.north + factory.south) / 2)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + rollHeight(p.getX(i), p.getZ(i)))
  geo.computeVertexNormals()
  const d = new District()
  d.part(geo, 0x666984, -10)
  // Bake soft contact shadows at the base of each machine. Only touch
  // nearby floor vertices, and combine overlaps by their darkest value.
  const ao = new Float32Array(p.count).fill(1)
  for (const o of floorObstacles) {
    const i0 = Math.max(0, Math.floor((o.x - o.hw - 7 - factory.west) / 2))
    const i1 = Math.min(240, Math.ceil((o.x + o.hw + 7 - factory.west) / 2))
    const j0 = Math.max(0, Math.floor((o.z - o.hd - 7 - factory.north) / 2))
    const j1 = Math.min(192, Math.ceil((o.z + o.hd + 7 - factory.north) / 2))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * 241 + i
        const dx = Math.max(0, Math.abs(p.getX(k) - o.x) - o.hw + o.r)
        const dz = Math.max(0, Math.abs(p.getZ(k) - o.z) - o.hd + o.r)
        const dist = Math.max(0, Math.hypot(dx, dz) - o.r)
        ao[k] = Math.min(ao[k], 1 - 0.83 * Math.exp(-dist * 0.48))
      }
  }
  for (let i = 0; i < p.count; i++) for (let j = 0; j < 3; j++) d.rgba[4 * i + j] *= ao[i]
  geo.dispose()
  const start = candyTrack.covers[0][0] + 8
  const end = candyTrack.sections.find((s) => s.name === 'Sugar lift')!.start
  // Painted double lines, deliberately flush at intersections. The same
  // broken chevrons thread the receiving dock, load bays and sugar lift.
  for (let s = start + 1.5; s < end; s += 3) {
    const { pos, forward } = candyTrack.at(s)
    if (vats.some((v) => distance(v, pos) < v.r + 1)) continue
    d.at(pos.x, pos.z, Math.atan2(forward.x, forward.z))
    for (const side of sides) {
      d.box(side * 8.33, y, 0, 0.43, 0.02, 3.3, black)
      d.box(side * 8.33, y + 0.012, 0, 0.238, 0.018, 3.1, yellow, 0.66)
      if (Math.floor((s - start) / 3) % 4 === 0) {
        d.box(side * 0.84, y + 0.02, 0, 2.06, 0.028, 0.38, mint, 1.03, side * 0.47)
        d.box(side * 4.08, y + 0.005, 0, 0.14, 0.015, 2.5, cream, 0.48)
      }
    }
  }
  for (const w of workers) {
    if (w.job > 1) continue
    const angle = Math.atan2(w.x - w.x1, w.z - w.z1)
    const x = w.x1 + Math.sin(angle) * carryReach,
      z = w.z1 + Math.cos(angle) * carryReach
    const h = y + rollHeight(x, z)
    d.at(x, z, angle)
    d.box(0, h + 0.037, 0, 2.86, 0.083, 2.56, black)
    for (const k of sides) {
      d.box(k * 1.38, h + 0.078, 0, 0.26, 0.076, 2.64, yellow, 0.72)
      d.box(0, h + 0.078, k * 1.31, 2.82, 0.076, 0.18, yellow, 0.72)
    }
    for (let i = -3; i <= 3; i++) d.box(i * 0.36, h + 0.093, 0, 0.29, 0.14, 2.29, copper, -2)
  }
  // Delimit the shipping and returns lanes.
  for (const [x, z, a, w] of [
    [1072, 1311, 0, 59],
    [958, 1187, 0, 102],
    [1113, 1416, turn, 76],
    [1096, 1472, 0, 66],
    [1064, 1451, turn, 69],
    [786, 1403, turn, 63],
    [881, 1497, 0, 115],
    [1020, 1228, 0, 60],
  ]) {
    d.at(x, z, a)
    for (const k of sides)
      for (let i = -w / 2; i < w / 2; i += 6) {
        const h = rollHeight(d.worldX(i, k * 5), d.worldZ(i, k * 5))
        if (!h) d.box(i, y + 0.01, k * 5, 3.1, 0.023, 0.26, cream, 0.34)
      }
  }
  return d
}
function rack(d: District, w: number, b: number, c: number, seed: number, limit: number) {
  const rnd = random(227 + seed)
  const count = Math.max(2, Math.round((2 * w) / 7))
  const span = (2 * w) / count
  const levels = Math.min(Math.floor((limit - 0.55) / 3.75), seed % 3 === 0 ? 4 : 3)
  const top = y + levels * 3.75
  for (const s of sides) {
    for (let i = 0; i <= count; i++) {
      const x = i * span - w
      d.box(x, (y + top) * 0.5, s * (b - 0.23), 0.38, top - y, 0.42, steel, -2)
      d.box(x, y + 0.68, s * (b - 0.23), 0.58, 1.36, 0.63, yellow, 0.34)
      d.box(x, y + 0.69, s * (b - 0.23), 0.6, 0.29, 0.67, black)
    }
    d.box(0, top, s * (b - 0.23), 2 * w + 0.48, 0.68, 0.52, copper, -2)
    d.box(0, top + 0.39, s * (b - 0.23), 2 * w + 0.49, 0.15, 0.51, c, 1.54)
  }
  for (let h = 0; h < levels; h++) {
    const base = y + 0.46 + h * 3.75
    d.box(0, base, 0, 2 * w, 0.41, b * 2, copper, -2)
    for (let i = 0; i < count; i++) {
      const x = -w + span * (i + 0.5)
      if (h > 0 && rnd() < 0.28) continue
      const height = 1.11 + 1.66 * rnd()
      const tint = rnd() > 0.5 ? c : 0xde9863
      const z = b - 0.58
      d.box(x, base + 0.35, 0, span - 0.58, 0.25, z * 2, 0x7c3d3c)
      d.box(x, base + 0.47 + height / 2, 0, span - 1, height, z * 2 - 0.29, tint, -2)
      for (const s of sides) {
        d.box(x + s * span * 0.22, base + 0.48 + height / 2, 0, 0.22, height + 0.038, z * 2 - 0.172, cream)
        d.box(x, base + 0.66 + height * 0.41, s * (z - 0.063), 1.27, 0.81, 0.036, cream, 0.24)
        for (let b = 0; b < 4; b++)
          d.box(
            x - 0.36 + b * 0.22,
            base + 0.69 + height * 0.4,
            s * (z - 0.038),
            b === 2 ? 0.18 : 0.075,
            0.52,
            0.042,
            black,
          )
      }
    }
  }
  for (const s of sides) {
    const x = s * (w - 0.19)
    for (const t of sides) d.rod([x, y + 0.24, t * (b - 0.33)], [x, top, -t * (b - 0.33)], 0.146, cream, -2)
    d.box(x, (y + top) / 2, 0, 0.46, 1.24, 2 * b - 0.31, c, -2)
  }
}
function vessel(d: District, r: number, c: number, i: number, limit: number) {
  const h = Math.min(7.2 + (i % 4) * 1.4, limit - 3.62)
  const body = new T.CylinderGeometry(r - 0.52, r - 0.52, h, 28)
  d.part(body, steel, -2, d.place(0, y + h / 2, 0))
  body.dispose()
  d.ball(0, y + h - 0.29, 0, r - 0.52, 2.36, r - 0.52, c, -2)
  for (const a of [0.4, 1.25, h * 0.54, h - 0.42]) {
    d.post(0, y + a, 0, r, 0.62, black, -2)
    d.post(0, y + a + 0.27, 0, r + 0.02, 0.13, a < 1 ? yellow : c, 1.46)
  }
  for (let k = 0; k < 10; k++) {
    const a = (k * TAU) / 10
    const x = (r - 0.35) * Math.sin(a),
      z = (r - 0.35) * Math.cos(a)
    d.post(x, y + h / 2, z, 0.238, h, copper, -2)
    d.post(x, y + h * 0.73, z, 0.29, h * 0.28, cream, 0.57)
  }
  d.post(0, y + h + 1.7, 0, 2, 2.34, black, -2)
  d.post(0, y + h + 2.9, 0, 2.04, 0.27, c, 1.75)
  d.post(0, y + h + 3, 0, 0.82, 1.12, copper, -2)
  // Two gauges and a food-safe tap.
  d.rod([0, y + 2.2, r - 0.51], [0, y + 2.2, r + 0.28], 0.49, steel, -2)
  d.ball(0, y + 2.2, r + 0.33, 0.36, 0.36, 0.19, yellow, 1.2)
}
// Low cooling trays and pallet buffers fit below the banked belts.
function lowBed(d: District, w: number, b: number, c: number, round: boolean, limit: number) {
  const h = Math.min(2.72, limit * 0.64)
  if (round) {
    d.post(0, y + h / 2, 0, w, h, steel, -2)
    d.post(0, y + h, 0, w + 0.06, 0.22, black)
    d.post(0, y + h + 0.11, 0, w - 0.48, 0.17, c, -11)
    for (let j = 0; j < 16; j++) {
      const x = Math.sin((j * TAU) / 16) * (w - 0.12),
        z = Math.cos((j * TAU) / 16) * (w - 0.12)
      d.post(x, y + h / 2, z, 0.18, h, copper, -2)
      d.post(x, y + h * 0.7, z, 0.19, h * 0.31, yellow, 0.9)
    }
    return
  }
  d.slab(0, y + h / 2, 0, 2 * w, h, 2 * b, 1.8, 0.23, steel, -2)
  for (const k of sides) {
    d.box(0, y + h - 0.31, k * b, 2 * w - 2, 0.19, 0.18, yellow, 0.65)
    d.box(0, y + h, k * (b - 0.55), 2 * w - 0.71, 0.24, 0.54, copper, -2)
  }
  for (let i = 1 - w; i < w; i += 1.11) d.rod([i, y + h, -b + 0.52], [i, y + h, b - 0.52], 0.25, black, -2)
  for (let i = 2.2 - w; i < w - 1; i += 4.21)
    d.slab(i, y + h + 0.44, 0, 3.6, 0.56, 2 * b - 2, 0.71, 0.17, c, -2)
}
function filler(d: District, w: number, b: number, c: number) {
  d.slab(0, y + 1.94, 0, w * 2, 3.81, b * 2, 1.8, 0.53, steel, -2)
  for (const s of sides) {
    d.box(0, y + 2.22, s * b, 2 * w - 1.8, 0.47, 0.12, c, 1.03)
    for (let x = -w + 2; x < w - 1; x += 2.2) d.box(x, y + 1.16, b * s, 0.44, 0.9, 0.16, black)
  }
  for (let x = -w + 1; x < w; x += 2.6)
    d.rod([x, y + 3.82, -b + 0.3], [x, y + 3.82, b - 0.3], 0.39, copper, -2)
  for (const s of sides) {
    d.slab(s * (w - 2), y + 5.11, 0, 3.1, 6.21, b * 2, 1.14, 0.34, c, -2)
    d.box(s * (w - 2), y + 6.15, 0, 3.33, 0.21, b * 2 + 0.13, cream, 1.59)
  }
  for (let i = -w + 5; i < w - 3; i += 4) d.ball(i, y + 4.94, 0, 1.77, 1.48, 1.79, c, -2)
}
// Split foil, licorice offcuts and loose sprinkles are confined to the
// outdoor returns yard. The service floor stays clean.
function sweepings() {
  const d = new District()
  const rnd = random(1353)
  for (let i = 0; i < 343; i++) {
    const x = scrap.west + 2 + (scrap.east - scrap.west - 4) * rnd()
    const z = scrap.north + 2 + (scrap.south - scrap.north - 4) * rnd()
    d.at(x, z, rnd() * TAU)
    const c = flavours[i % flavours.length]
    if (i % 4 === 0) {
      const a = rnd() * 1.57
      const u = 0.42 + rnd() * 0.69
      for (let j = 0; j < 6; j++) {
        d.rod(
          [j * 0.43, y + 0.09 + 0.17 * Math.sin(j * a), 0.3 * Math.sin(j)],
          [(j + 1) * 0.43, y + 0.09 + 0.17 * Math.sin((j + 1) * a), 0.3 * Math.sin(j + 1)],
          u * 0.23,
          c,
          -2,
        )
      }
    } else if (i % 4 === 1) {
      const l = 0.5 + rnd() * 1.04
      const mat = new T.Matrix4().makeRotationX(0.57)
      for (let j = 0; j < 3; j++) {
        const paper = new T.BoxGeometry(l, 0.04, l * 0.52)
        paper.applyMatrix4(j % 2 ? mat : mat.clone().invert())
        d.part(paper, j === 1 ? cream : c, -2, d.place(0, y + 0.18 * l, (j - 1) * l * 0.42))
        paper.dispose()
      }
    } else
      for (let j = 0; j < 3; j++)
        d.box(rnd(), y + 0.088, rnd(), 0.27 + rnd() * 0.52, 0.16, 0.19, c, -2, rnd() * TAU)
  }
  return d
}
function returns(d: District, w: number, b: number, c: number, i: number) {
  const rnd = random(412 + i)
  d.slab(0, y + 1.72, 0, w * 2, 3.44, b * 2, 1, 0.41, 0x26716a, -2)
  d.slab(0, y + 3.38, 0, w * 2 + 0.32, 0.57, b * 2 + 0.32, 0.91, 0.21, copper, -2)
  for (const s of sides) {
    for (let j = 1; j < 2 * w - 1; j += 2.5) d.box(j - w, y + 1.65, s * b, 0.35, 2.55, 0.37, steel)
    for (let j = -2; j <= 2; j++) d.box(j * 1.28, y + 2.85, s * (b + 0.3), 0.57, 0.85, 0.09, yellow)
  }
  for (let j = 0; j < 38; j++) {
    const r = 0.47 + rnd() * 2
    const a = rnd() * TAU
    const u = Math.sqrt(rnd())
    const x = w * Math.cos(a) * u,
      z = b * Math.sin(a) * u
    const shade = j % 2 === 0 ? c : flavours[j % 5]
    d.ball(x, y + 3.34 + 2 * (1 - u), z, r, r * (0.45 + rnd()), r * 0.82, shade, -2)
    const dx = x * 1.45,
      dz = z * 1.57
    if (j % 3 === 0) d.box(dx, y + 0.08, dz, r * 1.7, 0.12, r * 0.84, cream, 0.16, a)
    else d.ball(dx, y + 0.08, dz, r * 0.65, r * 0.37, r, shade, -2)
  }
}

// Each vat has fixed take-offs and one rotating, driveable centre span.
function kettle(d: District, v: Kettle) {
  const c = flavours[v.dye]
  d.at(v.x, v.z, -v.axis)
  // Ceiling-fed syrup lines. Their elbows stay well outside the swept
  // arm and the approaches, leaving the vault over the jump clear.
  for (const side of sides) {
    const z = side * (v.r * 0.27 + 11.8)
    const a = side * 3.71
    const h = y + 13.5 + (v.dye % 2) * 2.1
    const top = factory.roof - 5.7
    d.post(a, (top + h) * 0.5, z, 1.23, top - h, copper, -2)
    d.post(a, top + 2.9, z, 1.51, 5.87, black, -2)
    for (const k of [0.04, 0.31, 0.56, 0.94]) {
      d.post(a, h + k * (top - h), z, 1.5, 0.46, steel, -2)
      d.post(a, h + 0.35 + k * (top - h), z, 1.56, 0.23, cream, 0.81)
    }
    d.post(a, h - 0.39, z, 2.02, 1.57, black, -2)
    d.post(a, h - 0.92, z, 2.08, 0.26, c, 2.68)
    d.post(a, h - 0.17, z, 2.066, 0.17, yellow, 1.14)
    d.post(a, (y + h - 1) * 0.5, z, 1.18, h - y - 1, c, -14)
    d.ball(a, y + 0.18, z, 3.28, 1.13, 3.28, c, -14)
    d.ball(a, y + 0.17, z, 4.1, 0.34, 4.1, c, -11)
  }
  const disk = new T.CircleGeometry(v.r, 72).rotateX(-turn)
  d.part(disk, c, -11, d.place(0, y + 0.017, 0))
  disk.dispose()
  for (let i = 0; i < 72; i++) {
    const a = (TAU * i) / 72,
      b = (TAU * (i + 1)) / 72
    const x = Math.cos(a) * v.r,
      z = Math.sin(a) * v.r
    if (Math.abs(z) < 9.37 || Math.abs(Math.sin(b) * v.r) < 9.37) continue
    for (const h of [0.26, 0.66])
      d.rod(
        [x, y + h, z],
        [Math.cos(b) * v.r, y + h, Math.sin(b) * v.r],
        h > 0.5 ? 0.13 : 0.41,
        h > 0.5 ? c : i % 2 ? yellow : black,
        h > 0.5 ? 1.69 : -2,
      )
    if (!(i % 4)) d.post(x, y + 0.59, z, 0.19, 1.17, black)
  }
  for (const s of sides) {
    const w = v.r - gapRadius
    const x = s * (gapRadius + w * 0.5)
    d.box(x, y - 0.02, 0, w, 0.18, 18.54, steel, -2)
    for (const k of sides) {
      d.box(x, y + 0.091, k * 8.86, w, 0.13, 0.57, yellow, 0.88)
      for (let i = 0; i < w - 1; i += 2)
        d.box(s * (gapRadius + i + 0.67), y + 0.163, k * 8.86, 0.88, 0.044, 0.57, black)
      for (let j = 0; j < 3; j++)
        d.box(
          s * (gapRadius + j * 1.71 + 1.11),
          y + 0.088,
          k * 1.66,
          0.61,
          0.038,
          3.91,
          yellow,
          1.11,
          s * k * 0.49,
        )
      d.post(s * (gapRadius + 1), y + 1.84, k * 9.31, 0.33, 3.77, black, -2)
      d.post(s * (gapRadius + 1), y + 3.71, k * 9.31, 0.64, 0.82, steel)
    }
    for (let i = 2; i < w - 2; i += 1.91) d.box(s * (gapRadius + i), y + 0.079, 0, 0.052, 0.018, 15.4, black)
  }
}
export function rotatingSpan() {
  const d = new District()
  d.box(0, 0, 0, 2 * gapRadius, 0.14, armWidth * 2, black, -2)
  for (let i = 1 - gapRadius; i < gapRadius; i++)
    d.box(i, 0.076, 0, 0.93, 0.018, armWidth * 2 - 0.44, steel, -2)
  for (const s of sides) {
    d.box(0, 0.139, s * (armWidth - 0.24), gapRadius * 2, 0.18, 0.48, mint, 1.31)
    for (let x = -gapRadius + 1; x < gapRadius; x += 2)
      d.box(x, 0.109, s * (armWidth - 1.15), 1.05, 0.054, 0.71, yellow, 0.76, 0.36)
  }
  // Twin hydraulic beams, a centre slew bearing and illuminated rails
  // rotate as one rigid unit. Leave the whole tread flat for tyres.
  for (const k of sides) {
    const z = (armWidth + 0.14) * k
    d.box(0, 0.24, z, 25.8, 0.52, 0.82, copper, -2)
    d.box(0, 0.57, z, 25.9, 0.19, 0.83, black, -2)
    d.slab(0, 0.92, z, 3.9, 1.77, 1.21, 0.48, 0.21, yellow, -2)
    d.rod([0, 1.12, z - 0.81], [0, 1.12, z + 0.81], 0.61, black, -2)
    d.rod([0, 1.12, z - 0.91], [0, 1.12, z + 0.91], 0.39, cream, 0.52)
    for (const s of sides) {
      const x = 11.79 * s
      d.rod([s, 1.49, z], [x, 0.62, z], 0.193, cream, -2)
      d.rod([s, 1.49, z], [s * 6.1, 1.08, z], 0.311, copper, -2)
      d.rod([s * 5.77, 1.1, z], [s * 6.14, 1.08, z], 0.356, black)
      d.post(x, 0.62, z, 0.41, 1.14, steel, -2)
      d.post(x, 1.24, z, 0.367, 0.25, mint, 1.9)
      for (let i = 1; i < 6; i++) d.box(s * (1.32 + i * 1.64), 0.53, z, 0.74, 0.37, 0.866, yellow, 0.66, 0.18)
    }
  }
  d.post(0, 0.093, 0, 3.72, 0.03, black, -2)
  d.post(0, 0.117, 0, 3.3, 0.027, yellow, 0.76)
  d.post(0, 0.141, 0, 3.15, 0.03, steel, -2)
  for (let i = 0; i < 8; i++)
    d.post(2.62 * Math.sin((i * TAU) / 8), 0.16, 2.62 * Math.cos((i * TAU) / 8), 0.179, 0.11, cream, -2)
  return d
}
// Follow the bank and the curve instead of straight struts poking
// through the high side of the deck. A low solid plinth marks the ramp.
function liftBase(d: District) {
  d.at(0, 0)
  const start = candyTrack.production!.lift
  for (let i = 4; i < 98; i += 1.22) {
    const section = candyTrack.at(start + i)
    const yaw = Math.atan2(section.forward.x, section.forward.z)
    for (const s of sides) {
      const a = onTrack(section, s * 8.22, -0.43)
      const h = a.y - y
      if (h <= 0.12) continue
      d.box(a.x, y + h * 0.5, a.z, 0.72, h, 1.77, steel, -2, yaw)
      if (h > 0.8)
        d.box(a.x, y + 0.37, a.z, 0.78, 0.62, 1.78, Math.floor(i / 2) % 2 ? black : yellow, 0.23, yaw)
      if (h > 1.85) d.box(a.x, y + 1.61, a.z, 0.77, 0.102, 1.77, mint, 1.17, yaw)
    }
  }
  const cross = candyTrack.at(start + 97)
  for (let u = -8; u < 8; u++) {
    const a = onTrack(cross, u, -0.49)
    d.post(a.x, (a.y + y) / 2, a.z, 0.76, a.y - y, u % 4 ? steel : copper, -2)
  }
}

// The receiving door is one-way. The ramp is also closed during Tag.
export function barrier() {
  const d = new District()
  d.slab(0, 0.57, 0, 17, 1.22, 1.09, 0.39, 0.14, black, -2)
  for (const k of sides) {
    for (let i = 0; i < 5; i++) d.box(k * (0.92 + i * 1.59), 0.62, 0, 0.84, 0.92, 1.16, yellow, 0.58)
    d.post(5.16 * k, 1.91, 0, 0.14, 2.79, steel, -2)
    noEntry(d, 5.16 * k, 3.35, 0, 1.32)
    d.box(0, 0.67 + k * 0.51, 0, 16.77, 0.11, 1.18, 0xff3052, 1.65)
  }
  return d
}
function nozzle(d: District, colour: number) {
  d.post(0, y + 15, 0, 2.33, 3.73, black, -2)
  d.post(0, y + 17, 0, 2.67, 0.69, colour, -2)
  for (let i = 0; i < 3; i++) d.post(0, y + 13.4 + i * 0.75, 0, 2.39, 0.21, i === 0 ? cream : colour, 1.67)
  for (const k of sides) d.post(k * 1.83, y + 19, 0, 0.26, 5.36, copper, -2)
  d.box(0, y + 21.4, 0, 6.8, 0.56, 1.12, steel, -2)
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12
    d.box(Math.sin(a) * 3.53, y + 0.028, Math.cos(a) * 3.53, 1.56, 0.052, 0.41, yellow, 0.47, a)
  }
}

type Board = [string, string, string, number, number, number]
const boards: Board[] = [
  ['01', 'PACKING', '#ff699e', 838, feed, -turn],
  ['02', 'STORAGE', '#59ffdb', 1008, 1427, 0],
  ['03', 'SYRUP VATS', '#ffb744', 943, 1326, turn],
  ['04', 'SUGAR LIFT', '#ff699e', liftX + 7, 1326, turn],
  ['05', 'DISPATCH', '#59ffdb', 1115, 1421, Math.PI],
  ['06', 'SCRAP YARD', '#ffb744', 1114, scrap.south, 0],
  ['07', 'COLD STORE', '#86e6ff', 901, 1190, -turn],
  ['08', 'FILLING', '#ff699e', 799, 1381, 0],
]
export function warehouseSigns() {
  const g = canvas2d(1024, 512)
  for (const [i, [n, name, c]] of boards.entries()) {
    const u = (i % 2) * 512,
      v = Math.floor(i / 2) * 128
    g.fillStyle = '#151733'
    g.fillRect(u, v, 512, 128)
    g.fillStyle = c
    g.fillRect(u + 4, v + 4, 106, 120)
    g.fillRect(u + 118, v + 114, 388, 7)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '900 74px system-ui'
    g.fillStyle = '#17132b'
    g.fillText(n, u + 56, v + 64, 98)
    g.fillStyle = '#fff2d6'
    g.font = '900 58px system-ui'
    g.fillText(name, u + 310, v + 64, 369)
  }
  const map = artTexture(g)
  map.flipY = false
  return map
}
function signs(root: T.Group, d: District, map: T.Texture) {
  const b = new District()
  for (const [i, [, , , x, z, a]] of boards.entries()) {
    const u = (i % 2) * 512,
      v = Math.floor(i / 2) * 128
    d.at(x, z, a)
    b.at(x, z, a)
    const h = y + 10.28
    d.slab(0, h, 0, 17, 4.61, 0.75, 0.37, 0.14, black, -2)
    for (const j of sides) {
      d.post(j * 6.48, (h + factory.roof) / 2, 0, 0.109, factory.roof - h, steel, -2)
      d.box(0, h + 2.34 * j, 0, 16.52, 0.12, 0.45, cream, 1.19)
      b.panel(
        0,
        h,
        0.399 * j,
        16.35,
        4.08,
        [(u + 1) / 1024, (v + 1) / 512, (u + 511) / 1024, (v + 127) / 512],
        j > 0 ? 0 : Math.PI,
      )
    }
  }
  const board = new T.Mesh(b.geometry(), new T.MeshBasicMaterial({ map }))
  board.layers.set(DETAILS)
  board.name = 'Factory wayfinding'
  root.add(board)
}

export function fixtures(root: T.Group, city: T.Material, map: T.Texture) {
  function add(d: District, name: string) {
    const mesh = new T.Mesh(d.geometry(), city)
    mesh.name = name
    mesh.layers.set(DETAILS)
    mesh.matrixAutoUpdate = false
    root.add(mesh)
  }
  add(tiles(), 'Polished epoxy and lane paint')
  add(sweepings(), 'Candy scraps and discarded wrappers')
  const hall = new District()
  liftBase(hall)
  for (const v of vats) kettle(hall, v)
  for (const p of chutes) {
    hall.at(p.x, p.z)
    nozzle(hall, flavours[p.dye])
    const outside = p.x > scrap.west && p.z < scrap.south
    if (outside) hall.box(0, y + 21.4, (scrap.south - p.z) / 2, 1.23, 0.71, scrap.south - p.z + 5, steel)
    else hall.post(0, (y + 21 + factory.roof) / 2, 0, 0.57, factory.roof - y - 21, steel, -2)
  }
  signs(root, hall, map)
  add(hall, 'Rotary bridges and overhead dispensers')
  for (const [i, o] of islands.entries()) {
    if (o.kind === 'boiler' || o.kind === 'pillar' || (o.kind === 'packer' && o.x === 779)) continue
    const d = new District().at(o.x, o.z, o.hw < o.hd ? turn : 0)
    const w = Math.max(o.hw, o.hd),
      b = Math.min(o.hw, o.hd),
      c = flavours[o.dye]
    const limit = clearanceAbove(o)
    if (limit < 8.3) lowBed(d, w, b, c, o.kind === 'tank', limit)
    else if (o.kind === 'rack') rack(d, w, b, c, i, limit)
    else if (o.kind === 'tank') vessel(d, w, c, i, limit)
    else if (o.kind === 'packer') filler(d, w, b, c)
    if (o.kind === 'bin') returns(d, w, b, c, i)
    add(d, o.kind)
  }
}
