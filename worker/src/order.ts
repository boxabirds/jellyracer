import { cars } from '../../src/game/cars.ts'
import { deckSpeedLimit } from '../../src/game/skyway.ts'

// Compare all cars at the same point on the race clock. At 200 km/h
// the gap between two normal packets is almost three metres.
type Sample = { at: number; gate: number; distance: number }
const maxTravelPerMs = (deckSpeedLimit * Math.max(...cars.map((car) => car.nitro.multiplier))) / 1000

function positionAt(history: Sample[], at: number) {
  const latest = history.at(-1)!
  // If one driver stops sending updates, keep racing against their last
  // known position instead of freezing the order indefinitely.
  if (latest.at <= at || latest.at - at > 250) return latest
  const i = history.findLastIndex((sample) => sample.at <= at)
  if (i < 0) return
  const left = history[i]
  const right = history[i + 1]
  // Never invent a checkpoint or interpolate through a recovery.
  const delta = right.distance - left.distance
  const span = right.at - left.at
  // A Jet on a descent can cover almost 14 m in one 50 ms update.
  if (left.gate !== right.gate || Math.abs(delta) > maxTravelPerMs * span + 1) return left
  return { gate: left.gate, distance: left.distance + (delta * (at - left.at)) / span }
}

export class RaceOrder {
  private samples: Sample[][] = []

  update(
    slot: number,
    gate: number,
    distance: number,
    now: number,
    sampled: number,
    previous: number[],
    gates?: number[],
  ) {
    const own = (this.samples[slot] ??= [])
    const time = Number.isFinite(sampled) ? Math.max(now - 250, Math.min(sampled, now)) : now
    const at = Math.max(time, own.at(-1)?.at ?? time)
    if (own.at(-1)?.at === at) own.pop()
    own.push({ at, gate, distance })
    if (own.length > 16) own.shift()

    // Compare positions interpolated to the same instant. Ignore stale
    // clocks when choosing it, so one tab can't hold back the whole field.
    let common = now
    for (const id of previous) {
      const last = this.samples[id]?.at(-1)
      if (last && last.at >= now - 250) common = Math.min(common, last.at)
    }
    const positions = new Map<number, ReturnType<typeof positionAt>>()
    for (const id of previous) {
      const history = this.samples[id]
      if (history?.length) positions.set(id, positionAt(history, common))
    }
    return previous.slice().sort((i, j) => {
      const a = positions.get(i),
        b = positions.get(j)
      // After hibernation the authoritative checkpoint counts survive
      // even before every driver has sent another position.
      if (!a || !b) return gates ? gates[j] - gates[i] : 0
      if (a.gate !== b.gate) return b.gate - a.gate
      // Keep the prior order for ties within the width of a tyre.
      return Math.abs(a.distance - b.distance) < 0.3 ? 0 : b.distance - a.distance
    })
  }
}
