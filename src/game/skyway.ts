import { mix, smooth, TAU } from './math.ts'
import { passHeight } from './valley.ts'
import { railroadId, railLoop, yard, junctionZ, levelRun } from './railroad.ts'
import { approaches } from './world.ts'

import { buildCandy, candyId, type Fork } from './candy.ts'

export const skylineId = 3
export const towerId = 5
export const countryId = 6
export const countryName = 'Meadow Run'
export const alpineId = 7
export const alpineName = 'Alpine Escape'
export const spire = {
  x: 86,
  z: -636,
  height: 182,
  launchZ: -806,
  distance: 278,
  reach: 53,
  width: 13,
}
export const targetZ = spire.launchZ - spire.distance
// The return lane is a cut through the waterfront, beneath the last
// cross street. Both the street slab and the tunnel use these same edges.
export const quay = { x: 240, archZ: -446, portalZ: -410, endZ: -348, half: 9.35, jointZ: -374 }
// The street-level junction cannot route drivers or walkers across the
// open trench. Leave enough space after the one-way gate for a full car
// to clear it before suspension returns to the flat street.
export const exitGateZ = quay.endZ - 3.6
export const quayIsland = {
  x: quay.x,
  z: (quay.portalZ - 0.55 + exitGateZ) * 0.5,
  hw: quay.half + 1.06,
  hd: (exitGateZ - quay.portalZ + 0.55) * 0.5,
  r: 0.47,
}
export const deckHalfWidth = 8.7
export const deckSpeedLimit = 91 // m/s before nitro, including descents
export const skyName = 'Skyline Rush'
export type Axis = { x: number; y: number; z: number }
const vec = (x: number, y: number, z: number): Axis => ({ x, y, z })
const cross = (a: Axis, b: Axis) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
export const unit = (a: Axis) => {
  const r = 1 / Math.max(0.000001, Math.hypot(a.x, a.y, a.z))
  return vec(a.x * r, a.y * r, a.z * r)
}
const lerp3 = (a: Axis, b: Axis, t: number) => vec(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t))
const sub = (a: Axis, b: Axis) => vec(a.x - b.x, a.y - b.y, a.z - b.z)
export const dot3 = (a: Axis, b: Axis) => a.x * b.x + a.y * b.y + a.z * b.z
export const advance = (a: Axis, f: Axis, d: number) => vec(a.x + f.x * d, a.y + f.y * d, a.z + f.z * d)
export type Kind = 'road' | 'ramp' | 'jump' | 'loop' | 'tower' | 'roll' | 'turn' | 'tunnel' | 'spiral'
export type Section = {
  kind: Kind
  name: string
  start: number
  end: number
  turn: number
  min: number
  radius: number
}
type Pose = { pos: Axis; up: Axis; forward: Axis }
export type TrackPoint = Pose & {
  right: Axis
  s: number
  section: Section
  normalBend: number
  sideBend: number
}
export const onTrack = (frame: TrackPoint, x: number, h = 0) =>
  advance(advance(frame.pos, frame.right, x), frame.up, h)
const incline = (t: number, a: number, b: number, da: number, db: number) =>
  mix(a, b, smooth(t)) + t * (1 - t) * (da * (1 - t) - db * t)
const axis = (heading: number) => vec(Math.sin(heading), 0, -Math.cos(heading))
const level = vec(0, 1, 0)
const grid = vec(0, 0, 12)
const bridgeHeight = (x: number, z: number) => passHeight(x, Math.max(-600, z))

