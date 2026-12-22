import { Circuit, courses } from './circuit.ts'
import { clamp, type XZ } from './math.ts'
import { inCity, northPier, roundLane, roundRow } from './map.ts'
import { trackFor } from './skyway.ts'

// Chart data is built once, on first use, from the same stations as the gates.
// This keeps every bridge and the two ends of every tunnel tied to the race.
export type Bounds = { left: number; top: number; right: number; bottom: number }
export const cityBounds: Bounds = { left: -422, top: northPier.north - 72, right: 422, bottom: 491 }
export const key = (n: number) => String(n + 1).padStart(2, '0')
export const colours = [
  '#ffee58',
  '#4ae9ff',
  '#ff7058',
  '#be96ff',
  '#ff77c9',
  '#ffb143',
  '#66ff99',
  '#83b5ff',
  '#ff9745',
]

export function extent(points: readonly XZ[], pad = 0): Bounds {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const p of points) {
    left = Math.min(left, p.x)
    top = Math.min(top, p.z)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.z)
  }
  return { left: left - pad, top: top - pad, right: right + pad, bottom: bottom + pad }
}
export function frame(bounds: Bounds, w: number, h: number, pad: number) {
  const { left, right, top, bottom } = bounds
  return {
    x: (left + right) / 2,
    z: (top + bottom) / 2,
    scale: Math.min(Math.max(1, w - 2 * pad) / (right - left), Math.max(1, h - 2 * pad) / (bottom - top)),
  }
}

// Group coincident straights in a canonical orientation (including traffic
// going the other way). Ease the offset to zero on each approach to a turn.
function segment(p: XZ, heading: number) {
  if (!inCity(p.x, p.z, 1)) return
  const east = Math.abs(Math.sin(heading)) > 0.999
  if (east && Math.abs(p.z - roundRow(p.z, p.x)) < 0.001)
    return 'h' + roundRow(p.z, p.x) + '/' + Math.floor(p.x / 120)
  if (!east && Math.abs(p.x - roundLane(p.x)) < 0.001)
    return 'v' + roundLane(p.x) + '/' + Math.floor((p.z + 60) / 120)
}
function survey() {
  const shared = new Map<string, number[]>()
  const routes = courses.map((course, id) => {
    const circuit = new Circuit(id),
      track = trackFor(id)
    let previous = -Infinity
    const points: (XZ & {
      heading: number
      s: number
      street?: string
      bore: boolean
      dx: number
      dz: number
    })[] = []
    const samples = circuit.points
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i]
      const deck = track && p.s >= track.entry && p.s <= track.exit
      const bore = !!(deck && !track.candy && track.covers.some(([a, b]) => p.s >= a && p.s <= b))
      if (i !== samples.length - 1 && p.s - previous < (deck ? 6 : 3.7) && points.at(-1)?.bore === bore)
        continue
      previous = p.s
      const street = deck ? undefined : segment(p, p.heading)
      if (street) {
        let ids = shared.get(street)
        if (!ids) shared.set(street, (ids = []))
        if (!ids.includes(id)) ids.push(id)
      }
      points.push({ x: p.x, z: p.z, heading: p.heading, s: p.s, street, bore, dx: 0, dz: 0 })
    }
    const fork = track?.fork
    const belts = fork && {
      inside: points.filter((p) => p.s >= fork.start && p.s <= fork.end),
      outside: Array.from(fork.outside.values())
        .filter((_, i) => i % 3 === 0)
        .map((p) => p.pos),
    }
    const bounds = extent(belts ? [...samples, ...belts.outside] : samples)
    const district = track?.approach.direction ?? (circuit.mall ? 'Northwest' : 'City')
    return {
      id,
      name: course.name,
      colour: colours[id],
      feature: course.feature,
      district,
      points,
      belts,
      extra: fork?.rail?.extra ?? !!fork,
      bounds,
      grid: points[0],
      gates: circuit.gates,
      length: circuit.length,
    }
  })
  for (const { id, points } of routes) {
    const offsets = points.map(({ street }) => {
      if (!street) return { dx: 0, dz: 0 }
      const ids = shared.get(street)!
      const lane = ids.indexOf(id) - (ids.length - 1) / 2
      return street.startsWith('h') ? { dx: 0, dz: lane } : { dx: lane, dz: 0 }
    })
    const n = points.length - 1
    for (let i = 0; i <= n; i++) {
      if (!inCity(points[i].x, points[i].z, 30)) continue
      for (let j = -5; j <= 5; j++) {
        const { dx, dz } = offsets[(i + j + n) % n]
        points[i].dx += dx / 11
        points[i].dz += dz / 11
      }
    }
  }
  const bounds = extent(
    routes.flatMap((r) => [...r.points, ...(r.belts?.outside ?? [])]),
    90,
  )
  return { routes, bounds }
}
let cached: ReturnType<typeof survey> | undefined
export const atlas = () => (cached ??= survey())
export type Chart = ReturnType<typeof survey>['routes'][number]
export type MapView = XZ & { scale: number }
export function centerAt(view: MapView, x: number, y: number, scale: number) {
  const factor = 1 / view.scale - 1 / scale
  view.x += x * factor
  view.z += y * factor
  view.scale = scale
}
export function contain(view: MapView) {
  const { left, top, right, bottom } = atlas().bounds
  view.x = clamp(view.x, left, right)
  view.z = clamp(view.z, top, bottom)
}
