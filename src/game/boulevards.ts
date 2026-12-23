import { islands } from './harbour.ts'
import { arcade } from './mall.ts'
import {
  candyTrack,
  cushionBands,
  spire,
  targetZ,
  railroadTrack,
  stationEntry,
  stationExit,
  type Skyway,
} from './skyway.ts'
import { yard } from './railroad.ts'

// Both islands are modelled facing north. The Nova group turns through
// 180° in the scene. Plots, street paint, pavements and traffic all use
// these local coordinates, including the last block at each waterfront.
export const block = { x: 62, z: 61, road: 12, pavement: 0.32 }
export const festivalRows = 3

// Roof gardens along the two race lines. Pick a height and sight line
// for each corner so the crowd looks towards the approaching drivers.
type Terrace = { i: number; j: number; height: number; yaw: number }
const ringside: Terrace[] = [
  { i: -1, j: 1, height: 39, yaw: 0.73 },
  { i: 1, j: 3, height: 54, yaw: -0.72 },
  { i: -1, j: 4, height: 84, yaw: 1.27 },
  { i: 2, j: 6, height: 63, yaw: -1.52 },
  { i: -1, j: 8, height: 58, yaw: 0.94 },
  { i: 2, j: 12, height: 71, yaw: -0.79 },
  { i: -1, j: 13, height: 53, yaw: 0.8 },
  { i: -1, j: 16, height: 52, yaw: 0.53 },
  { i: -3, j: 14, height: 49, yaw: 1.99 },
  { i: -4, j: 16, height: 24, yaw: 0.91 },
  { i: 2, j: 11, height: 56, yaw: -0.95 },
  { i: 3, j: 10, height: 53, yaw: -1.08 },
  { i: 4, j: 8, height: 64, yaw: -2.3 },
  { i: 5, j: 5, height: 89, yaw: -1.89 },
  { i: 2, j: 3, height: 68, yaw: 2.18 },
  { i: 5, j: 1, height: 48, yaw: -2.26 },
]
const spireSeats: Terrace[] = [
  { i: -1, j: 1, height: 18, yaw: 0.78 },
  { i: 1, j: 3, height: 36, yaw: -0.37 },
  { i: 2, j: 3, height: 122, yaw: -0.5 },
  { i: -1, j: 3, height: 146, yaw: 0.68 },
  { i: 1, j: 4, height: 168, yaw: -0.51 },
]
export type Lot = {
  x: number
  z: number
  i: number
  j: number
  use: 'tower' | 'shops' | 'garden' | 'festival' | 'terrace'
  terrace?: Terrace
  limit: number
  traffic: boolean
}