// Each station is built from a tangent and a surface normal. Transporting
// both across the loop and corkscrew avoids the singularity at vertical.
export class Skyway {
  variant: keyof typeof approaches
  fork?: Fork
  get railroad() {
    return this.variant === 'railroad'
  }
  production?: { enter: number; exit: number; lift: number }
  onFloor(s: number) {
    return !!this.production && s >= this.production.enter && s < this.production.exit
  }
  get candy() {
    return this.variant === 'candy'
  }
  gap?: Section
  get dive() {
    return this.variant === 'tower'
  }
  get country() {
    return this.variant === 'country'
  }
  get alpine() {
    return this.variant === 'alpine'
  }
  get bridgeName() {
    return this.alpine ? 'Glacier Bridge' : 'Sundew Bridge'
  }
  get rural() {
    return this.country || this.alpine
  }
  nearestFlight(t: number) {
    // Arc length of z=distance*t, y=height*(1-t*t).
    const k = (2 * spire.height) / spire.distance
    return Math.min(
      this.gap!.end,
      this.gap!.start + 0.5 * spire.distance * (t * Math.hypot(1, k * t) + Math.asinh(k * t) / k),
    )
  }
  points: TrackPoint[] = []
  sections: Section[] = []
  gates: number[] = []
  readonly covers: [number, number][]
  length = 0
  entry = 0
  exit = 0
  private pos = grid
  private heading = 0
  private draw(
    kind: Kind,
    name: string,
    count: number,
    pose: (t: number) => Pose,
    turn = 0,
    min = 0,
    radius = 0,
  ) {
    const start = this.length
    const section = { kind, name, start, end: start, turn, min, radius }
    this.sections.push(section)
    for (let i = this.points.length ? 1 : 0; i <= count; i++) {
      const { pos, forward, up } = pose(i / count)
      if ((this.country || (this.alpine && pos.z >= -644)) && this.entry && !this.exit) {
        // Drape the tangent path over the height field before integrating
        // distance. Banking, gravity and every gate use this same frame.
        const { x, z } = pos
        // Remove any approach gradient before substituting the bridge
        // profile. Otherwise the rescaled tangent is too short.
        const horizontal = Math.hypot(forward.x, forward.z)
        forward.x /= horizontal
        forward.z /= horizontal
        const surface = this.country ? passHeight : bridgeHeight
        pos.y = surface(x, z)
        const a = surface(x - forward.x * 0.5, z - forward.z * 0.5)
        const b = surface(x + forward.x * 0.5, z + forward.z * 0.5)
        const scale = 1 / Math.hypot(1, b - a)
        forward.x *= scale
        forward.z *= scale
        forward.y = (b - a) * scale
      }
      const prev = this.points.at(-1)
      const right = unit(cross(forward, up))
      if (prev) {
        const a = sub(pos, prev.pos)
        this.length += Math.hypot(a.x, a.y, a.z)
      }
      this.points.push({
        s: this.length,
        pos,
        forward,
        up: unit(cross(right, forward)),
        right,
        section,
        normalBend: 0,
        sideBend: 0,
      })
    }
    this.pos = this.points.at(-1)!.pos
    section.end = this.length
    return section
  }
  private run(kind: Kind, name: string, length: number, height = this.pos.y, begin = 0, end = 0, min = 0) {
    const dir = axis(this.heading),
      p = this.pos
    const y = (t: number) => incline(t, p.y, height, begin * length, end * length)
    return this.draw(
      kind,
      name,
      Math.ceil(length * 1.24),
      (t) => {
        const slope =
          (y(Math.min(1, t + 0.0001)) - y(Math.max(0, t - 0.0001))) /
          (length * (Math.min(1, t + 0.0001) - Math.max(0, t - 0.0001)))
        const pt = advance(p, dir, length * t)
        pt.y = y(t)
        return { pos: pt, forward: unit(vec(dir.x, slope, dir.z)), up: level }
      },
      0,
      min,
    )
  }
  private arc(name: string, radius: number, change: number, bank: number, kind: Kind = 'turn') {
    const a = this.heading,
      p = this.pos
    const side = Math.sign(change)
    const centre = advance(p, axis(a + Math.PI / 2), radius * side)
    const len = radius * Math.abs(change)
    const flat = this.closed && bank ? levelRun(radius) : 0
    const ramp = flat ? Math.min(55, len / 2 - flat) : 55
    this.heading += change
    return this.draw(
      kind,
      name,
      Math.ceil(len * (this.railroad && radius === yard.turnRadius ? 5 : 1.13)),
      (t) => {
        const h = a + change * t
        const lateral = axis(h + Math.PI / 2)
        const reach = Math.min(t, 1 - t) * len
        const roll = side * bank * (ramp / 55) * smooth((reach - flat) / ramp)
        const up = advance(vec(0, Math.cos(roll), 0), lateral, Math.sin(roll))
        return { pos: advance(centre, lateral, -radius * side), forward: axis(h), up }
      },
      side,
      0,
      radius,
    )
  }
  private loop(name: string, radius: number, shift: number) {
    const dir = axis(this.heading),
      side = axis(this.heading + Math.PI / 2),
      p = this.pos
    // A helical offset keeps the entrance and exit on separate lanes.
    // At the crown the car must still be able to load its tyres.
    return this.draw(
      'loop',
      name,
      Math.ceil(radius * TAU * 1.6),
      (t) => {
        const a = t * TAU,
          c = Math.cos(a),
          s = Math.sin(a)
        const center = advance(advance(p, dir, radius * s), side, shift * smooth(t))
        center.y += radius * (1 - c)
        const tangent = advance(
          advance(vec(0, s, 0), dir, c),
          side,
          (shift * 6 * t * (1 - t)) / (TAU * radius),
        )
        return { pos: center, forward: unit(tangent), up: advance(vec(0, c, 0), dir, -s) }
      },
      0,
      Math.ceil((Math.sqrt(5 * 9.81 * radius) * 3.6) / 5) * 5,
      radius,
    )
  }
  private corkscrew(name: string, length: number, rad: number, spin: number) {
    const dir = axis(this.heading),
      side = axis(this.heading + Math.PI / 2),
      p = this.pos
    return this.draw(
      'roll',
      name,
      Math.ceil(length * 1.66),
      (t) => {
        const phase = TAU * smooth(t)
        const angular = TAU * 6 * t * (1 - t)
        const c = Math.cos(phase),
          s = Math.sin(phase)
        const center = advance(advance(p, dir, length * t), side, spin * rad * s)
        center.y += rad * (1 - c)
        const forward = unit(
          advance(advance(vec(0, rad * s * angular, 0), side, spin * rad * c * angular), dir, length),
        )
        return { pos: center, forward, up: advance(vec(0, c, 0), side, -spin * s) }
      },
      spin,
      130,
      rad,
    )
  }

