import { discharge, factory, feed, inFactory, scrap } from '../game/candy.ts'
import { candyTrack, onTrack, type Axis } from '../game/skyway.ts'
import { floorField } from '../game/factory.ts'
import { clamp, damp } from '../game/math.ts'
import type { Obstacle } from '../game/collision.ts'

// The yard is open to the sky. The rest of production is visible only
// through the dock doors and from inside, including the elevated belts.
export function seeProduction(eye: Axis) {
  if (eye.y >= factory.roof)
    return (
      eye.x > scrap.west - 65 &&
      eye.x < scrap.east + 65 &&
      eye.z < scrap.south + 65 &&
      eye.z > scrap.north - 65
    )
  return (
    inFactory(eye) ||
    (eye.x <= factory.west && (eye.x - factory.west) ** 2 + (eye.z - feed) ** 2 < 206 ** 2) ||
    (eye.z >= factory.south && (eye.x - discharge) ** 2 + (eye.z - factory.south) ** 2 < 206 ** 2)
  )
}

// Bake the undersides of the two banked conveyors. A 49 degree bend
// leaves very different headroom on opposite sides of the same aisle.
const width = factory.east - factory.west + 1
const depth = factory.south - factory.north + 1
const deck = new Float32Array(width * depth).fill(factory.roof)
const cell = (x: number, z: number) => Math.round(x - factory.west) + Math.round(z - factory.north) * width
function survey() {
  const fork = candyTrack.fork!
  for (const outside of [false, true]) {
    const start = outside ? fork.start : candyTrack.production!.lift + 91
    for (let s = start; s <= fork.end; s += 0.69) {
      const section = candyTrack.at(s, outside)
      for (let u = -10; u <= 10; u += 0.63) {
        const p = onTrack(section, u, -1.5)
        if (p.z > factory.south || p.x < factory.west) continue
        const k = cell(p.x, p.z)
        deck[k] = Math.min(deck[k], p.y)
      }
    }
  }
}
survey()

export function clearanceAbove({ x, z, hw, hd, r }: Obstacle) {
  let h = factory.roof
  for (let i = -hw - 2; i <= hw + 2; i++)
    for (let j = -hd - 2; j <= hd + 2; j++) {
      const dx = Math.max(0, Math.abs(i) - hw + r)
      const dz = Math.max(0, Math.abs(j) - hd + r)
      if (dx * dx + dz * dz > (r + 2) ** 2) continue
      h = Math.min(h, deck[cell(x + i, z + j)] ?? factory.roof)
    }
  return h - factory.floor - 0.08
}

// Test distance to the rounded faces along the boom. At a wall the
// sample distance plus the remaining gap is continuous as the car moves.
// Extra reach to either side lets the boom ease around a rack's corner.
export function floorClearance(
  x: number,
  z: number,
  dx: number,
  dz: number,
  limit: number,
  dt: number,
  arm?: number,
) {
  let reach = limit,
    safe = limit
  for (let s = 1.5; s < limit + 0.4 && s < safe + 0.4; s += 0.35) {
    const px = x + s * dx,
      pz = z + s * dz
    for (const b of floorField.near(px, pz)) {
      const a = Math.abs(px - b.x) - b.hw + b.r,
        c = Math.abs(pz - b.z) - b.hd + b.r
      const gap = Math.hypot(Math.max(0, a), Math.max(0, c)) + Math.min(0, Math.max(a, c)) - b.r - 0.48
      if (gap < 0) safe = Math.min(safe, s + gap)
      // Ease in about half a metre before contact. Narrow the margin
      // near the boot so a tank beside the bonnet cannot raise the view.
      const taper = 1.28 + 4 * Math.max(0, 3.3 - s) ** 2
      reach = Math.min(reach, s + gap - 0.54 + taper * Math.max(0, gap) ** 2)
    }
  }
  const target = Math.max(1.4, reach)
  const position = arm === undefined ? target : damp(arm, target, target < arm ? 15 : 7, dt)
  return Math.max(1.18, Math.min(safe, position))
}

// Only the undersides within reach of a raised chase camera matter.
const low: Axis[] = []
for (let i = 0; i < deck.length; i++) {
  if (deck[i] < factory.floor + 12)
    low.push({ x: factory.west + (i % width), y: deck[i], z: factory.north + Math.floor(i / width) })
}

// Distance to the entire boom, with no snapping to a grid or stepping
// along it. A shallow parabola starts lowering the view before a low
// overhang and has zero slope as the camera passes under the edge.
export function boomHeight(x: number, z: number, dx: number, dz: number) {
  const inv = 1 / Math.max(1e-6, dx * dx + dz * dz)
  let h = factory.roof
  for (const q of low) {
    const ax = q.x - x,
      az = q.z - z
    const t = clamp((dx * ax + dz * az) * inv)
    const dist2 = (ax - dx * t) ** 2 + (az - dz * t) ** 2
    h = Math.min(h, q.y - 0.32 + dist2 * 0.009)
  }
  return h
}

// Round the kink where a vertical limit takes over. The result stays
// below both inputs, so the camera never clips into the steelwork.
export function underBeam(desired: number, limit: number) {
  const gap = Math.max(0, 1.1 - Math.abs(desired - limit))
  return Math.min(desired, limit) - (gap * gap) / 4.4
}
