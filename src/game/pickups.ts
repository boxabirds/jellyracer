import { advanceStation, onFork } from './candy.ts'
import { floorNodes, floorY, rollHeight } from './works.ts'
import { arcade } from './mall.ts'
import { BLOCK, junctions, northPier } from './map.ts'
import { Circuit } from './circuit.ts'
import {
  onTrack,
  trackFor,
  trackId,
  highways,
  rampIslands,
  railRace,
  railroadTrack,
  stationEntry,
  stationExit,
  type Axis,
  type Skyway,
} from './skyway.ts'
import type { Pose } from '../net/protocol.ts'

export const powers = ['Glue', 'Oil slick', 'Smoke', 'Ice Blast'] as const
export type Power = 0 | 1 | 2 | 3
export const isPower = (id: unknown): id is Power => id === 0 || id === 1 || id === 2 || id === 3
export const maxCharges = 2
export const bottleReturnSeconds = 30
export const glueDuration = 5
export const smokeDuration = 5
export const slickDuration = 12
export const skidDuration = 2.25

export type Action = { use: Power } | { take: number }
export type Location = {
  x: number
  z: number
  heading: number
  s?: number
  u?: number
  road?: number
  outside?: boolean
}
export function location(pose: Pose): Location {
  return {
    x: pose[0],
    z: pose[1],
    heading: pose[2],
    s: pose[14],
    u: pose[15],
    road: pose[24],
    ...(pose[23] === 3 ? { outside: true } : {}),
  }
}

export type Pickup = Axis & {
  s: number
  u: number
  deck: boolean
  outside?: true
  road?: number
  kind: Power
  id: number
  heading: number
}

// A driver can pick up each capsule once per lap. Keeping a personal
// bitset also means every slot fits in its own hibernating socket record.
export const loadout = () => ({ stock: powers.map(() => 0), collected: [] as number[] })
export type Loadout = ReturnType<typeof loadout>
export const spent = (kit: Loadout, id: number) => !!(kit.collected[id >> 5] & (1 << (id & 31)))

// Give every neighbourhood a mix of pickups, independent of the circuit
// selected in the garage. Stable street IDs keep all clients in sync.
export function tagLayout(difficulty: number) {
  const items: Pickup[] = []
  for (const [i, a] of junctions.entries()) {
    for (const horizontal of [false, true]) {
      const dx = horizontal ? BLOCK : 0,
        dz = horizontal ? 0 : BLOCK
      if (!junctions.some((b) => b.x === a.x + dx && b.z === a.z + dz)) continue
      const street = i * 2 + Number(horizontal)
      const centre = a.x === 0 && a.z === -60 && !horizontal
      if (!centre && (street * 37) % 101 >= [101, 70, 46][difficulty]) continue
      const u = centre ? 0 : [-1.8, 0, 1.8][street % 3]
      const x = a.x + dx / 2 + (horizontal ? 0 : u)
      const z = centre ? -41 : a.z + dz / 2 + (horizontal ? u : 0)
      if (rampIslands.some((b) => Math.abs(x - b.x) < b.hw + 8 && Math.abs(z - b.z) < b.hd + 8)) continue
      const kind = ((i * 3 + Number(horizontal) * 2 + Math.floor(i / 8)) % powers.length) as Power
      items.push({
        id: items.length,
        kind,
        deck: false,
        x,
        y: 0,
        z,
        s: 0,
        u,
        heading: horizontal ? Math.PI / 2 : 0,
      })
    }
  }
  return items
}

