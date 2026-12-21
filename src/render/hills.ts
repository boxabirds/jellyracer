import { mix, smooth } from '../game/math.ts'
import { meadowHeight } from '../game/valley.ts'
import type { TrackPoint, Skyway } from '../game/skyway.ts'

export const fieldSize = 176,
  fieldSamples = 40,
  waterLine = -540
// Keep the ground below the banked roadbed, then feather the cut back into
// the rolling terrain. The same sampler seats the trees, fences and houses.
export class Hills {
  private bins = new Map<number, TrackPoint[]>()
  private cell(x: number, z: number) {
    return Math.floor(x / 36) + 256 * Math.floor(z / 36)
  }
  private natural: typeof meadowHeight
  constructor(track: Skyway, natural = meadowHeight) {
    this.natural = natural
    for (let s = track.entry; s < track.exit; s += 2.25) {
      const p = track.at(s)
      if (p.pos.z > -560) continue
      const k = this.cell(p.pos.x, p.pos.z)
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++) {
          const key = k + x + z * 256
          if (!this.bins.has(key)) this.bins.set(key, [])
          this.bins.get(key)!.push(p)
        }
    }
  }
  private nearest(x: number, z: number) {
    const list = this.bins.get(this.cell(x, z))
    let closest: TrackPoint | undefined
    if (list) {
      let best = 36 * 36
      for (const p of list) {
        const sq = (x - p.pos.x) ** 2 + (z - p.pos.z) ** 2
        if (sq < best) {
          best = sq
          closest = p
        }
      }
    }
    return closest
  }
  clearance(x: number, z: number) {
    const p = this.nearest(x, z)
    return p ? Math.hypot(x - p.pos.x, z - p.pos.z) : Infinity
  }
  at(x: number, z: number) {
    const natural = this.natural(x, z)
    const p = this.nearest(x, z)
    if (!p) return natural
    const dx = x - p.pos.x,
      dz = z - p.pos.z
    const blend = smooth((-z - 599) / 45) * smooth((32 - Math.hypot(dx, dz)) / 19)
    const asphalt = p.pos.y - (p.up.x * dx + p.up.z * dz) / p.up.y
    return mix(natural, asphalt - 0.233, blend)
  }
}