  private nova(gate: () => void) {
    this.run('ramp', 'Harbour jump', 162, 36, 0, 0.29, 112)
    this.run('jump', 'Harbour jump', 38, 38.5, 0.29, 0.17, 112)
    this.run('ramp', 'Cloud climb', 228, 65, 0.17)
    this.loop('Sky loop', 31, 34)
    this.run('road', 'Orbit Heights', 100)
    gate()
    this.run('tower', 'Orbit Hotel', 84)
    this.run('road', 'High line', 70)
    gate()
    this.corkscrew('Cloud roll', 265, 24, 1)
    this.run('road', 'Neon Ridge', 55)
    gate()
    this.arc('Neon Ridge', 130, -Math.PI / 2, 0.615)
    gate()
    this.run('road', 'Underpass', 41)
    this.run('ramp', 'Subway dive', 200, -25)
    gate()
    this.arc('Midnight tube', 155, -Math.PI, 0.546, 'tunnel')
    gate()
    this.run('tunnel', 'Midnight tube', 150)
    this.run('ramp', 'Daybreak', 269, 66)
    gate()
    this.arc('Lantern bend', 130, Math.PI / 2, 0.626)
    gate()
    this.run('road', 'Solstice', 75)
    this.loop('Sun loop', 36, -28)
    this.run('road', 'Nova Heights', 81)
    gate()
    this.corkscrew('Nova roll', 261, 23, -1)
    this.run('ramp', 'Home straight', 275, 0)
  }