// Give every aisle a bottle. More forgiving settings add a second one
// on the opposite side. Keep the starting grid clear on all settings.
function mallLayout(difficulty: number) {
  const items: Pickup[] = []
  const { west, middle, north, cross } = arcade
  const add = (x: number, z: number, horizontal: boolean, kind: Power) => {
    items.push({
      x,
      y: 0,
      z,
      s: 0,
      u: 0,
      deck: false,
      kind,
      id: items.length,
      heading: horizontal ? Math.PI / 2 : 0,
    })
  }
  let aisle = 0
  function line(x: number, z: number, horizontal: boolean, kind: Power) {
    const pair = difficulty === 0 || (difficulty === 1 && aisle % 2 === 0)
    aisle++
    if (!pair) return add(x, z, horizontal, kind)
    const dx = horizontal ? 21 : 1.9,
      dz = horizontal ? 1.9 : 21
    add(x - dx, z - dz, horizontal, kind)
    add(x + dx, z + dz, horizontal, ((kind + 2) % 4) as Power)
  }
  add(middle - 1.9, cross + 20, false, 0)
  line(west, cross + 49, false, 1)
  line(arcade.east, cross + 49, false, 2)
  for (const [i, x] of northPier.lanes.entries()) line(x, north + BLOCK / 2, false, ([3, 2, 1] as const)[i])
  for (const [i, z] of [cross, north].entries()) {
    line(west + BLOCK / 2, z, true, i ? 0 : 3)
    line(middle + BLOCK / 2, z, true, i ? 1 : 2)
  }
  return items
}

export function layout(
  circuit: Circuit,
  difficulty: number,
  roam = false,
  tag = false,
  mallOnly = false,
  factoryOnly = false,
) {
  if (tag && factoryOnly) {
    const items: Pickup[] = []
    for (const [i, { x, z }] of floorNodes.entries()) {
      if (i % (3 + difficulty * 2) || (x < 801 && Math.abs(z - 1470) < 12)) continue
      const id = items.length
      items.push({
        x,
        z,
        y: floorY + rollHeight(x, z),
        s: 0,
        u: 0,
        heading: 0,
        kind: (id % 4) as Power,
        id,
        deck: false,
      })
    }
    return items
  }
  if (tag) return mallOnly ? mallLayout(difficulty) : tagLayout(difficulty)
  const result: Pickup[] = []
  const track = circuit.track
  const spacing = [130, 220, 365][difficulty]
  function place(s: number, ice: boolean) {
    // Leave room in the inventory for the harbour's four kinds of
    // pickup. The outbound road gives at most two before the choice.
    if (track?.stationStart && s < track.fork!.start && (ice || s < track.fork!.start - 2 * spacing)) return
    const deck = !!track && s >= track.entry && s < track.exit && !track.onFloor(s)
    if (track?.fork && s > track.fork.start - (track.railroad ? 32 : 60) && s < track.fork.end + 15) return
    const p = deck ? track.at(s) : undefined
    // Don't put refills out of reach on a jump or inside a stunt.
    if (p && (p.up.y < 0.83 || p.section.kind === 'roll' || p.section.kind === 'loop')) return
    if (track?.gap && s > track.gap.start - 12 && s < track.gap.end + (track.dive ? 110 : 32)) return
    const id = result.length
    const kind = ice ? 3 : ((id % 3) as Power)
    const u = ice ? (s === 154 ? -2.1 : 0) : [-2.1, 2.1, 0, 2.1, -2.1, 0][id % 6]
    const road = circuit.sample(s)
    const point = p
      ? onTrack(p, u)
      : {
          x: road.x + Math.cos(road.heading) * u,
          y: track?.onFloor(s) ? floorY : 0,
          z: road.z + Math.sin(road.heading) * u,
        }
    result.push({
      ...point,
      heading: road.heading,
      s,
      u,
      deck,
      road: deck ? trackId(track) : undefined,
      id,
      kind,
    })
  }
  // Append the new bottles so existing pickup IDs and driving lines stay stable.
  for (let s = 100; s < circuit.length - 42; s += spacing) place(s, false)
  for (let s = 154; s < circuit.length - 42; s += spacing * 3) place(s, true)
  // The harbour road shares a progress interval with the much shorter
  // rail line. Space its rewards in metres, clear of the two crossings.
  const fork = track?.fork
  if (track && fork?.rail) {
    const length = fork.end - fork.start + fork.rail.extra
    const count = [32, 24, 16][difficulty]
    const margin = 74
    for (let i = 0; i < count; i++) {
      const metres = margin + (i * (length - 2 * margin)) / (count - 1)
      const s = advanceStation(fork, fork.start, metres, true)
      const p = track.at(s, true)
      const u = [0, -1.8, 1.8, 0, 1.8, -1.8][i % 6]
      result.push({
        ...onTrack(p, u),
        heading: Math.atan2(p.forward.x, -p.forward.z),
        s,
        u,
        deck: true,
        outside: true,
        road: trackId(track),
        id: result.length,
        kind: (i % powers.length) as Power,
      })
    }
  }
  if (roam) {
    // In free roam the yard and its connecting roads are separate
    // surfaces. Translate race stations once, for clients and the room.
    for (const road of highways) {
      if (track === road) continue
      for (const item of layout(new Circuit(trackId(road)), difficulty))
        if (item.deck || road.onFloor(item.s)) result.push({ ...item, id: result.length })
    }
    for (const item of result) {
      if (item.road !== trackId(railRace)) continue
      const road =
        item.s < railRace.entry + stationEntry.exit
          ? stationEntry
          : item.s >= railRace.cityExit
            ? stationExit
            : railroadTrack
      item.road = trackId(road)
      item.s -=
        road === stationEntry
          ? railRace.entry
          : road === stationExit
            ? railRace.cityExit
            : railRace.stationStart
      if (item.s < 0) item.s += railroadTrack.exit
    }
  }
  return result
}

