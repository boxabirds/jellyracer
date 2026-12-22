import * as T from 'three/webgpu'
import { District } from './district.ts'
import type { Tile } from './signs.ts'
import { CITY, DETAILS, SHADOW } from './gpu.ts'
import type { Stage } from './stage.ts'
import type { Obstacle } from '../game/collision.ts'
import { arcade } from '../game/mall.ts'
import { galleryLength, frontLength, bayCount } from './mall-light.ts'
import { northPier, BLOCK } from '../game/map.ts'
import { TAU } from '../game/math.ts'

const milk = 0xfff1e0,
  lemon = 0xffcf58,
  berry = 0xff3077,
  grape = 0x7d42ff,
  mint = 0x32ffd4,
  navy = 0x23154c,
  pearl = 0xffc9d7,
  blue = 0x1c93ff
const flavours = [berry, mint, grape, lemon, blue, 0xff62e1]
const quarters = Math.PI / 2

// A giant jelly shopkeeper hanging over the marquee, with the same
// domed silhouette, glassy button eyes and mochi cheeks as the walkers.
function mascot(d: District, x: number, y: number, z: number, s: number, hue: number) {
  function bead(a: number, b: number, c: number, w: number, h: number, l: number, color: number, k = -2) {
    d.ball(x + a * s, y + b * s, z + c * s, w * s, h * s, l * s, color, k)
  }
  bead(0, 0, 0, 1, 0.78, 0.71, hue)
  for (const dir of [-1, 1]) {
    bead(0.62 * dir, 0.48, 0, 0.256, 0.33, 0.238, hue)
    bead(0.62 * dir, 0.531, 0.142, 0.134, 0.183, 0.098, pearl)
    bead(0.51 * dir, -0.141, 0.597, 0.165, 0.083, 0.055, berry, 0.91)
    bead(0.295 * dir, 0.047, 0.674, 0.109, 0.14, 0.075, navy)
    bead(0.295 * dir - 0.031, 0.093, 0.747, 0.044, 0.05, 0.021, milk, 2.8)
    bead(0.65 * dir, -0.534, 0.49, 0.233, 0.191, 0.196, hue)
  }
  bead(0, -0.097, 0.704, 0.083, 0.094, 0.032, navy)
  bead(0, -0.146, 0.735, 0.057, 0.046, 0.019, berry, 0.87)
}

function gate(
  d: District,
  tiles: Record<string, Tile[]>,
  x: number,
  z: number,
  rot: number,
  id: number,
  icon = false,
) {
  d.at(x, z, rot)
  const color = [berry, grape, mint, lemon][id]
  d.slab(0, 11, 0, 32.2, 11.6, 3.54, 1.41, 0.49, navy, -2)
  d.slab(0, 9, 0.24, 30.6, 7.1, 3.59, 1.51, 0.43, color, -2)
  for (const sign of [-1, 1]) {
    d.slab(sign * 13.8, 5.9, 0, 3.56, 11.82, 3.466, 1.27, 0.45, grape, -2)
    d.slab(sign * 13.24, 5.82, 0.13, 2.04, 11.67, 3.96, 0.98, 0.44, color, -2)
    d.post(sign * 12.928, 4.8, 2.15, 0.143, 9.32, milk, 2.4)
    for (let k = 0; k < 4; k++)
      d.ball(sign * (10.5 + k * 0.55), 8 + (k % 2) * 1.8, 2, 0.386, 0.386, 0.386, milk, 2.9)
  }
  d.slab(0, 8.65, 1.937, 20.1, 5.39, 0.88, 0.408, 0.273, lemon, 1.32)
  d.panel(0, 8.65, 2.395, 19.45, 4.88, tiles.arcade[id], 0, 1.53)
  if (icon) mascot(d, 0, 13.24, 1.84, 4.82, mint)
  else d.box(0, 13.75, 1.8, 29, 1.16, 0.18, grape, 1.4)
  d.box(0, 5.35, 1.833, 24.64, 0.16, 0.34, milk, 2.88)
  d.panel(0, 8.4, -1.79, 13.3, 3.32, tiles.arcade[2], Math.PI, 1.47)
}

function stair(d: District, x: number, y: number, z: number) {
  for (let i = 0; i < 29; i++) {
    const a = x + 0.39 * i,
      b = y + i * 0.2
    d.box(a, b, z, 0.441, 0.225, 1.93, 0x362c54, 0.18)
    d.box(a - 0.19, b + 0.118, z, 0.046, 0.027, 1.92, lemon, 1.63)
  }
  for (const sign of [-1, 1]) {
    const j = z + sign * 0.971
    d.rod([x, y - 0.1, j], [x + 11.05, y + 5.58, j], 0.25, grape, -2)
    d.rod([x, y + 0.915, j], [x + 11.05, y + 6.595, j], 0.113, mint, 2.2)
    for (let k = 0; k < 7; k++) d.post(x + k * 1.84, y + 0.42 + k * 0.948, j, 0.055, 1.08, milk)
  }
}

