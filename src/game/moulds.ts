import { belts, feed, vatX, vatZ } from './candy.ts'
import { mod, smooth, TAU } from './math.ts'

export const pitch = 12
const period = 1.72
export const die = 18

export type Pose = { x: number; z: number; yaw: number }
export type Line = { count: number; y: number; side: number; dye: number; at: (distance: number) => Pose }

// One flat line runs down either side of the receiving dock. In the
// kettle hall the smaller machine follows the inside radius of each
// bank. The cars can look across the trays towards the other race lane.
const dock = (side: number): Line => ({
  count: 8,
  y: 21.75,
  side,
  dye: side < 0 ? 1 : 2,
  at: (m) => ({ x: 731 + m, z: feed + side * 17, yaw: 0 }),
})
function bend(outer: boolean): Line {
  const lane = outer ? belts.outside : belts.inside
  const radius = (lane.length * 4) / TAU - (outer ? 15.3 : 15.1)
  const count = outer ? 27 : 20
  return {
    count,
    y: 25.7,
    side: 1,
    dye: outer ? 1 : 0,
    at(m) {
      const theta = (m - pitch) / radius
      return { x: vatX + radius * Math.sin(theta), z: vatZ - radius * Math.cos(theta), yaw: -theta }
    },
  }
}

export const lines = [dock(-1), dock(1), bend(false), bend(true)]
export const shaft = (time: number, index: number) => time / period + index * 0.33
const heads = lines.map((line) => ({ ...line.at(die), y: line.y + 4 }))

// The press bottoms at half a turn. Let each thump reach the driver at
// the speed of sound, followed by the hiss of the lifting cylinder.
export function presses(x: number, y: number, z: number, heading: number, time: number, cover: number) {
  let left = 0,
    right = 0
  for (const [i, head] of heads.entries()) {
    const dx = head.x - x,
      dz = head.z - z
    const distance = Math.hypot(dx, dz, head.y - y)
    if (distance >= 120) continue
    const pan = (Math.cos(heading) * dx + Math.sin(heading) * dz) / Math.max(distance, 1)
    const t = mod(shaft(time - distance / 343, i) - 0.5, 1) * period
    const envelope =
      Math.exp(-t * 25) + 0.32 * smooth((t - 0.1) / 0.058) * Math.exp(-Math.max(0, t - 0.158) * 17)
    const amp = (cover * envelope * smooth((120 - distance) / 75)) / (1 + distance * 0.028)
    left += amp * (1 - 0.8 * pan)
    right += amp * (1 + 0.8 * pan)
  }
  return { left, right, cover }
}