  private spiral(gate: () => void) {
    const r = spire.x
    this.run('ramp', 'Pearl Bridge', -spire.z + this.pos.z, 26)
    gate()
    // Two revolutions around the core. Ease the vertical speed and bank
    // only at the first and last tangents. Half turns have their own gates.
    const start = this.pos
    const height = spire.height - start.y
    const rise = (t: number) =>
      t < 0.075
        ? (t * t) / (0.15 * 0.925)
        : t > 0.925
          ? 1 - (1 - t) ** 2 / (0.15 * 0.925)
          : (t - 0.0375) / 0.925
    for (let half = 0; half < 4; half++) {
      this.draw(
        'spiral',
        half < 2 ? 'Pearl Spire' : 'Upper Spire',
        372,
        (t) => {
          const phase = (half + t) * 0.25
          const a = phase * 2 * TAU
          const q = axis(a + Math.PI / 2)
          const f = axis(a)
          const slope = (Math.min(1, phase / 0.075, (1 - phase) / 0.075) * height) / (TAU * 2 * r * 0.925)
          const bank = 0.71 * smooth(Math.min(phase, 1 - phase) / 0.064)
          return {
            pos: vec(r - r * Math.cos(a), start.y + rise(phase) * height, spire.z - r * Math.sin(a)),
            forward: unit(vec(f.x, slope, f.z)),
            up: advance(vec(0, Math.cos(bank), 0), q, Math.sin(bank)),
          }
        },
        1,
        0,
        r,
      )
      gate()
    }
    this.run('road', 'Launch deck', spire.z - spire.launchZ)
    // A nominal ballistic arc for the map and progress stations. The
    // car flies in world space, so it can overshoot or miss either side.
    const drop = this.pos
    this.draw('jump', 'Spire Dive', 480, (t) => ({
      pos: vec(0, drop.y * (1 - t * t), drop.z - t * spire.distance),
      forward: unit(vec(0, -2 * t * drop.y, -spire.distance)),
      up: level,
    }))
    this.run('ramp', 'Drop shaft', 144, -96, (-2 * drop.y) / spire.distance, 0)
    gate()
    this.run('tunnel', 'Crystal Cavern', 186)
    gate()
    this.arc('Neon Depths', 120, Math.PI, 0.51, 'tunnel')
    gate()
    this.run('tunnel', 'Under the bay', 435, -42)
    gate()
    this.run('tunnel', 'Metro line', -601 - this.pos.z, -38)
    gate()
    this.run('ramp', 'Surface', quay.endZ - this.pos.z, 0)
  }

  private valley(gate: () => void) {
    const curve = (name: string, radius: number, degrees: number) => {
      this.arc(name, radius, (degrees * Math.PI) / 180, 0.184)
      gate()
    }
    this.run('road', this.bridgeName, 328)
    gate()
    curve('Blossom Bend', 118, -65)
    this.run('road', 'Apricot Orchard', 160)
    curve('Orchard Rise', 129, 102)
    this.run('road', 'Fir Trail', 71)
    curve('Pine Hollow', 111, -87)
    this.run('road', 'High Meadow', 80)
    curve('Sundew Pass', 96, 140)
    // Horizontal length that brings the last bridge out on Peach's
    // centre line at x=240 after the return switchbacks.
    this.run('road', 'Windmill Ridge', 342.2339860472061)
    gate()
    curve('Honey Hill', 112, 102)
    this.run('road', 'Bluebell Farm', 80)
    curve('Pasture Bend', 133, -77)
    this.run('road', 'Old Mill', 55)
    curve('Plum Village', 113, 120)
    this.run('road', 'Plum Village', 65)
    curve('River Pass', 110, -55)
    this.heading = Math.PI
    this.run('road', 'Rainbow Bridge', -348 - this.pos.z)
  }

