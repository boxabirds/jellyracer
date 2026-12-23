import * as T from 'three/webgpu'
import {
  aboveStation,
  nextTrain,
  railEdge,
  turnLength,
  services,
  spacing,
  stationDeck,
  trainAt,
  trainScale,
  yard,
} from '../game/railroad.ts'
import {
  advance,
  countryTrack,
  onTrack,
  railroadTrack,
  stationEntry,
  stationExit,
  type Axis,
  type TrackPoint,
} from '../game/skyway.ts'
import { bankHeight } from '../game/terrain.ts'
import { crossingMills } from '../game/windmills.ts'
import { random, smooth } from '../game/math.ts'
import { ACTORS, DETAILS, artTexture, canvas2d } from './gpu.ts'
import { District } from './district.ts'
import type { Palette, Part } from './mesh.ts'
import type { makeSigns } from './signs.ts'
import type { Stage } from './stage.ts'

type Tiles = ReturnType<typeof makeSigns>['tiles']
const navy = 0x231949,
  ink = 0x362358,
  steel = 0x7360a1,
  silver = 0xbfc7f7,
  pearl = 0xfff3db,
  peach = 0xff7835,
  honey = 0xffc042,
  rose = 0xff2468,
  mint = 0x15ffdb,
  blue = 0x4197ff
const flavours = [rose, peach, honey, mint, blue, 0xae59ff]
const { east, west, y, z } = yard
const centre = (east + west) * 0.5
const pi = Math.PI

function mesh(parent: T.Object3D, d: District, mat: T.Material, name: string, moving = false) {
  const m = new T.Mesh(d.geometry(), mat)
  m.name = name
  if (moving) m.layers.set(ACTORS)
  else m.matrixAutoUpdate = false
  parent.add(m)
  return m
}

const beam = new T.BoxGeometry()
const plumb = new T.Vector3(0, 1, 0)
const xyz = (v: Axis) => [v.x, v.y, v.z]

function trestle(d: District, p: TrackPoint, floor: number, lamps: boolean) {
  // The capital, light strip and brace ends use the actual bank and grade.
  // Keep the upright vertical, cutting its top parallel to the capital.
  const right = new T.Vector3().copy(p.right)
  const up = new T.Vector3().copy(p.up)
  const back = new T.Vector3().copy(p.forward).negate()
  const head = onTrack(p, 0, -1.63)
  const height = head.y - floor
  const block = (x: number, w: number, h: number, depth: number, post: boolean) => {
    const pos = advance(head, p.right, x)
    const pose = new T.Matrix4().makeBasis(right, post ? plumb : up, back)
    pose.setPosition(pos.x, pos.y - (post ? h / 2 : 0), pos.z)
    return pose.scale(new T.Vector3(w, h, depth))
  }
  d.at(head.x, head.z, Math.atan2(back.x, back.z))
  d.slab(0, floor + 0.45, 0, 9.5, 3.8, 8, 1.8, 0.46, ink, 0, 2)
  d.at(0, 0)
  d.part(beam, steel, 0, block(0, 4.2, height, 3.84, true))
  d.part(beam, ink, 0, block(0, 15.3, 1.55, 3.96, false))
  d.part(beam, honey, 1.51, block(0, 15.4, 0.31, 4.01, false))
  const foot = [head.x, Math.max(floor + 0.7, head.y - 11), head.z]
  for (const side of [-1, 1]) {
    d.part(beam, honey, 1.29, block(2.11 * side, 0.13, height, 0.63, true))
    d.rod(foot, xyz(onTrack(p, side * 6, -1.83)), 1.03, peach, -2)
    if (lamps) {
      const lamp = (h: number) => xyz(onTrack(p, side * 10, h))
      const cap = onTrack(p, side * 10, 6.44)
      d.rod(xyz(onTrack(p, side * 7.3, -1.63)), lamp(-1.63), 0.33, ink)
      d.rod(lamp(-1.63), lamp(5), 0.19, navy)
      d.rod(lamp(3.85), lamp(6.35), 0.26, side > 0 ? mint : honey, 2.3)
      d.ball(cap.x, cap.y, cap.z, 0.67, 0.73, 0.67, pearl, 2)
    }
  }
}

