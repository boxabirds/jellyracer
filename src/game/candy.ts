import { clamp, mix, smooth } from './math.ts'
import type { Axis, Section, TrackPoint } from './skyway.ts'

export const candyId = 2
export const candyName = 'Sugar Rush'
export const belts = {
  inside: { length: 240, velocity: -6, bank: 43, colour: 0xff438a, name: 'Pink · Short inside' },
  outside: { length: 320, velocity: 9, bank: 49, colour: 0x20ffe0, name: 'Mint · Fast outside' },
}
export type Fork = {
  start: number
  belt: number
  coast: number
  end: number
  outside: Map<number, TrackPoint>
}
export const onFork = (f: Fork | undefined, s: number) => !!f && s >= f.start && s <= f.end
const ratio = belts.inside.length / belts.outside.length
export const extraLength = belts.outside.length - belts.inside.length
// Progress uses the inner station on both lines. The outside car must
// travel 4/3 as far to sweep the same angle around the mixer.
export const roadMetres = (f: Fork | undefined, s: number, outside: boolean) =>
  outside && f ? s + clamp(s - f.belt, 0, f.coast - f.belt) * (1 / ratio - 1) : s
// Convert physical motion (including network prediction and oil trails) to
// a station, splitting at both ends of the belt when one step crosses a joint.
export function advanceStation(f: Fork | undefined, s: number, meters: number, outside: boolean) {
  if (!f || !outside) return s + meters
  const span = f.coast - f.belt
  const dest = roadMetres(f, s, true) + meters
  return dest - clamp(dest - f.belt, 0, span / ratio) * (1 - ratio)
}
export function beltVelocity(f: Fork | undefined, s: number, outside: boolean) {
  if (!f || s < f.belt - 10 || s > f.coast + 10) return 0
  return (
    (outside ? belts.outside : belts.inside).velocity *
    smooth((s - f.belt + 10) / 20) *
    smooth((f.coast + 10 - s) / 20)
  )
}

const quarter = Math.PI / 2
const inner = belts.inside.length / quarter,
  outer = belts.outside.length / quarter
const offset = (inner + outer) / 2
export const vatX = 930,
  feed = 1230,
  vatZ = feed + offset,
  discharge = vatX + offset
// The west goods door and the south dispatch door are the two ends of
// one room. The return crosses the same footprint *above* the roof.
export const factory = {
  west: 720,
  east: 1200,
  north: 1144,
  south: vatZ + 120,
  floor: 18,
  roof: 56,
  roofThickness: 2.595,
  doorHalf: 14.4,
  doorBottom: 24,
  doorTop: 42,
}
const footprint = ({ x, z }: Axis) =>
  x >= factory.west && x <= factory.east && z >= factory.north && z <= factory.south
export const inFactory = (p: Axis) => footprint(p) && p.y > factory.floor && p.y < factory.roof