// Test the car body in road coordinates. A car above a tunnel or on a
// different turn of the spiral must never pick up an item from below.
export function touches(
  item: Pickup,
  x: number,
  z: number,
  s?: number,
  u?: number,
  outside = false,
  tolerance = 0,
) {
  if (item.deck !== (s !== undefined) || !!item.outside !== outside) return false
  if (s !== undefined) {
    const gap = Math.abs(s - item.s)
    if (u === undefined || gap > 3.4 + tolerance || Math.abs(u - item.u) > 2.55 + tolerance) return false
    if (!outside) return true
    // The same station can be a kilometre away on the rails. Validate
    // both the physical reach and the location supplied by the driver.
    const ratio = trackFor(item.road!)?.fork?.rail?.ratio
    return (
      !!ratio && gap <= (3.4 + tolerance) * ratio && Math.abs(x - item.x) <= 5 && Math.abs(z - item.z) <= 5
    )
  }
  const dx = x - item.x,
    dz = z - item.z
  if (Math.abs(dx) > 5 || Math.abs(dz) > 5) return false
  const sin = Math.sin(item.heading),
    cos = Math.cos(item.heading)
  return Math.abs(dx * sin - dz * cos) <= 3.4 + tolerance && Math.abs(dx * cos + dz * sin) <= 2.55 + tolerance
}

export function collect(kit: Loadout, item: Pickup) {
  if (kit.stock[item.kind] >= maxCharges || spent(kit, item.id)) return false
  kit.stock[item.kind] = (kit.stock[item.kind] ?? 0) + 1
  kit.collected[item.id >> 5] |= 1 << (item.id & 31)
  return true
}

// The renderer, tyre contact test and AI use the ellipse's half-extents.
export const slickLength = 9.2 / 2,
  slickWidth = 3.45 / 2
const setback = 6.2
export function oilHasRoad(s?: number, track?: Skyway) {
  const gap = track?.gap
  if (!gap || s === undefined) return true
  // A plume of oil needs a strip of road behind the exhaust. The Spire
  // landing also blends different jump trajectories into the same tube.
  return s < gap.start || s >= gap.end + (track.dive ? 110 : 0) + setback + slickLength
}

export function behind(at: Location, track?: Skyway): Location {
  if (at.s !== undefined && track) {
    const s = advanceStation(track.fork, at.s, -setback, !!at.outside)
    if (s >= track.entry) {
      const frame = track.at(s, at.outside)
      const { x, z } = onTrack(frame, at.u!)
      return {
        x,
        z,
        s,
        u: at.u,
        road: trackId(track),
        ...(at.outside && onFork(track.fork, s) ? { outside: true } : {}),
        heading: Math.atan2(frame.forward.x, -frame.forward.z),
      }
    }
  }
  return {
    x: at.x - setback * Math.sin(at.heading),
    z: at.z + setback * Math.cos(at.heading),
    heading: at.heading,
  }
}