// The viaduct runs across the orchards. Leave clear spans over Meadow Run
// and seat the feet in the actual terrain, even on the far side of the pass.
export function trestles(group: T.Group, mat: T.Material) {
  const road = railroadTrack,
    junction = road.fork!
  for (const [deck, outer] of [
    [stationEntry, false],
    [stationExit, false],
    [road, false],
    [road, true],
  ] as const) {
    const from = outer ? junction.start : deck.entry + 28,
      to = outer ? junction.end : deck.exit - 10
    const d = new District()
    for (let s = from; s < to; s += 48 * (outer ? junction.rail!.ratio : 1)) {
      if (!outer && deck === road && s > junction.start && s < junction.end) continue
      const frame = deck.at(s, outer)
      const p = frame.pos
      const platform = aboveStation(p.x, p.z)
      const floor = platform ? y - 5 : Math.max(-2, bankHeight(p.x, p.z) - 2.1)
      if (
        p.y - floor < 4 ||
        countryTrack.points.some((q) => Math.abs(q.pos.x - p.x) < 18 && Math.abs(q.pos.z - p.z) < 18)
      )
        continue
      trestle(d, frame, floor, outer && p.z > 1530)
    }
    mesh(group, d, mat, 'Caramel trestles')
  }
}

// Build both levels once. Section boundaries coincide with the drawn
// roadway and the cuts in its kerb, so trains and junctions stay clear.
export function railwayRails(root: T.Scene, city: T.Material) {
  const road = railroadTrack
  const f = road.fork!
  const groups = [new T.Group(), new T.Group()]
  const spans = [
    [stationEntry, 0, stationEntry.exit, false, false],
    [stationExit, 0, stationExit.exit, false, false],
    [road, 0, f.start, false, false],
    [road, f.end, road.exit, false, false],
    [road, f.start, f.end, true, false],
    [road, f.start + turnLength + 16, f.end - turnLength - 16, false, true],
  ] as const
  for (const [level, group] of groups.entries()) {
    group.name = level ? 'Station kerbs' : 'Station guardrails'
    root.add(group)
    for (const [track, from, to, outside, rails] of spans) {
      const ratio = outside ? f.rail!.ratio : 1
      const batches = Math.ceil((to - from) / ratio / 320)
      for (let j = 0; j < batches; j++) {
        const lo = from + ((to - from) * j) / batches,
          hi = from + ((to - from) * (j + 1)) / batches
        const steps = Math.ceil((hi - lo) / ratio / 6)
        const d = new District()
        for (const side of [-1, 1]) {
          const u = side * (rails ? 4.91 : 8.73)
          const color = side < 0 ? honey : peach
          let prev: Axis | undefined
          for (let i = 0; i <= steps; i++) {
            const s = lo + ((hi - lo) * i) / steps
            const p = track.at(s, outside)
            if (!rails && railEdge(track, s, outside, side).rise < 1) {
              prev = undefined
              continue
            }
            // Drop the top rail beside the mills so a passing blade
            // always clears the low side of the bank.
            let clearance = 1
            for (const m of crossingMills) {
              if (p.section === m.frame.section && p.right.y * side < 0)
                clearance = smooth((Math.abs(s - m.frame.s) - 6) / 9)
            }
            const h = (rails ? 0.19 : 0.6) + (level ? 0 : 0.74 * clearance)
            const a = onTrack(p, u, h)
            if (prev) {
              const b = level ? advance(a, p.forward, -0.76) : a
              d.rod(xyz(prev), xyz(b), level ? 0.178 : 0.153, color, 1.42)
              if (!level && (i % 2 || clearance < 1)) {
                d.rod(xyz(onTrack(p, u, -0.39)), xyz(a), 0.17, ink, -2)
                d.rod(xyz(onTrack(p, u, h - 0.19)), xyz(a), 0.185, pearl, 1.85)
              }
            }
            prev = a
          }
        }
        if (d.pos.length) mesh(group, d, city, group.name).layers.set(DETAILS)
      }
    }
  }
  return (eye: T.Vector3, difficulty: number) => {
    for (const [level, group] of groups.entries()) {
      group.visible = level === difficulty
      if (!group.visible) continue
      for (const part of group.children) {
        const bounds = (part as T.Mesh).geometry.boundingSphere!
        part.visible = bounds.center.distanceToSquared(eye) < (bounds.radius + 370) ** 2
      }
    }
  }
}

