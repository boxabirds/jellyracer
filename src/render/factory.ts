import { belts, discharge, factory, feed, scrap } from '../game/candy.ts'
import type { Builder } from './candyworks.ts'
import { District } from './district.ts'
import { DETAILS } from './gpu.ts'
import type { Tile } from './signs.ts'

const { west, east, north, south, roof, floor } = factory
const width = east - west,
  depth = south - north
const cx = (east + west) / 2,
  cz = (north + south) / 2
const navy = 0x211735,
  grape = 0x573280,
  plum = 0x82275d,
  caramel = 0xf68b35,
  butter = 0xffda61,
  porcelain = 0xffefe0,
  aqua = belts.outside.colour,
  rose = belts.inside.colour
const sides = [-1, 1]
const { doorHalf: half, doorTop } = factory

// In facade coordinates the eye approaches from positive Z. Leave real
// openings through the walls, including the space under the chamfered lip.
function portal(add: Builder, board: Tile, loading: boolean) {
  const d = loading
    ? new District().at(west, feed, -Math.PI / 2)
    : new District().at(discharge, south, Math.PI)
  const sugar = loading ? rose : aqua
  const doorBottom = loading ? factory.sill : factory.doorBottom
  d.box(0, doorBottom / 2 - 0.5, 0, half * 2 + 0.4, doorBottom + 1, 3.1, grape, -2)
  d.box(0, (doorTop + roof) / 2, 0, half * 2 + 0.4, roof - doorTop, 3.1, plum, -2)
  // Rolled shutter, rubber buffer and light curtain on each face.
  for (const s of sides) {
    const x = s * (half + 1.8)
    d.slab(x, 27, 0, 5, 54, 8, 2.4, 0.56, navy, -2, 4)
    d.post(x, 30.5, 3.77, 1.62, 28, sugar, -2)
    for (let i = 0; i < 8; i++) d.post(x, 19.4 + i * 3.31, 3.77, 1.68, 1.55, porcelain, 0.44)
    for (const k of sides) {
      d.box(x, 32, k * 3.81, 3.89, 19.9, 0.51, navy)
      d.box(s * (half - 0.77), 32.8, k * 3.81, 0.41, 20, 0.49, sugar, 3.22)
      d.box(s * (half - 0.41), 32.8, k * 3.84, 0.144, 20, 0.42, porcelain, 2.31)
      d.rod([s * 14, 37, k * 3.75], [s * 10, 41.62, k * 3.75], 0.49, sugar, 1.52)
    }
    d.rod([-half, 41.95, s * 2.4], [half, 41.95, s * 2.4], 1.13, navy, -2)
    d.box(0, 40.81, s * 2.45, 28.55, 0.26, 0.87, porcelain, 2.04)
    for (let j = 0; j < 6; j++) {
      d.rod([s * 18.98, 25.6 + j * 1.73, 3.33], [s * 17.25, 26.49 + j * 1.73, 3.33], 0.24, butter, 1.54)
      d.rod([s * 18.98, 27.38 + j * 1.73, 3.33], [s * 17.25, 26.49 + j * 1.73, 3.33], 0.24, butter, 1.54)
    }
    d.box(s * 18.1, 31, 2.46, 2.98, 12, 1.61, navy)
    d.ball(x, 44, 2, 2.48, 2.47, 2.47, butter, -2)
  }
  const w = loading ? 41 : 29
  const h = loading ? 10.61 : 7.73
  d.slab(0, 47.4, 3.6, w + 3.81, h + 2.4, 4.61, 2.24, 1.13, navy, -2, 5)
  d.slab(0, 47.4, 5.72, w + 1.55, h + 1, 0.74, 0.36, 0.24, sugar, 2.25, 3)
  d.panel(0, 47.4, 6.15, w, h, board, 0, 1.79)
  for (let i = -9; i <= 9; i++)
    d.ball((i * w) / 18, 47.4 + h / 2 + 0.91, 5.88, 0.224, 0.224, 0.224, butter, 3.4)
  // Soft icing on the two ends of the fascia.
  for (const s of sides)
    for (let j = 0; j < 8; j++) {
      const h = 2.4 + Math.sin(j * 4) * 1.29
      d.ball(s * (w * 0.5 + 3.4 + 2.55 * j), 52 - h, 1.9, 2.04, h * 1.82, 1.682, porcelain, -2)
    }
  add(d, loading ? 'Candyworks goods door' : 'Dispatch door')
}

