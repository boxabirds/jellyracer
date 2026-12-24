import { arcade } from './mall.ts'
import { northPier } from './map.ts'
import { entrances } from './skyway.ts'
import { feed } from './candy.ts'
import type { Car } from './physics.ts'
import { angle, clamp } from './math.ts'

// One barrier across each outbound ramp. The return lanes and ordinary
// through streets keep their usual city collision geometry.
export const tagBarriers = entrances.map(({ approach: { entry, sin } }) => ({
  ...entry,
  hw: sin ? 0.63 : 9.25,
  hd: sin ? 9.25 : 0.63,
  r: 0.27,
}))

// Three storefront entrances and the smaller eastern doorway. Extend
// through the kerbs into the shop walls so a car can't slip round an end.
export const mallBarriers = [
  ...northPier.lanes.map((x) => ({
    x,
    z: arcade.front - 3,
    heading: Math.PI,
    hw: 16.5,
    hd: 0.63,
    r: 0.27,
  })),
  { x: arcade.right - 0.5, z: arcade.cross, heading: Math.PI / 2, hw: 0.63, hd: 19.75, r: 0.27 },
]

// All times are seconds from the green light, shared by solo play and the room.
export const tagDuration = 180
export const tagGrace = 3
export type TagState = {
  it: number
  since: number
  tags: number[]
  previous: number
}

export function newTag(it: number): TagState {
  return { it, since: 0, tags: [0, 0, 0, 0], previous: -1 }
}
export function tagLocked(state: TagState, time: number) {
  return state.previous === -1 ? 0 : clamp(state.since + tagGrace - time, 0, tagGrace)
}

export function changeIt(state: TagState, slot: number, time: number, leaving = false) {
  if (slot === state.it || time < state.since || time >= tagDuration) return false
  // Only the driver who just passed IT has immunity. A short debounce
  // also prevents a pile-up from passing IT three times on one frame.
  if (!leaving && tagLocked(state, time) && (slot === state.previous || time - state.since < 0.35))
    return false
  const previous = state.it
  if (!leaving) state.tags[previous]++
  state.previous = leaving ? -1 : previous
  state.it = slot
  state.since = Math.max(0, time)
  return true
}

// Stagger cars on the first straight. The chaser is last, with a
// clear view of the runners. Slots need not be consecutive online.
export function tagGrid(
  car: Car,
  slots: number[],
  it: number,
  slot: number,
  mallOnly = false,
  factoryOnly = false,
) {
  const seat = (slots.indexOf(slot) - slots.indexOf(it) + slots.length) % slots.length
  const x = [-1.9, 1.9, -4.8, 4.8][seat],
    z = [23, 5, -9, -22][seat]
  if (factoryOnly) return car.place(768 - z, feed + x, Math.PI / 2)
  return car.place(x + (mallOnly ? arcade.middle : 0), z + (mallOnly ? arcade.front - 44 : 0), 0)
}

export type Bumper = { y?: number; x: number; z: number; heading: number; half: number }
export function bumper(car: Car): Bumper {
  return { x: car.x, y: car.elevation, z: car.z, heading: car.heading, half: car.spec.half }
}

// Match the three circles used by hitCars. A transfer needs real contact
// between bumpers, including a gentle tap with no audible impact.
export function touching(a: Bumper, b: Bumper, tolerance = 0) {
  const dx = a.x - b.x,
    dz = a.z - b.z
  if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || Math.abs((a.y ?? 0) - (b.y ?? 0)) > 1.55) return false
  const ax = Math.sin(a.heading) * (a.half - 0.93),
    az = -Math.cos(a.heading) * (a.half - 0.93)
  const bx = Math.sin(b.heading) * (b.half - 0.93),
    bz = -Math.cos(b.heading) * (b.half - 0.93)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      if ((dx + i * ax - j * bx) ** 2 + (dz + i * az - j * bz) ** 2 <= (2.095 + tolerance) ** 2) return true
    }
  return false
}

// Require the cars to separate before the same pair can swap again.
// This also prevents drivers parked against a wall farming tags.
export class Contacts {
  private blocked = new Set<number>()
  forget(slot: number) {
    for (let i = 0; i < 4; i++) this.blocked.delete(Math.min(i, slot) * 4 + Math.max(i, slot))
  }
  meet(state: TagState, a: number, b: number, contact: boolean, time: number, protectedContact = false) {
    const key = Math.min(a, b) * 4 + Math.max(a, b)
    if (!contact) {
      this.blocked.delete(key)
      return false
    }
    if (this.blocked.has(key)) return false
    this.blocked.add(key)
    // Count the contact even when IT is frozen. Thawing while pressed
    // against a runner must not turn an old collision into a new tag.
    if (protectedContact || (state.it !== a && state.it !== b)) return false
    return changeIt(state, state.it === a ? b : a, time)
  }
}

// Timestamps of swept contacts and thaw deadlines are milliseconds from green.
type Sample = Bumper & { at: number }
function interpolate(a: Sample, b: Sample, at: number): Bumper {
  const mix = clamp((at - a.at) / Math.max(1, b.at - a.at))
  return {
    x: a.x + (b.x - a.x) * mix,
    y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * mix,
    z: a.z + (b.z - a.z) * mix,
    heading: a.heading + angle(b.heading - a.heading) * mix,
    half: b.half,
  }
}

// The server sees roughly 20 positions per second. Compare the swept
// paths at matching timestamps so a boosted car can't skip through a
// bumper or tag another driver who crossed the same street earlier.
export class TagContacts extends Contacts {
  private history: Sample[][] = []
  forget(slot: number) {
    super.forget(slot)
    this.history[slot] = []
  }
  sample(state: TagState, slot: number, p: Sample, seconds: number, chaserThawsAt = 0) {
    const path = (this.history[slot] ??= [])
    const last = path.at(-1)
    if (last && p.at <= last.at) return false
    if (
      last &&
      (p.at - last.at > 300 || Math.hypot(last.x - p.x, last.z - p.z) > 5 + 0.28 * (p.at - last.at))
    ) {
      this.forget(slot)
      this.history[slot] = [p]
      return false
    }
    path.push(p)
    if (path.length > 12) path.shift()
    for (let other = 0; other < 4; other++) {
      const rows = this.history[other]
      if (!rows?.length || other === slot || (slot !== state.it && other !== state.it)) continue
      const end = rows.at(-1)!
      if (Math.abs(end.at - p.at) > 250) continue
      // A packet can arrive after the countdown while describing a
      // collision that happened during it. Only lock the returning pair.
      const tagBack = state.previous === slot || state.previous === other
      const allowedAt = tagBack ? Math.max(chaserThawsAt, (state.since + tagGrace) * 1000) : chaserThawsAt
      if (path.length === 1 || rows.length === 1) {
        if (
          Math.abs(end.at - p.at) <= 55 &&
          this.meet(state, slot, other, touching(end, p, 0.12), seconds, Math.min(end.at, p.at) < allowedAt)
        )
          return true
        continue
      }
      const from = path.at(-2)!
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1],
          b = rows[i]
        const lo = Math.max(from.at, a.at),
          hi = Math.min(p.at, b.at)
        if (hi <= lo) continue
        const steps = Math.ceil((hi - lo) / 4)
        for (let j = 0; j <= steps; j++) {
          const at = lo + ((hi - lo) * j) / steps
          if (
            this.meet(
              state,
              slot,
              other,
              touching(interpolate(from, p, at), interpolate(a, b, at), 0.12),
              seconds,
              at < allowedAt,
            )
          )
            return true
        }
      }
    }
    return false
  }
}