// Cargo gantries, warm departure boards and the stationmaster's cap
// break up the long sight line down the two platforms.
function mascot(d: District, x: number, h: number, scale: number, color: number) {
  const egg = (u: number, v: number, w: number, a: number, b: number, c: number, p: number, k = -2) =>
    d.ball(x + u * scale, h + v * scale, w * scale, a * scale, b * scale, c * scale, p, k)
  egg(0, 0, 0, 1, 0.81, 0.81, color)
  for (const side of [-1, 1]) {
    egg(0.65 * side, 0.54, 0, 0.261, 0.35, 0.27, color)
    egg(0.338 * side, 0.032, 0.755, 0.077, 0.133, 0.058, navy, 0)
    egg(0.338 * side - 0.019, 0.084, 0.808, 0.026, 0.031, 0.019, pearl, 2.3)
    egg(0.544 * side, -0.128, 0.679, 0.121, 0.067, 0.04, rose, 1.09)
  }
  egg(0, -0.11, 0.806, 0.066, 0.042, 0.031, navy)
  egg(0, 0.812, 0.063, 0.56, 0.189, 0.52, ink)
  egg(0, 0.718, 0.397, 0.534, 0.053, 0.347, navy)
  egg(0, 0.866, 0.57, 0.104, 0.09, 0.04, honey, 1.72)
}

