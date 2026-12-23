import { clamp, mod, smooth } from './math.ts'
import { carriagePitch } from './rail.ts'
import type { TrackPoint, Section, Skyway } from './skyway.ts'
import type { Fork } from './candy.ts'
import type { Car } from './physics.ts'

export const railroadId = 8
export const railroadName = 'Railroad Peril'
// West is negative X. Both crossings, the apron of the two platforms,
// rolling stock, train sound and impact volumes use this one survey.
export const yard = {
  east: -910,
  west: -1510,
  z: 1370,
  y: 96,
  grid: 1086,
  // The steering path fits inside a single level crossing. There is no
  // separate road to the tracks. Distances are from the track centre.
  turnRadius: 8,
  stopLine: 10.8,
  stopDistance: 13,
  markings: 26,
  crossingHalf: 5.21,
  railHalf: 3.7,
  north: 140,
  beyond: 97,
  flare: 160,
  bend: 190,
  mouthW: -1818,
  mouthE: -653,
}
// The station apron stops four metres below the rail bed.
export const stationDeck = {
  x: (yard.east + yard.west) / 2,
  z: yard.z + 78,
  width: 1258,
  depth: 735,
  radius: 76,
}
export function aboveStation(x: number, z: number) {
  const { width, depth, radius } = stationDeck
  const dx = Math.max(0, Math.abs(x - stationDeck.x) - width / 2 + radius)
  const dz = Math.max(0, Math.abs(z - stationDeck.z) - depth / 2 + radius)
  return dx * dx + dz * dz < radius * radius
}
const span = yard.east - yard.west
const short = span + yard.turnRadius * (Math.PI - 2)
// The return viaduct closes a 2 km lap. The two north-facing spurs
// at its tangents connect this ring to Sakura away from the start line.
export const junctionZ = yard.z - yard.turnRadius - (2000 - short - span - yard.north * (Math.PI - 2)) / 2
export const saving = 2000
export const turnLength = (Math.PI / 2) * yard.turnRadius
export const crossingSpeed = 8.6
export const stopOffset = yard.stopDistance - yard.turnRadius
// The through road and sleepers share the full crossing. Their lap
// distances have different scales on either side of the junction.
export function atRailTurn(f: Fork, s: number) {
  return !!f.rail && s >= f.start && s <= f.start + (yard.turnRadius + yard.crossingHalf) * f.rail.ratio
}

// Leave time to react to the brake cue. The tyres can usually pull
// 12–16 m/s² here, with less grip in rain and a taller ratio on boost.
export function railBrakeDistance(speed: number, ratio: number, wet: number) {
  const decel = (11.4 + (0.062 * speed) / ratio) * (1 - 0.11 * wet) * ratio
  return speed * 0.61 + Math.max(0, speed * speed - 13 ** 2) / (2 * decel)
}

// The northern city spurs and their bends are equally far from a point on
// their common seam when its offset is d² / 4r (d along the straight).
// In the curve's own frame the same offset is r tan²(theta / 2).
const fullEdge = { width: Infinity, rise: 1 }
function sharedEdge(radius: number, distance: number, straight: boolean) {
  const half = distance / (2 * radius)
  const width = radius * (straight ? half : Math.tan(half)) ** 2
  return { width, rise: smooth((width - 8.9) / 3.2) }
}

// Keep the road level across the whole shared surface, including the
// approach to the tracks. Physics and both mesh resolutions use this cut.
export const levelRun = (radius: number) => 2 * Math.sqrt(9 * radius)
export function railEdge(track: Skyway, s: number, outside: boolean, side: number) {
  if (track.spur && track.spur !== 'race') {
    const d = track.spur === 'in' ? track.exit - s : s
    return side > 0 && d < 85 ? sharedEdge(yard.north, d, true) : fullEdge
  }
  if (track.stationStart && side > 0) {
    const entry = track.stationStart - (yard.grid - junctionZ)
    const gap = s <= entry ? entry - s : s - track.cityExit
    if (gap >= 0 && gap < 85) return sharedEdge(yard.north, gap, true)
  }
  const f = track.fork!
  const d = Math.min(s - f.start, f.end - s)
  if (d < 0 && track.closed) {
    const home = track.exit - (yard.grid - junctionZ)
    const north = Math.min(s - track.cityExit, home - s)
    if (side < 0 && north >= 0 && north < 85) return sharedEdge(yard.north, north, false)
  }
  if (d > 0 && !outside) return { width: Infinity, rise: 0 }
  // The same road carries straight on across the rails. Ease out both
  // kerbs on the approach and keep the train corridor entirely flat.
  const gap = Math.abs(d / (outside ? f.rail!.ratio : 1) - yard.turnRadius)
  return gap >= yard.stopLine + 5 ? fullEdge : { width: Infinity, rise: smooth((gap - yard.stopLine) / 5) }
}

