import { advanceStation, onFork } from './candy.ts'
import type { Circuit } from './circuit.ts'
import { onTrack, trackId, type Axis, type Skyway } from './skyway.ts'
import type { Pose } from '../net/protocol.ts'

export const powers = ['Glue', 'Oil slick', 'Smoke', 'Ice Blast'] as const
export type Power = 0 | 1 | 2 | 3
export const isPower = (id: unknown): id is Power => id === 0 || id === 1 || id === 2 || id === 3
export const maxCharges = 2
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

export function layout(circuit: Circuit, difficulty: number) {
  const result: Pickup[] = []
  const track = circuit.track
  const spacing = [130, 220, 365][difficulty]
  function place(s: number, ice: boolean) {
    const deck = !!track && s >= track.entry && s < track.exit
    if (track?.fork && s > track.fork.start - (track.closed ? 32 : 60) && s < track.fork.end + 15) return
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
          y: 0,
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
  return result
}

// Test the car body in road coordinates. A car above a tunnel or on a
// different turn of the spiral must never pick up an item from below.
export function touches(item: Pickup, x: number, z: number, s?: number, u?: number, tolerance = 0) {
  if (item.deck !== (s !== undefined)) return false
  if (s !== undefined) {
    return Math.abs(s - item.s) <= 3.4 + tolerance && Math.abs(u! - item.u) <= 2.55 + tolerance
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

export const slickLength = 4.6,
  slickWidth = 3.45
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
