import { clamp, mix, smooth } from '../game/math.ts'
import { meadowHeight } from '../game/valley.ts'
import type { Skyway } from '../game/skyway.ts'
import { Hills } from './hills.ts'

// Span three neighbouring runs so each pylon stands in the forest between roads.
export function liftRoutes(track: Skyway) {
  return [
    { s: track.sections.find((a) => a.name === 'Chairlift Run')!.start + 273, side: 1 },
    { s: track.sections.find((a) => a.name === 'Meadow Vista')!.start + 214, side: -1 },
  ]
}
export const liftPitch = 246

// Interpolate the survey onto a coarse grid. Each run has more influence
// close to its centre line, with a finite cut-off so the original green
// river valley stays visible between the two ridges. Hills then makes the
// last cut to match cambers and the elevation under every road edge.
export function mountain(track: Skyway, valley: Skyway) {
  const pitch = 16,
    size = 256
  const weights = new Float32Array(size * size)
  const heights = new Float32Array(weights.length)
  for (let s = track.entry; s < track.exit; s += 15) {
    const p = track.at(s).pos
    if (p.z > -638) continue
    const x = p.x / pitch + size / 2,
      z = -p.z / pitch
    for (let i = Math.floor(x) - 20; i <= x + 20; i++)
      for (let j = Math.floor(z) - 20; j <= z + 20; j++) {
        const r2 = (i - x) ** 2 + (j - z) ** 2
        if (r2 >= 400) continue
        const k = j * size + i
        const w = ((1 - r2 / 400) / (1.3 + r2)) ** 2
        weights[k] += w
        heights[k] += w * p.y
      }
  }
  for (let i = 0; i < weights.length; i++) {
    const x = ((i % size) - size / 2) * pitch,
      z = -Math.floor(i / size) * pitch
    const base = meadowHeight(x, z)
    const w = weights[i]
    const d = Math.max(Math.abs(x - 120) - 1390, -z - 2040 - 730 * smooth((900 - Math.abs(x)) / 630))
    const edge = smooth((d + 130) / 580)
    const spine =
      Math.sin(0.0054 * x + 0.0031 * z) +
      Math.sin(0.0165 * z - 0.011 * x) * 0.48 +
      0.33 * Math.sin(0.023 * x + 0.014 * z) +
      0.15 * Math.cos(0.028 * x - 0.041 * z)
    const peaks =
      (570 + 269 * spine + 121 * Math.sin(0.0091 * x - 0.0042 * z)) * edge * smooth((-z - 644) / 940)
    const mask = smooth((-z - 614) / 157)
    const influence = w / (w + 0.00084)
    const raw = (heights[i] + (base + peaks) * 0.00084) / (w + 0.00084)
    const creases =
      Math.sin(x * 0.073 + z * 0.047) +
      0.73 * Math.sin(z * 0.14 - x * 0.038) +
      0.47 * Math.cos(x * 0.185 + z * 0.177)
    const rock = (spine * 16 + creases * 8) * (1 - smooth((w - 0.018) / 0.17))
    heights[i] = mix(base, raw + rock * (edge + influence * 0.74), mask)
  }
  const meadow = new Hills(valley)
  const view = track.sections.find((a) => a.name === 'Skyline Vista')!
  const sight = track.at(view.start + 1)
  return new Hills(track, (x, z) => {
    const cx = clamp(x / pitch + size / 2, 0, size - 1.001),
      cz = clamp(-z / pitch, 0, size - 1.001)
    const i = Math.floor(cx),
      j = Math.floor(cz),
      k = j * size + i
    const h = mix(
      mix(heights[k], heights[k + 1], cx - i),
      mix(heights[k + size], heights[k + size + 1], cx - i),
      cz - j,
    )
    const centre = smooth((600 - Math.abs(x - 36)) / 200) * smooth((z + 1750) / 207)
    const lookout = smooth((940 - Math.abs(x - 120)) / 440) * smooth((z + 2670) / 580)
    const shelf = smooth((-z - 1460) / 720)
    let plateau = mix(h, Math.min(h, 57 + 434 * shelf), lookout)
    // The southern shoulder of the lookout is a cliff. Open the valley
    // below the road while preserving the crest of the neighbouring climb.
    const dx = x - sight.pos.x,
      dz = z - sight.pos.z
    const aside = dx * sight.right.x + dz * sight.right.z
    const along = dx * sight.forward.x + dz * sight.forward.z
    const fall =
      smooth((aside - 10) / 78) *
      smooth((x + 333) / 115) *
      smooth((along - 48) / 172) *
      smooth((1020 - along) / 173)
    const drop = 447 - 74 * smooth(along / 608) - aside * 1.19
    plateau = mix(plateau, Math.min(plateau, Math.max(59, drop)), fall)
    const ridge =
      plateau +
      smooth((h - 71) / 101) * (1.8 * Math.sin(x * 0.34 + z * 0.12) + 1.2 * Math.sin(z * 0.43 - x * 0.297))
    const height = centre === 0 ? ridge : mix(ridge, meadow.at(x, z), centre)
    // The southeast tidal inlet widens below Alpine's last ridge. The
    // northern bank follows the last switchback, well clear of the road.
    const east = -z - 60,
      south = x - 60
    const inlet = smooth((south - 176) / 111) * smooth((south - 1020 - 0.47 * Math.max(0, east - 888)) / 136)
    const cove = 7 * Math.sin(south * 0.042) + 3 * Math.cos(south * 0.122)
    const shore = mix(606 + cove, 1196, inlet)
    const channel = smooth((south - 163) / 142) * smooth((shore + 64 - east) / 64)
    return mix(height, Math.min(height, -13), channel)
  })
}