type Rect = { x: number; z: number; width: number; depth: number }
export type DistrictPlan = {
  region: 'spire' | 'nova' | 'junction'
  origin: { x: number; z: number }
  base: number
  lots: Lot[]
  platforms: Rect[]
  frontage: { x: number; z: number; yaw: number }[]
}
export function boulevards(track: Skyway): DistrictPlan {
  const north = track.dive
  const bounds = north ? islands.spire : islands.nova
  const origin = north ? { x: 0, z: targetZ + 8 * block.z } : { x: 16, z: -581 }
  const lots: Lot[] = []
  const pads = track.sections
    .filter((s) => s.kind === 'loop' || s.kind === 'roll')
    .flatMap((s) => cushionBands(track, s))
  // Keep the camera corridor, both barrel rolls and the dive clear.
  // The east side also passes under two different Candyworks decks.
  const lanes = track.points
    .filter((p, i) => !(i % 5) && p.s > track.entry && p.s < track.exit && p.pos.y > -12)
    .map((p) => ({ ...track.approach.toLocal(p.pos), y: p.pos.y }))
  if (!north)
    for (const [i, p] of candyTrack.points.entries()) {
      if (i % 5 || p.pos.x > 650 || p.pos.z < 520) continue
      lanes.push({ x: -p.pos.x, y: p.pos.y, z: -p.pos.z })
    }
  for (let j = 0; j <= 20; j++) {
    const z = origin.z - j * block.z
    for (let i = -13; i <= 12; i++) {
      const x = origin.x + i * block.x
      const world = track.approach.point(x, z)
      if (world.x - 25 < bounds.west || world.x + 25 > bounds.east) continue
      // The mountain and the orchard meet the water here.
      if (world.x < -435 || world.x > (north ? 447 : 565)) continue
      if (north) {
        if (z + 25 >= arcade.back && x + 25 > arcade.left && x - 25 < arcade.right) continue
        if (Math.hypot(x - spire.x, z - spire.z) < 128) continue
        if (Math.abs(x - 240) < 53 && z > -765) continue
        if (Math.abs(z - targetZ) <= block.z * festivalRows && Math.abs(i) <= 1) {
          if (i) lots.push({ x, z, i, j, use: 'festival', limit: 32, traffic: false })
          continue
        }
        if (i === 0 && z > targetZ - 260 && z < spire.z) continue
      } else if (Math.abs(x - 34) < 80 && Math.abs(z + 918) < 80) continue
      let limit = Infinity
      for (const p of lanes) {
        if (Math.abs(p.x - x) < 42 && Math.abs(p.z - z) < 42) limit = Math.min(limit, p.y - 18)
      }
      // Reserve the whole footprint of each catch pad, including the
      // outer corners that extend beyond the winding race centreline.
      for (const pad of pads) {
        if (Math.abs(pad.x - world.x) < pad.width / 2 + 22 && Math.abs(pad.z - world.z) < pad.depth / 2 + 22)
          limit = Math.min(limit, pad.y - 6)
      }
      // Keep cabs off the slopes into the subway and away from the
      // supporting columns under Nova's flyovers and the factory run.
      const terrace = (north ? spireSeats : ringside).find(
        (t) => t.i === i && t.j === j && t.height + 23 <= limit,
      )
      const use = terrace ? 'terrace' : limit < 15 ? 'garden' : limit < Infinity ? 'shops' : 'tower'
      lots.push({ x, z, i, j, limit, use, terrace, traffic: limit === Infinity })
    }
  }
  return { region: north ? 'spire' : 'nova', origin, base: 0, lots, platforms: [], frontage: [] }
}

// Hover cabs follow alternate cross streets. Each cruise altitude clears
// the tallest inversion or rolling deck in that street. The two lanes
// flanking the Orbit Hotel pass outside the 84 m wide upper floors.
export function skyLanes(plan: DistrictPlan) {
  if (plan.region !== 'nova') return []
  return [109, 151, 129, 167, 124, 126, 98, 96].map((y, i) => ({
    y,
    z: plan.origin.z - (i * 2 + 0.5) * block.z,
    direction: i % 2 === 0 ? 1 : -1,
    speed: 24 + ((i * 7) % 19),
  }))
}