// The shell continues below the production floor to the water and above
// the clerestory to a parapet. Windows are deeply recessed on both faces.
function wall(d: District, lo: number, hi: number) {
  const width = hi - lo,
    x = (lo + hi) * 0.5
  d.box(x, roof / 2 - 0.64, 0, width + 0.08, roof + 1.28, 3, grape, -2)
  for (const side of sides) {
    const z = side * 1.63
    d.box(x, 13.4, z, width, 10.2, 0.52, plum, -3)
    d.box(x, 28.6, z, width, 8.7, 0.52, navy, -2)
    d.box(x, 43.9, z, width, 8.9, 0.52, navy, -2)
    d.box(x, 52.77, z, width, 6.44, 0.73, plum, -2)
    for (const h of [18.46, 23.38, 33.79, 38.45, 48.77, 55.29]) {
      d.box(x, h, side * 2.1, width, 0.69, 1.14, navy)
      d.box(x, h + 0.24, side * 2.71, width, 0.214, 0.21, h < 30 ? rose : butter, 1.64)
    }
  }
  const bays = Math.ceil(width / 13.32)
  const span = width / bays
  for (let j = 0; j < bays; j++) {
    const u = lo + span * (j + 0.5)
    d.box(u - span * 0.5, 28, 0, 1.48, 56, 6.82, navy)
    for (const side of sides) {
      d.box(u - span * 0.5, 36, side * 3.47, 0.52, 36, 0.23, caramel, 0.57)
      for (const y of [28.6, 43.9]) {
        const c = (j + (y > 40 ? 2 : 1)) % 4 === 0 ? 0xa0edff : 0xffb254
        d.box(u, y, side * 1.975, span - 2.19, 7.54, 0.17, c, y > 40 ? -13 : c === 0xa0edff ? 0.56 : 1.15)
        for (const k of [-1, 0, 1]) d.box(u + (k * (span - 2.19)) / 4, y, side * 2.19, 0.22, 7.77, 0.35, navy)
        d.box(u, y + 0.97, side * 2.233, span, 0.28, 0.42, navy)
      }
    }
  }
}

function shell(add: Builder) {
  const base = new District().at(cx, cz)
  base.box(0, floor * 0.5 - 0.84, 0, width + 3, floor + 0.48, depth + 3, plum, -3)
  base.box(0, floor - 0.41, 0, width, 0.82, depth, 0x614287, -10)
  // Real opening to the sky over the recycling yard.
  const slab = (x: number, z: number, w: number, d: number) => {
    base.box(x + w / 2 - cx, roof + 1.2, z + d / 2 - cz, w, 2.4, d, grape, -2)
    base.box(x + w / 2 - cx, roof + factory.roofThickness - 0.115, z + d / 2 - cz, w, 0.23, d, rose, -2)
  }
  slab(west - 2, north - 2, width + 4, scrap.north - north + 2)
  slab(west - 2, scrap.south, width + 4, south - scrap.south + 2)
  slab(west - 2, scrap.north, scrap.west - west + 2, scrap.south - scrap.north)
  slab(scrap.east, scrap.north, east - scrap.east + 2, scrap.south - scrap.north)
  add(base, 'Candyworks roof and production floor')
  const westWall = new District().at(west, feed, -Math.PI / 2)
  wall(westWall, north - feed, -half)
  wall(westWall, half, south - feed)
  add(westWall, 'Receiving hall')
  const southWall = new District().at(discharge, south, Math.PI)
  wall(southWall, discharge - east, -half)
  wall(southWall, half, discharge - west)
  add(southWall, 'Dispatch hall')
  const eastWall = new District().at(east, cz, Math.PI / 2)
  wall(eastWall, -depth * 0.5, depth * 0.5)
  add(eastWall, 'Boiler house')
  const northWall = new District().at(cx, north)
  wall(northWall, -width * 0.5, width * 0.5)
  add(northWall, 'Sugar refinery')
}

// A shared high bay spans both lanes. The lattice is deliberately square
// to the building so the banking reads against a level factory floor.
function rafters(add: Builder) {
  for (let bay = 0; bay < 10; bay++) {
    const d = new District().at(west + 24 + 48 * bay, cz)
    for (const x of [-23.76, 0]) {
      const trim = d.worldX(x, 0) > scrap.west ? scrap.south - north : 0
      d.box(x, 54.1, trim / 2, 1.16, 3.6, depth - trim, navy)
      d.box(x, 52.23, trim / 2, 2.11, 0.3, depth - trim, 0xa96152, -2)
      for (let j = 0; j < 16; j++) {
        const z = ((j - 7.5) * depth) / 16
        if (trim && z + cz < scrap.south) continue
        const c = (bay + j) % 3 === 0 ? 0x84eaff : 0xffc08a
        d.box(x + 12, 55.76, z, 23.1, 0.45, 23.1, 0x46306b, 0.122)
        d.box(x + 12, 55.4, z, 9, 0.41, 20, c, -13)
        for (let k = -2; k <= 2; k++) d.box(x + 12, 55.14, z + k * 3.36, 9.2, 0.21, 0.24, navy)
        d.box(x + 12, 55.11, z, 0.29, 0.26, 20.5, navy)
        if (j % 2 === 0) {
          d.box(x + 12, 54.6, z - 12, 24.18, 2.75, 1.59, plum, -2)
          d.rod([x, 47, z - 12], [x, 53, z - 12], 0.34, navy)
          d.box(x + 12, 47, z - 12, 24.16, 0.85, 1.16, navy)
          for (let i = 0; i < 4; i++)
            d.rod(
              [x + 6 * i, i % 2 === 0 ? 47 : 53, z - 12],
              [x + 6 * (i + 1), i % 2 === 0 ? 53 : 47, z - 12],
              0.302,
              caramel,
              -2,
            )
          d.box(x + 12, 46.43, z - 12, 17, 0.34, 0.85, porcelain, -12)
        }
      }
    }
    add(d, 'Factory rafters', DETAILS)
  }
}

export function buildFactory(add: Builder, boards: Tile[], indoor: Builder) {
  shell(add)
  portal(add, boards[0], true)
  portal(add, boards[7], false)
  rafters(indoor)
}