  // Two ridges on the east bank. Their switchbacks point across
  // the city. Matching the sum of the radii and the signed traverse
  // lengths closes the route without making the descent a mirror image.
  private mountain(gate: () => void) {
    const road = (name: string, length: number, height: number) => this.run('road', name, length, height)
    const turn = (name: string, radius: number, degrees: number) => {
      this.arc(name, radius, (degrees * Math.PI) / 180, radius < 60 ? 0.134 : 0.081)
      gate()
    }
    road(this.bridgeName, 296, 13)
    turn('Birch Junction', 96, -90)
    road('Ferry Terrace', 564, 54)
    turn('Lower Falls', 104, 90)
    road('Larch Road', 276, 84)
    turn('Frostline', 110, -57)
    road('Crystal Rise', 428, 135)
    turn('Lemon Drop', 49, 180)
    road('Lantern Ridge', 350, 173)
    turn('First Light', 55, -180)
    road('Powder Bowl', 475, 227)
    turn('Blue Ice', 44, 180)
    road('Chairlift Run', 425, 277)
    turn('Cloud Nine', 51, -180)
    road('Glacier Wall', 501, 342)
    turn('Ice Crown', 53, 180)
    road('West Lookout', 409, 389)
    turn('North Col', 144, -78)
    road('Sky Lodge', 260, 416)
    // Face the city on the long way down. Leave the south shoulder
    // open across the summit so the villages below come into view.
    const eastX = 240 - this.pos.x - 126 * Math.SQRT1_2
    const eastZ = this.pos.z - 126 * (1 - Math.SQRT1_2)
    const bearing = (154 * Math.PI) / 180
    turn('Sunrise Pass', 150, -45)
    const south = -608 * Math.cos(bearing) - 118 * Math.sin(bearing) + 155 * (1 - Math.sin(bearing))
    road('Summit Road', this.pos.z + south - eastZ, 448)
    turn('Alpine Summit', 118, 154)
    road('Skyline Vista', 608, 374)
    turn('Meadow Balcony', 155, -64)
    road('East Ridge', eastX - this.pos.x, 374)
    turn('Eagle Crest', 126, 45)
    road('City Overlook', 260, 362)
    turn('East Col', 144, -78)
    road('Diamond Chute', 369, 344)
    turn('Ribbon Falls', 51, 180)
    road('Meadow Vista', 473, 290)
    turn('Peppermint', 48, -180)
    road('Snowbell Run', 437, 243)
    turn('Sugar Twist', 57, 180)
    road('Bunny Slope', 512, 178)
    turn('Cotton Tail', 42, -180)
    road('Alpenglow', 357, 134)
    turn('Last Flurry', 54, 180)
    road('Juniper Run', 398, 84)
    turn('The Pines', 110, -57)
    road('Orchard View', 276, 53)
    turn('Riverside', 104, 90)
    road('Apricot Run', 564, 13)
    turn('Rainbow Bend', 96, -90)
    this.heading = Math.PI
    this.run('road', 'Frost Bridge', -348 - this.pos.z, 0)
  }