function depot(group: T.Group, mat: T.Material, tiles: Tiles) {
  const d = new District()
  const { width, depth } = stationDeck
  d.at(stationDeck.x, stationDeck.z)
  d.slab(0, y - 58, 0, width, 108, depth, stationDeck.radius, 7, ink, 0, 6)
  d.slab(0, y - 10, 0, width + 1, 0.97, depth + 1, 76, 0.43, peach, 1.35, 6)
  d.slab(0, y - 6.8, 0, width + 8, 5.8, depth + 6, 76, 2.1, steel, -2, 6)
  d.slab(0, y - 2.77, -78, 1240, 3.88, 21, 5, 1.67, ink, 0, 5)
  for (const side of [-1, 1]) {
    // Deep, dark cuttings hide the moment when a train loops around.
    const mouth = side < 0 ? yard.mouthW : yard.mouthE
    d.at(mouth, z, (-side * pi) / 2)
    d.slab(0, y + 10, -78, 92, 28, 156, 12, 5.8, steel, -3)
    d.slab(0, y + 4, -7, 22, 14, 24, 4, 2.86, peach, -2)
    d.slab(0, y + 3, 3, 18.4, 12, 6, 1.9, 1.7, navy)
    d.box(0, y + 3.1, 6.04, 14.4, 7.3, 0.16, 0x100921)
    for (const e of [-1, 1]) d.box(e * 7.46, y + 3.25, 6.1, 0.27, 7.5, 0.14, honey, 2.3)
    d.panel(0, y + 8.006, 6.18, 10, 2.06, tiles.banner[side < 0 ? 1 : 4])
    mascot(d, 0, y + 27.4, 13, side < 0 ? honey : mint)
    d.at(centre, z - side * 24, side < 0 ? pi : 0)
    d.slab(0, y - 0.77, 0, 296, 2.23, 26, 5, 0.6, steel)
    d.box(0, y + 0.426, 12.52, 289, 0.16, 0.46, honey, 1.46)
    d.slab(0, y + 7.32, -2, 290, 1.07, 27.1, 4, 0.48, side < 0 ? rose : mint, -2)
    d.box(0, y + 6.8, 11.21, 281, 0.21, 0.22, pearl, 2.35)
    for (let i = -7; i <= 7; i++) {
      const x = i * 19.6
      d.post(x, y + 3.6, -0.7, 0.54, 6.6, ink)
      for (const k of [-1, 1]) d.rod([x, y + 3.2, -0.7], [x, y + 6.9, k * 8], 0.32, silver)
      d.box(x, y + 2.6, -8, 19.68, 5, 0.66, ink)
      d.panel(x, y + 2.82, -7.62, 16.8, 3.5, tiles.banner[(i + 8) % 16])
      d.slab(x - 4, y + 0.79, 5.7, 4.3, 0.86, 1.3, 0.48, 0.3, peach)
      d.box(x + 6, y + 3, 5, 1.72, 5.4, 1.47, ink)
      d.panel(x + 6, y + 3, 5.76, 1.34, 4.69, tiles.blade[i + 7])
      if (i % 3 === 0) mascot(d, x - 3.62, y + 2.04, 1.13, flavours[(i + 7) % 6])
    }
    d.slab(0, y + 12, -27, 234, 32, 37, 7, 3.7, ink, -3)
    d.slab(0, y + 25.9, -27, 237, 2.1, 40, 8, 0.68, peach, -2)
    for (let i = -5; i <= 5; i++) {
      d.box(i * 19.8, y + 16.34, -8.3, 18.1, 10.02, 0.49, blue, 1.32)
      for (let j = -2; j <= 2; j++) d.box(i * 19.8 + 3.65 * j, y + 16.35, -7.91, 0.38, 10.4, 0.33, ink)
    }
    mascot(d, 0, y + 36, 16, side < 0 ? rose : honey)
    for (const k of [-1, 1]) {
      const x = 83 * k
      d.post(x, y + 34, -26, 13, 18, silver, -2)
      d.ball(x, y + 43, -26, 13, 6, 13, side < 0 ? rose : mint)
      d.post(x, y + 39, -26, 13.16, 0.97, peach, 2)
      d.post(x, y + 33, -26, 13.16, 2.8, ink)
    }
  }
  mesh(group, d, mat, 'Fizzy Junction platforms')
}

function stacks(group: T.Group, mat: T.Material, tiles: Tiles) {
  const rand = random(783)
  for (const x of [west - 123, centre, east + 123]) {
    const d = new District()
    const mid = x === centre
    const rear = mid ? z + 165 : z + 98
    d.at(x, rear)
    for (let i = -3; i <= 3; i++) {
      for (let row = -2; row <= 2; row++) {
        const count = 1 + Math.floor(rand() * 4)
        for (let level = 0; level < count; level++) {
          d.slab(
            i * 19.5,
            y - 1 + level * 6,
            row * 11,
            18,
            5.8,
            9.8,
            1.4,
            0.73,
            flavours[Math.floor(rand() * 6)],
            -2,
            2,
          )
          if (row === 2)
            d.panel(i * 19.5, y - 0.72 + level * 6, row * 11 + 4.92, 13.1, 2.77, tiles.banner[2 + level])
        }
      }
    }
    for (const side of [-1, 1]) {
      const ax = side * 54
      for (const t of [-1, 1]) {
        d.rod([ax + t * 8, y - 4, t * 37], [ax, y + 45, t * 35], 2, peach, -2)
        d.box(ax, y + 37, t * 35, 4, 4, 4.21, ink)
        d.box(ax, y + 39, t * 35, 4.1, 0.74, 4.3, honey, 1.8)
      }
      d.box(ax, y + 44, 0, 4.1, 4.17, 86, honey, -2)
      d.box(ax, y + 46.3, 0, 3.65, 0.56, 85.5, ink)
      d.box(ax, y + 46.8, 0, 3.17, 0.43, 81, pearl, 1.83)
      d.slab(ax, y + 40, 23, 6.85, 5.06, 8, 0.94, 0.79, ink)
      d.box(ax, y + 40.48, 23, 7.03, 2, 8.2, mint, 1.56)
      for (const k of [-1, 1]) d.rod([ax + k * 1.1, y + 43, 6], [ax + k * 1.1, y + 30, 6], 0.15, navy)
      d.slab(ax, y + 27.5, 6, 5.43, 5, 11, 0.86, 0.58, rose, -2)
    }
    mesh(group, d, mat, 'Jelly freight and cranes')
  }
}

