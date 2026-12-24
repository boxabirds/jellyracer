import { plazaAt } from './places.ts'
import { clamp, smooth } from './math.ts'

export const BLOCK = 120,
  HALF_ROAD = 10.6,
  LIMIT_X = 360,
  LIMIT_Z = 420
export const lanesX = [-360, -240, -120, 0, 120, 240, 360]
export const lanesZ = [-420, -300, -180, -60, 60, 180, 300, 420]
// Only the three streets on the northwest quay continue beyond the old seawall.
export const northPier = {
  lanes: lanesX.slice(0, 3),
  east: lanesX[2],
  north: -LIMIT_Z - BLOCK,
  south: -LIMIT_Z,
}
export const junctions = [
  ...lanesX.flatMap((x) => lanesZ.map((z) => ({ x, z }))),
  ...northPier.lanes.map((x) => ({ x, z: northPier.north })),
]
export const onPier = (x: number, z: number, margin: number) =>
  x <= northPier.east + margin && z >= northPier.north - margin && z < northPier.south + margin
export const inCity = (x: number, z: number, margin: number) =>
  Math.abs(x) <= LIMIT_X + margin && (Math.abs(z) <= LIMIT_Z + margin || onPier(x, z, margin))
export const roundLane = (x: number) => clamp(Math.round(x / BLOCK) * BLOCK, -LIMIT_X, LIMIT_X)
export const roundRow = (z: number, x: number) =>
  clamp(
    Math.round((z - 60) / BLOCK) * BLOCK + 60,
    x <= northPier.east + 16 ? northPier.north : -LIMIT_Z,
    LIMIT_Z,
  )
export function surface(x: number, z: number) {
  if (x > 700 && z > 1100) return 0
  const dx = x - roundLane(x),
    dz = z - roundRow(z, x)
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
