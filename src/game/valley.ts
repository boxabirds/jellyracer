import { mix, smooth } from './math.ts'

// The pass and the meadows share this height field. Keep the approaches
// level at both joins with the city, and the bridge clear of the ferries.
export const bankZ = (x: number) => -597 + 17 * Math.sin(x * 0.017) + 9 * Math.cos(x * 0.034 + 1.27)
export function uplands(x: number, z: number) {
  const ridge = smooth((-z - 800) / 680)
  const hills = 6 * Math.sin(x / 115 - z / 91) + 5 * Math.cos(z / 86 + 2.2) + 4 * Math.cos(x / 67 + z / 144)
  return 13 + smooth((-z - 600) / 190) * (7 + hills + 43 * ridge)
}
export function passHeight(x: number, z: number) {
  if (z > -600) return 15 * smooth((-z - 348) / 158) - 2 * smooth((-z - 506) / 94)
  return uplands(x, z)
}
export function meadowHeight(x: number, z: number) {
  const inland = bankZ(x) - z
  const rough = 1.2 * Math.sin(x / 14 - z / 34) + 0.96 * Math.cos(z / 11 + x / 53)
  return mix(-4, uplands(x, z) + rough, smooth(inland / 63))
}