// Freestanding middle islands and outer shop fronts occupy the spaces
// between open cross-aisles. Every glass wall has a solid collision face.
function gallery(
  d: District,
  tiles: Record<string, Tile[]>,
  walls: Obstacle[],
  x: number,
  z: number,
  rot: number,
  seed: number,
  span = galleryLength,
) {
  const bays = bayCount(span)
  const width = span / bays
  const trim = flavours[seed % 6]
  for (const side of [-1, 1]) {
    d.at(x + side * Math.sin(rot) * 14.91, z + side * Math.cos(rot) * 14.91, rot + (side === 1 ? Math.PI : 0))
    walls.push({
      x: d.worldX(0, 0.191),
      z: d.worldZ(0, 0.191),
      hw: (Math.abs(d.cos) * span) / 2 + Math.abs(d.sin) * 1.25,
      hd: (Math.abs(d.sin) * span) / 2 + Math.abs(d.cos) * 1.25,
      r: 0.89,
    })
    d.slab(0, 8.51, 0, span, 17.02, 2.39, 1.07, 0.3, navy, -2)
    for (let level = 0; level < 2; level++) {
      const base = level * 5.875
      for (let k = 0; k < bays; k++) {
        const id = (seed * 3 + k + level * 8 + (side === 1 ? 7 : 0)) % 16
        const dx = (k - 0.5 * (bays - 1)) * width
        const c = flavours[id % 6]
        d.panel(dx, base + 2.14, 1.27, width - 0.47, 3.795, tiles.shop[id], 0, 1.34, true)
        d.box(dx, base + 4.87, 1.308, width - 0.236, 1.536, 0.19, navy)
        d.panel(dx, base + 4.883, 1.421, width - 0.46, 1.32, tiles.banner[id], 0, 2)
        d.box(dx, base + 0.263, 1.362, width, 0.167, 0.34, c, 1.72)
        for (const dir of [-1, 1]) {
          d.post(dx + dir * (width * 0.5 - 0.18), base + 2.961, 1.393, 0.218, 5.634, pearl, 0.38)
          d.box(dx + dir * width * 0.23, base + 2.17, 1.328, 0.07, 3.762, 0.114, 0xeac69b, 0.25)
        }
      }
      d.slab(0, base + 5.931, 1.995, span + 0.7, 0.63, 6.13, 1.33, 0.194, milk, 0.37)
      d.box(0, base + 5.756, 5.04, span, 0.131, 0.208, trim, 2.6)
      d.box(0, base + 6.799, 4.719, span, 1.02, 0.082, 0x724add, -2)
      d.rod([-span * 0.5, base + 7.33, 4.78], [span * 0.5, base + 7.33, 4.78], 0.093, lemon, 1.56)
      for (let k = 0; k <= bays * 3; k++) {
        const dx = span * (k / (bays * 3) - 0.5)
        d.post(dx, base + 6.82, 4.78, 0.057, 1.052, pearl, 0.41)
        if (k % 3 !== 0) d.box(dx, base + 5.594, 3.52, 2.96, 0.044, 0.35, milk, 2.14)
      }
    }
    if (span > 78) stair(d, -22, 6.37, 6.281)
    for (let k = 0; k < bays; k++) {
      const dx = (k - 0.5 * (bays - 1)) * width
      d.panel(dx, 14.78, 1.4, width - 0.41, 3.751, tiles.banner[(k + seed) % 16], 0, 1.25)
      if (k % 3 === 1) {
        d.box(dx, 10.41, 5.4, 1.261, 0.14, 2.52, milk, 0.49)
        for (const dir of [-1, 1])
          d.panel(dx + 0.06 * dir, 8.2, 6.44, 1.86, 4.42, tiles.blade[(k + seed) % 16], dir * quarters, 1.7)
      }
    }
  }
  d.at(x, z, rot)
  // Ribbed roof with a luminous glazed spine.
  d.box(0, 16.98, 0, span, 0.48, 31.1, 0x7c64ca, 0.226)
  d.box(0, 16.677, 0, span, 0.145, 13.74, 0xffddf4, 0.893)
  for (const lateral of [-6.8, -3.4, 0, 3.4, 6.8]) {
    d.rod([-span * 0.5, 16.45, lateral], [span * 0.5, 16.45, lateral], 0.124, navy)
  }
  for (let k = 0; k <= bays * 2; k++) {
    const dx = span * (k / (bays * 2) - 0.5)
    d.box(dx, 16.447, 0, 0.25, 0.276, 14.52, navy)
    for (const dir of [-1, 1]) {
      d.rod([dx, 12, dir * 13], [dx, 16.36, dir * 6.96], 0.284, pearl, 0.3)
      d.rod([dx, 11.855, dir * 12.7], [dx, 16.28, dir * 6.85], 0.073, trim, 2.5)
    }
    if (k % 2) {
      const lateral = (k % 4 === 1 ? 1 : -1) * 3.4
      d.post(dx, 14.693, lateral, 0.052, 3.5, navy)
      d.ball(dx, 12.85, lateral, 1.116, 1.35, 1.116, flavours[(k + seed) % 6], 1.36)
      d.post(dx, 12.85, lateral, 1.14, 0.113, milk, 2.45)
      d.ball(dx, 11.73, lateral, 0.68, 0.44, 0.68, milk, 3.4)
    }
  }
  if (span < 80) return
  d.slab(0, 6.33, 0, 4.91, 0.864, 24.51, 1.61, 0.32, grape, -2)
  // Travelling under the footbridge briefly hides the ceiling fixtures.
  for (let i = -3; i <= 3; i++) d.box(0, 5.886, i * 3.4, 3.35, 0.07, 0.23, milk, 2.42)
  for (const dir of [-1, 1]) {
    d.box(2.28 * dir, 6.05, 0, 0.19, 0.137, 23.6, trim, 2.3)
    d.rod([2.286 * dir, 7.8, -11], [2.286 * dir, 7.8, 11], 0.084, lemon, 1.7)
    for (let k = -10; k <= 10; k += 2) d.post(2.28 * dir, 7.23, k, 0.064, 1.23, milk)
    d.box(2.47 * dir, 7.48, 0, 0.28, 3.033, 11.76, navy)
    d.panel(2.63 * dir, 7.48, 0, 11.54, 2.83, tiles.arcade[seed % 2 ? 1 : 3], dir * quarters, 1.49)
  }
}