// Each half of the loop is a crossing, an outward kick, a straight
// over the docks, then a long banked right into the harbour straight.
// Solve for the diagonal so the road is exactly 2 km longer than the rails.
export function railLoop(points: TrackPoint[], first: number, last: number): Fork {
  const start = points[first].s,
    end = points[last].s
  const outside = new Map<number, TrackPoint>()
  const loop = end - start + saving
  const ratio = (end - start) / loop
  const split = points[first].pos
  const angle = Math.PI / 6,
    sin = Math.sin(angle),
    cos = Math.cos(angle)
  const { flare, bend } = yard
  const a = yard.turnRadius + yard.beyond,
    b = a + angle * flare
  const outward = flare * (1 - cos)
  const diagonal = (loop / 2 - b - bend * (Math.PI / 2 + angle) - span / 2 - outward + bend * cos) / (1 + sin)
  const c = b + diagonal,
    d = c + bend * (Math.PI / 2 + angle)
  const section = (name: string, from: number, to: number, turn = 0, radius = 0): Section => ({
    name,
    start: start + from * ratio,
    end: start + to * ratio,
    min: 0,
    kind: turn ? 'turn' : 'road',
    turn,
    radius,
  })
  const parts = [
    section('East crossing', 0, a),
    section('East switch', a, b, -1, flare),
    section('Freight pier', b, c),
    section('Depot bend', c, d, 1, bend),
    section('Harbour express', d, loop - d),
    section('Whistle bend', loop - d, loop - c, 1, bend),
    section('West pier', loop - c, loop - b),
    section('West switch', loop - b, loop - a, -1, flare),
    section('West crossing', loop - a, loop),
  ]
  for (let i = first; i <= last; i++) {
    const s = points[i].s
    const metres = (s - start) / ratio
    const returning = metres > loop / 2
    const dist = Math.min(metres, loop - metres)
    const left = clamp((dist - a) / flare, 0, angle)
    const straight = clamp(dist - b, 0, diagonal)
    const right = clamp((dist - c) / bend, 0, Math.PI / 2 + angle)
    const south =
      Math.min(a, dist) + flare * Math.sin(left) + straight * cos + bend * (sin + Math.sin(right - angle))
    const west =
      flare * (Math.cos(left) - 1) -
      straight * sin +
      bend * (cos - Math.cos(right - angle)) +
      Math.max(0, dist - d)
    const pos = { x: split.x - south, y: yard.y, z: split.z - (returning ? span - west : west) }
    const h = (returning ? -1 : 1) * (right - left - Math.PI / 2)
    const part = parts.find((p) => s <= p.end) ?? parts.at(-1)!
    const bank = part.turn * 0.38 * smooth(Math.min(s - part.start, part.end - s) / ratio / 38)
    const bendRate = part.turn / (part.radius || 1)
    const f = Math.sin(h),
      g = Math.cos(h),
      bc = Math.cos(bank),
      bs = Math.sin(bank)
    outside.set(i, {
      pos,
      s,
      forward: { x: f, y: 0, z: -g },
      right: { x: g * bc, y: -bs, z: f * bc },
      up: { x: g * bs, y: bc, z: f * bs },
      section: part,
      sideBend: bendRate * bc,
      normalBend: bendRate * bs,
    })
  }
  return { start, end, belt: start, coast: end, outside, rail: { ratio, extra: saving, parts } }
}