const gauge = 1.04
const railHead = 0.072
const crossingHalf = 9

// Keep a continuous running surface from the tunnels to the station.
// The rail heads stand 34 mm above the road, 12 mm above the crossing
// panels. Sleepers stop at the edge of each level crossing.
function steelwork(group: T.Group, mat: T.Material) {
  const d = new District()
  const start = yard.mouthW,
    end = yard.mouthE,
    len = end - start,
    mid = (start + end) * 0.5
  d.at(mid, z)
  d.box(0, y - 0.22, 0, len, 0.48, 9.33, navy)
  // Reflective studs mark the sleepers all the way to the next
  // crossing without putting a road surface under them.
  for (let x = west + 12; x < east - 10; x += 6) {
    for (const side of [-1, 1]) {
      d.box(x - mid, y + 0.043, side * 4.52, 0.64, 0.048, 0.18, honey, 1.88)
    }
  }
  const pair = new District()
  for (const { side } of services) {
    pair.box(0, 0, side, 0.32, 0.06, 3.68, 0x645078)
    for (const k of [-1, 1]) {
      const u = side + k * gauge
      d.box(0, y + 0.008, u, len, 0.1, 0.316, 0x130e2f)
      d.box(0, y + railHead - 0.022, u, len, 0.044, 0.136, silver)
      d.box(0, y + railHead, u + 0.052 * k, len, 0.012, 0.027, pearl, 1.1)
      pair.box(0, 0.02, u, 0.21, 0.046, 0.4, steel)
    }
  }
  const count = Math.ceil(len / 1.21)
  const sleepers = new T.InstancedMesh(pair.geometry(), mat, count)
  const m = new T.Matrix4()
  sleepers.count = 0
  for (let i = 0; i < count; i++) {
    const x = start + 1.21 * i
    if (Math.min(Math.abs(x - east), Math.abs(x - west)) < crossingHalf + 0.16) continue
    sleepers.setMatrixAt(sleepers.count++, m.makeTranslation(x, y + 0.025, z))
  }
  group.add(sleepers)
  for (let x = start + 30; x < end - 10; x += 47.5) {
    if ([east, west].some((c) => Math.abs(x - c) < 139)) continue
    d.at(x, z)
    for (const k of [-1, 1]) {
      d.post(0, y + 4.89, 9.68 * k, 0.21, 11.6, steel)
      d.rod([0, y + 7, 9.6 * k], [0, y + 9.44, 5.1 * k], 0.16, peach)
      d.box(0, y + 10.8, k * 9.68, 0.54, 0.37, 0.54, rose, 2.6)
    }
    d.box(0, y + 9.46, 0, 0.47, 0.37, 20.4, ink)
    d.box(0, y + 9.24, 0, 0.29, 0.18, 12.1, pearl, 2)
  }
  // The line continues into the tunnel. Show where to rejoin the
  // northbound road, above the roof of a passing train.
  d.at(west - 13.5, z, pi / 2)
  for (const k of [-1, 1]) {
    d.post(k * 6.23, y + 3, 0, 0.21, 10.66, ink)
    d.box(k * 6.23, y + 7.5, 0, 0.58, 1.42, 0.58, honey, 1.7)
  }
  d.slab(0, y + 8.1, 0, 12.42, 2.63, 0.74, 0.33, 0.29, navy)
  for (let j = -2; j <= 2; j++) {
    for (const sign of [-1, 1]) {
      d.rod(
        [j * 2.2 - 0.45, y + 8.1 + sign * 0.85, 0.39],
        [j * 2.2 + 0.45, y + 8.1, 0.39],
        0.208,
        honey,
        2.35,
      )
    }
  }
  mesh(group, d, mat, 'Twin tracks')
}

