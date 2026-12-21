import { clamp, mix, smooth } from './math.ts'
import type { Skyway, Section } from './skyway.ts'

export const snowLine = (height: number) => smooth((height - 88) / 64)
export const hairpin = (bend: Section) => bend.radius > 0 && bend.radius < 60 && bend.end - bend.start > 100
export const driftSpeed = (radius: number) => Math.sqrt(18.9 * radius)

// Metres along the surveyed road and across the plough blade. The same
// R8 sheet feeds the GPU and each tyre. Two longitudinal samples per car
// and seven across its width keep the edge of a drift readable at speed.
export const snowWidth = 64
const reach = 9
let sheet: Uint8Array | undefined
export function snowSheet(track: Skyway) {
  if (sheet) return sheet
  const rows = Math.ceil(track.length / 2) + 1
  sheet = new Uint8Array(rows * snowWidth)
  for (let row = 0; row < rows; row++) {
    const s = row * 2
    const p = track.at(s)
    const frost = snowLine(p.pos.y)
    if (!frost) continue
    // Wind blows tongues of snow out from alternating shoulders, leaving
    // space on the opposite side for the driver who spots them first.
    const gust = Math.sin(s * 0.0271) + 0.57 * Math.sin(s * 0.071) + 0.36 * Math.sin(s * 0.143)
    const reachIn = smooth((Math.abs(gust) - 0.54) / 1.08) * (hairpin(p.section) ? 4.4 : 7.48)
    for (let i = 0; i < snowWidth; i++) {
      const u = (((i + 0.5) * 2) / snowWidth - 1) * reach
      const ridge = 0.53 * Math.sin(s * 0.293 + u * 0.74) + 0.32 * Math.sin(u * 2.47 - s * 0.61)
      const edge = Math.max(Math.abs(u), Math.sign(gust) * u + reachIn)
      const packed = 0.74 + 0.26 * smooth((Math.abs(Math.abs(Math.abs(u) - 3.08) - 0.86) - 0.052) / 0.27)
      sheet[row * snowWidth + i] = Math.round(255 * frost * packed * smooth((edge - 4.7 + ridge) / 1.83))
    }
  }
  return sheet
}

export function snowAt(track: Skyway, s: number, u: number) {
  const data = snowSheet(track)
  const col = clamp((u / (reach * 2) + 0.5) * snowWidth - 0.5, 0, snowWidth - 1.0001)
  const row = clamp(s * 0.5, 0, data.length / snowWidth - 1.0001)
  const x = Math.floor(col),
    y = Math.floor(row),
    i = x + y * snowWidth
  return (
    mix(
      mix(data[i], data[i + 1], col - x),
      mix(data[i + snowWidth], data[i + snowWidth + 1], col - x),
      row - y,
    ) / 255
  )
}
