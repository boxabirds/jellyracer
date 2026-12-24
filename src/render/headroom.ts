import { discharge, factory, feed, inFactory, scrap } from '../game/candy.ts'
import { candyTrack, onTrack, type Axis } from '../game/skyway.ts'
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

// Ease down before the camera would touch a low edge. Check the boom
// too, otherwise a banking deck can hide the driver from above.
export function boomHeight(x: number, z: number, dx: number, dz: number) {
  let h = factory.roof
  for (let i = 0; i <= 6; i++) {
    const px = x + (dx * i) / 6,
      pz = z + (dz * i) / 6
    if (px < factory.west || pz < factory.north || px > factory.east || pz > factory.south) continue
    const n = cell(px, pz)
    for (let j = -2; j <= 2; j++)
      for (let k = -2; k <= 2; k++) {
        const ceiling = deck[n + j * width + k] ?? factory.roof
        if (ceiling < factory.roof) h = Math.min(h, ceiling + 0.39 * (Math.abs(j) + Math.abs(k)) - 0.25)
      }
  }
  return h
}