function crossing(group: T.Group, mat: T.Material, x: number) {
  const d = new District()
  // Recessed rubber panels leave a narrow channel either side of
  // each rail. The edge studs frame the driveable width at night.
  d.at(x, z)
  const rail = services[0].side
  const channels = [-rail - gauge, -rail + gauge, rail - gauge, rail + gauge, 5.22]
  let from = -5.06
  for (const channel of channels) {
    const to = channel - 0.16
    for (let i = -4; i <= 4; i++) {
      d.box(i * 2, y + 0.01, (from + to) / 2, 1.955, 0.1, to - from, 0x514a78)
    }
    from = channel + 0.16
  }
  for (const k of [-1, 1]) {
    d.box(0, y + 0.054, k * yard.crossingHalf, crossingHalf * 2, 0.037, 0.2, honey, 1.41)
    for (let i = -4; i <= 4; i++) {
      d.box(k * 7.64, y + 0.064, i * 1.18, 0.51, 0.034, 0.17, i % 2 ? honey : pearl, 1.42)
    }
  }
  const red = [new District(), new District()],
    green = new District()
  for (const k of [-1, 1]) {
    // Face the two approaches. The crossbucks stay visible in the mirror.
    const cz = z + k * (yard.stopLine - 0.5),
      heading = k < 0 ? pi : 0
    for (const body of [d, ...red, green]) body.at(x, cz, heading)
    d.box(0, y + 7.3, 0, 21, 0.84, 0.77, ink)
    for (let i = -11; i <= 11; i++)
      d.rod([i * 0.88 - 0.23, y + 7, 0.38], [i * 0.88 + 0.23, y + 7.6, 0.38], 0.19, honey, 1.27)
    d.box(0, y + 0.057, 0.5, 13.5, 0.029, 0.43, pearl, 1.45)
    for (const side of [-1, 1]) {
      const u = 9.53 * side
      d.post(u, y + 3, 0, 0.245, 8.92, ink)
      for (let j = 0; j < 7; j++) d.post(u, y + 0.97 * j, 0, 0.26, 0.47, honey, 1.47)
      d.slab(u, y + 3.53, 0, 3.31, 1.53, 1, 0.46, 0.34, navy)
      for (const i of [-1, 1]) {
        d.rod([u + i * 1.38, y + 6.63, 0], [u - i * 1.38, y + 4.67, 0], 0.264, pearl, 2.1)
        d.rod([u + i * 1.22, y + 6.51, 0.177], [u + i * 0.68, y + 6.14, 0.177], 0.126, rose, 2.2)
        d.ball(u + i * 0.762, y + 3.56, 0.48, 0.606, 0.606, 0.26, 0x671739)
        red[+(i > 0)].ball(u + i * 0.762, y + 3.56, 0.58, 0.499, 0.499, 0.3, 0xff0823, 6.5)
      }
      red[0].box(3.81 * side, y + 7.45, 0.58, 3.92, 0.29, 0.25, 0xff1329, 5)
      red[1].box(3.81 * side, y + 7.45, 0.58, 3.92, 0.29, 0.25, 0xff1329, 5)
      green.box(3.81 * side, y + 7.45, 0.58, 3.92, 0.29, 0.25, mint, 2.1)
    }
  }
  mesh(group, d, mat, 'Level crossing')
  const warning = red.map((body) => mesh(group, body, mat, 'Alternating stop lights', true))
  const clear = mesh(group, green, mat, 'Line clear', true)
  return (seconds: number) => {
    clear.visible = nextTrain(x, seconds) > 4
    const blink = Math.floor(seconds * 2.58) & 1
    for (let i = 0; i < 2; i++) warning[i].visible = !clear.visible && blink === i
  }
}

