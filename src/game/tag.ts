import { trackId } from './skyway.ts'
import type { Car } from './physics.ts'
import { angle, clamp } from './math.ts'

// All times are seconds from the green light, shared by solo play and the room.
export const tagDuration = 180
export const tagGrace = 2.5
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
  return state.previous === -1 ? 0 : Math.max(0, state.since + tagGrace - time)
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
export function tagGrid(car: Car, slots: number[], it: number, slot: number) {
  const seat = (slots.indexOf(slot) - slots.indexOf(it) + slots.length) % slots.length
  return car.place([-1.9, 1.9, -4.8, 4.8][seat], [23, 5, -9, -22][seat], 0)
}

type Deck = { road: number; outside: boolean; along: number; across: number }
export type Bumper = { x: number; z: number; y: number; heading: number; half: number; deck?: Deck }
export function bumper(car: Car): Bumper {
  const r = car.ride
  const deck =
    r && !r.jump && !r.air
      ? { road: trackId(r.track), outside: r.outside, along: r.metres, across: r.u }
      : undefined
  return { x: car.x, z: car.z, y: car.elevation, heading: car.heading, half: car.spec.half, deck }
}

// Match the three circles used by hitCars. A transfer needs real contact
// between bumpers, including a gentle tap with no audible impact.
export function touching(a: Bumper, b: Bumper, tolerance = 0) {
  // On a common ribbon use the same contact dimensions as skyContact.
  // A car on the vertical face of a loop can be four metres above the
  // car touching its bumper. Separate decks still need world-space checks.
  if (a.deck && b.deck && a.deck.road === b.deck.road && a.deck.outside === b.deck.outside) {
    return (
      Math.abs(a.deck.along - b.deck.along) <= 4.3 + tolerance &&
      Math.abs(a.deck.across - b.deck.across) <= 2.04 + tolerance &&
      Math.abs(a.y - b.y) <= 5 + tolerance
    )
  }
  const dx = a.x - b.x,
    dz = a.z - b.z
  if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || Math.abs(a.y - b.y) > 1.3 + tolerance) return false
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
  meet(state: TagState, a: number, b: number, contact: boolean, time: number) {
    const key = Math.min(a, b) * 4 + Math.max(a, b)
    if (!contact) {
      this.blocked.delete(key)
      return false
    }
    if (this.blocked.has(key)) return false
    this.blocked.add(key)
    if (state.it !== a && state.it !== b) return false
    return changeIt(state, state.it === a ? b : a, time)
  }
}

type Sample = Bumper & { at: number }
function interpolate(a: Sample, b: Sample, at: number): Bumper {
  const mix = clamp((at - a.at) / Math.max(1, b.at - a.at))
  const deck =
    a.deck && b.deck && a.deck.road === b.deck.road && a.deck.outside === b.deck.outside
      ? {
          road: a.deck.road,
          outside: a.deck.outside,
          along: a.deck.along + (b.deck.along - a.deck.along) * mix,
          across: a.deck.across + (b.deck.across - a.deck.across) * mix,
        }
      : undefined
  return {
    deck,
    y: a.y + (b.y - a.y) * mix,
    x: a.x + (b.x - a.x) * mix,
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
  sample(state: TagState, slot: number, p: Sample, seconds: number) {
    const path = (this.history[slot] ??= [])
    const last = path.at(-1)
    if (last && p.at <= last.at) return false
    if (
      last &&
      (p.at - last.at > 300 ||
        Math.hypot(last.x - p.x, last.z - p.z, last.y - p.y) > 5 + 0.28 * (p.at - last.at))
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
      if (path.length === 1 || rows.length === 1) {
        if (Math.abs(end.at - p.at) <= 55 && this.meet(state, slot, other, touching(end, p, 0.12), seconds))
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
            )
          )
            return true
        }
      }
    }
    return false
  }
}
