import type { Circuit } from './circuit.ts'
import { clamp, mix } from './math.ts'

export type Gap = { seconds: number; metres: number }
type Run = { distance: number; time: number; splits: number[] }
const spacing = 5

// The room validates gates. Limit each in-between update to the leg
// unlocked by the last gate, including the wrap into the next lap.
export function raceDistance(circuit: Circuit, passed: number, s = 0) {
  const { gates, length } = circuit
  const next = passed % gates.length
  const start = next === 0 ? 0 : gates[next - 1].s
  return Math.floor(passed / gates.length) * length + clamp(s, start, gates[next].s)
}

// Remember when each driver first crossed every five metres. At the flag
// the time gap is how long ago the winner passed the trailing driver's
// position. No extrapolation from the speed of a stopped or spinning car.
export class RaceTiming {
  private runs: Run[] = []
  record(slot: number, distance: number, time: number) {
    const run = (this.runs[slot] ??= { distance: 0, time: 0, splits: [0] })
    for (let at = run.splits.length * spacing; at <= distance; at += spacing) {
      run.splits.push(mix(run.time, time, (at - run.distance) / (distance - run.distance)))
    }
    run.distance = distance
    run.time = time
  }
  atFlag(winner: number, finish: number, time: number, positions: number[]): Gap[] {
    this.record(winner, finish, time)
    const { splits } = this.runs[winner]
    return positions.map((position, slot) => {
      const s = clamp(position, 0, finish)
      if (slot === winner || s === finish) return { seconds: 0, metres: 0 }
      const i = Math.floor(s / spacing)
      const next = Math.min((i + 1) * spacing, finish)
      const passed = mix(splits[i], splits[i + 1] ?? time, (s - i * spacing) / (next - i * spacing))
      return { seconds: Math.max(0, time - passed), metres: finish - s }
    })
  }
}