// Show both routes before the crossing. Keep the tracks visible.
function roadPaint(group: T.Group) {
  const ctx = canvas2d(768, 896)
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.textAlign = 'center'
  ctx.font = '1000 77px system-ui'
  for (const right of [false, true]) {
    const x = right ? 576 : 192
    ctx.strokeStyle = ctx.fillStyle = right ? '#ffbb42' : '#58ffe3'
    ctx.lineWidth = 32
    ctx.beginPath()
    if (right) {
      ctx.moveTo(x - 66, 381)
      ctx.lineTo(x - 66, 222)
      ctx.lineTo(x + 88, 222)
      ctx.moveTo(x + 17, 142)
      ctx.lineTo(x + 93, 222)
      ctx.lineTo(x + 17, 302)
    } else {
      ctx.moveTo(x, 381)
      ctx.lineTo(x, 133)
      ctx.moveTo(x - 77, 213)
      ctx.lineTo(x, 130)
      ctx.lineTo(x + 77, 213)
    }
    ctx.stroke()
    ctx.fillText(right ? 'RAILS' : 'ROAD', x, 535, 315)
    if (right) {
      ctx.font = '1000 80px system-ui'
      ctx.fillText('−2 KM', x, 703, 307)
    }
  }
  ctx.lineWidth = 11
  ctx.strokeStyle = '#ffb838'
  ctx.setLineDash([48, 32])
  ctx.strokeRect(9, 15, 750, 865)
  const depth = yard.markings - yard.stopLine
  const m = new T.Mesh(
    new T.PlaneGeometry(13.3, depth),
    new T.MeshBasicMaterial({ map: artTexture(ctx), transparent: true, depthWrite: false }),
  )
  m.name = 'Rail shortcut arrows'
  m.position.set(east, y + 0.072, z - yard.stopLine - depth / 2)
  m.rotation.set(-pi / 2, pi, 0, 'YXZ')
  m.layers.set(ACTORS)
  group.add(m)
}

function sign(group: T.Group, mat: T.Material) {
  const ctx = canvas2d(1280, 224)
  const d = new District()
  const cz = z - 143
  d.at(east, cz, pi)
  d.slab(0, y + 7.63, 0, 20.7, 4.02, 0.88, 0.43, 0.422, navy)
  for (const k of [-1, 1]) {
    const u = k * 9.81
    d.post(u, y + 1.69, 0, 0.37, 10.3, ink)
    for (let i = 0; i < 4; i++) d.post(u, y + 0.65 + i * 1.24, 0, 0.39, 0.54, peach, 1.67)
    const x = k < 0 ? 8 : 651
    ctx.fillStyle = k < 0 ? '#41ffe4' : '#ffad43'
    ctx.beginPath()
    ctx.roundRect(x, 6, 621, 212, 24)
    ctx.fill()
    ctx.fillStyle = '#221540'
    ctx.textAlign = 'left'
    ctx.font = '1000 98px system-ui'
    ctx.fillText(k < 0 ? 'ROAD' : 'RAILS', x + 180, 116)
    ctx.font = 'bold 42px system-ui'
    ctx.fillText(k < 0 ? 'EXTRA POWER-UPS' : 'SAVE 2 KM', x + 184, 175, 406)
    ctx.strokeStyle = '#221540'
    ctx.lineWidth = 23
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.beginPath()
    if (k < 0) {
      ctx.moveTo(x + 89, 162)
      ctx.lineTo(x + 89, 60)
      ctx.moveTo(x + 45, 104)
      ctx.lineTo(x + 89, 60)
      ctx.lineTo(x + 133, 104)
    } else {
      ctx.moveTo(x + 44, 162)
      ctx.lineTo(x + 44, 94)
      ctx.lineTo(x + 139, 94)
      ctx.moveTo(x + 94, 49)
      ctx.lineTo(x + 139, 94)
      ctx.lineTo(x + 94, 139)
    }
    ctx.stroke()
  }
  const m = new T.Mesh(
    new T.PlaneGeometry(19.74, 3.45),
    new T.MeshBasicMaterial({ map: artTexture(ctx), color: new T.Color(1.33, 1.33, 1.33) }),
  )
  m.position.set(east, y + 7.63, cz - 0.47)
  m.rotation.y = pi
  m.layers.set(ACTORS)
  group.add(m)
  mesh(group, d, mat, 'Road or rails')
}