  get approach() {
    return approaches[this.variant]
  }
  readonly spur?: 'in' | 'out' | 'race'
  get closed() {
    return this.railroad && !this.spur
  }
  cityExit = 0
  // The race uses the same two access roads and level crossings as free
  // roam. Every lap runs through the market and back to Sakura Quay.
  stationStart = 0
  private railway(gate: () => void) {
    const q = Math.PI / 2
    const race = this.spur === 'race'
    if (race) {
      this.pos = vec(0, 0, -168)
      this.run('road', 'Sakura Quay', 86)
      gate()
      this.run('road', 'Westbound', 94)
      this.entry = this.length
    }
    if (race || this.spur === 'in') {
      if (!race) this.pos = vec(0, 0, -348)
      this.run('ramp', 'Signal Bridge', 372, 70)
      this.arc('Switch Hill', 168, -q, 0.46)
      this.run('ramp', 'Orchard viaduct', 245, yard.y)
      this.run('road', 'Station approach', junctionZ - 833)
      if (race) {
        this.run('road', 'Station straight', yard.grid - junctionZ)
        this.stationStart = this.length
        gate()
      }
    }
    if (race || this.closed) {
      if (!race) {
        this.pos = vec(420 - yard.grid, yard.y, yard.east + 22)
        this.heading = -q
      }
      this.run('road', 'Station straight', 89)
      gate()
      this.run('road', 'East level crossing', yard.z - yard.turnRadius - yard.grid - 89)
      const first = this.points.length - 1
      // These three sections describe a car's path across the panels
      // and directly along the sleepers. They have no asphalt mesh.
      this.arc('Right onto rails', yard.turnRadius, q, 0)
      this.run('road', 'Twin tracks', yard.east - yard.west - 2 * yard.turnRadius)
      this.arc('Right off rails', yard.turnRadius, q, 0)
      this.fork = railLoop(this.points, first, this.points.length - 1)
      this.run('road', 'West level crossing', 96)
      gate()
      this.run('road', 'Signal bend', yard.z - yard.turnRadius - junctionZ - 96)
      this.cityExit = this.length
    }
    if (this.closed) {
      this.arc('Signal bend', yard.north, q, 0.39)
      gate()
      this.run('road', 'Orchard overlook', yard.east - yard.west - 2 * yard.north)
      gate()
      this.arc('Home bend', yard.north, q, 0.39)
      this.run('road', 'Station straight', yard.grid - junctionZ)
      gate()
    }
    if (race || this.spur === 'out') {
      if (!race) {
        this.pos = vec(420 - junctionZ, yard.y, yard.west + 22)
        this.heading = q
      }
      this.run('road', 'West lookout', junctionZ - 472)
      this.arc('Freight summit', 172, q, 0.48)
      this.run('road', 'Valley view', 285)
      this.run('ramp', 'Orchard descent', 451, 54)
      this.run('ramp', 'Sakura return', 232, 0)
    }
    this.exit = this.length
    if (race) {
      gate()
      this.run('road', 'Sakura Market', 101)
      this.arc('Market bend', 29, -q, 0)
      gate()
      this.run('road', 'Market Street', 62)
      this.arc('Orchard corner', 29, q, 0)
      gate()
      this.run('road', 'River Street', 62)
      this.arc('Sakura south', 29, q, 0)
      gate()
      this.run('road', 'Sakura Central', 182)
      this.arc('Quay bend', 29, q, 0)
      gate()
      this.run('road', 'Finish', 41)
      gate()
    }
  }