// Display windows for the long wall facing the western ferry channel.
function promenade(d: District, tiles: Record<string, Tile[]>) {
  d.at(arcade.west - 16.14, arcade.front - frontLength / 2, -quarters)
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 9.85
    const brand = [7, 10, 2, 13, 3, 1, 14, 6][i]
    d.panel(x, 2.45, 0.04, 9.72, 4.72, tiles.shop[brand], 0, 1.27, true)
    d.panel(x, 5.91, 0.13, 9.6, 2, tiles.banner[brand], 0, 1.62)
    d.box(x, 0.27, 0.09, 9.8, 0.18, 0.22, flavours[i % 6], 1.62)
    for (const dx of [-4.86, -1.61, 1.61]) d.box(x + dx, 2.51, 0.12, 0.071, 4.73, 0.09, pearl, 0.51)
  }
  d.slab(0, 7.29, 1.05, 80.2, 0.68, 3.86, 1.32, 0.24, grape, -2)
  d.box(0, 7.26, 2.99, 78.3, 0.18, 0.09, mint, 2.45)
  d.panel(0, 11.85, 0.14, 27, 6.75, tiles.arcade[0], 0, 1.6)
  for (const dir of [-1, 1]) {
    mascot(d, 19 * dir, 11.87, 0.6, 4.26, dir < 0 ? lemon : berry)
    for (let i = 0; i < 3; i++) {
      d.panel((26.51 + 5.1 * i) * dir, 11.95, 0.12, 4.95, 7.51, tiles.poster[i + (dir < 0 ? 0 : 4)], 0, 1.29)
    }
    for (let k = 0; k < 11; k++) {
      const x = dir * (2 + 3.62 * k)
      d.box(x, 7.03, 2.36, 2.64, 0.16, 0.33, milk, 2.38)
    }
  }
  d.box(0, 16.3, 0.14, 80, 0.17, 0.21, berry, 2.41)
}

// Where an aisle meets water, show a row of glazed displays instead of
// promising an exit through a solid seawall. The trim marks the contact line.
function display(
  d: District,
  tiles: Record<string, Tile[]>,
  x: number,
  z: number,
  rot: number,
  theme: number,
) {
  const trim = flavours[theme % flavours.length]
  d.at(x, z, rot)
  d.slab(0, 8.49, -1.64, 32.2, 17, 2.62, 1.05, 0.29, navy, -2)
  for (let j = -1; j <= 1; j++) {
    const b = (theme * 3 + j + 1) % 16
    d.panel(9.66 * j, 3.19, -0.29, 9.49, 4.72, tiles.shop[b], 0, 1.4, true)
    d.panel(9.66 * j, 6.66, -0.3, 9.47, 1.9, tiles.banner[b], 0, 1.69)
    for (const dx of [-4.76, 0, 4.76]) d.box(j * 9.66 + dx, 3.38, -0.23, 0.124, 5.25, 0.166, pearl, 0.79)
  }
  d.slab(0, 0.48, -0.26, 31.55, 0.96, 0.62, 0.28, 0.17, trim, -2)
  d.box(0, 0.91, 0.06, 31.48, 0.08, 0.09, milk, 2.4)
  d.box(0, 7.97, 0, 32.24, 0.33, 1.14, trim, 2.31)
  d.panel(0, 11.87, -0.29, 24, 6, tiles.arcade[theme % 2 ? 3 : 1], 0, 1.64)
  for (const s of [-1, 1]) mascot(d, 12.87 * s, 12.27, 0.26, 2.45, trim)
}