// Trains disappear inside the tunnel mouths, wrap beyond the scenery,
// and emerge on a fixed schedule. The shared race clock also runs in
// background tabs. Free roam uses the same timetable without a lobby.
export const services = [
  { speed: 46, offset: 280, side: 2.38, cars: 7 },
  { speed: -39, offset: 625, side: -2.38, cars: 9 },
]
export const trainScale = 1.23
export const spacing = carriagePitch * trainScale
export function trainAt(index: number, time: number) {
  const line = services[index]
  const x = mod(line.offset + time * line.speed, 1400) - 1930
  return { index, x, z: yard.z + line.side, speed: line.speed, half: (line.cars * spacing) / 2 }
}
// Seconds until the leading coupler reaches a crossing. Negative while
// occupied. Include the last coach when deciding to turn the lights off.
export function nextTrain(x: number, time: number) {
  let eta = Infinity
  for (let i = 0; i < services.length; i++) {
    const t = trainAt(i, time)
    const tail = mod((x - t.x) * Math.sign(t.speed) + t.half + 3, 1400)
    eta = Math.min(eta, (tail - 2 * t.half - 6) / Math.abs(t.speed))
  }
  return eta
}
// Look ahead down the rails. Compare train and driver positions at
// entry and exit rather than just reporting the current signal state.
export function railRisk(time: number, speed: number) {
  const duration = span / clamp(speed, 22, 122)
  const start = yard.east
  for (let i = 0; i < services.length; i++) {
    const t = trainAt(i, time)
    const relative = (t.speed + clamp(speed, 22, 122)) * duration
    const x = t.x - start
    for (const d of [x - 1400, x, x + 1400]) {
      if (Math.min(d, d + relative) <= t.half + 3 && Math.max(d, d + relative) >= -t.half - 3) return true
    }
  }
  return false
}

export function trainContact(car: Car, time: number) {
  if (Math.abs(car.z - yard.z) > 9 || Math.abs(car.elevation - yard.y) > 4.5) return
  // A capsule swept from the front axle to the rear covers angled hits
  // on the couplers as well as driving into a carriage broadside.
  const dx = Math.sin(car.heading) * car.spec.axle,
    dz = Math.cos(car.heading) * car.spec.axle
  for (let i = 0; i < services.length; i++) {
    const t = trainAt(i, time)
    for (let k = -1; k <= 1; k++) {
      const x = Math.max(0, Math.abs(car.x + dx * k - t.x) - t.half)
      const z = Math.max(0, Math.abs(car.z - dz * k - t.z) - 1.51 * trainScale)
      if (x * x + z * z < 1.03 ** 2) return t
    }
  }
}

// The bells are attached to the crossbucks. The locomotive horn is a
// separate source at the leading cab, even when another train is nearer.
export function yardSound(x: number, z: number, height: number, heading: number, time: number) {
  if (Math.abs(z - yard.z) > 292 || x < yard.mouthW || x > yard.mouthE) return
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const pan = (a: number, b: number, distance: number) => clamp((a * cos + b * sin) / distance, -1, 1)
  const crossing = x > (yard.east + yard.west) / 2 ? yard.east : yard.west
  const toBell = Math.hypot(crossing - x, yard.z - z, yard.y + 6 - height)
  const bell = nextTrain(crossing, time) < 4 ? smooth((144 - toBell) / 121) : 0
  let nearest = Infinity,
    dx = 0,
    dz = 0,
    index = 0
  const horns = services.map((line, i) => {
    const t = trainAt(i, time)
    const a = t.x - x + clamp(x - t.x, -t.half, t.half)
    const b = t.z - z
    const distance = Math.hypot(a, b, yard.y + 2 - height)
    if (distance < nearest) {
      nearest = distance
      index = i
      dx = a
      dz = b
    }
    const cab = t.x + Math.sign(line.speed) * (t.half - 2)
    const across = cab - x
    const side2 = b * b + (yard.y + 4.4 - height) ** 2
    if (across * across + side2 > 292 ** 2) return
    // A short call followed by a long one, sustained through the
    // crossing. Trigger at the track, independently of the listener.
    const eta = ((cab < (yard.east + yard.west) / 2 ? yard.west : yard.east) - cab) / line.speed
    const sounding = (eta < 4.2 && eta > 3.43) || (eta < 2.94 && eta > -1.58)
    // Solve d = |cab(t - d/c) - listener(t)| for the delay and direction
    // of the wave arriving now. Only the horn follows this moving point.
    const beta = line.speed / 343
    const k = 1 - beta * beta
    const metres = (Math.sqrt(across * across + k * side2) - across * beta) / k
    return {
      metres,
      pan: pan(across - metres * beta, b, metres),
      gain: smooth((288 - metres) / 72) / (1 + metres * 0.009),
      sounding,
    }
  })
  if (!bell && nearest >= 153 && !horns.some(Boolean)) return
  const t = trainAt(index, time)
  const metres = Math.max(1, Math.min(nearest, 156))
  return {
    metres,
    volume: smooth((153 - metres) / 65) / (1 + metres * 0.033),
    pan: pan(dx, dz, metres),
    centre: t.x,
    speed: t.speed,
    pitch: spacing,
    axle: 3.749 * trainScale,
    bell,
    bellPan: pan(crossing - x, yard.z - z, Math.max(toBell, 1)),
    horns,
  }
}
