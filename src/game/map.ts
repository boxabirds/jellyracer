import { plazaAt } from './places.ts'
import { clamp, smooth } from './math.ts'

export const BLOCK = 120,
  HALF_ROAD = 10.6,
  LIMIT_X = 360,
  LIMIT_Z = 420
export const lanesX = [-360, -240, -120, 0, 120, 240, 360]
export const lanesZ = [-420, -300, -180, -60, 60, 180, 300, 420]
export const roundLane = (x: number) => clamp(Math.round(x / BLOCK) * BLOCK, -LIMIT_X, LIMIT_X)
export const roundRow = (z: number) => clamp(Math.round((z - 60) / BLOCK) * BLOCK + 60, -LIMIT_Z, LIMIT_Z)
export function surface(x: number, z: number) {
  const dx = x - roundLane(x),
    dz = z - roundRow(z)
  const vertical = Math.abs(dx) < Math.abs(dz)
  const lane = vertical ? dx : dz,
    along = vertical ? dz : dx
  const d = Math.abs(lane)
  // The same cast covers and grates drawn by streetIron in road.wgsl.
  // Smooth the lips over a tyre footprint to avoid a step impulse.
  let depression = 0
  if (Math.abs(d - 4.77) < 0.55) {
    const r = Math.hypot(d - 4.77, along - (lane < 0 ? -34 : 28))
    depression = 0.012 * smooth((0.53 - r) / 0.183)
  } else if (Math.abs(d - 10.292) < 0.254 && Math.abs(along) > 17) {
    const grate = Math.abs(along + 1.5 - 14 * Math.round((along + 1.5) / 14))
    depression = 0.009 * smooth((0.514 - grate) / 0.17) * smooth((0.254 - Math.abs(d - 10.292)) / 0.14)
  }
  const kerb =
    d < HALF_ROAD - 0.12 || Math.abs(x) > 370 || Math.abs(z) > 430 || plazaAt(x, z)
      ? 0
      : smooth((d - HALF_ROAD + 0.12) / 0.42)
  return (
    kerb * 0.132 -
    depression +
    0.007 * Math.sin(x * 2 + z * 0.19) * Math.cos(z * 0.88) +
    0.004 * Math.sin(z * 3.81 + x * 0.39)
  )
}