export function buildRailroad(
  stage: Stage,
  mat: T.Material,
  tiles: Tiles,
  railcar: Part[],
  transport: Palette,
) {
  const district = new T.Group()
  district.name = 'Fizzy Junction'
  stage.scene.add(district)
  trestles(district, mat)
  const details = new T.Group()
  district.add(details)
  depot(district, mat, tiles)
  stacks(district, mat, tiles)
  sign(details, mat)
  roadPaint(details)
  steelwork(details, mat)
  const signals = [east, west].map((x) => crossing(details, mat, x))
  const trains = services.map(({ cars, speed }, i) => {
    const train = new T.Group()
    const livery: Palette = {
      ...transport,
      berry: [i ? blue : rose, -2],
      pearl: [i ? mint : peach, -2],
      neon: [i ? mint : honey, 2.6],
    }
    const coach = new District()
    coach.model(railcar, livery)
    // Extend the city model's bogies to the express line's rail gauge.
    for (const end of [-1, 1])
      for (const wheel of [-1, 1])
        for (const side of [-1, 1]) {
          const x = end * 3.749 + wheel * 0.56
          const u = (side * gauge) / trainScale
          coach.rod([x, 0.173, u - 0.12], [x, 0.173, u + 0.12], 0.36, ink)
        }
    const wagons = new T.InstancedMesh(coach.geometry(), mat, cars)
    wagons.layers.set(ACTORS)
    for (let j = 0; j < cars; j++) {
      const x = (j - (cars - 1) * 0.5) * spacing
      wagons.setMatrixAt(
        j,
        new T.Matrix4().makeScale(trainScale, trainScale, trainScale).setPosition(x, 0, 0),
      )
    }
    train.add(wagons)
    const cab = new District().at(
      ((cars * spacing) / 2 - 0.47) * Math.sign(speed),
      0,
      (Math.sign(speed) * pi) / 2,
    )
    mascot(cab, 0, 2.42, 1.69, i ? blue : rose)
    for (const s of [-1, 1]) cab.ball(1.1 * s, 0.94, 0.4, 0.41, 0.238, 0.26, pearl, 6.4)
    mesh(train, cab, mat, 'Express cab', true)
    details.add(train)
    return train
  })
  return (seconds: number) => {
    const eye = stage.camera.position
    district.visible = eye.x < 0 || eye.z > 360
    details.visible = eye.x < -417 && eye.z > 538
    if (!details.visible) return
    for (const signal of signals) signal(seconds)
    trains.forEach((train, i) => {
      const t = trainAt(i, seconds)
      train.visible = t.x + t.half > yard.mouthW && t.x - t.half < yard.mouthE
      train.position.set(t.x, y + railHead + 0.187 * trainScale, t.z)
    })
  }
}