  constructor(variant: Skyway['variant'] = 'skyline', local = false, spur?: Skyway['spur']) {
    this.spur = spur
    this.variant = variant
    if (this.candy) {
      const { covers, ...works } = buildCandy()
      Object.assign(this, works)
      this.covers = covers
      return
    }
    const gate = () => this.gates.push(this.length)
    if (this.railroad) this.railway(gate)
    else {
      this.run('road', 'Sakura Central', 206)
      gate()
      this.run('road', 'Mint Station', 154)
      this.entry = this.length
      if (variant === 'tower') this.spiral(gate)
      else if (this.country) this.valley(gate)
      else if (this.alpine) this.mountain(gate)
      else this.nova(gate)
      this.gap = this.sections.find((s) => s.kind === 'jump')
      this.exit = this.length
      gate()
      this.run('road', 'Peach Heights', 379)
      this.arc('Peach Heights', 29, Math.PI / 2, 0)
      gate()
      this.run('road', 'Sakura Central', 182)
      this.arc('Sakura Central', 29, Math.PI / 2, 0)
      gate()
      this.run('road', 'Finish', 19)
      gate()
    }
    this.covers = this.makeCovers()
    for (let i = 1; i < this.points.length - 1; i++) {
      const b = this.points[i + 1],
        a = this.points[i - 1],
        p = this.points[i]
      const d = sub(b.forward, a.forward)
      p.normalBend = dot3(d, p.up) / (b.s - a.s)
      p.sideBend = dot3(d, p.right) / (b.s - a.s)
      // A central difference here would leak the shortcut's sharp bend
      // into the straight road on both sides of the level crossings.
      if (this.fork?.rail && (p.s === this.fork.start || p.s === this.fork.end)) p.sideBend = 0
    }
    // A banked lead-in takes the sudden sideways force out of joining a
    // helix on a flat road. Tilt the cross section toward the resultant
    // load at the design speed and ease back to level on the far side.
    for (const section of this.sections.filter((q) => q.kind === 'roll')) {
      const torque = (p: TrackPoint) =>
        Math.atan2(p.sideBend * 47 ** 2 + 9.81 * p.right.y, p.normalBend * 47 ** 2 + 9.81 * p.up.y)
      // Sample before modifying the frame. Re-evaluating a corrected exit
      // would apply the compensation twice and kink the road at high speed.
      const entry = torque(this.points.find((p) => p.s >= section.start + 1)!)
      const exit = torque(this.points.find((p) => p.s >= section.end - 1.9)!)
      for (const p of this.points) {
        if (p.s < section.start - 51 || p.s > section.end + 51) continue
        const ramp = smooth((p.s - section.start + 51) / 51) * smooth((section.end + 51 - p.s) / 51)
        const angle =
          (p.s <= section.start + 1 ? entry : p.s >= section.end - 1.9 ? exit : torque(p)) * 0.77 * ramp
        const c = Math.cos(angle),
          sn = Math.sin(angle)
        const u = p.up,
          r = p.right
        p.up = advance(advance(vec(0, 0, 0), u, c), r, sn)
        p.right = unit(cross(p.forward, p.up))
        const n = p.normalBend,
          a = p.sideBend
        p.normalBend = n * c + a * sn
        p.sideBend = a * c - n * sn
      }
    }
    // Physics, gates, navigation and networking all use city coordinates.
    // Procedural district builders use the original survey inside a group
    // with the same rigid transform, including scenery off the road.
    if (!local && !this.dive) {
      const t = this.approach
      const survey = this.fork ? [...this.points, ...this.fork.outside.values()] : this.points
      for (const p of survey) {
        p.pos = { ...t.point(p.pos.x, p.pos.z), y: p.pos.y }
        p.forward = t.axis(p.forward)
        p.right = t.axis(p.right)
        p.up = t.axis(p.up)
      }
    }
  }
  at(s: number, outside = false): TrackPoint {
    if (s <= 0) return this.points[0]
    if (s >= this.length) return this.points.at(-1)!
    let lo = 0,
      hi = this.points.length - 1
    while (hi > lo + 1) {
      const j = (hi + lo) >> 1
      if (this.points[j].s > s) hi = j
      else lo = j
    }
    const alternate = outside ? this.fork?.outside : undefined
    const a = alternate?.get(lo) ?? this.points[lo],
      b = alternate?.get(hi) ?? this.points[hi]
    const t = (s - a.s) / (b.s - a.s)
    const forward = unit(lerp3(a.forward, b.forward, t))
    const right = unit(cross(forward, lerp3(a.up, b.up, t)))
    return {
      pos: lerp3(a.pos, b.pos, t),
      forward,
      right,
      up: cross(right, forward),
      s,
      section: b.section,
      normalBend: mix(a.normalBend, b.normalBend, t),
      sideBend: mix(a.sideBend, b.sideBend, t),
    }
  }
  // Invert the final southbound climb. Its length is measured along the
  // gradient, so using exit minus horizontal distance leaves a crack.
  returnStation(z: number) {
    let lo = this.exit - 200,
      hi = this.exit
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) * 0.5
      if (this.at(mid).pos.z < z) lo = mid
      else hi = mid
    }
    return (lo + hi) * 0.5
  }
  // Cover starts before the road crosses grade and opens again after
  // daylight reaches the ramp. Damping for rain and audio follows it.
  private makeCovers(): [number, number][] {
    if (this.rural || this.railroad) return []
    if (this.dive) {
      return [[this.gap!.end + 6, this.returnStation(quay.portalZ)]]
    }
    const tower = this.sections.find((a) => a.kind === 'tower')!
    const dive = this.sections.find((a) => a.name === 'Subway dive')!
    const climb = this.sections.find((a) => a.name === 'Daybreak')!
    return [
      [tower.start, tower.end],
      [dive.start + 24, climb.start + (climb.end - climb.start) * 0.552],
    ]
  }
  enclosure(s: number) {
    for (const [a, b] of this.covers) {
      if (s >= a - 8 && s <= b + 8) return smooth((s - a + 8) / 13) * smooth((b + 8 - s) / 13)
    }
    return 0
  }
}
export const skyway = new Skyway()
// The road coming out of the subway crosses directly beneath Cloud
// Roll. Keep a channel open, with a low catch bed beneath both lanes.
const climb = skyway.sections.find((s) => s.name === 'Daybreak')!
export const daybreak = { z: skyway.at(climb.start).pos.z, half: 14.6, bed: 29 }
export function cushionBands(track: Skyway, sec: Section) {
  const a = track.at(sec.start).pos,
    b = track.at(sec.end).pos
  const x = (a.x + b.x) / 2,
    z = (a.z + b.z) / 2,
    y = a.y - 5.3
  const width = sec.kind === 'loop' ? 72 : 89
  const depth = sec.kind === 'loop' ? sec.radius * 2.78 : Math.abs(b.z - a.z) + 18
  if (sec.name !== 'Cloud roll') return [{ x, y, z, width, depth }]
  const crossing = Math.sign(z) * daybreak.z
  const band = (lo: number, hi: number, h: number) => ({ x, y: h, z: (lo + hi) / 2, width, depth: hi - lo })
  return [
    band(z - depth / 2, crossing - daybreak.half, y),
    band(crossing - daybreak.half, crossing + daybreak.half, daybreak.bed),
    band(crossing + daybreak.half, z + depth / 2, y),
  ]
}

