import { clamp, random, smooth } from './math.ts'
import { basin } from './pavement.ts'

// Adapted from the Blockcities weather editor's tile field. Store the
// centre in metres, radius when full, and the current disturbance. The
// same field drives the tyre patch and the reflection normal.
export const tiles = 128
export const tileWidth = 8
export function puddleIndex(x: number, z: number) {
  const a = Math.floor(x / tileWidth) + tiles / 2,
    b = Math.floor(z / tileWidth) + tiles / 2
  return a < 0 || b < 0 || a >= tiles || b >= tiles ? -1 : 4 * (b * tiles + a)
}
export function puddles() {
  const values = new Float32Array(tiles * tiles * 4)
  const rng = random(836239)
  for (let a = 0; a < tiles; a++)
    for (let b = 0; b < tiles; b++) {
      if (rng() > 0.57) continue
      const at = 4 * (b * tiles + a)
      const radius = 0.83 + 1.96 * rng()
      const span = tileWidth - radius * 2
      values[at] = (a - tiles / 2) * tileWidth + radius + rng() * span
      values[at + 1] = (b - tiles / 2) * tileWidth + radius + rng() * span
      values[at + 2] = radius
    }
  return values
}
export const pools = puddles()
// Mirror the two fill levels in surface-water.wgsl. Depressions in the
// bitumen form irregular shallows and erode the edges of deeper pools.
export function puddleAt(x: number, z: number, wet: number, hollow = basin(x, z)) {
  const index = puddleIndex(x, z)
  if (index === -1 || wet <= 0.35) return 0
  const radius = pools[index + 2] * clamp((wet - 0.35) * 1.65)
  if (!radius) return 0
  const dx = x - pools[index],
    dz = z - pools[index + 1]
  const rim = 1 + 0.44 * clamp(0.6 + (0.46 - hollow) * 3.8)
  return smooth((1 - (rim * (dx * dx + dz * dz)) / (radius * radius)) / 0.54)
}

export function waterAt(x: number, z: number, wet: number, deck = false) {
  if (wet <= 0.35) return 0.035 * wet
  const hollow = basin(x, z)
  const shallow = smooth((hollow + 0.258 * wet - 0.75) / 0.094) * 0.84
  const lake = deck ? 0 : puddleAt(x, z, wet, hollow)
  return wet * (0.035 + 0.965 * Math.max(lake, shallow))
}

export class Wake {
  data = pools.slice()
  private moving = new Set<number>()
  dirty = false
  disturb(x: number, z: number, wet: number, speed: number) {
    const size = smooth((waterAt(x, z, wet) - 0.1) / 0.82)
    if (size > 0) {
      const tile = puddleIndex(x, z)
      if (tile < 0) return size
      const i = tile + 3
      this.data[i] = Math.max(this.data[i], clamp((speed - 2) * 0.061) * size)
      this.moving.add(i)
      this.dirty = true
    }
    return size
  }
  tick(dt: number) {
    if (!this.moving.size) return
    this.dirty = true
    for (const i of this.moving) {
      this.data[i] = Math.max(0, this.data[i] - dt / 1.6)
      if (!this.data[i]) this.moving.delete(i)
    }
  }
}