// The new blocks on the pier are part of the shopping centre. A stepped
// roof and the two shopkeepers are visible from Pearl Spire.
function atriumRoof(d: District, x: number, trim: number) {
  d.at(x, arcade.north + BLOCK / 2)
  d.slab(0, 8.63, 0, 89.3, 17.3, 89.3, 4.53, 0.67, navy, -2)
  d.slab(0, 17.27, 0, 90.1, 0.57, 90.1, 4.71, 0.21, trim, 1.68)
  d.slab(0, 18.29, 0, 85, 1.91, 85, 5, 0.4, grape, -2)
  d.slab(0, 20.74, 0, 65, 3.45, 65, 9, 0.82, navy)
  for (let j = -3; j <= 3; j++) {
    const y = 23.2 - 0.19 * j * j
    d.slab(0, y, 8.66 * j, 60, 3.26, 8.37, 3.45, 1.18, trim, -2)
    d.box(0, y + 1.66, 8.66 * j, 53, 0.14, 0.17, pearl, 1.92)
  }
  mascot(d, 0, 36, 0, 14.8, trim)
}

export function buildMall(stage: Stage, mat: T.Material, tiles: Record<string, Tile[]>) {
  const root = new T.Group()
  root.name = 'Mochi Mall'
  const walls: Obstacle[] = []
  const add = (d: District) => {
    const m = new T.Mesh(d.geometry(), mat)
    m.matrixAutoUpdate = false
    root.add(m)
  }
  const { west, middle, east, north, cross, front } = arcade
  let section = 0
  for (const x of northPier.lanes) {
    for (const z of [north + BLOCK / 2, front - frontLength / 2]) {
      const d = new District()
      gallery(d, tiles, walls, x, z, quarters, section++, z < cross ? galleryLength : frontLength)
      if (x === west && z > cross) promenade(d, tiles)
      add(d)
    }
    const entrance = new District()
    gate(entrance, tiles, x, front, 0, x === west ? 0 : x === middle ? 1 : 3, true)
    display(entrance, tiles, x, north - 13.17, 0, (x - west) / BLOCK)
    add(entrance)
  }
  for (const z of [cross, north]) {
    for (const x of [west + BLOCK / 2, middle + BLOCK / 2]) {
      const d = new District()
      gallery(d, tiles, walls, x, z, 0, section++)
      if (z === north) atriumRoof(d, x, x < middle ? berry : mint)
      add(d)
    }
    const sides = new District()
    display(sides, tiles, west - 13.17, z, quarters, 3)
    if (z === cross) gate(sides, tiles, east + 16.75, z, quarters, 1)
    else display(sides, tiles, east + 13.17, z, -quarters, 4)
    add(sides)
    for (const x of northPier.lanes) {
      const d = new District().at(x, z)
      d.box(0, 17.29, 0, 33.06, 0.48, 33, navy, 0.27)
      // A tiered chandelier suspended over each atrium.
      for (let i = 0; i < 3; i++) {
        const r = 4.43 + i * 2.62
        const h = 10 + i * 2.34
        const shade = flavours[(i + (x - west) / BLOCK) % 6]
        d.post(0, h, 0, r, 0.456, shade, -2)
        d.post(0, h - 0.18, 0, r + 0.079, 0.162, milk, 1.91)
        d.post(0, h - 0.28, 0, r - 0.21, 0.09, shade, 0.32)
        for (let j = 0; j < 12; j++) {
          const a = (TAU * j) / 12
          d.ball(Math.sin(a) * r, h - 0.43, Math.cos(a) * r, 0.357, 0.646, 0.357, flavours[(j + i) % 6])
        }
      }
      mascot(d, 0, 9, 0, 2.68, lemon)
      add(d)
    }
  }
  stage.scene.add(root)
  const galleries = root.children.map((m) => {
    const geo = (m as T.Mesh).geometry
    geo.computeBoundingBox()
    return { m, box: geo.boundingBox! }
  })
  function update(eye: T.Vector3) {
    for (const { m, box } of galleries) {
      const distance = box.distanceToPoint(eye)
      m.layers.set(distance < 116 ? CITY : distance < 325 ? DETAILS : SHADOW)
    }
  }
  return { root, walls, update }
}