export function cloudLanding(p: Axis) {
  const lateral = Math.abs(p.z - daybreak.z)
  if (lateral > daybreak.half) return undefined
  if (lateral > deckHalfWidth) return daybreak.bed
  // Invert the graded ramp to get the contact height under a falling car.
  let a = climb.start,
    b = climb.end
  for (let i = 0; i < 14; i++) {
    const s = (a + b) / 2
    if (skyway.at(s).pos.x > p.x) a = s
    else b = s
  }
  return Math.max(daybreak.bed, skyway.at((a + b) / 2).pos.y)
}

export const towerTrack = new Skyway('tower')
export const countryTrack = new Skyway('country')
export const alpineTrack = new Skyway('alpine')
export const candyTrack = new Skyway('candy')
export const railroadTrack = new Skyway('railroad')
export const railRace = new Skyway('railroad', false, 'race')
export const stationEntry = new Skyway('railroad', false, 'in')
export const stationExit = new Skyway('railroad', false, 'out')
export const highways = [skyway, towerTrack, countryTrack, alpineTrack, candyTrack, railRace]
// Street traffic can cross under the high ends of the bridges. The solid
// plinth below each approach occupies the low part of the ramp, leaving
// room for a car to cross the seam before switching contact surfaces.
export const rampBase = { start: 3.6, end: 57, half: 8.9 }
export const rampIslands = highways.flatMap((track) => {
  const { start, end, half } = rampBase
  const { point, cos } = track.approach
  const along = (end - start) / 2
  const base = (x: number) => ({
    ...point(x, quay.endZ - (start + end) / 2),
    hw: cos ? half : along,
    hd: cos ? along : half,
    r: 0.54,
  })
  return [base(0), track.dive ? quayIsland : base(track.approach.returnLane)]
})
const roadIds = {
  railroad: railroadId,
  candy: candyId,
  skyline: skylineId,
  tower: towerId,
  country: countryId,
  alpine: alpineId,
}
// Keep the station loop and its two access roads addressable for
// remote poses and oil, independently of the race from the city.
export const roads = [...highways, railroadTrack, stationEntry, stationExit]
export const entrances = highways.map((track) => (track.railroad ? stationEntry : track))
export const trackId = (track: Skyway) =>
  track.closed ? 253 : track.spur === 'in' ? 254 : track.spur === 'out' ? 255 : roadIds[track.variant]
export const trackFor = (course: number) => roads.find((track) => trackId(track) === course)
export const trackCorners = (skyway: Skyway) =>
  skyway.gates.slice(0, -1).map((s) => {
    const { pos } = skyway.at(s)
    return [pos.x, pos.z]
  })
export const skyCorners = trackCorners(skyway)