// Fizzy Junction sits on a raised freight deck. The approach, the long
// road, the return spur and both crossings have to stay clear at once.
export const stationDeck = { x: (yard.east + yard.west) / 2, z: yard.z + 78, width: 1258, depth: 735 }
export function stationStreets(): DistrictPlan {
  const { x, z } = stationDeck
  const origin = { x, z: z - 1.5 * block.z }
  const lots: Lot[] = []
  const route = [railroadTrack, stationEntry, stationExit].flatMap((t) =>
    t.points.filter((_, i) => i % 5 === 0).map((p) => p.pos),
  )
  const f = railroadTrack.fork!
  for (let s = f.start; s <= f.end; s += 0.9) route.push(railroadTrack.at(s, true).pos)
  const clear = (x: number, z: number, r: number) =>
    !route.some((p) => Math.abs(p.x - x) < r && Math.abs(p.z - z) < r)
  const platforms: Rect[] = [{ x, z, width: 19 * block.x, depth: 12 * block.z }]
  const stands: Terrace[] = [
    { i: 4, j: 3, height: 12, yaw: 2.57 },
    { i: 6, j: 2, height: 10, yaw: -2.4 },
    { i: -4, j: 3, height: 11, yaw: -0.81 },
    { i: -6, j: 4, height: 13, yaw: 0.64 },
    { i: 4, j: -4, height: 17, yaw: 2.4 },
    { i: -4, j: -5, height: 12, yaw: -1.43 },
    { i: 4, j: -12, height: 13, yaw: 0.47 },
    { i: -3, j: -12, height: 11, yaw: 0.74 },
  ]
  function plot(i: number, j: number, wharf = false) {
    const x = origin.x + i * block.x,
      z = origin.z - j * block.z
    if (!clear(x, z, 42)) return
    if (!wharf) {
      // Keep sight lines open to the trains, cranes and stacked freight.
      if (Math.abs(z - yard.z) < 106) return
      if (z > yard.z && z < yard.z + 233 && Math.abs(x - origin.x) < 120) return
      if (z > yard.z && z < yard.z + 184 && Math.abs(Math.abs(x - origin.x) - 423) < 119) return
      if (Math.abs(x - origin.x) > 502 && Math.abs(z - yard.z) < 165) return
    }
    const terrace = stands.find((t) => t.i === i && t.j === j)
    const low = (i + 2 * j) % 3 === 0 || (wharf && j === -12)
    const use = terrace ? 'terrace' : low ? 'shops' : 'tower'
    lots.push({
      x,
      z,
      i,
      j,
      terrace,
      use,
      limit: Infinity,
      traffic: clear(x, z, 48) && Math.abs(z - yard.z) > 145,
    })
  }
  for (let i = -9; i <= 9; i++) for (let j = -7; j <= 4; j++) plot(i, j)
  // Two waterfront piers punctuate the long harbour straight, leaving
  // the central view across the water open to the station and its cranes.
  for (const side of [-1, 1]) {
    platforms.push({
      x: x + side * 4 * block.x,
      z: origin.z + 11.5 * block.z,
      width: 3 * block.x,
      depth: 2 * block.z,
    })
    for (let i = 3; i <= 5; i++) for (const j of [-11, -12]) plot(side * i, j, true)
  }
  const frontage: DistrictPlan['frontage'] = []
  // The retaining wall used to have a single unbroken face. Keep each
  // frontage out of the train sheds and the spans of the harbour road.
  for (const side of [-1, 1]) {
    for (let i = -10; i <= 10; i++) {
      const cx = x + i * 56,
        cz = z + side * (stationDeck.depth / 2 + 15)
      if (clear(cx, cz, 47)) frontage.push({ x: cx, z: cz, yaw: side > 0 ? 0 : Math.PI })
    }
    for (let i = -5; i <= 5; i++) {
      const cx = x + side * (stationDeck.width / 2 + 15),
        cz = z + i * 57
      if (Math.abs(cz - yard.z) > 88 && clear(cx, cz, 47))
        frontage.push({ x: cx, z: cz, yaw: (side * Math.PI) / 2 })
    }
  }
  return { region: 'junction', base: yard.y - 3.82, origin, lots, platforms, frontage }
}

// Follow the lane closest to this block's kerb. The neighbouring block's
// traffic uses the opposite lane. Arc length keeps speed constant in bends.
const radius = 6
const ax = block.x / 2 - block.road / 4 - radius
const az = block.z / 2 - block.road / 4 - radius
const arc = (Math.PI * radius) / 2
export const circuitLength = 4 * (ax + az + arc)

export function cabPose(lot: Lot, metres: number) {
  let d = metres % circuitLength
  const side = d < circuitLength / 2 ? 1 : -1
  if (side < 0) d -= circuitLength / 2
  let dx: number, dz: number, turn: number
  if (d < 2 * ax) {
    dx = d - ax
    dz = -az - radius
    turn = 0
  } else if (d < 2 * ax + arc) {
    turn = (d - 2 * ax) / radius
    dx = ax + radius * Math.sin(turn)
    dz = -az - radius * Math.cos(turn)
  } else if (d < 2 * (ax + az) + arc) {
    dx = ax + radius
    dz = d - 2 * ax - arc - az
    turn = Math.PI / 2
  } else {
    turn = Math.PI / 2 + (d - 2 * (ax + az) - arc) / radius
    dx = ax + radius * Math.sin(turn)
    dz = az - radius * Math.cos(turn)
  }
  return { x: lot.x + side * dx, z: lot.z + side * dz, yaw: (side < 0 ? Math.PI : 0) - turn }
}
