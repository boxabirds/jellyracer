import { clamp, mod, smooth } from './math.ts'

export const lines = [
  { z: -60, speed: 18, start: -12 },
  { z: -300, speed: -21, start: 238 },
]
export const railHeight = 9.914
// The central viaduct climbs over both river crossings at the city limits.
export const railRise = (x: number, z: number) => (z === -60 ? 15.5 * smooth((Math.abs(x) - 160) / 238) : 0)
export const carriagePitch = 12.22
export function trainPosition(line: number, time: number) {
  const { speed, start } = lines[line]
  return mod(start + speed * time + 570, 1140) - 570
}

// The acoustic source follows the nearest part of the passing five-car
// train. The two tracks are far enough apart that their ranges don't overlap.
export function nearbyTrain(x: number, z: number, heading: number, time: number) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const dz = line.z - z
    if (Math.abs(dz) > 89) continue
    const centre = trainPosition(i, time)
    const dx = centre + clamp(x - centre, -2.34 * carriagePitch, 2.34 * carriagePitch) - x
    const metres = Math.hypot(dx, dz, railHeight + railRise(x + dx, line.z) - 1.3)
    if (metres >= 89) continue
    const pan = (Math.cos(heading) * dx + Math.sin(heading) * dz) / metres
    const volume = smooth((89 - metres) / 40) / (1 + 0.038 * metres)
    return { metres, pan, volume, centre, speed: line.speed, pitch: carriagePitch }
  }
}