// A car can fall from either conveyor or from the open road high above
// the same hall. Resolve the swept crossing before selecting the floor.
export function factoryLanding(from: Axis, to: Axis, velocity: Axis) {
  const { west, east, south, roof, roofThickness, floor, doorHalf, doorBottom, doorTop } = factory
  const top = roof + roofThickness
  if (from.y >= top) return footprint(to) ? top : -0.3
  const inside = footprint(from)
  if (inside !== footprint(to)) {
    const door = to.y >= doorBottom && to.y + 1.5 <= doorTop
    const wall = inside ? to : from
    const across = wall.x < west || wall.x > east
    const through =
      door &&
      (across
        ? wall.x < west && Math.abs(to.z - feed) < doorHalf - 1
        : wall.z > south && Math.abs(to.x - discharge) < doorHalf - 1)
    if (!through) {
      const axis = across ? 'x' : 'z'
      velocity[axis] *= -0.39
      to[axis] = from[axis]
    }
  }
  if (!footprint(to)) return -0.3
  if (to.y > roof - 1.5 && velocity.y > 0) {
    velocity.y *= -0.39
    to.y = roof - 1.5
  }
  return floor
}
const cubic = (a: number, b: number, c: number, d: number, t: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d
type Sample = { pos: Axis; s: number; section: Section; bank: number }
const length = (p: Axis, q: Axis) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
const blend = (a: Axis, b: Axis, c: number, d: number) => ({
  x: a.x * c + b.x * d,
  y: a.y * c + b.y * d,
  z: a.z * c + b.z * d,
})
const dot = (a: Axis, b: Axis) => a.x * b.x + a.y * b.y + a.z * b.z

// Survey in the same east/south coordinates as the city. Arc stations
// on each conveyor share a polar angle and the leads are mirror images.
// Both streams therefore rejoin at exactly the same pose and race gate.
export function buildCandy() {
  const sections: Section[] = [],
    gates: number[] = []
  const rows: Sample[] = [],
    alt = new Map<number, Sample>()
  const fork: Fork = { start: 0, belt: 0, coast: 0, end: 0, outside: new Map() }
  let origin = { x: 300, y: 0, z: 420 },
    s = 0
  const gate = () => gates.push(s)
  type Curve = (t: number, outside: boolean) => [number, number]
  function draw(
    name: string,
    kind: Section['kind'],
    count: number,
    y: number,
    path: Curve,
    radius = 0,
    bank: number | ((t: number) => number) = 0,
    split = false,
  ) {
    const sec: Section = {
      name,
      kind,
      start: s,
      end: s,
      turn: Math.sign(radius),
      radius: Math.abs(radius),
      min: 0,
    }
    sections.push(sec)
    const n = Math.ceil(count / 1.32)
    const start = origin
    for (let i = rows.length ? 1 : 0; i <= n; i++) {
      const t = i / n,
        [x, z] = path(t, false)
      const pos = { x, y: mix(start.y, y, smooth(t)), z }
      s += length(origin, pos)
      const angle = typeof bank === 'number' ? bank : bank(t)
      const row = { pos, s, section: sec, bank: angle }
      rows.push(row)
      if (split) {
        const [x, z] = path(t, true)
        alt.set(rows.length - 1, {
          ...row,
          pos: { x, y, z },
          bank: sec.name === belts.inside.name ? belts.outside.bank : angle,
        })
      }
      origin = pos
    }
    sec.end = s
  }
  function line(name: string, x: number, z: number, y = origin.y) {
    const p = origin
    draw(name, p.y === y ? 'road' : 'ramp', Math.hypot(x - p.x, z - p.z), y, (t) => [
      mix(p.x, x, t),
      mix(p.z, z, t),
    ])
  }
  function arc(name: string, x: number, z: number, r: number, angle: number, bank: number, y = origin.y) {
    draw(
      name,
      'turn',
      Math.abs(r) * quarter,
      y,
      (t) => [
        x + Math.abs(r) * Math.cos(angle + Math.sign(r) * t * quarter),
        z + Math.abs(r) * Math.sin(angle + Math.sign(r) * t * quarter),
      ],
      r,
      bank,
    )
  }
  function curve(
    name: string,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
    x: number,
    z: number,
    r: number,
    bank: number | ((t: number) => number),
    y = origin.y,
  ) {
    const p = origin
    const count = Math.hypot(p.x - bx, p.z - bz) + Math.hypot(bx - cx, bz - cz) + Math.hypot(cx - x, cz - z)
    draw(name, 'turn', count, y, (t) => [cubic(p.x, bx, cx, x, t), cubic(p.z, bz, cz, z, t)], r, bank)
  }
  line('Sugar Pier', 335, 420)
  gate()
  line('Sugar Pier', 370, 420)
  const entry = s
  line('Sugar Pier', 486, 420, 21)
  arc('Sherbet Quay', 486, 524, 104, -quarter, 38, 29)
  gate()
  line('The Kiln · 600 m', 590, 1124)
  gate()
  curve('Candyworks', 590, 1197, 640, 1230, 714, 1230, -87, -37)
  const doors = s + factory.west - origin.x
  line('Choose a belt', 810, feed)
  fork.start = s
  draw(
    'The Split',
    'turn',
    130,
    29,
    (t, wide) => {
      const z = vatZ - (wide ? outer : inner)
      return [cubic(810, 855, 885, 930, t), mix(feed, z, smooth(t))]
    },
    116,
    0,
    true,
  )
  fork.belt = s
  draw(
    belts.inside.name,
    'turn',
    320,
    29,
    (t, wide) => {
      const r = wide ? outer : inner
      return [vatX + r * Math.sin(t * quarter), vatZ - r * Math.cos(t * quarter)]
    },
    inner,
    belts.inside.bank,
    true,
  )
  fork.coast = s
  draw(
    'The Mixer',
    'turn',
    130,
    29,
    (t, wide) => {
      const x = vatX + (wide ? outer : inner)
      return [mix(x, discharge, smooth(t)), cubic(vatZ, vatZ + 45, vatZ + 75, factory.south, t)]
    },
    116,
    0,
    true,
  )
  fork.end = s
  gate()
  curve('Taffy Bend', discharge, 1638, 1030, 1680, 944, 1680, 122, 39, 44)
  line('Taffy Bend', 835, 1680)
  gate()
  curve('Taffy Bend', 695, 1680, 650, 1620, 650, 1550, 105, 41, 58)
  curve('Ribbon S', 650, 1444, 764, 1439, 764, 1331, 66, (t) => 40 * Math.cos(t * Math.PI), 76)
  line('The Wrap', 764, 1190, 88)
  gate()
  curve('The Wrap', 764, 1065, 675, 1030, 605, 1030, -102, -39, 100)
  line('Skyline crossing', 520, 1030)
  curve('Nova Overlook', 449, 1030, 396, 982, 396, 914, 121, 38)
  gate()
  curve('Nova Overlook', 396, 842, 438, 805, 509, 805, 101, 40, 95)
  curve('Jelly Bay', 590, 805, 634, 746, 634, 656, -114, -37, 77)
  line('Sugar drop', 634, 444, 43)
  gate()
  arc('Sugar drop', 490, 444, -144, 0, -38, 22)
  line('Pier return', 370, 300, 0)
  const exit = s
  gate()
  line('Pier return', 269, 300)
  arc('Pier return', 269, 329, -29, -quarter, 0)
  gate()
  line('Sugar Pier', 240, 391)
  arc('Sugar Pier', 269, 391, -29, Math.PI, 0)
  gate()
  line('Finish', 300, 420)
  gate()

  const isOutside = {
    ...sections.find((a) => a.name === belts.inside.name)!,
    name: belts.outside.name,
    radius: outer,
  }
  const row = (i: number, wide: boolean) =>
    wide && alt.has(i) ? alt.get(i)! : rows[clamp(i, 0, rows.length - 1)]
  const frame = (i: number, wide: boolean): TrackPoint => {
    const p = row(i, wide),
      a = row(i - 1, wide).pos,
      b = row(i + 1, wide).pos
    const scale = 1 / length(a, b)
    const f =
      p.s === fork.start
        ? { x: 1, y: 0, z: 0 }
        : p.s === fork.end
          ? { x: 0, y: 0, z: 1 }
          : blend(b, a, scale, -scale)
    const horizontal = Math.hypot(f.x, f.z)
    const lateral = { x: -f.z / horizontal, y: 0, z: f.x / horizontal }
    const vertical = { x: (-f.y * f.x) / horizontal, y: horizontal, z: (-f.y * f.z) / horizontal }
    // Ease cant through each joint. Keep both halves level throughout
    // the shared throat so a car never crosses an exposed vertical lip.
    let sum = 0,
      weight = 0
    if (p.s > entry && p.s < exit) {
      for (let j = i - 32; j <= i + 32; j++) {
        const q = row(j, wide)
        const w = Math.max(0, 1 - Math.abs(q.s - p.s) / 32)
        sum += w * q.bank
        weight += w
      }
    }
    const exitBlend = p.s > fork.end - 42 ? smooth((p.s - fork.end) / 34) : 1
    const angle = (((sum / (weight || 1)) * Math.PI) / 180) * exitBlend,
      c = Math.cos(angle),
      d = Math.sin(angle)
    return {
      s: p.s,
      pos: p.pos,
      section: wide && p.section.name === belts.inside.name ? isOutside : p.section,
      forward: f,
      up: blend(vertical, lateral, c, d),
      right: blend(lateral, vertical, c, -d),
      sideBend: 0,
      normalBend: 0,
    }
  }
  const points = rows.map((_, i) => frame(i, false))
  for (const i of alt.keys()) fork.outside.set(i, frame(i, true))
  function curvature(p: TrackPoint, a: TrackPoint, b: TrackPoint) {
    const delta = blend(b.forward, a.forward, 1, -1),
      ds = length(a.pos, b.pos)
    p.sideBend = dot(delta, p.right) / ds
    p.normalBend = dot(delta, p.up) / ds
  }
  for (let i = 1; i < points.length - 1; i++) {
    curvature(points[i], points[i - 1], points[i + 1])
    const other = fork.outside.get(i)
    if (other)
      curvature(other, fork.outside.get(i - 1) ?? points[i - 1], fork.outside.get(i + 1) ?? points[i + 1])
  }
  const covers: [number, number][] = [[doors, fork.end]]
  return { points, sections, gates, entry, exit, length: s, fork, covers }
}
