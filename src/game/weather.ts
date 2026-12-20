import { damp, mix, smooth } from './math.ts'

export const climates = ['Dynamic', 'After rain', 'Rain', 'Clear'] as const
export const lightingModes = ['Sunset', 'Moonlight', 'Cycle', 'Sunrise', 'Midday', 'Random'] as const
export const randomLighting = lightingModes.indexOf('Random')
const periods = [1, 3, 4, 0] as const
export function raceLight(start?: number) {
  // Use the shared server timestamp, including for late joins and rematches.
  // Millisecond timestamps often end with 00, so mix the higher bits too.
  if (start === undefined) return periods[Math.floor(Math.random() * periods.length)]
  return periods[Math.imul(start ^ (start >>> 11), 0x9e3779b1) >>> 30]
}
// The sun arcs east to west, dipping along the skyline at each end.
// A separate moon crosses the sky while the sun is below the horizon.
const path = [
  [0, -0.078, 0.235],
  [10, -0.47, 0.244],
  [24, -0.91, 0.175],
  [39, -1.12, 0.065],
  [55, -0.078, 0.23],
  [84, 0.358, 0.51],
  [108, 0.814, 0.34],
  [121, 1.21, 0.109],
  [137, 0.913, 0.173],
  [146, 0.406, 0.251],
  [152, 0.093, 0.286],
  [168, 0.036, 1.137],
  [177, -0.426, 0.578],
  [186, -0.078, 0.235],
]
function celestial(time: number) {
  let i = 1
  while (i < path.length - 1 && time > path[i][0]) i++
  const a = path[i - 1],
    b = path[i]
  const t = smooth((time - a[0]) / (b[0] - a[0]))
  return [mix(a[1], b[1], t), mix(a[2], b[2], t)]
}
// Surface water lags the sky. A shower changes tyre grip gradually and the
// pavement stays reflective for a while after the particles have stopped.
export class Weather {
  enabled = true
  azimuth = -0.078
  elevation = 0.231
  get climate() {
    return this.enabled ? this.preset : 3
  }
  preset = 0
  lighting = randomLighting
  private picked = 0
  get period() {
    return this.lighting === randomLighting ? this.picked : this.lighting
  }
  begin(start?: number) {
    this.picked = raceLight(start)
    if (this.lighting === randomLighting) this.night = +(this.picked === 1)
  }
  night = 0
  private lightClock = 0
  clock = 0
  cover = 0.086
  rain = 0
  water = 0.967
  beads = 0
  tick(dt: number, parked = false) {
    if (!parked) this.clock += dt
    const period = parked && this.lighting === randomLighting ? 0 : this.period
    if (period === 2) this.lightClock = (this.lightClock + dt) % 186
    const cycle = smooth((this.lightClock - 30) / 17) * (1 - smooth((this.lightClock - 116) / 19))
    const target = period === 2 ? cycle : +(period === 1)
    const [azimuth, elevation] =
      period === 2
        ? celestial(this.lightClock)
        : period === 3
          ? [1.548, 0.165]
          : period === 4
            ? [0.37, 1.115]
            : parked || period === 1
              ? [-0.078, 0.231]
              : [-0.019, 0.184]
    this.azimuth = damp(this.azimuth, azimuth, 3, dt)
    this.elevation = damp(this.elevation, elevation, 3, dt)
    this.night = damp(this.night, target, 1.63, dt)
    const local = this.clock % 137
    let rain =
      smooth((local - 19) / 14) * (1 - smooth((local - 59) / 15)) * (0.806 + 0.17 * Math.sin(local * 0.617))
    let cover = smooth((local - 8) / 19) * (1 - smooth((local - 58) / 32)) * 0.92
    let water = mix(0.56, 0.986, rain)
    if (parked) {
      rain = 0
      cover = 0.086
      water = 0.967
    }
    switch (this.climate) {
      case 1:
        rain = 0
        cover = 0.06
        water = 0.883
        break
      case 2:
        rain = 0.944
        cover = 0.9
        water = 0.994
        break
      case 3:
        rain = 0
        cover = 0
        water = 0.024
        break
    }
    this.cover = damp(this.cover, cover, this.climate ? 1.1 : 0.476, dt)
    this.rain = damp(this.rain, rain, this.climate ? 1.4 : 0.91, dt)
    this.beads = damp(this.beads, this.rain, this.beads < this.rain ? 1.34 : 0.143, dt)
    this.water = damp(this.water, water, this.climate || parked ? 0.73 : rain > 0.3 ? 0.4 : 0.015, dt)
  }
}
